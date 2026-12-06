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

    public function activeForCompanyAfter(string $companyId, ?string $afterId, int $limit): Collection
    {
        return ScopedAccessGrant::query()
            ->where('status', 'active')
            ->where('company_id', $companyId)
            ->when($afterId !== null, fn (Builder $query): Builder => $query->where('id', '>', $afterId))
            ->orderBy('id')
            ->limit(max(1, min(101, $limit)))
            ->get();
    }

    public function candidateForActiveDelegatedTupleAfter(string $customerAccountId, ?string $afterId, Carbon $at, int $limit): Collection
    {
        return ScopedAccessGrant::query()
            ->where('status', 'active')
            ->when($afterId !== null, fn (Builder $query): Builder => $query->where('id', '>', $afterId))
            ->whereExists(function ($query) use ($customerAccountId, $at): void {
                $query->selectRaw('1')
                    ->from('owner_grant_delegations as delegation')
                    ->where('delegation.actor_customer_account_id', $customerAccountId)
                    ->whereColumn('delegation.target_company_id', 'scoped_access_grants.company_id')
                    ->whereColumn('delegation.target_role_id', 'scoped_access_grants.role_id')
                    ->whereColumn('delegation.scope_kind', 'scoped_access_grants.scope_kind')
                    ->whereRaw("COALESCE(delegation.scope_company_id, '') = COALESCE(scoped_access_grants.scope_company_id, '')")
                    ->whereRaw("COALESCE(delegation.scope_project_id, '') = COALESCE(scoped_access_grants.scope_project_id, '')")
                    ->whereRaw("COALESCE(delegation.scope_tender_id, '') = COALESCE(scoped_access_grants.scope_tender_id, '')")
                    ->whereRaw("COALESCE(delegation.scope_contract_id, '') = COALESCE(scoped_access_grants.scope_contract_id, '')")
                    ->where('delegation.status', 'active')
                    ->where('delegation.effective_from', '<=', $at)
                    ->where('delegation.effective_until', '>', $at);
            })
            ->distinct()
            ->orderBy('id')
            ->limit(max(1, min(101, $limit)))
            ->get();
    }

    /** @param list<string>|null $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForProjectAction(
        string $companyId,
        string $projectId,
        string $permissionId,
        ?array $roleIds,
        Carbon $at,
    ): array {
        if ($roleIds === []) {
            return [];
        }

        $query = ScopedAccessGrant::query()
            ->where('company_id', $companyId)
            ->where('scope_kind', 'project')
            ->where('scope_project_id', $projectId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at);
        if ($roleIds !== null) {
            $query->whereIn('role_id', $roleIds);
        }

        return $query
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

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForTenderActionAcrossCompanies(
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

    /** @return list<string> */
    public function activeCandidateCustomerAccountIdsForContractAcrossCompanies(
        string $projectId,
        string $contractId,
        string $permissionId,
        Carbon $at,
    ): array {
        return ScopedAccessGrant::query()
            ->where('scope_kind', 'contract')
            ->where('scope_project_id', $projectId)
            ->where('scope_contract_id', $contractId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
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
