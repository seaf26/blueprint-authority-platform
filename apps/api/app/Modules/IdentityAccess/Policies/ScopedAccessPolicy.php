<?php

namespace App\Modules\IdentityAccess\Policies;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

final readonly class ScopedAccessPolicy
{
    public function __construct(
        private CustomerAccountRepository $accounts,
        private ScopedAccessGrantRepository $grants,
        private ConsultantAppointmentAccess $appointments,
    ) {}

    public function allows(ScopedAccessRequest $request): bool
    {
        $account = $this->accounts->findWithCompany($request->customerAccountId);
        if ($account === null || $account->status !== 'active' || $account->company === null || $account->company->status !== 'active') {
            return false;
        }

        foreach ($this->grants->activeForCustomerAccountAt($account->id, $request->at) as $grant) {
            if (! $this->matches($grant, $request)) {
                continue;
            }

            $appointmentSatisfied = match ($request->appointmentRequirement) {
                AppointmentRequirement::None => true,
                AppointmentRequirement::Design => $request->scope->projectId !== null
                    && $this->appointments->hasEffectiveDesignAppointment($account->company_id, $request->scope->projectId, $grant->role_id, $request->at),
                AppointmentRequirement::Execution => $request->scope->projectId !== null && $request->scope->contractId !== null
                    && $this->appointments->hasEffectiveExecutionAppointment($account->company_id, $request->scope->projectId, $request->scope->contractId, $request->at),
            };

            if ($appointmentSatisfied) {
                return true;
            }
        }

        return false;
    }

    private function matches(ScopedAccessGrant $grant, ScopedAccessRequest $request): bool
    {
        if (! in_array($request->permissionId, $grant->permission_ids, true)) {
            return false;
        }

        return ScopedGrantScope::fromStored(
            $grant->scope_kind,
            $grant->scope_company_id,
            $grant->scope_project_id,
            $grant->scope_tender_id,
            $grant->scope_contract_id,
        )->matches($request->scope);
    }
}
