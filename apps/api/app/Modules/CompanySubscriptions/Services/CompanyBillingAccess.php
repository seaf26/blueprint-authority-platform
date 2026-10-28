<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class CompanyBillingAccess
{
    public const CAPABILITY = 'COMPANY_BILLING_ADMINISTRATOR';

    public function __construct(private CurrentCustomerAuthority $authority) {}

    public function accountFor(User $user): ?CustomerAccount
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->status !== 'active' || $account->company->status !== 'active') {
            return null;
        }
        $capabilities = $account->getAttribute('company_capabilities') ?? [];

        return is_array($capabilities) && in_array(self::CAPABILITY, $capabilities, true) ? $account : null;
    }
}
