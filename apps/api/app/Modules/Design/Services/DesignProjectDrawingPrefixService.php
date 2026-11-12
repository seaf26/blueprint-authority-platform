<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignProjectDrawingPrefixRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignProjectDrawingPrefixService
{
    private const PERMISSION = 'design.discipline.configure';

    private const ROLE = 'consultant-project-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignProjectDrawingPrefixRepository $prefixes,
    ) {}

    /** @return array<string, mixed>|null */
    public function read(User $user, string $projectId): ?array
    {
        if ($this->workspaceAccess->visibleDisciplinesForCurrentUser($user, $projectId) === []) {
            return null;
        }

        return $this->toResult($projectId, $this->prefixes->findForProject($projectId));
    }

    /**
     * @param  array{prefix:string|null,expected_settings_version:int,command_id:string}  $input
     * @return array<string, mixed>
     */
    public function configure(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
            return ['status' => 'denied', 'record' => null];
        }

        $prefix = $input['prefix'] === null ? null : trim($input['prefix']);
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'prefix' => $prefix,
            'expected_settings_version' => $input['expected_settings_version'],
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $actor, $projectId, $input, $prefix, $fingerprint): array {
                if (! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
                    return ['status' => 'denied', 'record' => null];
                }
                $this->prefixes->lockProject($projectId);
                $prior = $this->prefixes->findCommand($input['command_id']);
                if ($prior !== null) {
                    if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                        return ['status' => 'retry-conflict', 'record' => null];
                    }
                    $record = $this->receiptResult($prior);
                    $record['replayed'] = true;

                    return ['status' => 'replayed', 'record' => $record];
                }

                $existing = $this->prefixes->findForProjectForUpdate($projectId);
                $version = $existing === null ? 0 : (int) $existing['settings_version'];
                if ($version !== $input['expected_settings_version']) {
                    return ['status' => 'version-conflict', 'record' => null];
                }
                $now = now();
                $record = $existing === null
                    ? $this->prefixes->create([
                        'project_id' => $projectId, 'prefix' => $prefix, 'settings_version' => 1, 'business_revision' => 1,
                        'last_command_id' => $input['command_id'], 'last_command_fingerprint' => $fingerprint,
                        'configured_by_customer_account_id' => $actor->id, 'configured_at' => $now,
                    ])
                    : $this->prefixes->update($existing['id'], [
                        'prefix' => $prefix, 'settings_version' => $version + 1,
                        'business_revision' => ((int) $existing['business_revision']) + 1,
                        'last_command_id' => $input['command_id'], 'last_command_fingerprint' => $fingerprint,
                        'configured_by_customer_account_id' => $actor->id, 'configured_at' => $now,
                    ]);
                $result = $this->toResult($projectId, $record);
                $result['command_id'] = $input['command_id'];
                $result['replayed'] = false;
                $this->prefixes->saveCommand([
                    'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint,
                    'prefix_id' => $record['id'], 'project_id' => $projectId, 'actor_customer_account_id' => $actor->id,
                    'prefix' => $prefix, 'settings_version' => $record['settings_version'],
                    'business_revision' => $record['business_revision'], 'result' => json_encode($result, JSON_THROW_ON_ERROR),
                ]);
                $this->prefixes->recordChange([
                    'actor_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $projectId,
                    'command_id' => $input['command_id'], 'previous_prefix' => $existing['prefix'] ?? null, 'record' => $record,
                ]);

                return ['status' => $existing === null ? 'created' : 'updated', 'record' => $result];
            });
        } catch (QueryException $exception) {
            if (! $this->canConfigure($user, $projectId, $actor->id, $actor->company_id)) {
                return ['status' => 'denied', 'record' => null];
            }
            $prior = $this->prefixes->findCommand($input['command_id']);
            if ($prior !== null) {
                if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict', 'record' => null];
                }
                $record = $this->receiptResult($prior);
                $record['replayed'] = true;

                return ['status' => 'replayed', 'record' => $record];
            }
            if ($this->prefixes->findForProject($projectId) !== null) {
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
        $prefix = $record['prefix'] ?? null;

        return [
            'project_id' => $projectId,
            'prefix' => $prefix === null || trim((string) $prefix) === '' ? null : (string) $prefix,
            'state' => $prefix === null || trim((string) $prefix) === '' ? 'unset' : 'configured',
            'settings_version' => $record === null ? null : (int) $record['settings_version'],
            'business_revision' => $record === null ? null : (int) $record['business_revision'],
        ];
    }

    /**
     * @param  array<string, mixed>  $receipt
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
