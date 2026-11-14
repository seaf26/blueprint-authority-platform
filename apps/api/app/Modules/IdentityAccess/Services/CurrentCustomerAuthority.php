<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;

final readonly class CurrentCustomerAuthority implements CurrentCustomerAccountReader
{
    /** @var list<string> */
    private const PROJECT_CREATOR_ROLE_IDS = ['owner-ceo', 'owner-project-manager'];

    public function __construct(
        private CustomerAccountLoginIdentityRepository $loginIdentities,
        private CustomerAccountRepository $customerAccounts,
        private ScopedAccessPolicy $scopedAccess,
        private ProjectReadReferenceReader $projects,
    ) {}

    public function customerAccountFor(User $user): ?CustomerAccount
    {
        $customerAccountId = $this->loginIdentities->findCustomerAccountIdForUser((int) $user->getAuthIdentifier());
        if ($customerAccountId === null) {
            return null;
        }

        $customerAccount = $this->customerAccounts->findWithCompany($customerAccountId);

        if ($customerAccount === null || $customerAccount->status !== 'active' || $customerAccount->company?->status !== 'active') {
            return null;
        }

        return $customerAccount;
    }

    public function activeCustomerAccountForId(string $customerAccountId): ?CustomerAccount
    {
        $customerAccount = $this->customerAccounts->findWithCompany($customerAccountId);

        if ($customerAccount === null || $customerAccount->status !== 'active' || $customerAccount->company?->status !== 'active') {
            return null;
        }

        return $customerAccount;
    }

    public function canReadProject(User $user, string $projectId): bool
    {
        return $this->canPerformProjectAction($user, 'project.read', $projectId, AppointmentRequirement::None);
    }

    /**
     * The only pre-project authority currently exposed by Identity Access.
     * A company-scoped grant never implies access to an existing project or record.
     */
    public function canCreateProjectForOwnCompany(User $user, string $companyId): bool
    {
        $customerAccount = $this->customerAccountFor($user);
        if ($customerAccount === null || $customerAccount->company_id !== $companyId) {
            return false;
        }

        return $this->scopedAccess->allows(new ScopedAccessRequest(
            $customerAccount->id,
            'project.create',
            ScopedGrantScope::company($companyId),
            AppointmentRequirement::None,
            now(),
            self::PROJECT_CREATOR_ROLE_IDS,
        ));
    }

    /**
     * Resolve the active role reference for an exact company-scoped action.
     *
     * @param  list<string>|null  $allowedRoleIds
     */
    public function roleForCompanyAction(
        User $user,
        string $permissionId,
        AppointmentRequirement $appointmentRequirement,
        ?array $allowedRoleIds = null,
        ?string $phase = null,
    ): ?string {
        $customerAccount = $this->customerAccountFor($user);
        if ($customerAccount === null) {
            return null;
        }

        return $this->scopedAccess->authorizedRoleIds(new ScopedAccessRequest(
            $customerAccount->id,
            $permissionId,
            ScopedGrantScope::company($customerAccount->company_id),
            $appointmentRequirement,
            now(),
            $allowedRoleIds,
            $phase,
        ))[0] ?? null;
    }

    /** Resolve the active role reference that grants this exact project action; callers use it for audit attribution.
     * @param  list<string>|null  $allowedRoleIds
     * @param  list<string>|null  $designDisciplines
     */
    public function roleForProjectAction(
        User $user,
        string $permissionId,
        string $projectId,
        AppointmentRequirement $appointmentRequirement,
        ?array $allowedRoleIds = null,
        ?string $phase = null,
        ?string $discipline = null,
        ?array $designDisciplines = null,
    ): ?string {
        $customerAccount = $this->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($customerAccount === null || $project === null) {
            return null;
        }

        return $this->scopedAccess->authorizedRoleIds(new ScopedAccessRequest(
            $customerAccount->id,
            $permissionId,
            ScopedGrantScope::project($projectId),
            $appointmentRequirement,
            now(),
            $allowedRoleIds,
            $phase,
            $discipline,
            $designDisciplines,
            $project->recordState,
        ))[0] ?? null;
    }

    /** Check one current project action, including its role-matched appointment where required.
     * @param  list<string>|null  $allowedRoleIds
     * @param  list<string>|null  $designDisciplines
     */
    public function canPerformProjectAction(
        User $user,
        string $permissionId,
        string $projectId,
        AppointmentRequirement $appointmentRequirement,
        ?array $allowedRoleIds = null,
        ?string $phase = null,
        ?string $discipline = null,
        ?array $designDisciplines = null,
    ): bool {
        $customerAccount = $this->customerAccountFor($user);
        $project = $this->projects->find($projectId);

        return $customerAccount !== null && $project !== null && $this->scopedAccess->allows(new ScopedAccessRequest(
            $customerAccount->id,
            $permissionId,
            ScopedGrantScope::project($projectId),
            $appointmentRequirement,
            now(),
            $allowedRoleIds,
            $phase,
            $discipline,
            $designDisciplines,
            $project->recordState,
        ));
    }

    /** Check the current authority of a named active account for a separate work-assignment eligibility check.
     * @param  list<string>|null  $allowedRoleIds
     * @param  list<string>|null  $designDisciplines
     */
    public function customerAccountCanPerformProjectAction(
        string $customerAccountId,
        string $permissionId,
        string $projectId,
        AppointmentRequirement $appointmentRequirement,
        ?array $allowedRoleIds = null,
        ?string $phase = null,
        ?string $discipline = null,
        ?array $designDisciplines = null,
    ): bool {
        $customerAccount = $this->customerAccounts->findWithCompany($customerAccountId);
        $project = $this->projects->find($projectId);

        return $customerAccount !== null
            && $customerAccount->status === 'active'
            && $customerAccount->company?->status === 'active'
            && $project !== null
            && $this->scopedAccess->allows(new ScopedAccessRequest(
                $customerAccount->id,
                $permissionId,
                ScopedGrantScope::project($projectId),
                $appointmentRequirement,
                now(),
                $allowedRoleIds,
                $phase,
                $discipline,
                $designDisciplines,
                $project->recordState,
            ));
    }

    /**
     * Find active accounts with the requested current project action. Candidate IDs come from scoped grants,
     * then every candidate is rechecked through the same policy used for ordinary authorization.
     *
     * @param  list<string>|null  $allowedRoleIds
     * @param  list<string>|null  $designDisciplines
     * @return list<CustomerAccount>
     */
    public function activeCustomerAccountsForProjectAction(
        string $companyId,
        string $permissionId,
        string $projectId,
        AppointmentRequirement $appointmentRequirement,
        ?array $allowedRoleIds = null,
        ?string $phase = null,
        ?array $designDisciplines = null,
    ): array {
        $project = $this->projects->find($projectId);
        if ($project === null || $allowedRoleIds === []) {
            return [];
        }

        $eligible = [];
        foreach ($this->scopedAccess->candidateCustomerAccountIdsForProjectAction(
            $companyId,
            $projectId,
            $permissionId,
            $allowedRoleIds,
            now(),
        ) as $customerAccountId) {
            $account = $this->activeCustomerAccountForId($customerAccountId);
            if ($account === null || $account->company_id !== $companyId
                || ! $this->customerAccountCanPerformProjectAction(
                    $customerAccountId,
                    $permissionId,
                    $projectId,
                    $appointmentRequirement,
                    $allowedRoleIds,
                    phase: $phase,
                    designDisciplines: $designDisciplines,
                )) {
                continue;
            }

            $eligible[] = $account;
        }

        return $eligible;
    }
}
