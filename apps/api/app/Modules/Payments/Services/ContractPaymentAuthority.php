<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

/**
 * Who may act on a contract payment (spec 363, section 6): the same rights as on a certificate, so nobody has to be given a
 * role again. The advance is paid on a signed contract, before the site is handed over.
 */
final class ContractPaymentAuthority
{
    public static function mayApprove(ScopedAccessAuthorizer $access, object $account, SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $account->company_id === $contract->ownerCompanyId
            && self::holds($access, $account, $contract, 'ipc.owner-approve', ['owner-ceo', 'owner-finance'], 're-certified');
    }

    public static function mayRecordTransfer(ScopedAccessAuthorizer $access, object $account, SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $account->company_id === $contract->ownerCompanyId
            && self::holds($access, $account, $contract, 'payment.installment.verify', ['owner-finance'], 'OwnerApproved');
    }

    public static function mayConfirmReceipt(ScopedAccessAuthorizer $access, object $account, SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $account->company_id === $contract->awardedCompanyId
            && (self::holds($access, $account, $contract, 'payment.receipt.confirm', ['contractor-director'], 'Paid')
                || self::holds($access, $account, $contract, 'payment.receipt.confirm', ['contractor-director'], 'PartiallyPaid'));
    }

    /** @param list<string> $roles */
    private static function holds(ScopedAccessAuthorizer $access, object $account, SiteContractSnapshot $contract, string $permission, array $roles, string $recordState): bool
    {
        return $access->allows(new ScopedAccessRequest(
            (string) $account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), $roles,
            phase: 'Payment', recordState: $recordState,
        ));
    }
}
