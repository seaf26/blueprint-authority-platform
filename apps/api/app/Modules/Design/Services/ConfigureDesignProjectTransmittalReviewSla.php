<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignProjectTransmittalReviewSlaRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ConfigureDesignProjectTransmittalReviewSla
{
    private const PERMISSION = 'design.transmittal.sla.configure';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private DesignProjectTransmittalReviewSlaRepository $settings,
    ) {}

    /** @param array{command_id:string,expected_settings_version:int,review_duration_seconds:int|null} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function handle(User $user, string $projectId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied', 'record' => null];
        }

        $request = new ActionAuthorizationRequest(
            self::PERMISSION,
            new ActionScope($projectId, $account->company_id),
            $input['command_id'],
        );
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'expected_settings_version' => $input['expected_settings_version'],
            'review_duration_seconds' => $input['review_duration_seconds'],
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $result = null;

        try {
            $decision = $this->actionGuard->execute($request, function () use (&$result, $request, $user, $account, $projectId, $input, $fingerprint): void {
                $result = DB::transaction(function () use ($request, $user, $account, $projectId, $input, $fingerprint): array {
                    $inside = null;
                    $current = $this->actionGuard->execute($request, function () use (&$inside, $user, $account, $projectId, $input, $fingerprint): void {
                        $currentAccount = $this->authority->customerAccountFor($user);
                        if ($currentAccount === null || $currentAccount->id !== $account->id
                            || $currentAccount->company_id !== $account->company_id) {
                            $inside = ['status' => 'denied', 'record' => null];

                            return;
                        }
                        if (DB::table('projects')->where('id', $projectId)->lockForUpdate()->first(['id']) === null) {
                            $inside = ['status' => 'inaccessible', 'record' => null];

                            return;
                        }

                        $prior = $this->settings->findCommand($input['command_id']);
                        if ($prior !== null) {
                            $inside = hash_equals($prior['fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => $this->replayedResult($prior['result'])]
                                : ['status' => 'retry-conflict', 'record' => null];

                            return;
                        }

                        $existing = $this->settings->findForProjectForUpdate($projectId);
                        $currentVersion = $existing === null ? 0 : (int) $existing['settings_version'];
                        if ($input['expected_settings_version'] !== $currentVersion) {
                            $inside = ['status' => 'version-conflict', 'record' => null];

                            return;
                        }

                        $now = now();
                        $attributes = [
                            'project_id' => $projectId,
                            'review_duration_seconds' => $input['review_duration_seconds'],
                            'settings_version' => $currentVersion + 1,
                            'configured_by_customer_account_id' => $account->id,
                            'last_command_id' => $input['command_id'],
                            'last_command_fingerprint' => $fingerprint,
                            'configured_at' => $now,
                        ];
                        $setting = $existing === null
                            ? $this->settings->create($attributes)
                            : $this->settings->update($projectId, $attributes);
                        $record = $this->result($setting, $input['command_id'], false);
                        $this->settings->saveCommand([
                            'command_id' => $input['command_id'],
                            'project_id' => $projectId,
                            'command_fingerprint' => $fingerprint,
                            'result' => json_encode($record, JSON_THROW_ON_ERROR),
                        ]);
                        $this->recordChange($projectId, $account->id, $account->company_id, $input['command_id'], $existing, $setting, $now);
                        $inside = ['status' => $existing === null ? 'created' : 'updated', 'record' => $record];
                    });

                    return $current->allowed && $inside !== null ? $inside : ['status' => 'denied', 'record' => null];
                });
            });

            return $decision->allowed && $result !== null ? $result : ['status' => 'denied', 'record' => null];
        } catch (QueryException $exception) {
            $recovery = null;
            $decision = $this->actionGuard->execute($request, function () use (&$recovery, $input, $fingerprint): void {
                $prior = $this->settings->findCommand($input['command_id']);
                $recovery = $prior === null
                    ? null
                    : (hash_equals($prior['fingerprint'], $fingerprint)
                        ? ['status' => 'replayed', 'record' => $this->replayedResult($prior['result'])]
                        : ['status' => 'retry-conflict', 'record' => null]);
            });
            if (! $decision->allowed) {
                return ['status' => 'denied', 'record' => null];
            }
            if ($recovery !== null) {
                return $recovery;
            }

            throw $exception;
        }
    }

    /** @param array<string,mixed> $setting
     * @return array<string,mixed>
     */
    private function result(array $setting, string $commandId, bool $replayed): array
    {
        $duration = $setting['review_duration_seconds'] === null ? null : (int) $setting['review_duration_seconds'];

        return [
            'projectId' => $setting['project_id'],
            'reviewDurationSeconds' => $duration,
            'state' => $duration === null ? 'unset' : 'configured',
            'settingsVersion' => (int) $setting['settings_version'],
            'configuredByCustomerAccountId' => $setting['configured_by_customer_account_id'],
            'configuredAt' => $setting['configured_at'] === null ? null : \Illuminate\Support\Carbon::parse($setting['configured_at'])->toISOString(),
            'commandId' => $commandId,
            'replayed' => $replayed,
        ];
    }

    /** @param array<string,mixed> $result
     * @return array<string,mixed>
     */
    private function replayedResult(array $result): array
    {
        $result['replayed'] = true;

        return $result;
    }

    /** @param array<string,mixed>|null $before
     * @param array<string,mixed> $after
     */
    private function recordChange(string $projectId, string $actorId, string $companyId, string $commandId, ?array $before, array $after, mixed $occurredAt): void
    {
        $eventId = (string) Str::uuid();
        $version = (int) $after['settings_version'];
        $metadata = [
            'previous_review_duration_seconds' => $before['review_duration_seconds'] ?? null,
            'review_duration_seconds' => $after['review_duration_seconds'],
            'settings_version' => $version,
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => ['recordType' => 'design.transmittal.review-sla', 'recordId' => $projectId, 'businessVersion' => $version],
            'scope' => ['projectId' => $projectId, 'companyId' => $companyId],
            'occurredAt' => \Illuminate\Support\Carbon::parse($occurredAt)->toISOString(),
            'recordedAt' => \Illuminate\Support\Carbon::parse($occurredAt)->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'scoped-action-grant'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $commandId,
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'design.transmittal.review-sla.configure',
                'result' => ['recordType' => 'design.transmittal.review-sla', 'recordId' => $projectId, 'businessVersion' => $version],
                'evidenceRefs' => [],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.transmittal.review-sla.configure',
            'actor_customer_account_id' => $actorId,
            'company_id' => $companyId,
            'project_id' => $projectId,
            'record_id' => $projectId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.transmittal.review-sla',
            'aggregate_id' => $projectId,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
