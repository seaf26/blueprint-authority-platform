<?php

namespace App\Modules\IdentityAccess\Authorisation;

use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Models\OwnerGrantDelegation;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedGrantMutationFactRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Carbon\CarbonInterface;
use DomainException;
use Illuminate\Support\Carbon;

/**
 * Resolves only source-owned, current facts. A scoped grant, broad privilege,
 * or caller-provided actor identifier is never an authority source here.
 */
final readonly class EloquentScopedGrantMutationAuthorizer implements ScopedGrantMutationAuthorizer
{
    public function __construct(
        private CustomerAccountRepository $accounts,
        private ProjectReadReferenceReader $projects,
        private ConsultantAppointmentAccess $appointments,
        private ScopedGrantMutationFactRepository $facts,
        private ScopedGrantRoleCatalogue $roles,
    ) {}

    public function authorizeIssue(IssueScopedAccessGrant $command): ?ScopedGrantMutationAuthorization
    {
        if (trim($command->reason) === '' || $command->actorCustomerAccountId === $command->customerAccountId) {
            return null;
        }

        $target = $this->accounts->findWithCompany($command->customerAccountId);
        if ($target === null || $target->status !== 'active' || $target->company === null || $target->company->status !== 'active'
            || ! $this->roles->supports($command->roleId, $command->scope->kind, $target->company->company_types)
            || $this->roles->isProtected($command->roleId)) {
            return null;
        }

        $authorization = $this->authorizeCurrentTuple(
            $command->actorCustomerAccountId,
            $target->company_id,
            $command->roleId,
            $command->scope,
            now(),
        );
        if ($authorization === null || ! $this->within($command->effectiveFrom, $command->effectiveUntil, $authorization)) {
            return null;
        }

        if ($this->roles->isOwnerRole($command->roleId)) {
            return ! $this->roles->requiresOrganisationNomination($command->roleId, $command->scope->kind)
                || $this->facts->hasVerifiedOrganisationRoleNomination($target->id, $target->company_id, $command->roleId)
                ? $authorization
                : null;
        }

        if ($command->scope->projectId === null || ! $this->facts->hasAcceptedExternalStaffNomination(
            $target->id,
            $target->company_id,
            $command->scope->projectId,
            now(),
        )) {
            return null;
        }

        if ($this->roles->requiresDesignAppointment($command->roleId)) {
            return $this->appointments->hasEffectiveDesignAppointment(
                $target->company_id,
                $command->scope->projectId,
                $command->roleId,
                now(),
            ) ? $authorization : null;
        }

        if ($this->roles->requiresExecutionAppointment($command->roleId)) {
            return $command->scope->contractId !== null && $this->appointments->hasEffectiveExecutionAppointment(
                $target->company_id,
                $command->scope->projectId,
                $command->scope->contractId,
                now(),
            ) ? $authorization : null;
        }

        if ($this->roles->isContractorRole($command->roleId)) {
            return match ($command->scope->kind) {
                'tender' => $command->scope->tenderId !== null && $this->facts->hasTenderParticipation(
                    $target->company_id,
                    $command->scope->projectId,
                    $command->scope->tenderId,
                    $authorization->ownerCompanyId,
                ) ? $authorization : null,
                'contract' => $command->scope->contractId !== null && $this->facts->hasDraftOrActiveContractRelationship(
                    $target->company_id,
                    $command->scope->projectId,
                    $command->scope->contractId,
                    $authorization->ownerCompanyId,
                ) ? $authorization : null,
                default => null,
            };
        }

        return null;
    }

    public function authorizeManageExistingGrant(string $actorCustomerAccountId, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return $this->authorizeExistingGrant($actorCustomerAccountId, $grant);
    }

    public function authorizeNarrow(NarrowScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        if (trim($command->reason) === '') {
            return null;
        }

        $authorization = $this->authorizeExistingGrant($command->actorCustomerAccountId, $grant);

        return $authorization !== null && $this->within($command->effectiveFrom, $command->effectiveUntil, $authorization)
            ? $authorization
            : null;
    }

    public function authorizeRevoke(RevokeScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        if (trim($command->reason) === '') {
            return null;
        }

        return $this->authorizeExistingGrant($command->actorCustomerAccountId, $grant);
    }

    private function authorizeExistingGrant(string $actorCustomerAccountId, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        if ($this->roles->isProtected($grant->role_id)) {
            return null;
        }

        try {
            $scope = ScopedGrantScope::fromStored(
                $grant->scope_kind,
                $grant->scope_company_id,
                $grant->scope_project_id,
                $grant->scope_tender_id,
                $grant->scope_contract_id,
            );
        } catch (DomainException) {
            return null;
        }

        return $this->authorizeCurrentTuple($actorCustomerAccountId, $grant->company_id, $grant->role_id, $scope, now());
    }

    private function authorizeCurrentTuple(
        string $actorCustomerAccountId,
        string $targetCompanyId,
        string $targetRoleId,
        ScopedGrantScope $scope,
        Carbon $at,
    ): ?ScopedGrantMutationAuthorization {
        $delegation = $this->facts->currentDelegationForUpdate(
            $actorCustomerAccountId,
            $targetCompanyId,
            $targetRoleId,
            $scope,
            $at,
        );
        if ($delegation === null || ! $this->facts->hasCurrentOwnerAdministratorForUpdate(
            $actorCustomerAccountId,
            $delegation->owner_company_id,
            $at,
        ) || ! $this->scopeBelongsToOwner($scope, $targetCompanyId, $delegation)) {
            return null;
        }

        $permissionIds = [];
        $delegatedPermissions = $delegation->permission_ids;
        if (is_array($delegatedPermissions) && array_is_list($delegatedPermissions)) { // @phpstan-ignore function.alreadyNarrowedType
            $validAllowlist = true;
            foreach ($delegatedPermissions as $permissionId) {
                if (! is_string($permissionId) || trim($permissionId) === '') { // @phpstan-ignore function.alreadyNarrowedType
                    $validAllowlist = false;
                    break;
                }
            }
            if ($validAllowlist && count(array_unique($delegatedPermissions)) === count($delegatedPermissions)) {
                $permissionIds = $delegatedPermissions;
            }
        }

        return new ScopedGrantMutationAuthorization(
            $delegation->id,
            $delegation->record_version,
            $delegation->owner_company_id,
            'owner-administrator',
            $delegation->effective_from,
            $delegation->effective_until,
            $permissionIds,
        );
    }

    private function scopeBelongsToOwner(ScopedGrantScope $scope, string $targetCompanyId, OwnerGrantDelegation $delegation): bool
    {
        if ($scope->kind === 'company') {
            return $targetCompanyId === $delegation->owner_company_id;
        }

        $project = $scope->projectId === null ? null : $this->projects->find($scope->projectId);

        return $project !== null && $project->ownerCompanyId === $delegation->owner_company_id;
    }

    private function within(CarbonInterface $from, CarbonInterface $until, ScopedGrantMutationAuthorization $authorization): bool
    {
        return $from->greaterThanOrEqualTo($authorization->effectiveFrom)
            && $until->lessThanOrEqualTo($authorization->effectiveUntil);
    }
}
