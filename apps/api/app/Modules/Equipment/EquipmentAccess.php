<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who may use a contractor's equipment list (spec 367, owner decisions 2026-12-23). Everyone in the company reads it.
 * The Equipment Manager looks after it; while nobody holds that role the Contractor Director does, and so does the
 * company administrator, so a company without a contract yet can start its list.
 */
final readonly class EquipmentAccess
{
    public const MANAGER_ROLE = 'contractor-equipment-manager';

    private const COVER_ROLE = 'contractor-director';

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{accountId:string,companyId:string,canEdit:bool,isAdministrator:bool,managers:list<string>,account:CustomerAccount}|null */
    public function member(User $user): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return null;
        }
        $managers = $this->managers((string) $account->company_id);

        return [
            'accountId' => (string) $account->id, 'companyId' => (string) $account->company_id,
            'canEdit' => $managers === [] ? $this->covers($account) : isset($managers[(string) $account->id]),
            'isAdministrator' => $this->isAdministrator($account),
            'managers' => array_values($managers),
            'account' => $account,
        ];
    }

    /** True when this person looks after the company's list now, so the warnings go to them. */
    public function looksAfterList(CustomerAccount $account): bool
    {
        if (! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return false;
        }
        $managers = $this->managers((string) $account->company_id);

        return $managers === [] ? $this->covers($account) : isset($managers[(string) $account->id]);
    }

    /** @return list<string> contracts this person is Site Manager of now */
    public function siteManagerContracts(CustomerAccount $account): array
    {
        return $this->contractsAs($account, ['contractor-site-manager']);
    }

    /** @return list<string> contracts this person is Site Manager or Site Engineer of now */
    public function siteTeamContracts(CustomerAccount $account): array
    {
        return $this->contractsAs($account, ['contractor-site-manager', 'contractor-site-engineer']);
    }

    /** @return list<string> contracts of the company this person has any role on now: they may report a stopped machine there (spec 376) */
    public function contractsOf(CustomerAccount $account): array
    {
        return $this->contractsAs($account, null);
    }

    /** Hours name operators, so only these people read every site's; the site team reads its own (spec 375). */
    public function readsAllHours(CustomerAccount $account): bool
    {
        return $this->looksAfterList($account) || $this->covers($account);
    }

    /** Whether the Hours page has anything for this person: every site, or their own. */
    public function seesHours(CustomerAccount $account): bool
    {
        return $this->readsAllHours($account) || $this->siteTeamContracts($account) !== [];
    }

    /**
     * @param  list<string>|null  $roles  null for any role
     * @return list<string>
     */
    private function contractsAs(CustomerAccount $account, ?array $roles): array
    {
        return $this->activeGrants((string) $account->company_id)
            ->where('grants.customer_account_id', $account->id)
            ->when($roles !== null, fn (Builder $query) => $query->whereIn('grants.role_id', $roles))
            ->whereNotNull('grants.scope_contract_id')->distinct()->pluck('grants.scope_contract_id')
            ->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    /** @return array<string,string> account id => name */
    private function managers(string $companyId): array
    {
        return $this->activeGrants($companyId)->where('grants.role_id', self::MANAGER_ROLE)
            ->where('grants.scope_kind', 'company')->where('grants.scope_company_id', $companyId)
            ->orderBy('people.label')->pluck('people.label', 'people.id')
            ->map(static fn (mixed $label): string => (string) $label)->all();
    }

    private function covers(CustomerAccount $account): bool
    {
        return $this->isAdministrator($account)
            || $this->activeGrants((string) $account->company_id)->where('grants.customer_account_id', $account->id)
                ->where('grants.role_id', self::COVER_ROLE)->exists();
    }

    private function isAdministrator(CustomerAccount $account): bool
    {
        $capabilities = $account->getAttribute('company_capabilities');

        return is_array($capabilities) && in_array(OnboardingAdministration::COMPANY_ADMINISTRATOR, $capabilities, true);
    }

    private function activeGrants(string $companyId): Builder
    {
        $now = now();

        return DB::table('scoped_access_grants as grants')
            ->join('customer_accounts as people', 'people.id', '=', 'grants.customer_account_id')
            ->where('people.status', 'active')->where('people.company_id', $companyId)
            ->where('grants.company_id', $companyId)->where('grants.status', 'active')->whereNull('grants.revoked_at')
            ->where('grants.effective_from', '<=', $now)->where('grants.effective_until', '>', $now);
    }
}
