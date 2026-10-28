<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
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
