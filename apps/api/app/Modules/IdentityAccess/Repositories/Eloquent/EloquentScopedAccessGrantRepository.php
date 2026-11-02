<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final class EloquentScopedAccessGrantRepository implements ScopedAccessGrantRepository
{
    public function findForUpdate(string $id): ?ScopedAccessGrant
    {
        return ScopedAccessGrant::query()->lockForUpdate()->find($id);
    }

    public function hasTenderSetupAuthorityForBootstrapForUpdate(string $customerAccountId, string $companyId, string $roleId, string $permissionId): bool
    {
        return ScopedAccessGrant::query()
            ->where('customer_account_id', $customerAccountId)
            ->where('company_id', $companyId)
            ->where('role_id', $roleId)
            ->where('scope_kind', 'company')
            ->where('scope_company_id', $companyId)
            ->whereJsonContains('permission_ids', $permissionId)
            ->lockForUpdate()
            ->exists();
    }

    public function findCurrentPlatformTenderSetupAuthorityForUpdate(string $customerAccountId, string $platformCompanyId, Carbon $at): ?ScopedAccessGrant
    {
        return $this->currentPlatformTenderSetupGrantCandidates($customerAccountId, $platformCompanyId, $at)
            ->whereIn('issuance_kind', ['owner-authorized-bootstrap', 'platform-protected-admin'])
            ->lockForUpdate()
            ->get()
            ->first(fn (ScopedAccessGrant $grant): bool => $this->isExactPlatformTenderSetupGrant($grant));
    }

    public function hasCurrentPlatformTenderSetupGrantForUpdate(string $customerAccountId, string $platformCompanyId, Carbon $at): bool
    {
        return $this->currentPlatformTenderSetupGrantCandidates($customerAccountId, $platformCompanyId, $at)
            ->lockForUpdate()
            ->get()
            ->contains(fn (ScopedAccessGrant $grant): bool => $this->isExactPlatformTenderSetupGrant($grant));
    }

    /** @return Builder<ScopedAccessGrant> */
    private function currentPlatformTenderSetupGrantCandidates(string $customerAccountId, string $platformCompanyId, Carbon $at): Builder
    {
        return ScopedAccessGrant::query()
            ->where('customer_account_id', $customerAccountId)
            ->where('company_id', $platformCompanyId)
            ->where('role_id', 'platform-tender-operations')
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->where('scope_kind', 'company')
            ->where('scope_company_id', $platformCompanyId)
            ->whereNull('scope_project_id')
            ->whereNull('scope_tender_id')
            ->whereNull('scope_contract_id');
    }

    private function isExactPlatformTenderSetupGrant(ScopedAccessGrant $grant): bool
    {
        return $grant->permission_ids === ['tender.setup.manage']
            && $grant->context === []
            && $grant->restrictions === [
                'phases' => ['Tender'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ];
    }

    /** @return Collection<int, ScopedAccessGrant> */
    public function activeForCustomerAccountAt(string $customerAccountId, Carbon $at): Collection
    {
        return ScopedAccessGrant::query()
            ->where('customer_account_id', $customerAccountId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->get();
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForProjectAction(
        string $companyId,
        string $projectId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array {
        if ($roleIds === []) {
            return [];
        }

        return ScopedAccessGrant::query()
            ->where('company_id', $companyId)
            ->where('scope_kind', 'project')
            ->where('scope_project_id', $projectId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->whereIn('role_id', $roleIds)
            ->whereJsonContains('permission_ids', $permissionId)
            ->distinct()
            ->orderBy('customer_account_id')
            ->pluck('customer_account_id')
            ->all();
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForContractAction(
        string $companyId,
        string $projectId,
        string $contractId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array {
        if ($roleIds === []) {
            return [];
        }

        return ScopedAccessGrant::query()
            ->where('company_id', $companyId)
            ->where('scope_kind', 'contract')
            ->where('scope_project_id', $projectId)
            ->where('scope_contract_id', $contractId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->whereIn('role_id', $roleIds)
            ->whereJsonContains('permission_ids', $permissionId)
            ->distinct()
            ->orderBy('customer_account_id')
            ->pluck('customer_account_id')
            ->all();
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForTenderAction(
        string $companyId,
        string $projectId,
        string $tenderId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array {
        if ($roleIds === []) {
            return [];
        }

        return ScopedAccessGrant::query()
            ->where('company_id', $companyId)
            ->where('scope_kind', 'tender')
            ->where('scope_project_id', $projectId)
            ->where('scope_tender_id', $tenderId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->whereIn('role_id', $roleIds)
            ->whereJsonContains('permission_ids', $permissionId)
            ->distinct()
            ->orderBy('customer_account_id')
            ->pluck('customer_account_id')
            ->all();
    }

    public function save(ScopedAccessGrant $grant): ScopedAccessGrant
    {
        $grant->save();

        return $grant;
    }
}
