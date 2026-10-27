<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Handover\ContractHandoverSignerDirectory;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class ListEligibleContractSiteHandoverSigners
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ContractSiteHandoverRepository $handovers,
        private ContractHandoverSignerDirectory $signers,
    ) {}

    /** @return array{status:string,signers?:array<string,list<array{account_id:string,label:string}>>} */
    public function execute(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->handovers->contract($contractId);
        if ($actor === null || $contract === null || $contract['state'] !== 'Active') {
            return ['status' => 'inaccessible'];
        }
        if ($this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'contract.handover.create',
            ScopedGrantScope::contract($contract['project_id'], $contract['id']),
            AppointmentRequirement::Execution,
            now(),
            ['execution-resident-engineer'],
            phase: 'Contracts',
            recordState: 'Active',
        )) === []) {
            return ['status' => 'denied'];
        }

        return [
            'status' => 'ready',
            'signers' => [
                'owner_project_managers' => $this->signers->eligibleOwnerProjectManagers(
                    $contract['owner_company_id'], $contract['project_id'], $contract['id'],
                ),
                'contractor_site_managers' => $this->signers->eligibleContractorSiteManagers(
                    $contract['awarded_company_id'], $contract['project_id'], $contract['id'],
                ),
            ],
        ];
    }
}
