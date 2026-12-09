<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Site\Risks\RiskInput;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Risk register of a contract (spec 344; owner answer 9 Dec: every contract party sees it).
 *  - read and raise: everyone who reads the contract's site forms (owner, awarded contractor, appointed consultant);
 *  - change: the person who raised it, its risk owner, or a closer;
 *  - close or reopen: the owner's project manager or CEO, or the consultant's resident engineer;
 *  - the risk owner is a person on the contract (any of the three sides);
 *  - every change is kept as a history row. Nothing else in the system reads the register.
 */
final readonly class ContractRisks
{
    private const OWNER_ROLES = ['owner-administrator', 'owner-ceo', 'owner-project-manager', 'owner-procurement-manager', 'owner-finance', 'owner-auditor'];

    private const CONTRACTOR_ROLES = ['contractor-director', 'contractor-site-manager', 'contractor-site-engineer', 'contractor-document-controller'];

    private const CONSULTANT_ROLES = ['execution-resident-engineer', 'execution-site-engineer', 'execution-scheduler', 'execution-document-controller', 'execution-quantity-surveyor', 'consultant-document-controller'];

    private const OWNER_CLOSERS = ['owner-ceo', 'owner-project-manager'];

    private const CONSULTANT_CLOSERS = ['execution-resident-engineer'];

    public function __construct(
        private SiteForms $forms,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
        private SiteContractSourceReader $contracts,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->present($contract, $account)];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function raise(User $user, string $contractId, array $input): array
    {
        return DB::transaction(function () use ($user, $contractId, $input): array {
            [$account, $contract] = $this->forms->context($user, $contractId, true);
            if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
                return ['status' => 'inaccessible'];
            }
            $values = RiskInput::normalize($input, array_keys($this->people($contract)));
            if ($values === null) {
                return ['status' => 'invalid'];
            }
            if ($values['status'] === 'closed') {
                return ['status' => 'denied'];
            }
            $number = (int) DB::table('contract_risks')->where('contract_id', $contract->id)->lockForUpdate()->max('risk_number') + 1;
            $id = (string) Str::uuid();
            $now = now();
            DB::table('contract_risks')->insert($values + [
                'id' => $id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'risk_number' => $number,
                'raised_by_customer_account_id' => $account->id, 'raised_by_company_id' => $account->company_id,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->event($id, $contract->id, 'raised', $values, $account, $now);

            return ['status' => 'created', 'result' => $this->present($contract, $account)];
        });
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function update(User $user, string $contractId, string $riskId, array $input, int $version): array
    {
        return DB::transaction(function () use ($user, $contractId, $riskId, $input, $version): array {
            [$account, $contract] = $this->forms->context($user, $contractId, true);
            if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('contract_risks')->where('id', $riskId)->lockForUpdate()->first();
            if ($row === null || $row->contract_id !== $contract->id) {
                return ['status' => 'inaccessible'];
            }
            $values = RiskInput::normalize($input, array_keys($this->people($contract)));
            if ($values === null) {
                return ['status' => 'invalid'];
            }
            $closer = $this->isCloser($account, $contract);
            $editor = $closer || $row->raised_by_customer_account_id === $account->id || $row->owner_customer_account_id === $account->id;
            $closing = ($row->status === 'closed') !== ($values['status'] === 'closed');
            if (! $editor || $closing && ! $closer) {
                return ['status' => 'denied'];
            }
            if ((int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $changes = [];
            foreach ($values as $column => $value) {
                $old = $column === 'review_date' && $row->review_date !== null ? substr((string) $row->review_date, 0, 10) : $row->{$column};
                if ((string) $old !== (string) $value) {
                    $changes[$column] = [$old, $value];
                }
            }
            if ($changes === []) {
                return ['status' => 'saved', 'result' => $this->present($contract, $account)];
            }
            $now = now();
            DB::table('contract_risks')->where('id', $row->id)->update($values + [
                'record_version' => $version + 1, 'updated_at' => $now,
                'closed_at' => $values['status'] === 'closed' ? ($row->closed_at ?? $now) : null,
                'closed_by_customer_account_id' => $values['status'] === 'closed' ? ($row->closed_by_customer_account_id ?? $account->id) : null,
            ]);
            $action = $closing ? ($values['status'] === 'closed' ? 'closed' : 'reopened') : 'changed';
            $this->event($row->id, $contract->id, $action, $changes, $account, $now);

            return ['status' => 'saved', 'result' => $this->present($contract, $account)];
        });
    }

    /** @return array<string,mixed> */
    private function present(SiteContractSnapshot $contract, object $account): array
    {
        $people = $this->people($contract);
        $rows = DB::table('contract_risks')->where('contract_id', $contract->id)->orderBy('risk_number')->get();
        $events = $rows->isEmpty() ? collect() : DB::table('contract_risk_events')->whereIn('risk_id', $rows->pluck('id')->all())
            ->orderBy('occurred_at')->get()->groupBy('risk_id');
        $names = $this->names(array_merge(
            $rows->pluck('raised_by_customer_account_id')->all(),
            $rows->pluck('owner_customer_account_id')->filter()->all(),
            $events->flatten()->pluck('by_customer_account_id')->all(),
        ));
        $companies = DB::table('companies')->whereIn('id', $rows->pluck('raised_by_company_id')->all())->pluck('label', 'id')->all();
        $closer = $this->isCloser($account, $contract);
        $timeZone = (string) (DB::table('projects')->where('id', $contract->projectId)->value('timezone') ?: 'Africa/Cairo');
        $today = now($timeZone)->toDateString();

        return [
            'canRaise' => true,
            'canClose' => $closer,
            'today' => $today,
            'people' => array_map(static fn (array $person, string $id): array => ['id' => $id] + $person, $people, array_keys($people)),
            'risks' => $rows->map(function (stdClass $row) use ($names, $companies, $events, $closer, $account, $today): array {
                $score = RiskInput::score((int) $row->likelihood, (int) $row->impact);
                $review = $row->review_date === null ? null : substr((string) $row->review_date, 0, 10);

                return [
                    'id' => (string) $row->id, 'number' => (int) $row->risk_number, 'title' => (string) $row->title,
                    'description' => $row->description, 'category' => (string) $row->category, 'discipline' => $row->discipline,
                    'likelihood' => (int) $row->likelihood, 'impact' => (int) $row->impact, 'score' => $score, 'band' => RiskInput::band($score),
                    'ownerAccountId' => $row->owner_customer_account_id,
                    'ownerName' => $row->owner_customer_account_id === null ? null : ($names[$row->owner_customer_account_id] ?? ''),
                    'response' => (string) $row->response, 'actions' => $row->actions, 'reviewDate' => $review,
                    'reviewDue' => $review !== null && $row->status !== 'closed' && $review <= $today,
                    'status' => (string) $row->status,
                    'raisedBy' => ['name' => $names[$row->raised_by_customer_account_id] ?? '', 'company' => (string) ($companies[$row->raised_by_company_id] ?? '')],
                    'raisedAt' => Carbon::parse((string) $row->created_at)->toISOString(),
                    'closedAt' => $row->closed_at === null ? null : Carbon::parse((string) $row->closed_at)->toISOString(),
                    'recordVersion' => (int) $row->record_version,
                    'canEdit' => $closer || $row->raised_by_customer_account_id === $account->id || $row->owner_customer_account_id === $account->id,
                    'history' => ($events[$row->id] ?? collect())->map(static fn (stdClass $event): array => [
                        'action' => (string) $event->action, 'by' => $names[$event->by_customer_account_id] ?? '',
                        'at' => Carbon::parse((string) $event->occurred_at)->toISOString(),
                        'fields' => array_keys((array) json_decode((string) $event->changes, true)),
                    ])->values()->all(),
                ];
            })->values()->all(),
        ];
    }

    /** @return array<string,array{name:string,company:string,side:string}> people on the contract who may own a risk */
    private function people(SiteContractSnapshot $contract): array
    {
        $now = now();
        $groups = [['owner', $contract->ownerCompanyId, self::OWNER_ROLES], ['contractor', $contract->awardedCompanyId, self::CONTRACTOR_ROLES]];
        foreach ($this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, Carbon::instance($now)) as $companyId) {
            $groups[] = ['consultant', $companyId, self::CONSULTANT_ROLES];
        }
        $people = [];
        foreach ($groups as [$side, $companyId, $roles]) {
            $ids = $this->grants->activeCandidateCustomerAccountIdsForContractAction($companyId, $contract->projectId, $contract->id, 'contract.read', $roles, $now);
            $company = (string) (DB::table('companies')->where('id', $companyId)->value('label') ?? '');
            foreach ($this->names($ids) as $id => $name) {
                $people[$id] = ['name' => $name, 'company' => $company, 'side' => $side];
            }
        }
        uasort($people, static fn (array $a, array $b): int => [$a['side'], $a['name']] <=> [$b['side'], $b['name']]);

        return $people;
    }

    private function isCloser(object $account, SiteContractSnapshot $contract): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($account->company_id === $contract->ownerCompanyId) {
            return $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::None, now(), self::OWNER_CLOSERS, phase: 'Execution',
            ));
        }

        return $account->company_id !== $contract->awardedCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::Execution, now(), self::CONSULTANT_CLOSERS, phase: 'Execution',
            ));
    }

    /**
     * @param  list<mixed>  $ids
     * @return array<string,string>
     */
    private function names(array $ids): array
    {
        $ids = array_values(array_unique(array_filter($ids, 'is_string')));

        return $ids === [] ? [] : DB::table('customer_accounts')->whereIn('id', $ids)->orderBy('label')->pluck('label', 'id')->map(static fn (mixed $v): string => (string) $v)->all();
    }

    /** @param  array<string,mixed>  $changes */
    private function event(string $riskId, string $contractId, string $action, array $changes, object $account, Carbon $at): void
    {
        DB::table('contract_risk_events')->insert([
            'id' => (string) Str::uuid(), 'risk_id' => $riskId, 'contract_id' => $contractId, 'action' => $action,
            'changes' => json_encode($changes, JSON_THROW_ON_ERROR), 'by_customer_account_id' => $account->id,
            'by_company_id' => $account->company_id, 'occurred_at' => $at,
        ]);
    }
}
