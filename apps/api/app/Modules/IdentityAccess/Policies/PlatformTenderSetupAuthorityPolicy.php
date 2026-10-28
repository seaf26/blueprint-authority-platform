<?php

namespace App\Modules\IdentityAccess\Policies;

use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Carbon;

final readonly class PlatformTenderSetupAuthorityPolicy
{
    public function __construct(private ScopedAccessGrantRepository $grants) {}

    public function isActivePlatformCompany(Company $company): bool
    {
        return $company->status === 'active' && in_array('Platform', $company->company_types, true);
    }

    public function currentGrantForUpdate(CustomerAccount $account, Company $company, Carbon $at): ?ScopedAccessGrant
    {
        if ($account->status !== 'active' || $account->company_id !== $company->id || ! $this->isActivePlatformCompany($company)) {
            return null;
        }

        return $this->grants->findCurrentPlatformTenderSetupAuthorityForUpdate($account->id, $company->id, $at);
    }

    public function isManagedGrantForPlatformCompany(ScopedAccessGrant $grant, string $platformCompanyId): bool
    {
        return $grant->company_id === $platformCompanyId
            && $grant->role_id === 'platform-tender-operations'
            && $grant->permission_ids === ['tender.setup.manage']
            && $grant->context === []
            && $grant->restrictions === [
                'phases' => ['Tender'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ]
            && $grant->scope_kind === 'company'
            && $grant->scope_company_id === $platformCompanyId
            && $grant->scope_project_id === null
            && $grant->scope_tender_id === null
            && $grant->scope_contract_id === null
            && in_array($grant->issuance_kind, ['owner-authorized-bootstrap', 'platform-protected-admin'], true);
    }
}
