<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

interface ScopedAccessGrantRepository
{
    public function findForUpdate(string $id): ?ScopedAccessGrant;

    public function hasTenderSetupAuthorityForBootstrapForUpdate(string $customerAccountId, string $companyId, string $roleId, string $permissionId): bool;

    /** @return Collection<int, ScopedAccessGrant> */
    public function activeForCustomerAccountAt(string $customerAccountId, Carbon $at): Collection;

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function activeCandidateCustomerAccountIdsForProjectAction(
        string $companyId,
        string $projectId,
        string $permissionId,
        array $roleIds,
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

    public function save(ScopedAccessGrant $grant): ScopedAccessGrant;
}
