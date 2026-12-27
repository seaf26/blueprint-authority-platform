<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

/**
 * Who sees the money on a certificate (spec 363, section 10): the Owner's approvers, this contract's Resident Engineer and
 * Quantity Surveyor, and the awarded contractor's managers. Everyone else who can read the contract sees only the stage.
 */
final class CertificateMoneyAccess
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-finance'];

    private const CONSULTANT_ROLES = ['execution-resident-engineer', 'execution-quantity-surveyor'];

    private const CONTRACTOR_ROLES = ['contractor-director', 'contractor-site-manager'];

    public static function seesAmounts(ScopedAccessAuthorizer $access, string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        if ($companyId === $contract->ownerCompanyId) {
            return self::readsContract($access, $accountId, $contract, AppointmentRequirement::None, self::OWNER_ROLES)
                || self::holds($access, $accountId, $contract, 'ipc.owner-approve', self::OWNER_ROLES, 're-certified')
                || self::holds($access, $accountId, $contract, 'payment.installment.verify', ['owner-finance'], 'OwnerApproved');
        }
        if ($companyId === $contract->awardedCompanyId) {
            return self::readsContract($access, $accountId, $contract, AppointmentRequirement::None, self::CONTRACTOR_ROLES);
        }

        return self::readsContract($access, $accountId, $contract, AppointmentRequirement::Execution, self::CONSULTANT_ROLES);
    }

    public static function seesStage(ScopedAccessAuthorizer $access, string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        $isParty = in_array($companyId, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);

        return self::readsContract($access, $accountId, $contract, $isParty ? AppointmentRequirement::None : AppointmentRequirement::Execution, null)
            || self::seesAmounts($access, $accountId, $companyId, $contract);
    }

    /** @param list<string>|null $roles */
    private static function readsContract(ScopedAccessAuthorizer $access, string $accountId, SiteContractSnapshot $contract, AppointmentRequirement $appointment, ?array $roles): bool
    {
        return $access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles,
            phase: 'Contracts', recordState: $contract->state,
        ));
    }

    /** @param list<string> $roles */
    private static function holds(ScopedAccessAuthorizer $access, string $accountId, SiteContractSnapshot $contract, string $permission, array $roles, string $recordState): bool
    {
        return $access->allows(new ScopedAccessRequest(
            $accountId, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), $roles,
            phase: 'Payment', recordState: $recordState,
        ));
    }
}
