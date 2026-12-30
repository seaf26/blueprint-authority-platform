<?php

namespace App\Modules\Accounting;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Support\Facades\DB;

/** The first page of the books and the bell (spec 370): what this person can open, and what waits for them. No amounts. */
final readonly class AccountingOverview
{
    private const PATH = '/dashboard/company/accounting';

    private const PAGES = [
        'write-codes' => '/accounts', 'approve-list' => '/accounts', 'approve-bills' => '/bills', 'bills-sent-back' => '/bills', 'approve-budgets' => '/costs', 'budgets-sent-back' => '/costs',
        'petty-waiting' => '/petty-cash', 'petty-answered' => '/petty-cash', 'split-certificates' => '/money-due',
        'confirm-bank' => '/bank', 'bank-sent-back' => '/bank',
    ];

    /** An answer about petty cash stays in the bell this long. */
    private const ANSWERED_DAYS = 14;

    public function __construct(
        private AccountingDesk $desk,
        private AccountingAccess $access,
        private AccountingSetup $setup,
        private AccountingPlaces $places,
        private AccountingBills $bills,
        private PettyCash $petty,
        private MoneyDue $due,
        private BankMatching $bank,
    ) {}

    /** @return array<string,mixed> */
    public function show(User $user): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $settings = $this->desk->settings($viewer->companyId);
        $holdsCash = $settings !== null && $this->petty->visibleFloats($viewer) !== [];
        if (! $viewer->seesAnyMoney() && $viewer->siteManagerContracts === [] && ! $holdsCash) {
            return ['status' => 'inaccessible'];
        }
        $names = DB::table('customer_accounts')->where('company_id', $viewer->companyId)->pluck('label', 'id');

        return ['status' => 'ready', 'result' => [
            'started' => $settings !== null, 'today' => AccountingInput::today(), 'canStart' => $settings === null && $viewer->isAccountant,
            'can' => [
                'keep' => $viewer->isAccountant, 'direct' => $viewer->isDirector(), 'seeBooks' => $viewer->seesCompanyBooks(), 'seeMoney' => $viewer->seesAnyMoney(),
                'seeCosts' => $viewer->seesAnyMoney() || $viewer->siteManagerContracts !== [], 'seePetty' => $viewer->seesAnyMoney() || $holdsCash,
            ],
            'settings' => $settings === null || ! $viewer->seesCompanyBooks() ? null : [
                'startDate' => $settings->start_date, 'directorLimitMinor' => $settings->director_limit_minor === null ? null : (int) $settings->director_limit_minor,
                'recordVersion' => (int) $settings->record_version, 'listVersion' => (int) $settings->list_version, 'listApproved' => $settings->list_approved_at !== null,
                'listApprovedBy' => $settings->list_approved_by === null ? null : ($names[$settings->list_approved_by] ?? null),
                'canApproveList' => $settings->list_approved_at === null && $viewer->isDirector() && $settings->list_changed_by !== $viewer->accountId,
            ],
            'accounts' => $settings === null || ! $viewer->seesCompanyBooks() ? [] : $this->setup->accounts($viewer->companyId),
            'outsideProjects' => $viewer->isAccountant ? array_values(array_filter($this->places->all($viewer->companyId), static fn (array $place): bool => $place['kind'] === 'outside')) : [],
            'waiting' => $settings === null ? [] : array_map(static fn (array $one): array => ['code' => $one['code'], 'count' => $one['count'], 'path' => self::PATH.self::PAGES[$one['code']]], $this->waiting($viewer, $settings)),
        ]];
    }

    /**
     * One line for each kind of work that waits. It is new again when another record joins it.
     *
     * @return list<array<string,mixed>>
     */
    public function bellItems(CustomerAccount $account): array
    {
        $settings = $this->desk->settings((string) $account->company_id);
        $viewer = $settings === null ? null : $this->access->forAccount($account);

        return $settings === null || $viewer === null ? [] : array_map(static fn (array $one): array => [
            'id' => $one['id'], 'key' => 'accounting:'.$one['code'].':'.$one['id'].':'.$one['mark'], 'kind' => 'accounting', 'code' => $one['code'], 'projectId' => null, 'projectLabel' => '',
            'targetPath' => self::PATH.self::PAGES[$one['code']], 'readAt' => null, 'occurredAt' => $one['at'],
        ], $this->waiting($viewer, $settings));
    }

    /** @return list<array{code:string,count:int,id:string,mark:string,at:string}> */
    private function waiting(AccountingViewer $viewer, object $settings): array
    {
        $company = $viewer->companyId;
        $lines = [];
        $add = static function (string $code, array $rows, string $time) use (&$lines): void {
            if ($rows === []) {
                return;
            }
            usort($rows, static fn (object $a, object $b): int => strcmp((string) $b->{$time}, (string) $a->{$time}));
            $lines[] = ['code' => $code, 'count' => count($rows), 'id' => (string) $rows[0]->id, 'mark' => substr(hash('sha256', (string) $rows[0]->{$time}), 0, 8), 'at' => (string) $rows[0]->{$time}];
        };

        // Until the Accountant writes the first code there is nothing for a Director to check.
        $hasCodes = DB::table('accounting_accounts')->where('company_id', $company)->whereNotNull('code')->exists();
        if (! $hasCodes && $viewer->isAccountant) {
            $lines[] = ['code' => 'write-codes', 'count' => 1, 'id' => $company, 'mark' => 'start', 'at' => (string) $settings->created_at];
        }
        if ($hasCodes && $settings->list_approved_at === null && $viewer->isDirector() && $settings->list_changed_by !== $viewer->accountId) {
            $lines[] = ['code' => 'approve-list', 'count' => 1, 'id' => $company, 'mark' => (string) $settings->list_version, 'at' => (string) $settings->updated_at];
        }
        if ($viewer->seesAnyMoney()) {
            $bills = DB::table('accounting_bills')->where('company_id', $company)->whereIn('state', ['waiting', 'sent-back'])->get();
            $add('approve-bills', $bills->filter(fn (object $bill): bool => $viewer->seesMoneyOf($bill->place_id, $this->places->isContract($bill->place_id))
                && $this->bills->mayApprove($bill, $viewer, $settings))->values()->all(), 'sent_at');
            $add('bills-sent-back', $bills->filter(static fn (object $bill): bool => $viewer->isAccountant && $bill->state === 'sent-back')->values()->all(), 'decided_at');

            $budgets = DB::table('accounting_budgets')->where('company_id', $company)->orderByDesc('version_number')->get()->unique('place_id');
            $add('approve-budgets', $budgets->filter(fn (object $budget): bool => $budget->state === 'waiting' && $budget->written_by_account_id !== $viewer->accountId
                && $viewer->directs((string) $budget->place_id, $this->places->isContract((string) $budget->place_id)))->values()->all(), 'created_at');
            $add('budgets-sent-back', $budgets->filter(static fn (object $budget): bool => $budget->state === 'sent-back' && $budget->written_by_account_id === $viewer->accountId)->values()->all(), 'decided_at');
        }
        if ($viewer->seesCompanyBooks()) {
            $statements = DB::table('accounting_bank_statements')->where('company_id', $company)->whereIn('state', ['matching', 'waiting'])->get();
            $add('confirm-bank', $statements->filter(fn (object $one): bool => $this->bank->mayConfirm($viewer, $one))->values()->all(), 'sent_at');
            $add('bank-sent-back', $statements->filter(static fn (object $one): bool => $viewer->isAccountant && $one->state === 'matching' && $one->decision_reason !== null)->values()->all(), 'decided_at');
        }
        if ($viewer->isAccountant) {
            $add('petty-waiting', DB::table('accounting_petty_moves as move')->join('accounting_floats as float', 'float.id', '=', 'move.float_id')->where('move.company_id', $company)
                ->where('move.state', 'waiting')->where('float.holder_account_id', '!=', $viewer->accountId)->get(['move.id', 'move.created_at'])->all(), 'created_at');
            $unsplit = array_values(array_filter($this->due->certificates($company, array_keys($this->places->all($company))), static fn (array $one): bool => $one['split'] === null));
            if ($unsplit !== []) {
                $last = end($unsplit);
                $lines[] = ['code' => 'split-certificates', 'count' => count($unsplit), 'id' => $last['id'], 'mark' => 'new', 'at' => $last['approvedOn'].' 00:00:00'];
            }
        }
        $mine = array_map(static fn (object $float): string => (string) $float->id, array_filter($this->petty->visibleFloats($viewer), static fn (object $float): bool => $float->holder_account_id === $viewer->accountId));
        if ($mine !== []) {
            // Refused receipts, and money given: the holder should know at once.
            $add('petty-answered', DB::table('accounting_petty_moves')->whereIn('float_id', $mine)->where('entered_by_account_id', $viewer->accountId)->whereNotNull('decided_at')
                ->where(fn ($query) => $query->where('state', 'refused')->orWhere('kind', 'top-up'))->where('decided_at', '>=', now()->subDays(self::ANSWERED_DAYS))->get(['id', 'decided_at'])->all(), 'decided_at');
        }

        return $lines;
    }
}
