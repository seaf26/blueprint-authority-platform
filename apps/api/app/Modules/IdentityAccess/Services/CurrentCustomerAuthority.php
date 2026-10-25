<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

final readonly class CurrentCustomerAuthority
{
    public function __construct(
        private CustomerAccountLoginIdentityRepository $loginIdentities,
        private CustomerAccountRepository $customerAccounts,
        private ScopedAccessPolicy $scopedAccess,
    ) {}

    public function customerAccountFor(User $user): ?CustomerAccount
    {
        $customerAccountId = $this->loginIdentities->findCustomerAccountIdForUser((int) $user->getAuthIdentifier());
        if ($customerAccountId === null) {
            return null;
        }

        $customerAccount = $this->customerAccounts->findWithCompany($customerAccountId);

        if ($customerAccount === null || $customerAccount->status !== 'active' || $customerAccount->company?->status !== 'active') {
            return null;
        }

        return $customerAccount;
    }

    public function canReadProject(User $user, string $projectId): bool
    {
        $customerAccount = $this->customerAccountFor($user);

        return $customerAccount !== null && $this->scopedAccess->allows(new ScopedAccessRequest(
            $customerAccount->id,
            'project.read',
            ScopedGrantScope::project($projectId),
            AppointmentRequirement::None,
            now(),
        ));
    }
}
