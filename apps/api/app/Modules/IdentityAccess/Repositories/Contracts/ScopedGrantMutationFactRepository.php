<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\OwnerGrantDelegation;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Carbon;

interface ScopedGrantMutationFactRepository
{
    public function currentDelegationForUpdate(
        string $actorCustomerAccountId,
        string $targetCompanyId,
        string $targetRoleId,
        ScopedGrantScope $scope,
        Carbon $at,
    ): ?OwnerGrantDelegation;

    public function hasCurrentOwnerAdministratorForUpdate(string $customerAccountId, string $ownerCompanyId, Carbon $at): bool;

    /** The account is active, holds the company-administrator capability, and its own (non-Platform) company is active. */
    public function isCurrentCompanyAdministrator(string $customerAccountId, string $companyId): bool;

    public function hasAcceptedExternalStaffNomination(string $targetCustomerAccountId, string $targetCompanyId, string $projectId, Carbon $at): bool;

    public function hasVerifiedOrganisationRoleNomination(string $customerAccountId, string $companyId, string $roleId): bool;

    public function hasTenderParticipation(string $companyId, string $projectId, string $tenderId, string $ownerCompanyId): bool;

    /** A published tender of the project owner: any Contractor company may register interest (open tendering). */
    public function isTenderOpenForRegistration(string $projectId, string $tenderId, string $ownerCompanyId): bool;

    public function hasDraftOrActiveContractRelationship(string $companyId, string $projectId, string $contractId, string $ownerCompanyId): bool;
}
