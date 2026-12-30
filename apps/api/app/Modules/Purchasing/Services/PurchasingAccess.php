<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * Who may do what in Purchasing (spec 364). Everything belongs to the awarded contractor company of the contract; any
 * other company gets nothing, not even that a record exists.
 */
final readonly class PurchasingAccess
{
    public const ENGINEER = 'contractor-site-engineer';

    public const MANAGER = 'contractor-site-manager';

    public const DIRECTOR = 'contractor-director';

    public const BUYER = 'contractor-buyer';

    /** Spec 383: opens deliveries only, never requests, prices or orders. */
    public const STOREKEEPER = 'contractor-storekeeper';

    /** The permission each job's grant must carry. The Buyer and the Storekeeper have a narrow one of their own. */
    private const PERMISSIONS = [
        self::ENGINEER => 'contract.read', self::MANAGER => 'contract.read', self::DIRECTOR => 'contract.read', self::BUYER => 'purchasing.read',
        self::STOREKEEPER => 'stock.store.keep',
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
    ) {}

    /**
     * The person's purchasing jobs across their company (suppliers and rules are the company's, not one contract's).
     *
     * @return array{accountId:string,companyId:string,jobs:list<string>}|null
     */
    public function company(User $user): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return null;
        }
        $jobs = [];
        $now = now();
        $contracts = DB::table('scoped_access_grants')->where('customer_account_id', $account->id)->where('company_id', $account->company_id)
            ->where('scope_kind', 'contract')->where('status', 'active')->whereIn('role_id', [self::DIRECTOR, self::BUYER])
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)->distinct()->pluck('scope_contract_id');
        foreach ($contracts as $contractId) {
            $contract = $this->contracts->contractForSite((string) $contractId);
            if ($contract !== null && $contract->awardedCompanyId === $account->company_id) {
                $jobs = [...$jobs, ...$this->jobs((string) $account->id, $contract, [self::DIRECTOR, self::BUYER])];
            }
        }

        return $jobs === [] ? null : [
            'accountId' => (string) $account->id, 'companyId' => (string) $account->company_id, 'jobs' => array_values(array_unique($jobs)),
        ];
    }

    /**
     * The person on one contract with Site open, or null when they have no purchasing job there.
     *
     * @return array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}|null
     */
    public function contract(User $user, string $contractId, bool $forUpdate = false): ?array
    {
        return $this->on($user, $contractId, $forUpdate, [self::ENGINEER, self::MANAGER, self::DIRECTOR, self::BUYER]);
    }

    /**
     * The same for deliveries, which the Storekeeper opens too (spec 383).
     *
     * @return array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}|null
     */
    public function deliveries(User $user, string $contractId, bool $forUpdate = false): ?array
    {
        return $this->on($user, $contractId, $forUpdate, [self::ENGINEER, self::MANAGER, self::DIRECTOR, self::BUYER, self::STOREKEEPER]);
    }

    /**
     * @param  list<string>  $among
     * @return array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}|null
     */
    private function on(User $user, string $contractId, bool $forUpdate, array $among): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $forUpdate ? $this->contracts->contractForSiteForUpdate($contractId) : $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $contract->awardedCompanyId !== $account->company_id) {
            return null;
        }
        $jobs = $this->jobs((string) $account->id, $contract, $among);

        return $jobs === [] ? null : [
            'accountId' => (string) $account->id, 'companyId' => (string) $account->company_id, 'jobs' => $jobs, 'contract' => $contract,
        ];
    }

    /**
     * People of the contractor company who hold a job on this contract right now.
     *
     * @return array<string,string> account id => name
     */
    public function holders(SiteContractSnapshot $contract, string $job): array
    {
        $ids = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
            $contract->awardedCompanyId, $contract->projectId, $contract->id, self::PERMISSIONS[$job], [$job], now(),
        );
        $ids = array_values(array_filter($ids, fn (string $id): bool => $this->jobs($id, $contract, [$job]) !== []));

        return $this->names($ids);
    }

    /**
     * @param  list<string>  $among
     * @return list<string>
     */
    public function jobs(string $accountId, SiteContractSnapshot $contract, array $among): array
    {
        return array_values(array_filter($among, fn (string $job): bool => $this->access->allows(new ScopedAccessRequest(
            $accountId, self::PERMISSIONS[$job], ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), [$job], phase: 'Execution',
        ))));
    }

    /**
     * @param  list<string>  $ids
     * @return array<string,string>
     */
    public function names(array $ids): array
    {
        $ids = array_values(array_unique($ids));

        return $ids === [] ? [] : DB::table('customer_accounts')->whereIn('id', $ids)->orderBy('label')->pluck('label', 'id')
            ->map(static fn (mixed $label): string => (string) $label)->all();
    }
}
