<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\Foundation\Services\AppendSharedAuditEvent;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorization;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantRoleCatalogue;
use App\Modules\IdentityAccess\DTOs\ChangeScopedAccessGrantDisciplines;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Exceptions\ScopedGrantCommandConflict;
use App\Modules\IdentityAccess\Models\IdentityAccessAudit;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Models\ScopedAccessGrantHistory;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\IdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use DomainException;
use Illuminate\Database\DatabaseManager;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

final readonly class ScopedAccessGrantService
{
    private const TEAM_GRANT_YEARS = 5;

    public function __construct(
        private DatabaseManager $database,
        private CustomerAccountRepository $accounts,
        private CustomerAccountLoginIdentityRepository $loginIdentities,
        private ScopedAccessGrantRepository $grants,
        private IdentityAccessAuditRepository $audits,
        private ScopedGrantMutationAuthorizer $authorizer,
        private PermittedProjectListProjectionCache $projectProjections,
        private CompanyWideRoleSync $companyWideRoles,
        private AppendSharedAuditEvent $sharedAuditEvents,
        private ScopedGrantRoleCatalogue $roles,
        private CompanyTeamRoles $teamRoles,
    ) {}

    public function issue(IssueScopedAccessGrant $command): ScopedAccessGrant
    {
        $grant = $this->database->transaction(function () use ($command): ScopedAccessGrant {
            if ($command->authenticatedUserId !== null
                && $this->loginIdentities->findCustomerAccountIdForUserForUpdate($command->authenticatedUserId) !== $command->actorCustomerAccountId) {
                throw new DomainException('The authenticated customer account changed before grant issuance.');
            }

            $account = $this->accounts->find($command->customerAccountId);
            if ($account === null || $account->status !== 'active') {
                throw new DomainException('An active customer account is required for a grant.');
            }

            if (trim($command->reason) === '' || ! $this->validPermissionIds($command->permissionIds)
                || $command->effectiveUntil->lessThanOrEqualTo($command->effectiveFrom)) {
                throw new DomainException('A grant needs a reason, unique permissions, and a valid effective interval.');
            }

            $this->validateContextAndRestrictions($command->context, $command->restrictions);

            if ($command->scope->kind === 'company' && $command->scope->companyId !== $account->company_id) {
                throw new DomainException('A company-scoped grant must target the customer account company.');
            }

            $authorization = $this->authorizer->authorizeIssue($command);
            if ($authorization === null || array_diff($command->permissionIds, $authorization->permissionIds) !== []) {
                throw new DomainException('Current authority does not permit issuing this scoped grant.');
            }
            if ($this->grants->findForUpdate($command->id) !== null) {
                throw new ScopedGrantCommandConflict('The grant command identifier has already been used.');
            }

            try {
                $grant = $this->grants->save(new ScopedAccessGrant([
                    'id' => $command->id,
                    'customer_account_id' => $account->id,
                    'company_id' => $account->company_id,
                    'role_id' => $command->roleId,
                    'permission_ids' => $command->permissionIds,
                    'context' => $command->context,
                    'restrictions' => $command->restrictions,
                    'scope_kind' => $command->scope->kind,
                    'scope_company_id' => $command->scope->companyId,
                    'scope_project_id' => $command->scope->projectId,
                    'scope_tender_id' => $command->scope->tenderId,
                    'scope_contract_id' => $command->scope->contractId,
                    'effective_from' => $command->effectiveFrom,
                    'effective_until' => $command->effectiveUntil,
                    'grantor_customer_account_id' => $command->actorCustomerAccountId,
                    'grant_version' => 1,
                    'record_version' => 1,
                    'status' => 'active',
                ]));
            } catch (QueryException $exception) {
                if (in_array((string) $exception->getCode(), ['23000', '23505'], true)) {
                    throw new ScopedGrantCommandConflict('The grant command identifier has already been used.', 0, $exception);
                }

                throw $exception;
            }

            $this->recordChange('issued', $grant, $command->actorCustomerAccountId, $command->actorIpAddress, $command->reason, null, $authorization);

            return $grant;
        });

        $this->projectProjections->invalidateCustomerAccount($grant->customer_account_id);
        if ($grant->scope_kind === 'company') {
            $this->companyWideRoles->syncCompany((string) $grant->company_id);
        }

        return $grant;
    }

    /**
     * Owner decision 2026-12-02: whoever creates a project can work on it straight away.
     * The creator receives the role that authorised the creation, on the new project only,
     * with that role's ready-made project permissions, for as long as that company-level
     * role lasts. Must run inside the transaction that creates the project.
     */
    public function issueProjectCreatorGrant(string $creatorCustomerAccountId, string $roleId, string $projectId, string $actorIpAddress): ?ScopedAccessGrant
    {
        $permissionIds = $this->roles->defaultPermissions($roleId, 'project');
        $account = $this->accounts->find($creatorCustomerAccountId);
        if ($permissionIds === [] || $account === null || $account->status !== 'active') {
            return null;
        }

        $now = now();
        $source = $this->grants->activeForCustomerAccountAt($account->id, $now)
            ->filter(fn (ScopedAccessGrant $grant): bool => $grant->scope_kind === 'company'
                && $grant->scope_company_id === $account->company_id
                && $grant->role_id === $roleId
                && in_array('project.create', $grant->permission_ids, true))
            ->sortByDesc(fn (ScopedAccessGrant $grant): int => $grant->effective_until->getTimestamp())
            ->first();
        if ($source === null) {
            return null;
        }

        $grant = $this->grants->save(new ScopedAccessGrant([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'role_id' => $roleId,
            'permission_ids' => $permissionIds,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now,
            'effective_until' => $source->effective_until,
            'grantor_customer_account_id' => $account->id,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]));

        $this->recordChange('issued', $grant, $account->id, $actorIpAddress, 'Project creator access.', null, new ScopedGrantMutationAuthorization(
            'project-creator:'.$projectId,
            1,
            $account->company_id,
            $roleId,
            $now,
            $source->effective_until,
            $permissionIds,
        ));
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($account->id));

        return $grant;
    }

    /**
     * Owner decision 2026-12-18: whoever publishes a tender can work on it straight away. The publisher receives the
     * role that authorised the publication, on the new tender only, with that role's ready-made tender permissions,
     * for as long as the project or company role lasts. Must run inside the transaction that publishes the tender.
     */
    public function issueTenderPublisherGrant(string $publisherCustomerAccountId, string $roleId, string $projectId, string $tenderId, string $actorIpAddress): ?ScopedAccessGrant
    {
        $permissionIds = $this->roles->defaultPermissions($roleId, 'tender');
        $account = $this->accounts->find($publisherCustomerAccountId);
        if ($account !== null) {
            // The company's whole-company roles (a standing tender committee, the CEO) cover the new tender at once.
            $publisherCompanyId = (string) $account->company_id;
            $this->database->afterCommit(fn () => $this->companyWideRoles->syncCompany($publisherCompanyId));
        }
        if ($permissionIds === [] || $account === null || $account->status !== 'active') {
            return null;
        }

        $now = now();
        $active = $this->grants->activeForCustomerAccountAt($account->id, $now);
        if ($active->contains(fn (ScopedAccessGrant $grant): bool => $grant->scope_kind === 'tender'
            && $grant->scope_tender_id === $tenderId && $grant->role_id === $roleId)) {
            return null;
        }
        $source = $active
            ->filter(fn (ScopedAccessGrant $grant): bool => $grant->role_id === $roleId
                && in_array('tender.publish', $grant->permission_ids, true)
                && (($grant->scope_kind === 'project' && $grant->scope_project_id === $projectId)
                    || ($grant->scope_kind === 'company' && $grant->scope_company_id === $account->company_id)))
            ->sortByDesc(fn (ScopedAccessGrant $grant): int => $grant->effective_until->getTimestamp())
            ->first();
        if ($source === null) {
            return null;
        }

        $grant = $this->grants->save(new ScopedAccessGrant([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'role_id' => $roleId,
            'permission_ids' => $permissionIds,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => $tenderId,
            'scope_contract_id' => null,
            'effective_from' => $now,
            'effective_until' => $source->effective_until,
            'grantor_customer_account_id' => $account->id,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]));

        $this->recordChange('issued', $grant, $account->id, $actorIpAddress, 'Tender publisher access.', null, new ScopedGrantMutationAuthorization(
            'tender-publisher:'.$tenderId,
            1,
            $account->company_id,
            $roleId,
            $now,
            $source->effective_until,
            $permissionIds,
        ));
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($account->id));

        return $grant;
    }

    /**
     * Owner decision 2026-12-18: a contractor company's director (anyone holding the contractor-director role) or its
     * company administrator may register for any tender their company can see, with no tender role given first.
     * Returns how long the contracts-manager role they get on registering lasts, or null when they may not.
     */
    public function tenderSelfRegistrationUntil(string $customerAccountId): ?Carbon
    {
        $account = $this->accounts->find($customerAccountId);
        if ($account === null || $account->status !== 'active'
            || ! in_array('Contractor', (array) ($account->company?->company_types ?? []), true)) {
            return null;
        }
        $now = now();
        $until = in_array('COMPANY_ADMINISTRATOR', (array) ($account->company_capabilities ?? []), true)
            ? $now->copy()->addYear()
            : null;
        foreach ($this->grants->activeForCustomerAccountAt($account->id, $now) as $grant) {
            if ($grant->role_id === 'contractor-director' && $grant->company_id === $account->company_id
                && ($until === null || $grant->effective_until->greaterThan($until))) {
                $until = Carbon::parse($grant->effective_until);
            }
        }
        // Spec 369 part 2: whoever the company named for its tenders in "Your team" registers the same way.
        if ($until === null && in_array('contractor-contracts-manager', $this->teamRoles->rolesOf((string) $account->company_id, (string) $account->id), true)) {
            $until = $now->copy()->addYear();
        }

        return $until;
    }

    /**
     * Gives a director or company administrator (see tenderSelfRegistrationUntil) the contracts-manager role on one
     * tender as they register for it, so they can also send the prequalification answers. Must run inside the
     * transaction that records the registration. Returns null when they may not register this way.
     */
    public function issueTenderRegistrationGrant(string $customerAccountId, string $projectId, string $tenderId, string $actorIpAddress): ?ScopedAccessGrant
    {
        $roleId = 'contractor-contracts-manager';
        $until = $this->tenderSelfRegistrationUntil($customerAccountId);
        $permissionIds = $this->roles->defaultPermissions($roleId, 'tender');
        $account = $this->accounts->find($customerAccountId);
        if ($account !== null) {
            // The company's whole-company roles now cover this tender too (owner decision 19 Dec 2026).
            $companyId = (string) $account->company_id;
            $this->database->afterCommit(fn () => $this->companyWideRoles->syncCompany($companyId));
        }
        if ($until === null || $permissionIds === [] || $account === null) {
            return null;
        }
        $now = now();
        if ($this->grants->activeForCustomerAccountAt($account->id, $now)->contains(fn (ScopedAccessGrant $grant): bool => $grant->scope_kind === 'tender'
            && $grant->scope_tender_id === $tenderId && $grant->role_id === $roleId)) {
            return null;
        }

        $grant = $this->grants->save(new ScopedAccessGrant([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'role_id' => $roleId,
            'permission_ids' => $permissionIds,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => $tenderId,
            'scope_contract_id' => null,
            'effective_from' => $now,
            'effective_until' => $until,
            'grantor_customer_account_id' => $account->id,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]));
        $this->recordChange('issued', $grant, $account->id, $actorIpAddress, 'Registered for the tender as director or company administrator.', null, new ScopedGrantMutationAuthorization(
            'tender-registration:'.$tenderId,
            1,
            $account->company_id,
            $roleId,
            $now,
            $until,
            $permissionIds,
        ));
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($account->id));

        return $grant;
    }

    /**
     * Spec 360 part 2: a contractor company created by an owner's email invitation to a private tender. Its first
     * person gets the contractor tender roles on that tender only, so they can register, qualify and bid without first
     * finding the Roles page. Must run inside the transaction that creates the account.
     */
    public function issueTenderInvitationGrants(string $customerAccountId, string $projectId, string $tenderId, string $invitingAccountId, string $actorIpAddress): void
    {
        $account = $this->accounts->find($customerAccountId);
        if ($account === null || $account->status !== 'active') {
            return;
        }
        $now = now();
        $until = $now->copy()->addYear();
        foreach (['contractor-contracts-manager', 'contractor-estimator'] as $roleId) {
            $permissionIds = $this->roles->defaultPermissions($roleId, 'tender');
            if ($permissionIds === []) {
                continue;
            }
            $grant = $this->grants->save(new ScopedAccessGrant([
                'id' => (string) Str::uuid(),
                'customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'role_id' => $roleId,
                'permission_ids' => $permissionIds,
                'context' => [],
                'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_kind' => 'tender',
                'scope_company_id' => null,
                'scope_project_id' => $projectId,
                'scope_tender_id' => $tenderId,
                'scope_contract_id' => null,
                'effective_from' => $now,
                'effective_until' => $until,
                'grantor_customer_account_id' => $account->id,
                'grant_version' => 1,
                'record_version' => 1,
                'status' => 'active',
            ]));
            $this->recordChange('issued', $grant, $invitingAccountId, $actorIpAddress, 'Invited by email to a private tender.', null, new ScopedGrantMutationAuthorization(
                'tender-invitation:'.$tenderId,
                1,
                $account->company_id,
                $roleId,
                $now,
                $until,
                $permissionIds,
            ));
        }
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($account->id));
    }

    /**
     * Spec 369 part 2: access a company's own team gives by itself. The person named for a job in "Your team" gets one
     * of that job's roles in one place the company takes part in, with the role's ready-made permissions. The caller
     * (TeamAccessSync) has already checked the company may hold the role there. Returns null when the person already
     * holds that role in that place, or the role has no ready-made permissions for it.
     *
     * @param  array<string,mixed>  $place  kind, company_id, project_id, tender_id, contract_id
     */
    public function issueTeamGrant(string $customerAccountId, string $roleId, array $place, string $actorCustomerAccountId, string $actorIpAddress): ?ScopedAccessGrant
    {
        $kind = (string) ($place['kind'] ?? '');
        $permissionIds = $this->roles->defaultPermissions($roleId, $kind);
        $account = $this->accounts->find($customerAccountId);
        if ($permissionIds === [] || $account === null || $account->status !== 'active' || $this->roles->isProtected($roleId)) {
            return null;
        }
        try {
            $scope = ScopedGrantScope::fromStored($kind, $place['company_id'] ?? null, $place['project_id'] ?? null, $place['tender_id'] ?? null, $place['contract_id'] ?? null);
        } catch (DomainException) {
            return null;
        }
        if ($scope->kind === 'company' && $scope->companyId !== $account->company_id) {
            return null;
        }
        $now = now();
        if ($this->grants->activeForCustomerAccountAt($account->id, $now)->contains(fn (ScopedAccessGrant $grant): bool => $grant->role_id === $roleId
            && $grant->scope_kind === $scope->kind && $grant->scope_company_id === $scope->companyId && $grant->scope_project_id === $scope->projectId
            && $grant->scope_tender_id === $scope->tenderId && $grant->scope_contract_id === $scope->contractId)) {
            return null;
        }
        $until = $now->copy()->addYears(self::TEAM_GRANT_YEARS);

        $grant = $this->grants->save(new ScopedAccessGrant([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'role_id' => $roleId,
            'permission_ids' => $permissionIds,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => $scope->kind,
            'scope_company_id' => $scope->companyId,
            'scope_project_id' => $scope->projectId,
            'scope_tender_id' => $scope->tenderId,
            'scope_contract_id' => $scope->contractId,
            'effective_from' => $now,
            'effective_until' => $until,
            'grantor_customer_account_id' => $actorCustomerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]));
        $this->recordChange('issued', $grant, $actorCustomerAccountId, $actorIpAddress, 'Named for this job in the company team.', null, new ScopedGrantMutationAuthorization(
            'company-team:'.$account->company_id,
            1,
            $account->company_id,
            'company-team',
            $now,
            $until,
            $permissionIds,
        ));
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($account->id));

        return $grant;
    }

    /** Spec 369 part 2: takes back access the team gave by itself, once the person no longer does that job. */
    public function revokeTeamGrant(string $grantId, string $actorCustomerAccountId, string $actorIpAddress): bool
    {
        $grant = $this->grants->findForUpdate($grantId);
        if ($grant === null || $grant->status !== 'active') {
            return false;
        }
        $previous = $this->snapshot($grant);
        $grant->status = 'revoked';
        $grant->revoked_at = now();
        $grant->record_version++;
        $grant->grant_version++;
        $grant = $this->grants->save($grant);
        $this->recordChange('revoked', $grant, $actorCustomerAccountId, $actorIpAddress, 'No longer named for this job in the company team.', $previous, new ScopedGrantMutationAuthorization(
            'company-team:'.$grant->company_id,
            1,
            $grant->company_id,
            'company-team',
            $grant->effective_from,
            $grant->effective_until,
            $grant->permission_ids,
        ));
        $accountId = $grant->customer_account_id;
        $this->database->afterCommit(fn () => $this->projectProjections->invalidateCustomerAccount($accountId));

        return true;
    }

    /**
     * @param  array<string,mixed>  $context
     * @param  array<string,mixed>  $restrictions
     */
    private function validateContextAndRestrictions(array $context, array $restrictions): void
    {
        if ($context === []) {
            if (! $this->hasExactKeys($restrictions, ['phases', 'disciplines', 'recordStates'])
                || ! $this->validRestriction($restrictions['phases'] ?? null, ['ALL_PHASES', 'Design', 'Tender', 'Contracts', 'Execution', 'Payments'], 'ALL_PHASES')
                || ! $this->validRestriction($restrictions['disciplines'] ?? null, ['ALL_DISCIPLINES', 'Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'], 'ALL_DISCIPLINES')
                || ! $this->validRecordStates($restrictions['recordStates'] ?? null)) {
                throw new DomainException('A v2 grant needs valid phase, discipline, and record-state restrictions.');
            }

            return;
        }

        $designDisciplines = $context['designDisciplines'] ?? null;
        if (! $this->hasExactKeys($context, ['phase', 'designDisciplines']) || ($context['phase'] ?? null) !== 'Design'
            || ! $this->isListOfStrings($designDisciplines) || $designDisciplines === []
            || array_diff($designDisciplines, ['architectural', 'structural', 'mep', 'low-current', 'civil']) !== []
            || count(array_unique($designDisciplines)) !== count($designDisciplines)
            || ! $this->hasExactKeys($restrictions, ['recordStates'])
            || ! $this->validRecordStates($restrictions['recordStates'] ?? null)) {
            throw new DomainException('A Design v3 grant needs the exact Design context and valid record-state restrictions.');
        }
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
            if (! is_string($value) || preg_match('/^(?!ALL_RECORD_STATES$)[A-Za-z0-9._-]+$/', $value) !== 1) {
                return false;
            }
        }

        return true;
    }

    public function revoke(RevokeScopedAccessGrant $command): ScopedAccessGrant
    {
        $grant = $this->database->transaction(function () use ($command): ScopedAccessGrant {
            if ($command->authenticatedUserId !== null
                && $this->loginIdentities->findCustomerAccountIdForUserForUpdate($command->authenticatedUserId) !== $command->actorCustomerAccountId) {
                throw new DomainException('The authenticated customer account mapping changed.');
            }

            $grant = $this->grants->findForUpdate($command->grantId);
            if ($grant === null || $grant->status !== 'active') {
                throw new DomainException('An active scoped grant is required for revocation.');
            }

            if (trim($command->reason) === '' || $grant->record_version !== $command->expectedRecordVersion) {
                throw new DomainException('The scoped grant version is stale.');
            }

            $authorization = $this->authorizer->authorizeRevoke($command, $grant);
            if ($authorization === null) {
                throw new DomainException('Current authority does not permit revoking this scoped grant.');
            }

            $previous = $this->snapshot($grant);

            $grant->status = 'revoked';
            $grant->revoked_at = now();
            $grant->record_version++;
            $grant->grant_version++;
            $grant = $this->grants->save($grant);

            $this->recordChange('revoked', $grant, $command->actorCustomerAccountId, $command->actorIpAddress, $command->reason, $previous, $authorization);

            return $grant;
        });

        $this->projectProjections->invalidateCustomerAccount($grant->customer_account_id);
        if ($grant->scope_kind === 'company') {
            $this->companyWideRoles->syncCompany((string) $grant->company_id);
        }

        return $grant;
    }

    /**
     * Owner request 20 Dec 2026: change which disciplines a site engineer's role covers in one step.
     * The old role is ended and a new one with the same role, place, permissions and end date is given,
     * in one transaction, so the person is never without the role and the history shows both steps.
     */
    public function changeDisciplines(ChangeScopedAccessGrantDisciplines $command): ScopedAccessGrant
    {
        $allowed = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];
        $disciplines = array_values(array_filter($allowed, static fn (string $name): bool => in_array($name, $command->disciplines, true)));
        if ($disciplines === [] || count($disciplines) !== count(array_unique($command->disciplines))
            || array_diff($command->disciplines, $allowed) !== []) {
            throw new DomainException('Choose at least one known discipline.');
        }

        return $this->database->transaction(function () use ($command, $disciplines): ScopedAccessGrant {
            $old = $this->grants->findForUpdate($command->grantId);
            if ($old === null || $old->status !== 'active' || $old->record_version !== $command->expectedRecordVersion
                || ! in_array($old->role_id, ['execution-site-engineer', 'contractor-site-engineer'], true)
                || ($old->context ?? []) !== [] || $old->effective_until->lessThanOrEqualTo(now())) {
                throw new DomainException('An active site engineer role is required.');
            }
            $restrictions = (array) $old->restrictions;
            if (($restrictions['disciplines'] ?? null) === $disciplines) {
                throw new DomainException('The disciplines are unchanged.');
            }
            $restrictions['disciplines'] = $disciplines;

            $this->revoke(new RevokeScopedAccessGrant(
                $old->id, $command->actorCustomerAccountId, $old->record_version, $command->reason, $command->actorIpAddress, $command->authenticatedUserId,
            ));

            $new = $this->issue(new IssueScopedAccessGrant(
                (string) Str::uuid(),
                $old->customer_account_id,
                $old->role_id,
                $old->permission_ids,
                ScopedGrantScope::fromStored($old->scope_kind, $old->scope_company_id, $old->scope_project_id, $old->scope_tender_id, $old->scope_contract_id),
                now(),
                Carbon::parse($old->effective_until),
                $command->actorCustomerAccountId,
                [],
                $restrictions,
                $command->reason,
                $command->actorIpAddress,
                $command->authenticatedUserId,
            ));
            // Spec 369: a role the company's team gave stays the team's, so leaving the job still takes it back.
            $this->database->table('company_team_grants')->where('scoped_access_grant_id', $old->id)
                ->update(['scoped_access_grant_id' => $new->id, 'updated_at' => now()]);

            return $new;
        });
    }

    public function narrow(NarrowScopedAccessGrant $command): ScopedAccessGrant
    {
        $grant = $this->database->transaction(function () use ($command): ScopedAccessGrant {
            if ($command->authenticatedUserId !== null
                && $this->loginIdentities->findCustomerAccountIdForUserForUpdate($command->authenticatedUserId) !== $command->actorCustomerAccountId) {
                throw new DomainException('The authenticated customer account mapping changed.');
            }

            $grant = $this->grants->findForUpdate($command->grantId);
            if ($grant === null || $grant->status !== 'active') {
                throw new DomainException('An active scoped grant is required for narrowing.');
            }
            if (trim($command->reason) === '' || $grant->record_version !== $command->expectedRecordVersion) {
                throw new DomainException('The scoped grant version is stale.');
            }
            if (! $this->validPermissionIds($command->permissionIds)
                || array_diff($command->permissionIds, $grant->permission_ids) !== []
                || $command->effectiveFrom->lessThan($grant->effective_from)
                || $command->effectiveUntil->greaterThan($grant->effective_until)
                || $command->effectiveUntil->lessThanOrEqualTo($command->effectiveFrom)
                || ($command->permissionIds === $grant->permission_ids
                    && $command->effectiveFrom->equalTo($grant->effective_from)
                    && $command->effectiveUntil->equalTo($grant->effective_until))) {
                throw new DomainException('A narrowed grant can only reduce permissions or its effective interval.');
            }

            $authorization = $this->authorizer->authorizeNarrow($command, $grant);
            if ($authorization === null) {
                throw new DomainException('Current authority does not permit narrowing this scoped grant.');
            }

            $previous = $this->snapshot($grant);
            $grant->permission_ids = $command->permissionIds;
            $grant->effective_from = $command->effectiveFrom;
            $grant->effective_until = $command->effectiveUntil;
            $grant->record_version++;
            $grant->grant_version++;
            $grant = $this->grants->save($grant);

            $this->recordChange('narrowed', $grant, $command->actorCustomerAccountId, $command->actorIpAddress, $command->reason, $previous, $authorization);

            return $grant;
        });

        $this->projectProjections->invalidateCustomerAccount($grant->customer_account_id);

        return $grant;
    }

    /** @param array<int|string,mixed> $permissionIds */
    private function validPermissionIds(array $permissionIds): bool
    {
        return $permissionIds !== []
            && array_is_list($permissionIds)
            && count(array_unique($permissionIds)) === count($permissionIds)
            && array_reduce($permissionIds, static fn (bool $valid, mixed $permissionId): bool => $valid && is_string($permissionId) && trim($permissionId) !== '', true);
    }

    /** @return array<string,mixed> */
    private function snapshot(ScopedAccessGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'customer_account_id' => $grant->customer_account_id,
            'company_id' => $grant->company_id,
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'scope' => $this->scope($grant),
            'effective_from' => $grant->effective_from->toISOString(),
            'effective_until' => $grant->effective_until->toISOString(),
            'status' => $grant->status,
            'grant_version' => $grant->grant_version,
            'record_version' => $grant->record_version,
        ];
    }

    /** @return array<string,string> */
    private function scope(ScopedAccessGrant $grant): array
    {
        return match ($grant->scope_kind) {
            'company' => ['kind' => 'company', 'company_id' => (string) $grant->scope_company_id],
            'project' => ['kind' => 'project', 'project_id' => (string) $grant->scope_project_id],
            'tender' => ['kind' => 'tender', 'project_id' => (string) $grant->scope_project_id, 'tender_id' => (string) $grant->scope_tender_id],
            'contract' => ['kind' => 'contract', 'project_id' => (string) $grant->scope_project_id, 'contract_id' => (string) $grant->scope_contract_id],
            default => throw new DomainException('Unsupported grant scope.'),
        };
    }

    /** @param array<string,mixed>|null $previous */
    private function recordChange(
        string $change,
        ScopedAccessGrant $grant,
        string $actorCustomerAccountId,
        string $actorIpAddress,
        string $reason,
        ?array $previous,
        ScopedGrantMutationAuthorization $authorization,
    ): void {
        $occurredAt = now();
        $eventType = "identity.access-grant.{$change}";
        $eventId = (string) Str::uuid();
        $next = $this->snapshot($grant);
        $beforeVersion = $previous['record_version'] ?? 0;
        $metadata = [
            'change' => $change,
            'actor_customer_account_id' => $actorCustomerAccountId,
            'target_customer_account_id' => $grant->customer_account_id,
            'reason' => $reason,
            'previous_scope' => $previous['scope'] ?? null,
            'next_scope' => $change === 'revoked' ? null : $next['scope'],
            'effective_at' => $occurredAt->toISOString(),
            'source' => [
                'kind' => 'scoped-access-grant',
                'id' => $grant->id,
                'before_version' => $beforeVersion,
                'after_version' => $grant->record_version,
            ],
            'delegation_authority' => [
                'id' => $authorization->delegationAuthorityId,
                'version' => $authorization->delegationAuthorityVersion,
            ],
        ];

        ScopedAccessGrantHistory::query()->create([
            'id' => (string) Str::uuid(),
            'scoped_access_grant_id' => $grant->id,
            'change' => $change,
            'source_version_before' => $beforeVersion,
            'source_version_after' => $grant->record_version,
            'delegation_authority_id' => $authorization->delegationAuthorityId,
            'delegation_authority_version' => $authorization->delegationAuthorityVersion,
            'previous_snapshot' => $previous,
            'next_snapshot' => $next,
            'effective_at' => $occurredAt,
        ]);

        $this->audits->save(new IdentityAccessAudit([
            'id' => (string) Str::uuid(),
            'action' => $eventType,
            'scoped_access_grant_id' => $grant->id,
            'actor_customer_account_id' => $actorCustomerAccountId,
            'company_id' => $grant->company_id,
            'project_id' => $grant->scope_project_id,
            'tender_id' => $grant->scope_tender_id,
            'contract_id' => $grant->scope_contract_id,
            'metadata' => $metadata,
            'occurred_at' => $occurredAt,
        ]));

        $this->sharedAuditEvents->append([
            'eventId' => $eventId,
            'eventType' => $eventType,
            'schemaVersion' => 1,
            'occurredAt' => $occurredAt->toIso8601String(),
            'recordedAt' => $occurredAt->toIso8601String(),
            'actor' => [
                'actorId' => $actorCustomerAccountId,
                'organisationId' => $authorization->ownerCompanyId,
                'roleReference' => $authorization->actorRoleReference,
                'ipAddress' => $actorIpAddress,
            ],
            'scope' => [
                'kind' => $grant->scope_kind,
                'companyId' => $authorization->ownerCompanyId,
                'projectId' => $grant->scope_project_id,
                'tenderId' => $grant->scope_tender_id,
                'contractId' => $grant->scope_contract_id,
            ],
            'record' => [
                'recordType' => 'scoped-access-grant',
                'recordId' => $grant->id,
                'beforeVersion' => $previous['record_version'] ?? null,
                'afterVersion' => $grant->record_version,
            ],
            'decision' => $change,
        ]);

        $this->database->table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $eventType,
            'schema_version' => 1,
            'aggregate_type' => 'identity.scoped-access-grant',
            'aggregate_id' => $grant->id,
            'scope_company_id' => $grant->company_id,
            'scope_project_id' => $grant->scope_project_id,
            'payload' => json_encode([
                'grant_id' => $grant->id,
                'record_version' => $grant->record_version,
                'scope' => [
                    'kind' => $grant->scope_kind,
                    'project_id' => $grant->scope_project_id,
                    'tender_id' => $grant->scope_tender_id,
                    'contract_id' => $grant->scope_contract_id,
                ],
                'mutation' => $metadata,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
