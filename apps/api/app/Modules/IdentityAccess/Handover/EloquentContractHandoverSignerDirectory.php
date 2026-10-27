<?php

namespace App\Modules\IdentityAccess\Handover;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

final readonly class EloquentContractHandoverSignerDirectory implements ContractHandoverSignerDirectory
{
    public function __construct(
        private CustomerAccountRepository $accounts,
        private ScopedAccessPolicy $access,
    ) {}

    public function eligibleOwnerProjectManagers(string $ownerCompanyId, string $projectId, string $contractId): array
    {
        return $this->eligible($ownerCompanyId, $projectId, $contractId, 'owner-project-manager');
    }

    public function eligibleContractorSiteManagers(string $contractorCompanyId, string $projectId, string $contractId): array
    {
        return $this->eligible($contractorCompanyId, $projectId, $contractId, 'contractor-site-manager');
    }

    /** @return list<array{account_id:string,label:string}> */
    private function eligible(string $companyId, string $projectId, string $contractId, string $roleId): array
    {
        $at = now();
        $candidateIds = ScopedAccessGrant::query()
            ->where('company_id', $companyId)
            ->where('role_id', $roleId)
            ->where('scope_kind', 'contract')
            ->where('scope_project_id', $projectId)
            ->where('scope_contract_id', $contractId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->whereJsonContains('permission_ids', 'contract.handover.sign')
            ->orderBy('customer_account_id')
            ->distinct()
            ->pluck('customer_account_id');

        $signers = [];
        foreach ($candidateIds as $accountId) {
            $account = $this->accounts->findWithCompany($accountId);
            if ($account === null || $account->company_id !== $companyId || $account->status !== 'active'
                || $account->company === null || $account->company->status !== 'active') {
                continue;
            }
            if (! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'contract.handover.sign',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                $at,
                [$roleId],
                phase: 'Contracts',
                recordState: 'Active',
            ))) {
                continue;
            }
            $signers[] = ['account_id' => $account->id, 'label' => $account->label];
        }

        return $signers;
    }
}
