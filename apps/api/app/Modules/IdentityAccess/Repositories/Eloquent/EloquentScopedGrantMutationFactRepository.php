<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\OwnerGrantDelegation;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedGrantMutationFactRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class EloquentScopedGrantMutationFactRepository implements ScopedGrantMutationFactRepository
{
    public function currentDelegationForUpdate(
        string $actorCustomerAccountId,
        string $targetCompanyId,
        string $targetRoleId,
        ScopedGrantScope $scope,
        Carbon $at,
    ): ?OwnerGrantDelegation {
        return $this->scope(OwnerGrantDelegation::query(), $scope)
            ->where('actor_customer_account_id', $actorCustomerAccountId)
            ->where('target_company_id', $targetCompanyId)
            ->where('target_role_id', $targetRoleId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->lockForUpdate()
            ->first();
    }

    public function hasCurrentOwnerAdministratorForUpdate(string $customerAccountId, string $ownerCompanyId, Carbon $at): bool
    {
        return DB::table('owner_administrator_appointments as appointment')
            ->join('customer_accounts as account', 'account.id', '=', 'appointment.customer_account_id')
            ->join('companies as company', 'company.id', '=', 'appointment.owner_company_id')
            ->where('appointment.customer_account_id', $customerAccountId)
            ->where('appointment.owner_company_id', $ownerCompanyId)
            ->where('appointment.status', 'active')
            ->where('appointment.effective_from', '<=', $at)
            ->where('appointment.effective_until', '>', $at)
            ->where('account.company_id', $ownerCompanyId)
            ->where('account.status', 'active')
            ->where('company.status', 'active')
            ->lockForUpdate()
            ->exists();
    }

    public function hasAcceptedExternalStaffNomination(string $targetCustomerAccountId, string $targetCompanyId, string $projectId, Carbon $at): bool
    {
        return DB::table('external_staff_nominations as nomination')
            ->join('customer_accounts as target', 'target.id', '=', 'nomination.target_customer_account_id')
            ->join('customer_accounts as nominator', 'nominator.id', '=', 'nomination.nominator_customer_account_id')
            ->join('customer_account_capabilities as capability', function (JoinClause $join): void {
                $join->on('capability.customer_account_id', '=', 'nomination.nominator_customer_account_id')
                    ->on('capability.company_id', '=', 'nomination.target_company_id');
            })
            ->where('nomination.target_customer_account_id', $targetCustomerAccountId)
            ->where('nomination.target_company_id', $targetCompanyId)
            ->where('nomination.project_id', $projectId)
            ->where('nomination.status', 'accepted')
            ->where('target.company_id', $targetCompanyId)
            ->where('target.status', 'active')
            ->where('nominator.company_id', $targetCompanyId)
            ->where('nominator.status', 'active')
            ->where('capability.capability', 'nominate-own-staff')
            ->where('capability.status', 'active')
            ->where('capability.effective_from', '<=', $at)
            ->where('capability.effective_until', '>', $at)
            ->exists();
    }

    public function hasVerifiedOrganisationRoleNomination(string $customerAccountId, string $companyId, string $roleId): bool
    {
        return DB::table('organisation_role_nominations as nomination')
            ->join('customer_accounts as account', 'account.id', '=', 'nomination.customer_account_id')
            ->where('nomination.customer_account_id', $customerAccountId)
            ->where('nomination.company_id', $companyId)
            ->where('nomination.role_id', $roleId)
            ->where('nomination.status', 'verified')
            ->where('account.company_id', $companyId)
            ->where('account.status', 'active')
            ->exists();
    }

    public function isCurrentCompanyAdministrator(string $customerAccountId, string $companyId): bool
    {
        $row = DB::table('customer_accounts as account')
            ->join('companies as company', 'company.id', '=', 'account.company_id')
            ->where('account.id', $customerAccountId)
            ->where('account.company_id', $companyId)
            ->where('account.status', 'active')
            ->where('company.status', 'active')
            ->first(['account.company_capabilities', 'company.company_types']);
        if ($row === null || str_contains((string) $row->company_types, '"Platform"')) {
            return false;
        }
        $capabilities = $row->company_capabilities === null ? [] : json_decode((string) $row->company_capabilities, true);

        return is_array($capabilities) && in_array('COMPANY_ADMINISTRATOR', $capabilities, true);
    }

    public function isTenderOpenForRegistration(string $projectId, string $tenderId, string $ownerCompanyId): bool
    {
        return DB::table('tender_packages')
            ->where('id', $tenderId)
            ->where('project_id', $projectId)
            ->where('owner_company_id', $ownerCompanyId)
            ->where('state', 'published')
            ->exists();
    }

    public function hasTenderParticipation(string $companyId, string $projectId, string $tenderId, string $ownerCompanyId): bool
    {
        return DB::table('tender_registrations as registration')
            ->join('tender_packages as tender', 'tender.id', '=', 'registration.tender_package_id')
            ->where('registration.company_id', $companyId)
            ->where('registration.project_id', $projectId)
            ->where('registration.state', 'registered')
            ->where('tender.id', $tenderId)
            ->where('tender.project_id', $projectId)
            ->where('tender.owner_company_id', $ownerCompanyId)
            ->exists();
    }

    public function hasDraftOrActiveContractRelationship(string $companyId, string $projectId, string $contractId, string $ownerCompanyId): bool
    {
        return DB::table('contracts')
            ->where('id', $contractId)
            ->where('project_id', $projectId)
            ->where('owner_company_id', $ownerCompanyId)
            ->where('awarded_company_id', $companyId)
            ->whereIn('state', ['Draft', 'Active'])
            ->exists();
    }

    /** @param Builder<OwnerGrantDelegation> $query
     * @return Builder<OwnerGrantDelegation>
     */
    private function scope(Builder $query, ScopedGrantScope $scope): Builder
    {
        return $query
            ->where('scope_kind', $scope->kind)
            ->when($scope->companyId === null, fn (Builder $builder): Builder => $builder->whereNull('scope_company_id'), fn (Builder $builder): Builder => $builder->where('scope_company_id', $scope->companyId))
            ->when($scope->projectId === null, fn (Builder $builder): Builder => $builder->whereNull('scope_project_id'), fn (Builder $builder): Builder => $builder->where('scope_project_id', $scope->projectId))
            ->when($scope->tenderId === null, fn (Builder $builder): Builder => $builder->whereNull('scope_tender_id'), fn (Builder $builder): Builder => $builder->where('scope_tender_id', $scope->tenderId))
            ->when($scope->contractId === null, fn (Builder $builder): Builder => $builder->whereNull('scope_contract_id'), fn (Builder $builder): Builder => $builder->where('scope_contract_id', $scope->contractId));
    }
}
