<?php

namespace App\Modules\IdentityAccess\Policies;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use DomainException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final readonly class ScopedAccessPolicy implements ScopedAccessAuthorizer
{
    public function __construct(
        private CustomerAccountRepository $accounts,
        private ScopedAccessGrantRepository $grants,
        private ConsultantAppointmentAccess $appointments,
    ) {}

    public function allows(ScopedAccessRequest $request): bool
    {
        return $this->authorizedRoleIds($request) !== [];
    }

    /** @param list<string>|null $roleIds
     * @return list<string>
     */
    public function candidateCustomerAccountIdsForProjectAction(
        string $companyId,
        string $projectId,
        string $permissionId,
        ?array $roleIds,
        Carbon $at,
    ): array {
        return $this->grants->activeCandidateCustomerAccountIdsForProjectAction(
            $companyId,
            $projectId,
            $permissionId,
            $roleIds,
            $at,
        );
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function candidateCustomerAccountIdsForTenderAction(
        string $companyId,
        string $projectId,
        string $tenderId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array {
        return $this->grants->activeCandidateCustomerAccountIdsForTenderAction(
            $companyId,
            $projectId,
            $tenderId,
            $permissionId,
            $roleIds,
            $at,
        );
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function candidateCustomerAccountIdsForTenderActionAcrossCompanies(
        string $projectId,
        string $tenderId,
        string $permissionId,
        array $roleIds,
        Carbon $at,
    ): array {
        return $this->grants->activeCandidateCustomerAccountIdsForTenderActionAcrossCompanies(
            $projectId, $tenderId, $permissionId, $roleIds, $at,
        );
    }

    /** Candidate accounts only: callers must still check each one with allows().
     * @return list<string>
     */
    public function candidateCustomerAccountIdsForContractAcrossCompanies(
        string $projectId,
        string $contractId,
        string $permissionId,
        Carbon $at,
    ): array {
        return $this->grants->activeCandidateCustomerAccountIdsForContractAcrossCompanies($projectId, $contractId, $permissionId, $at);
    }

    /** @return list<string> Active role references whose grants satisfy this full scoped request. */
    public function authorizedRoleIds(ScopedAccessRequest $request): array
    {
        $account = $this->accounts->findWithCompany($request->customerAccountId);
        if ($account === null || $account->status !== 'active' || $account->company === null || $account->company->status !== 'active') {
            return [];
        }

        return $this->authorizedRoleIdsWithCurrentGrants(
            $request,
            $account->company_id,
            $this->grants->activeForCustomerAccountAt($account->id, $request->at),
        );
    }

    /**
     * Apply the same current policy to a caller's already-fetched grant snapshot.
     * The snapshot is useful for read projections that must fingerprint and recheck
     * exactly the grants used to build their response.
     *
     * @param  Collection<int,ScopedAccessGrant>  $grants
     */
    public function allowsWithCurrentGrants(ScopedAccessRequest $request, Collection $grants, CustomerAccount $account): bool
    {
        if ($account->id !== $request->customerAccountId || $account->status !== 'active'
            || $account->company === null || $account->company->status !== 'active') {
            return false;
        }

        return $this->authorizedRoleIdsWithCurrentGrants($request, $account->company_id, $grants) !== [];
    }

    /**
     * @param  Collection<int,ScopedAccessGrant>  $grants
     * @return list<string>
     */
    private function authorizedRoleIdsWithCurrentGrants(ScopedAccessRequest $request, string $companyId, Collection $grants): array
    {
        $roleIds = [];
        foreach ($grants as $grant) {
            if ($grant->company_id !== $companyId || ! $this->matches($grant, $request)) {
                continue;
            }

            $appointmentSatisfied = match ($request->appointmentRequirement) {
                AppointmentRequirement::None => true,
                AppointmentRequirement::Design => $request->scope->projectId !== null
                    && $this->appointments->hasEffectiveDesignAppointment($companyId, $request->scope->projectId, $grant->role_id, $request->at),
                AppointmentRequirement::Execution => $request->scope->projectId !== null && $request->scope->contractId !== null
                    && $this->appointments->hasEffectiveExecutionAppointment($companyId, $request->scope->projectId, $request->scope->contractId, $request->at),
            };

            if ($appointmentSatisfied) {
                $roleIds[] = $grant->role_id;
            }
        }

        $roleIds = array_values(array_unique($roleIds));
        sort($roleIds);

        return $roleIds;
    }

    private function matches(ScopedAccessGrant $grant, ScopedAccessRequest $request): bool
    {
        if ($grant->role_id === '' || ! $this->isListOfStrings($grant->permission_ids)) {
            return false;
        }

        if ($request->allowedRoleIds !== null && (! $this->isListOfStrings($request->allowedRoleIds)
            || ! in_array($grant->role_id, $request->allowedRoleIds, true))) {
            return false;
        }

        if (! in_array($request->permissionId, $grant->permission_ids, true)) {
            return false;
        }

        try {
            $scopeMatches = ScopedGrantScope::fromStored(
                $grant->scope_kind,
                $grant->scope_company_id,
                $grant->scope_project_id,
                $grant->scope_tender_id,
                $grant->scope_contract_id,
            )->matches($request->scope);
        } catch (DomainException) {
            return false;
        }
        if (! $scopeMatches) {
            return false;
        }

        return $this->matchesContextAndRestrictions($grant, $request);
    }

    private function matchesContextAndRestrictions(ScopedAccessGrant $grant, ScopedAccessRequest $request): bool
    {
        $context = $grant->context;
        $restrictions = $grant->restrictions;
        if (! is_array($context) || ! is_array($restrictions)) {
            return false;
        }

        if (! $this->validStoredContextAndRestrictions($context, $restrictions)) {
            return false;
        }

        $recordStates = $restrictions['recordStates'] ?? null;
        if (! is_array($recordStates) || $recordStates === []) {
            return false;
        }
        if ($request->recordState === null) {
            if ($recordStates !== ['ALL_RECORD_STATES']) {
                return false;
            }
        } elseif ($recordStates !== ['ALL_RECORD_STATES'] && ! in_array($request->recordState, $recordStates, true)) {
            return false;
        }

        if ($context !== []) {
            $designDisciplines = $context['designDisciplines'] ?? null;
            if (($context['phase'] ?? null) !== 'Design' || ! is_array($designDisciplines)
                || $request->phase !== 'Design' || ! $this->isListOfStrings($request->designDisciplines)
                || $request->designDisciplines === []
                || $request->discipline !== null
                || array_diff($request->designDisciplines, $designDisciplines) !== []) {
                return false;
            }

            return true;
        }

        if ($request->designDisciplines !== null) {
            // V2's ALL_DISCIPLINES is broad enough to cover a Design discipline selector.
            if (($restrictions['disciplines'] ?? null) !== ['ALL_DISCIPLINES'] || $request->phase !== 'Design' || $request->discipline !== null) {
                return false;
            }
        } elseif (! $this->restrictionMatches($restrictions['disciplines'] ?? null, $request->discipline, 'ALL_DISCIPLINES')
            && ! $this->siteEngineerGeneralWork($grant, $request)) {
            return false;
        } elseif ($this->needsNamedSiteDiscipline($grant, $request)
            && ! in_array($request->discipline, $restrictions['disciplines'] ?? [], true)) {
            return false;
        }

        return $this->restrictionMatches($restrictions['phases'] ?? null, $request->phase, 'ALL_PHASES');
    }

    /**
     * Owner decision 12 Dec 2026: a site engineer takes, or is sent, only inspection requests in a discipline their
     * company admin has named on the grant. "All disciplines" does not count; nothing comes until one is set.
     */
    private function needsNamedSiteDiscipline(ScopedAccessGrant $grant, ScopedAccessRequest $request): bool
    {
        return $grant->role_id === 'execution-site-engineer'
            && $request->permissionId === 'site.ir.claim'
            && $request->discipline !== null;
    }

    /**
     * A site engineer's named disciplines narrow only discipline work (such as inspection requests); work that names no
     * discipline (reading the contract, Site lists, daily reports) stays as the role's permissions allow.
     */
    private function siteEngineerGeneralWork(ScopedAccessGrant $grant, ScopedAccessRequest $request): bool
    {
        return $grant->role_id === 'execution-site-engineer' && $request->discipline === null;
    }

    /**
     * @param  array<string,mixed>  $context
     * @param  array<string,mixed>  $restrictions
     */
    private function validStoredContextAndRestrictions(array $context, array $restrictions): bool
    {
        if ($context === []) {
            return $this->hasExactKeys($restrictions, ['phases', 'disciplines', 'recordStates'])
                && $this->validRestriction($restrictions['phases'] ?? null, ['ALL_PHASES', 'Design', 'Tender', 'Contracts', 'Execution', 'Payments'], 'ALL_PHASES')
                && $this->validRestriction($restrictions['disciplines'] ?? null, ['ALL_DISCIPLINES', 'Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'], 'ALL_DISCIPLINES')
                && $this->validRecordStates($restrictions['recordStates'] ?? null);
        }

        $designDisciplines = $context['designDisciplines'] ?? null;

        return $this->hasExactKeys($context, ['phase', 'designDisciplines'])
            && ($context['phase'] ?? null) === 'Design'
            && $this->isListOfStrings($designDisciplines)
            && $designDisciplines !== []
            && array_diff($designDisciplines, ['architectural', 'structural', 'mep', 'low-current', 'civil']) === []
            && count(array_unique($designDisciplines)) === count($designDisciplines)
            && $this->hasExactKeys($restrictions, ['recordStates'])
            && $this->validRecordStates($restrictions['recordStates'] ?? null);
    }

    /**
     * @param  array<string,mixed>  $values
     * @param  list<string>  $expected
     */
    private function hasExactKeys(array $values, array $expected): bool
    {
        $keys = array_keys($values);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    private function isListOfStrings(mixed $values): bool
    {
        return is_array($values) && array_is_list($values)
            && array_reduce($values, static fn (bool $valid, mixed $value): bool => $valid && is_string($value), true);
    }

    /** @param list<string> $allowedValues */
    private function validRestriction(mixed $values, array $allowedValues, string $allValue): bool
    {
        if (! $this->isListOfStrings($values) || $values === [] || count(array_unique($values)) !== count($values)
            || array_diff($values, $allowedValues) !== []) {
            return false;
        }

        return ! in_array($allValue, $values, true) || $values === [$allValue];
    }

    private function validRecordStates(mixed $values): bool
    {
        if (! $this->isListOfStrings($values) || $values === [] || count(array_unique($values)) !== count($values)) {
            return false;
        }
        if (in_array('ALL_RECORD_STATES', $values, true)) {
            return $values === ['ALL_RECORD_STATES'];
        }

        foreach ($values as $value) {
            if (preg_match('/^(?!ALL_RECORD_STATES$)[A-Za-z0-9._-]+$/', $value) !== 1) {
                return false;
            }
        }

        return true;
    }

    private function restrictionMatches(mixed $values, ?string $selector, string $allValue): bool
    {
        if (! $this->isListOfStrings($values) || $values === []) {
            return false;
        }
        if ($selector === null) {
            return $values === [$allValue];
        }

        return $values === [$allValue] || in_array($selector, $values, true);
    }
}
