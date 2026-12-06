<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

interface ScopedAccessGrantRepository
{
    public function findForUpdate(string $id): ?ScopedAccessGrant;

    public function hasTenderSetupAuthorityForBootstrapForUpdate(string $customerAccountId, string $companyId, string $roleId, string $permissionId): bool;

    public function findCurrentPlatformTenderSetupAuthorityForUpdate(string $customerAccountId, string $platformCompanyId, Carbon $at): ?ScopedAccessGrant;

    public function hasCurrentPlatformTenderSetupGrantForUpdate(string $customerAccountId, string $platformCompanyId, Carbon $at): bool;

    /** @return Collection<int, ScopedAccessGrant> */
    public function activeForCustomerAccountAt(string $customerAccountId, Carbon $at): Collection;

    /** @return Collection<int, ScopedAccessGrant> Active grants held by accounts of one company, in id order. */
    public function activeForCompanyAfter(string $companyId, ?string $afterId, int $limit): Collection;

    /** @return Collection<int, ScopedAccessGrant> */
    public function candidateForActiveDelegatedTupleAfter(string $customerAccountId, ?string $afterId, Carbon $at, int $limit): Collection;

    /** @param list<string>|null $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForProjectAction(
        string $companyId,
        string $projectId,
        string $permissionId,
        ?array $roleIds,
        Carbon $at,
    ): array;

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
    ): array;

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
    ): array;

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForTenderActionAcrossCompanies(
        string $projectId,
        string $tenderId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array;

    /** Accounts of any company holding an active contract-scoped grant with this permission.
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForContractAcrossCompanies(
        string $projectId,
        string $contractId,
        string $permissionId,
        Carbon $at,
    ): array;

    public function save(ScopedAccessGrant $grant): ScopedAccessGrant;
}
