<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Illuminate\Support\Facades\DB;

/**
 * Who may open the stores of a contractor company (spec 366). Only that company's own people: a contract counts only
 * when it was awarded to the person's company, so the owner company and the consultant never get past this class.
 */
final readonly class StockAccess
{
    private const KEEP = 'stock.store.keep';

    /** @var list<string> */
    private const SITE_ROLES = ['contractor-director', 'contractor-site-manager', 'contractor-site-engineer'];

    /** @var list<string> */
    private const LINKERS = ['contractor-estimator', 'contractor-contracts-manager'];

    /** @var list<string> */
    private const PLAN_READERS = ['contractor-site-manager', 'contractor-director'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private OnboardingAdministration $administration,
        private ScopedAccessPolicy $access,
    ) {}

    public function viewer(User $user): ?StockViewer
    {
        $account = $this->authority->customerAccountFor($user);

        return $account === null ? null : $this->forAccount($account, $this->administration->companyAdministrator($user) !== null);
    }

    /** For the bell, which knows only the account. */
    public function viewerForAccount(string $accountId): ?StockViewer
    {
        $account = $this->authority->activeCustomerAccountForId($accountId);

        return $account === null ? null : $this->forAccount($account, false);
    }

    /**
     * Spec 381: what a person may do with the plan of one contract of their company. Null for everybody else; both false
     * for the company's own people who open its stores but neither link nor read.
     *
     * @return array{accountId:string,companyId:string,links:bool,reads:bool}|null
     */
    public function planner(User $user, string $contractId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! in_array('Contractor', $account->company->company_types ?? [], true)
            || ! DB::table('contracts')->where('id', $contractId)->where('awarded_company_id', $account->company_id)->exists()) {
            return null;
        }
        $viewer = $this->viewer($user);
        $links = $this->links($account);

        return $viewer === null && ! $links ? null : ['accountId' => (string) $account->id, 'companyId' => (string) $account->company_id, 'links' => $links,
            'reads' => array_intersect($viewer->contractRoles[$contractId] ?? [], self::PLAN_READERS) !== []];
    }

    /** @return list<array{id:string,projectId:string,projectLabel:string}> contracts whose plan this person links or reads */
    public function plannedContracts(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return [];
        }
        $links = $this->links($account);
        $roles = $this->viewer($user)->contractRoles ?? [];

        return DB::table('contracts as c')->join('projects as p', 'p.id', '=', 'c.project_id')->where('c.awarded_company_id', $account->company_id)->where('c.state', 'Active')
            ->orderBy('p.label')->get(['c.id', 'c.project_id', 'p.label'])
            ->filter(fn (object $row): bool => $links || array_intersect($roles[$row->id] ?? [], self::PLAN_READERS) !== [])
            ->map(fn (object $row): array => ['id' => (string) $row->id, 'projectId' => (string) $row->project_id, 'projectLabel' => (string) $row->label])->values()->all();
    }

    /** The Estimator and the Contracts Manager hold their roles on tenders, so holding one in the company now is enough. */
    private function links(CustomerAccount $account): bool
    {
        return DB::table('scoped_access_grants')->where('customer_account_id', $account->id)->where('company_id', $account->company_id)
            ->whereIn('role_id', self::LINKERS)->where('status', 'active')->where('effective_from', '<=', now())->where('effective_until', '>', now())->exists();
    }

    private function forAccount(CustomerAccount $account, bool $isAdministrator): ?StockViewer
    {
        if (! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return null;
        }
        $keeper = ['contractor-storekeeper'];
        $contracts = DB::table('contracts')->where('awarded_company_id', $account->company_id)
            ->whereIn('id', DB::table('scoped_access_grants')->where('customer_account_id', $account->id)
                ->where('company_id', $account->company_id)->where('status', 'active')->whereNotNull('scope_contract_id')->select('scope_contract_id'))
            ->get(['id', 'project_id']);
        $roles = [];
        foreach ($contracts as $contract) {
            $scope = ScopedGrantScope::contract((string) $contract->project_id, (string) $contract->id);
            $held = [
                ...$this->roles($account->id, 'contract.read', $scope, self::SITE_ROLES),
                ...$this->roles($account->id, self::KEEP, $scope, $keeper),
            ];
            if ($held !== []) {
                $roles[(string) $contract->id] = $held;
            }
        }
        $keepsMain = $this->roles($account->id, self::KEEP, ScopedGrantScope::company($account->company_id), $keeper) !== [];

        return $isAdministrator || $keepsMain || $roles !== []
            ? new StockViewer((string) $account->id, (string) $account->company_id, $isAdministrator, $keepsMain, $roles)
            : null;
    }

    /**
     * @param  list<string>  $allowed
     * @return list<string>
     */
    private function roles(string $accountId, string $permission, ScopedGrantScope $scope, array $allowed): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, $permission, $scope, AppointmentRequirement::None, now(), $allowed, phase: 'Execution',
        ));
    }
}
