<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;

/**
 * Who may administer onboarding. Both authorities are explicit capabilities on the
 * caller's own active customer account; neither implies project or record access.
 */
final readonly class OnboardingAdministration
{
    public const PLATFORM_ADMINISTRATOR = 'PLATFORM_ADMINISTRATOR';

    public const COMPANY_ADMINISTRATOR = 'COMPANY_ADMINISTRATOR';

    public const BILLING_ADMINISTRATOR = 'COMPANY_BILLING_ADMINISTRATOR';

    /** Capabilities a company administrator may hand to colleagues of their own company. */
    public const DELEGABLE_CAPABILITIES = [self::COMPANY_ADMINISTRATOR, self::BILLING_ADMINISTRATOR];

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** The caller's account when it belongs to an active Platform company and holds the platform capability. */
    public function platformAdministrator(User $user): ?CustomerAccount
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! in_array('Platform', $account->company->company_types, true)) {
            return null;
        }

        return $this->has($account, self::PLATFORM_ADMINISTRATOR) ? $account : null;
    }

    /** The caller's account when it holds the company-administrator capability in its own (non-Platform) company. */
    public function companyAdministrator(User $user): ?CustomerAccount
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || in_array('Platform', $account->company->company_types, true)) {
            return null;
        }

        return $this->has($account, self::COMPANY_ADMINISTRATOR) ? $account : null;
    }

    /** Spec 349: the person who decides company-wide settings that touch money and access, such as requiring two-step. */
    public function billingAdministrator(User $user): ?CustomerAccount
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || in_array('Platform', $account->company->company_types, true)) {
            return null;
        }

        return $this->has($account, self::BILLING_ADMINISTRATOR) ? $account : null;
    }

    private function has(CustomerAccount $account, string $capability): bool
    {
        $capabilities = $account->getAttribute('company_capabilities') ?? [];

        return is_array($capabilities) && in_array($capability, $capabilities, true);
    }
}
