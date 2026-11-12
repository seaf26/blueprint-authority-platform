<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDependencyRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignDependencyService
{
    private const PERMISSION = 'design.dependency.record';

    private const ACTOR_ROLE = 'consultant-project-director';

    /** @var list<string> */
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignDependencyRepository $dependencies,
    ) {}

    /** @param array{command_id: string, upstream_discipline: string, blocked_discipline: string, reason: string, responsible_customer_account_id: string} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function record(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->authority->canPerformProjectAction(
            $user,
            self::PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::ACTOR_ROLE],
            phase: 'Design',
            designDisciplines: [$input['upstream_discipline'], $input['blocked_discipline']],
        )) {
            return ['status' => 'denied', 'record' => null];
        }

        if ($input['upstream_discipline'] === $input['blocked_discipline']
            || ! in_array($input['upstream_discipline'], self::DISCIPLINES, true)
            || ! in_array($input['blocked_discipline'], self::DISCIPLINES, true)
            || trim($input['reason']) === '') {
            return ['status' => 'invalid', 'record' => null];
        }

        if (! $this->workspaceAccess->customerAccountCanRead(
            $input['responsible_customer_account_id'],
            $projectId,
            [$input['upstream_discipline'], $input['blocked_discipline']],
        )) {
            return ['status' => 'responsible-ineligible', 'record' => null];
        }

        $reason = trim($input['reason']);
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'upstream_discipline' => $input['upstream_discipline'],
            'blocked_discipline' => $input['blocked_discipline'],
            'reason' => $reason,
            'responsible_customer_account_id' => $input['responsible_customer_account_id'],
        ], JSON_THROW_ON_ERROR));

        try {
            $outcome = null;
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    self::PERMISSION,
                    new ActionScope($projectId, $actor->company_id),
                    $input['command_id'],
                ),
                function () use (&$outcome, $user, $actor, $projectId, $input, $reason, $fingerprint): void {
                    $outcome = DB::transaction(function () use ($user, $actor, $projectId, $input, $reason, $fingerprint): array {
                        if (! $this->currentPolicyAllows($user, $actor, $projectId, $input)) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $receipt = $this->dependencies->findCommandReceipt($input['command_id']);
                        if ($receipt !== null) {
                            return hash_equals($receipt['command_fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        $now = now();
                        $record = $this->dependencies->create([
                            'project_id' => $projectId,
                            'upstream_discipline' => $input['upstream_discipline'],
                            'blocked_discipline' => $input['blocked_discipline'],
                            'reason' => $reason,
                            'responsible_customer_account_id' => $input['responsible_customer_account_id'],
                            'status' => 'open',
                            'record_version' => 1,
                            'business_revision' => 1,
                            'command_id' => $input['command_id'],
                            'command_fingerprint' => $fingerprint,
                            'recorded_by_customer_account_id' => $actor->id,
                            'recorded_at' => $now,
                        ]);
                        $result = $this->toResult($record);
                        $this->dependencies->saveCommandReceipt([
                            'command_id' => $input['command_id'],
                            'command_fingerprint' => $fingerprint,
                            'dependency_id' => $record['id'],
                            'result' => json_encode($result, JSON_THROW_ON_ERROR),
                        ]);
                        $this->dependencies->recordChange([
                            'actorId' => $actor->id,
                            'companyId' => $actor->company_id,
                            'projectId' => $projectId,
                            'commandId' => $input['command_id'],
                            'record' => $record,
                        ]);

                        return ['status' => 'recorded', 'record' => $result];
                    });
                },
            );

            if (! $decision->allowed || $outcome === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $outcome;
        } catch (QueryException $exception) {
            if (! $this->currentPolicyAllows($user, $actor, $projectId, $input)) {
                return ['status' => 'denied', 'record' => null];
            }

            $receipt = $this->dependencies->findCommandReceipt($input['command_id']);
            if ($receipt !== null) {
                return hash_equals($receipt['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                    : ['status' => 'retry-conflict', 'record' => null];
            }

            throw $exception;
        }
    }

    /** @param array{command_id: string, upstream_discipline: string, blocked_discipline: string, reason: string, responsible_customer_account_id: string} $input */
    private function currentPolicyAllows(User $user, CustomerAccount $actor, string $projectId, array $input): bool
    {
        $currentActor = $this->authority->customerAccountFor($user);

        return $currentActor !== null
            && $currentActor->id === $actor->id
            && $currentActor->company_id === $actor->company_id
            && $this->authority->customerAccountCanPerformProjectAction(
                $actor->id,
                self::PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ACTOR_ROLE],
                phase: 'Design',
                designDisciplines: [$input['upstream_discipline'], $input['blocked_discipline']],
            )
            && $this->workspaceAccess->customerAccountCanRead(
                $input['responsible_customer_account_id'],
                $projectId,
                [$input['upstream_discipline'], $input['blocked_discipline']],
            );
    }

    /** @param list<string> $visibleDisciplines
     * @return list<array<string, mixed>>
     */
    public function listForProject(string $projectId, array $visibleDisciplines): array
    {
        if ($visibleDisciplines === []) {
            return [];
        }

        return $this->dependencies->listForProject($projectId)
            ->filter(static fn (object $row): bool => in_array($row->upstream_discipline, $visibleDisciplines, true)
                && in_array($row->blocked_discipline, $visibleDisciplines, true))
            ->map(fn (object $row): array => $this->toResult((array) $row))
            ->all();
    }

    /** @param array<string, mixed> $record
     * @return array<string, mixed>
     */
    private function toResult(array $record): array
    {
        return [
            'id' => $record['id'],
            'project_id' => $record['project_id'],
            'upstream_discipline' => $record['upstream_discipline'],
            'blocked_discipline' => $record['blocked_discipline'],
            'reason' => $record['reason'],
            'responsible_customer_account_id' => $record['responsible_customer_account_id'],
            'status' => $record['status'],
            'record_version' => (int) $record['record_version'],
            'business_revision' => (int) $record['business_revision'],
            'recorded_by_customer_account_id' => $record['recorded_by_customer_account_id'],
            'recorded_at' => $record['recorded_at'],
        ];
    }
}
