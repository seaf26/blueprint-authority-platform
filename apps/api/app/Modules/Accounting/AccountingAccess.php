<?php

namespace App\Modules\Accounting;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who a signed-in person is to their own company's books (spec 370). A contract counts only when it was awarded to the
 * person's company, so the owner company, the consultant and other contractors never get past this class.
 */
final readonly class AccountingAccess
{
    public const ROLE = 'contractor-accountant';

    public const PERMISSION = 'accounting.books.keep';

    public function __construct(private CurrentCustomerAuthority $authority) {}

    public function viewer(User $user): ?AccountingViewer
    {
        $account = $this->authority->customerAccountFor($user);

        return $account === null ? null : $this->forAccount($account);
    }

    public function forAccount(CustomerAccount $account): ?AccountingViewer
    {
        if (! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return null;
        }
        $companyId = (string) $account->company_id;
        $grants = $this->grants((string) $account->id, $companyId);
        $isAccountant = (clone $grants)->where('grants.role_id', self::ROLE)->where('grants.scope_kind', 'company')
            ->where('grants.scope_company_id', $companyId)->whereJsonContains('grants.permission_ids', self::PERMISSION)->exists();
        $contracts = fn (string $role): array => (clone $grants)->where('grants.role_id', $role)->where('grants.scope_kind', 'contract')
            ->join('contracts', 'contracts.id', '=', 'grants.scope_contract_id')->where('contracts.awarded_company_id', $companyId)
            ->distinct()->pluck('contracts.id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
        // The Contracts Manager's role is given on the tender; it reaches the contract that came from that tender.
        $managed = (clone $grants)->where('grants.role_id', 'contractor-contracts-manager')->where('grants.scope_kind', 'tender')
            ->join('contracts', 'contracts.tender_package_id', '=', 'grants.scope_tender_id')->where('contracts.awarded_company_id', $companyId)
            ->distinct()->pluck('contracts.id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
        $siteManager = $contracts('contractor-site-manager');
        $viewer = new AccountingViewer(
            (string) $account->id, $companyId, $isAccountant, $contracts('contractor-director'), $managed, $siteManager,
            array_values(array_unique([...$siteManager, ...$contracts('contractor-site-engineer')])),
        );

        return $viewer->isEmpty() ? null : $viewer;
    }

    /**
     * People who may hold petty cash on a contract: the company's own site people there.
     *
     * @return list<array{id:string,name:string}>
     */
    public function sitePeople(string $companyId, string $contractId): array
    {
        return $this->current(DB::table('scoped_access_grants as grants'))->where('grants.company_id', $companyId)
            ->where('grants.scope_kind', 'contract')->where('grants.scope_contract_id', $contractId)
            ->whereIn('grants.role_id', ['contractor-site-manager', 'contractor-site-engineer'])
            ->join('customer_accounts as account', 'account.id', '=', 'grants.customer_account_id')
            ->where('account.company_id', $companyId)->where('account.status', 'active')
            ->distinct()->orderBy('account.label')->get(['account.id', 'account.label'])
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'name' => (string) $row->label])->values()->all();
    }

    /**
     * Directors who may answer for a contract, or for the whole company when no contract is named.
     *
     * @return list<string>
     */
    public function directors(string $companyId, ?string $contractId): array
    {
        return $this->current(DB::table('scoped_access_grants as grants'))->where('grants.company_id', $companyId)->where('grants.role_id', 'contractor-director')
            ->join('contracts', 'contracts.id', '=', 'grants.scope_contract_id')->where('contracts.awarded_company_id', $companyId)
            ->when($contractId !== null, fn (Builder $query) => $query->where('contracts.id', $contractId))
            ->join('customer_accounts as account', 'account.id', '=', 'grants.customer_account_id')->where('account.status', 'active')
            ->distinct()->pluck('account.id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    /** @return list<string> */
    public function accountants(string $companyId): array
    {
        return $this->current(DB::table('scoped_access_grants as grants'))->where('grants.company_id', $companyId)->where('grants.role_id', self::ROLE)
            ->where('grants.scope_kind', 'company')->where('grants.scope_company_id', $companyId)->whereJsonContains('grants.permission_ids', self::PERMISSION)
            ->join('customer_accounts as account', 'account.id', '=', 'grants.customer_account_id')->where('account.status', 'active')
            ->distinct()->pluck('account.id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    private function grants(string $accountId, string $companyId): Builder
    {
        return $this->current(DB::table('scoped_access_grants as grants'))
            ->where('grants.customer_account_id', $accountId)->where('grants.company_id', $companyId);
    }

    private function current(Builder $query): Builder
    {
        $now = now();

        return $query->where('grants.status', 'active')->whereNull('grants.revoked_at')
            ->where('grants.effective_from', '<=', $now)->where('grants.effective_until', '>', $now);
    }
}
