<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignProjectConceptGateRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignProjectConceptGateService
{
    private const PERMISSION = 'design.discipline.configure';

    private const ROLE = 'consultant-project-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignProjectConceptGateRepository $gates,
    ) {}

    /** @return array<string, mixed>|null */
    public function read(User $user, string $projectId): ?array
    {
        if (! in_array('architectural', $this->workspaceAccess->visibleDisciplinesForCurrentUser($user, $projectId), true)) {
            return null;
        }

        return $this->toResult($projectId, $this->gates->findForProject($projectId));
    }

    /** @param array{enabled: bool|null, expected_settings_version: int, command_id: string} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function configure(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
            return ['status' => 'denied', 'record' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'enabled' => $input['enabled'],
            'expected_settings_version' => $input['expected_settings_version'],
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $actor, $projectId, $input, $fingerprint): array {
                if (! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
                    return ['status' => 'denied', 'record' => null];
                }

                $this->gates->lockProject($projectId);

                $prior = $this->gates->findCommand($input['command_id']);
                if ($prior !== null) {
                    if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                        return ['status' => 'retry-conflict', 'record' => null];
                    }

                    $record = $this->receiptResult($prior);
                    $record['replayed'] = true;

                    return ['status' => 'replayed', 'record' => $record];
                }

                $existing = $this->gates->findForProjectForUpdate($projectId);
                $currentVersion = $existing === null ? 0 : (int) $existing['settings_version'];
                if ($input['expected_settings_version'] !== $currentVersion) {
                    return ['status' => 'version-conflict', 'record' => null];
                }

                $now = now();
                $record = $existing === null
                    ? $this->gates->create([
                        'project_id' => $projectId,
                        'enabled' => $input['enabled'],
                        'settings_version' => 1,
                        'business_revision' => 1,
                        'last_command_id' => $input['command_id'],
                        'last_command_fingerprint' => $fingerprint,
                        'configured_by_customer_account_id' => $actor->id,
                        'configured_at' => $now,
                    ])
                    : $this->gates->update($existing['id'], [
                        'enabled' => $input['enabled'],
                        'settings_version' => $currentVersion + 1,
                        'business_revision' => ((int) $existing['business_revision']) + 1,
                        'last_command_id' => $input['command_id'],
                        'last_command_fingerprint' => $fingerprint,
                        'configured_by_customer_account_id' => $actor->id,
                        'configured_at' => $now,
                    ]);

                $result = $this->toResult($projectId, $record);
                $result['command_id'] = $input['command_id'];
                $result['replayed'] = false;
                $this->gates->saveCommand([
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'gate_id' => $record['id'],
                    'project_id' => $projectId,
                    'actor_customer_account_id' => $actor->id,
                    'enabled' => $input['enabled'],
                    'settings_version' => $record['settings_version'],
                    'business_revision' => $record['business_revision'],
                    'result' => json_encode($result, JSON_THROW_ON_ERROR),
                ]);
                $this->gates->recordChange([
                    'actor_id' => $actor->id,
                    'company_id' => $actor->company_id,
                    'project_id' => $projectId,
                    'command_id' => $input['command_id'],
                    'previous_enabled' => $existing['enabled'] ?? null,
                    'record' => $record,
                ]);

                return ['status' => $existing === null ? 'created' : 'updated', 'record' => $result];
            });
        } catch (QueryException $exception) {
            if (! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
                return ['status' => 'denied', 'record' => null];
            }

            $prior = $this->gates->findCommand($input['command_id']);
            if ($prior !== null) {
                if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict', 'record' => null];
                }
                $record = $this->receiptResult($prior);
                $record['replayed'] = true;

                return ['status' => 'replayed', 'record' => $record];
            }
            if ($this->gates->findForProject($projectId) !== null) {
                return ['status' => 'version-conflict', 'record' => null];
            }

            throw $exception;
        }
    }

    /**
     * @param  array<string, mixed>  $record
     * @return array<string, mixed>
     */
    private function toResult(string $projectId, ?array $record): array
    {
        $enabled = $record['enabled'] ?? null;

        return [
            'project_id' => $projectId,
            'enabled' => $enabled === null ? null : (bool) $enabled,
            'state' => $enabled === null ? 'unset' : ((bool) $enabled ? 'enabled' : 'disabled'),
            'settings_version' => $record === null ? null : (int) $record['settings_version'],
            'business_revision' => $record === null ? null : (int) $record['business_revision'],
        ];
    }

    /** @param array<string, mixed> $receipt
     * @return array<string, mixed>
     */
    private function receiptResult(array $receipt): array
    {
        $result = is_array($receipt['result'])
            ? $receipt['result']
            : json_decode((string) $receipt['result'], true, 512, JSON_THROW_ON_ERROR);
        $result['command_id'] = $receipt['command_id'];

        return $result;
    }

    /** @phpstan-impure */
    /** @phpstan-impure */
    private function canConfigure(User $user, string $projectId, string $accountId, string $companyId): bool
    {
        $current = $this->authority->customerAccountFor($user);

        return $current !== null && $current->id === $accountId && $current->company_id === $companyId
            && $this->authority->customerAccountCanPerformProjectAction(
                $accountId,
                self::PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ROLE],
                phase: 'Design',
                designDisciplines: ['architectural'],
            );
    }
}
