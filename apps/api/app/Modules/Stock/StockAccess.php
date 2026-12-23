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
