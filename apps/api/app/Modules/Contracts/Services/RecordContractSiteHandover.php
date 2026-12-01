<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\AcceptedLetterOfAwardReference;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

final readonly class RecordContractSiteHandover
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ContractSiteHandoverRepository $handovers,
    ) {}

    /** @param array<string,mixed> $input
     * @return array<string,mixed>
     */
    public function create(User $user, string $contractId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $canonical = [
            'expected_contract_record_version' => (int) $input['expected_contract_record_version'],
            'contract_business_version' => (int) $input['contract_business_version'],
            'inspection_date' => $input['inspection_date'],
            'effective_date' => $input['effective_date'],
            'site_conditions' => trim($input['site_conditions']),
            'constraints' => trim($input['constraints']),
            'observations' => trim($input['observations']),
            'owner_pm_id' => $input['designated_owner_project_manager_id'],
            'contractor_sm_id' => $input['designated_contractor_site_manager_id'],
        ];
        $fingerprint = hash('sha256', json_encode(['contract_id' => $contractId, 'actor_id' => $actor->id, ...$canonical], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $contractId, $commandId, $canonical, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->handovers->contractForUpdate($contractId);
            if ($contract === null || $contract['owner_company_id'] !== $actor->company_id && $contract['awarded_company_id'] !== $actor->company_id
                && $this->executionRole($actor->id, $contract) === null) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $actor->company_id, $contract, 'contract.handover.create', ['execution-resident-engineer']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $prior = $this->handovers->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['actor_id'] !== $actor->id || ! hash_equals($prior['fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $prior['result']];
            }
            if ($contract['state'] !== 'Active') {
                return ['status' => 'contract-inactive'];
            }
            if (! $this->hasAcceptedLoaReference($contract)) {
                return ['status' => 'accepted-loa-unavailable'];
            }
            if ((int) $contract['business_version'] !== $canonical['contract_business_version']
                || (int) $contract['record_version'] !== $canonical['expected_contract_record_version']) {
                return ['status' => 'stale-contract'];
            }
            if ($contract['required_handover_ref'] !== null) {
                return ['status' => 'handover-exists'];
            }
            if ($canonical['owner_pm_id'] === $canonical['contractor_sm_id']
                || in_array($actor->id, [$canonical['owner_pm_id'], $canonical['contractor_sm_id']], true)) {
                return ['status' => 'invalid-signers'];
            }
            if (! $this->accountHasRole($canonical['owner_pm_id'], $contract['owner_company_id'], $contract, 'owner-project-manager')
                || ! $this->accountHasRole($canonical['contractor_sm_id'], $contract['awarded_company_id'], $contract, 'contractor-site-manager')) {
                return ['status' => 'signers-unavailable'];
            }

            $facts = [
                'command_type' => 'contracts.site-handover.create',
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'actor_id' => $actor->id,
                'company_id' => $actor->company_id,
                'contract_id' => $contractId,
                'project_id' => $contract['project_id'],
                'contract_business_version' => $canonical['contract_business_version'],
                'expected_contract_record_version' => $canonical['expected_contract_record_version'],
                'programme_status' => $contract['programme_status'],
                'inspection_date' => $canonical['inspection_date'],
                'effective_date' => $canonical['effective_date'],
                'site_conditions' => $canonical['site_conditions'],
                'constraints' => $canonical['constraints'],
                'observations' => $canonical['observations'],
                'owner_pm_id' => $canonical['owner_pm_id'],
                'contractor_sm_id' => $canonical['contractor_sm_id'],
                'role_id' => $roles[0],
            ];

            return ['status' => 'committed', 'result' => $this->handovers->createHandover($facts)];
        });
    }

    /** @param array<string,mixed> $input
     * @return array<string,mixed>
     */
    public function revise(User $user, string $contractId, string $handoverId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $canonical = [
            'expected_contract_record_version' => (int) $input['expected_contract_record_version'],
            'contract_business_version' => (int) $input['contract_business_version'],
            'expected_handover_version' => (int) $input['expected_handover_version'],
            'inspection_date' => $input['inspection_date'],
            'effective_date' => $input['effective_date'],
            'site_conditions' => trim($input['site_conditions']),
            'constraints' => trim($input['constraints']),
            'observations' => trim($input['observations']),
        ];
        $fingerprint = hash('sha256', json_encode([
            'contract_id' => $contractId,
            'handover_id' => $handoverId,
            'actor_id' => $actor->id,
            ...$canonical,
        ], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $contractId, $handoverId, $commandId, $canonical, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->handovers->contractForUpdate($contractId);
            if ($contract === null || ($contract['owner_company_id'] !== $actor->company_id && $contract['awarded_company_id'] !== $actor->company_id
                && $this->executionRole($actor->id, $contract) === null)) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $actor->company_id, $contract, 'contract.handover.create', ['execution-resident-engineer']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $prior = $this->handovers->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['actor_id'] !== $actor->id || ! hash_equals($prior['fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $prior['result']];
            }
            if ($contract['state'] !== 'Active') {
                return ['status' => 'contract-inactive'];
            }
            if (! $this->hasAcceptedLoaReference($contract)) {
                return ['status' => 'accepted-loa-unavailable'];
            }
            $handover = $this->handovers->handoverForUpdate($contractId, $handoverId);
            if ($handover === null) {
                return ['status' => 'inaccessible'];
            }
            $reference = is_string($contract['required_handover_ref'])
                ? json_decode($contract['required_handover_ref'], true, 512, JSON_THROW_ON_ERROR)
                : $contract['required_handover_ref'];
            if (! is_array($reference) || ($reference['recordId'] ?? null) !== $handoverId
                || (int) ($reference['businessVersion'] ?? 0) !== (int) $handover['business_version']) {
                return ['status' => 'stale-handover'];
            }
            if ((int) $contract['business_version'] !== $canonical['contract_business_version']
                || (int) $handover['contract_business_version'] !== $canonical['contract_business_version']
                || (int) $contract['record_version'] !== $canonical['expected_contract_record_version']) {
                return ['status' => 'stale-contract'];
            }
            if ((int) $handover['business_version'] !== $canonical['expected_handover_version']) {
                return ['status' => 'stale-handover'];
            }

            $facts = [
                'command_type' => 'contracts.site-handover.revise',
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'actor_id' => $actor->id,
                'company_id' => $actor->company_id,
                'contract_id' => $contractId,
                'project_id' => $contract['project_id'],
                'contract_business_version' => $canonical['contract_business_version'],
                'expected_contract_record_version' => $canonical['expected_contract_record_version'],
                'handover_id' => $handoverId,
                'current_handover' => $handover,
                'inspection_date' => $canonical['inspection_date'],
                'effective_date' => $canonical['effective_date'],
                'site_conditions' => $canonical['site_conditions'],
                'constraints' => $canonical['constraints'],
                'observations' => $canonical['observations'],
                'programme_status' => $contract['programme_status'],
                'role_id' => $roles[0],
            ];

            return ['status' => 'committed', 'result' => $this->handovers->createRevision($facts)];
        });
    }

    /** @return array<string,mixed> */
    public function sign(User $user, string $contractId, string $handoverId, string $commandId, int $expectedVersion): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $contractId, $handoverId, $commandId, $expectedVersion): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $contract = $this->handovers->contractForUpdate($contractId);
            $handover = $this->handovers->handoverForUpdate($contractId, $handoverId);
            if ($contract === null || $handover === null) {
                return ['status' => 'inaccessible'];
            }
            $roleId = $this->roleForActor($actor->id, $handover);
            if ($roleId === null || $this->authorizedRoles($actor->id, $actor->company_id, $contract, 'contract.handover.sign', [$roleId]) === []) {
                return ['status' => 'denied'];
            }
            if ((int) $handover['business_version'] !== $expectedVersion) {
                return ['status' => 'stale-handover'];
            }
            if (! $this->handovers->hasEligibleCurrentAttachment(
                $handover['id'], $contractId, $contract['project_id'], $handoverId, (int) $handover['business_version'],
            )) {
                return ['status' => 'attachment-required'];
            }

            // Owner decision 2026-12-01: signing is an in-app confirmation of this exact handover version by the
            // authorised role holder (Owner Project Manager, Contractor Site Manager, Resident Engineer). The Site
            // becomes available once all three have signed; it can be swapped for e-signature later.
            $fingerprint = hash('sha256', json_encode(['command' => 'sign', 'contract_id' => $contractId, 'handover_id' => $handoverId, 'actor_id' => $actor->id, 'expected_version' => $expectedVersion], JSON_THROW_ON_ERROR));
            $prior = $this->handovers->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['actor_id'] !== $actor->id || ! hash_equals($prior['fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $prior['result']];
            }
            if ($contract['state'] !== 'Active') {
                return ['status' => 'contract-inactive'];
            }
            if (! $this->hasAcceptedLoaReference($contract)) {
                return ['status' => 'accepted-loa-unavailable'];
            }
            if (DB::table('contract_site_handover_signatures')->where('handover_revision_id', $handover['id'])->where('role_id', $roleId)->exists()) {
                return ['status' => 'signature-exists'];
            }

            return ['status' => 'committed', 'result' => $this->handovers->recordSignature([
                'command_type' => 'contracts.site-handover.sign',
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'actor_id' => $actor->id,
                'company_id' => $actor->company_id,
                'contract_id' => $contractId,
                'project_id' => $contract['project_id'],
                'handover_revision_id' => $handover['id'],
                'handover' => ['handover_id' => $handoverId, 'business_version' => (int) $handover['business_version']],
                'contract_record_version' => (int) $contract['record_version'],
                'programme_status' => $contract['programme_status'],
                'role_id' => $roleId,
            ])];
        });
    }

    /** @param array<string,mixed> $contract
     * @param  list<string>  $roles
     * @return list<string>
     */
    private function authorizedRoles(string $accountId, string $companyId, array $contract, string $permission, array $roles): array
    {
        $account = $this->authority->activeCustomerAccountForId($accountId);
        if ($account === null || $account->company_id !== $companyId) {
            return [];
        }

        $appointment = in_array('execution-resident-engineer', $roles, true) ? AppointmentRequirement::Execution : AppointmentRequirement::None;

        return array_values(array_intersect($roles, $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId,
            $permission,
            ScopedGrantScope::contract($contract['project_id'], $contract['id']),
            $appointment,
            now(),
            $roles,
            phase: 'Contracts',
            recordState: $contract['state'],
        ))));
    }

    /** @param array<string,mixed> $contract */
    private function accountHasRole(string $accountId, string $companyId, array $contract, string $role): bool
    {
        return $this->authorizedRoles($accountId, $companyId, $contract, 'contract.handover.sign', [$role]) !== [];
    }

    /** @param array<string,mixed> $contract */
    private function executionRole(string $accountId, array $contract): ?string
    {
        $account = $this->authority->activeCustomerAccountForId($accountId);
        if ($account === null) {
            return null;
        }
        $roles = $this->authorizedRoles($accountId, $account->company_id, $contract, 'contract.handover.create', ['execution-resident-engineer']);

        return $roles[0] ?? null;
    }

    /** @param array<string,mixed> $handover */
    private function roleForActor(string $accountId, array $handover): ?string
    {
        return match ($accountId) {
            $handover['designated_owner_project_manager_id'] => 'owner-project-manager',
            $handover['designated_contractor_site_manager_id'] => 'contractor-site-manager',
            $handover['created_by_customer_account_id'] => 'execution-resident-engineer',
            default => null,
        };
    }

    /** @param array<string,mixed> $contract */
    private function hasAcceptedLoaReference(array $contract): bool
    {
        return AcceptedLetterOfAwardReference::from($contract['accepted_loa_ref'] ?? null) !== null;
    }
}
