<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderSetupRepository;
use Illuminate\Support\Facades\DB;

final readonly class ManageTenderSetup
{
    private const ROLE_ID = 'platform-tender-operations';

    public function __construct(private CurrentCustomerAuthority $authority, private TenderSetupRepository $setup) {}

    /**
     * @param  array{code:string,label:string}  $input
     * @return array<string,mixed>
     */
    public function createWorkField(User $user, string $commandId, array $input): array
    {
        return $this->execute($user, 'create-work-field', $commandId, $input, fn (array $facts): array => ['status' => 'created', 'data' => $this->setup->createWorkField($facts)]);
    }

    /**
     * @param  array{code?:string,label?:string,active?:bool}  $input
     * @return array<string,mixed>
     */
    public function updateWorkField(User $user, string $workFieldId, string $commandId, array $input): array
    {
        return $this->execute($user, 'update-work-field', $commandId, ['work_field_id' => $workFieldId, ...$input], function (array $facts) use ($workFieldId, $input): array {
            $data = $this->setup->updateWorkField($workFieldId, $facts + $input);

            return $data === null ? ['status' => 'not-found'] : ['status' => 'updated', 'data' => $data];
        });
    }

    /**
     * @param  array{standard_document:array<string,mixed>}  $input
     * @return array<string,mixed>
     */
    public function createCriteriaVersion(User $user, string $projectId, string $workFieldId, string $commandId, array $input): array
    {
        return $this->execute($user, 'create-criteria-version', $commandId, ['project_id' => $projectId, 'work_field_id' => $workFieldId, ...$input], function (array $facts) use ($projectId, $workFieldId): array {
            $data = $this->setup->createCriteriaVersion($projectId, $workFieldId, $facts);

            return $data === null ? ['status' => 'not-found'] : ['status' => 'created', 'data' => $data];
        });
    }

    /**
     * @param  array{criteria_id:string,criteria_version:int}  $input
     * @return array<string,mixed>
     */
    public function activateCriteriaVersion(User $user, string $projectId, string $workFieldId, string $commandId, array $input): array
    {
        return $this->execute($user, 'activate-criteria-version', $commandId, ['project_id' => $projectId, 'work_field_id' => $workFieldId, ...$input], function (array $facts) use ($projectId, $workFieldId, $input): array {
            $data = $this->setup->activateCriteriaVersion($projectId, $workFieldId, $input['criteria_id'], $input['criteria_version'], $facts);

            return $data === null ? ['status' => 'criteria-unavailable'] : ['status' => 'updated', 'data' => $data];
        });
    }

    /**
     * @param  array<string,mixed>  $input
     * @param  \Closure(array<string,mixed>):array<string,mixed>  $mutation
     * @return array<string,mixed>
     */
    private function execute(User $user, string $action, string $commandId, array $input, \Closure $mutation): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $role = $this->authorizedRole($user);
        if ($actor === null || $role === null) {
            return ['status' => 'denied'];
        }
        $fingerprint = hash('sha256', json_encode(['action' => $action, 'input' => $input], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $role, $commandId, $fingerprint, $input, $mutation): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id
                || $currentActor->company_id !== $actor->company_id || $this->authorizedRole($user) !== $role) {
                return ['status' => 'denied'];
            }
            $prior = $this->setup->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['actor_customer_account_id'] !== $actor->id || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'data' => json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR)];
            }

            return $mutation(['command_id' => $commandId, 'fingerprint' => $fingerprint, 'actor_id' => $actor->id, 'company_id' => $actor->company_id, 'role_reference' => $role, ...$input]);
        });
    }

    private function authorizedRole(User $user): ?string
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Platform', $actor->company->company_types, true)) {
            return null;
        }

        return $this->authority->roleForCompanyAction($user, 'tender.setup.manage', AppointmentRequirement::None, [self::ROLE_ID], 'Tender');
    }
}
