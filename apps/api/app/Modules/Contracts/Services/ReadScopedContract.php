<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\ContractReadRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class ReadScopedContract
{
    public function __construct(
        private ContractReadRepository $contracts,
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    /** @return array{contract_id:string,business_version:int,record_version:int,state:string,programme_status:string,site_activation:string}|null */
    public function execute(User $user, string $contractId): ?array
    {
        $contract = $this->contracts->find($contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($contract === null || $actor === null) {
            return null;
        }

        $isContractParty = in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true);
        $appointmentRequirement = $isContractParty ? AppointmentRequirement::None : AppointmentRequirement::Execution;
        $allowed = $this->access->allows(new ScopedAccessRequest(
            $actor->id,
            'contract.read',
            ScopedGrantScope::contract($contract->project_id, $contract->id),
            $appointmentRequirement,
            now(),
            recordState: $contract->state,
            phase: 'Contracts',
        ));
        if (! $allowed) {
            return null;
        }

        return [
            'contract_id' => $contract->id,
            'business_version' => (int) $contract->business_version,
            'record_version' => (int) $contract->record_version,
            'state' => $contract->state,
            'programme_status' => $contract->programme_status,
            'site_activation' => $contract->site_activation,
        ];
    }
}
