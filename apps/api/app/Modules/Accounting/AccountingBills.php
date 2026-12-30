<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Part 2 of spec 370: supplier bills and monthly wages, their approval and their payments. */
final readonly class AccountingBills
{
    private const KEYS = ['id', 'kind', 'placeId', 'supplierName', 'taxNumber', 'billNumber', 'billDate', 'dueDate', 'lines', 'vatMinor', 'deductionMinor', 'asOrdered', 'hasArrived', 'checkNote', 'recordVersion'];

    private const MAX_LINES = 20;

    private const LIST_LIMIT = 300;

    private const CHEQUE_YEARS = 5;

    public function __construct(
        private AccountingDesk $desk,
        private AccountingAccess $access,
        private AccountingPlaces $places,
        private AccountingEntries $entries,
        private AccountingFiles $files,
    ) {}

    /** @return array<string,mixed> */
    public function index(User $user): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null || ! $viewer->seesAnyMoney()) {
            return ['status' => 'inaccessible'];
        }
        $settings = $this->desk->settings($viewer->companyId);
        if ($settings === null) {
            return ['status' => 'notStarted'];
        }
        $places = $this->places->visible($viewer);
        $rows = DB::table('accounting_bills')->where('company_id', $viewer->companyId)
            ->where(fn ($query) => $query->whereIn('place_id', array_keys($places))->when($viewer->seesCompanyBooks(), fn ($query) => $query->orWhereNull('place_id')))
            ->orderByRaw("FIELD(state, 'waiting', 'sent-back', 'draft', 'approved', 'cancelled')")->orderBy('due_date')->limit(self::LIST_LIMIT)->get();
        $paid = $this->paid($rows->pluck('id')->all());
        $promised = $this->promised($rows->pluck('id')->all());
        $withPaper = $this->files->owners('bill', $rows->pluck('id')->all());

        return ['status' => 'ready', 'result' => [
            'today' => AccountingInput::today(),
            'places' => array_values($places),
            'accounts' => $viewer->isAccountant ? $this->costAccounts($viewer->companyId) : [],
            'canEnter' => $viewer->isAccountant,
            'bills' => $rows->map(fn (object $bill): array => $this->present($bill, $viewer, $settings, $paid[$bill->id] ?? 0, $promised[$bill->id] ?? 0) + ['hasPaper' => in_array($bill->id, $withPaper, true)])->values()->all(),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $billId): array
    {
        $viewer = $this->desk->viewer($user);
        $settings = $viewer === null ? null : $this->desk->settings($viewer->companyId);
        $bill = $viewer === null ? null : $this->find($viewer, $billId);
        if ($viewer === null || $settings === null || $bill === null) {
            return ['status' => 'inaccessible'];
        }
        $payments = DB::table('accounting_bill_payments')->where('bill_id', $bill->id)->orderBy('paid_on')->orderBy('created_at')->get();
        $files = $this->files->listed($viewer->companyId, [$bill->id, ...$payments->pluck('id')->all()]);
        $directors = $bill->state === 'waiting' ? array_diff($this->access->directors($viewer->companyId, $this->places->isContract($bill->place_id) ? $bill->place_id : null), [$bill->entered_by_account_id]) : [];

        return ['status' => 'ready', 'result' => $this->present($bill, $viewer, $settings, $this->paid([$bill->id])[$bill->id] ?? 0, $this->promised([$bill->id])[$bill->id] ?? 0) + [
            'lines' => DB::table('accounting_bill_lines as line')->join('accounting_accounts as account', 'account.id', '=', 'line.account_id')->where('line.bill_id', $bill->id)->orderBy('line.id')
                ->get(['line.account_id', 'line.description', 'line.amount_minor', 'account.name_ar', 'account.name_en'])
                ->map(static fn (object $line): array => ['accountId' => (string) $line->account_id, 'accountNameAr' => $line->name_ar, 'accountNameEn' => $line->name_en,
                    'description' => $line->description, 'amountMinor' => (int) $line->amount_minor])->values()->all(),
            'payments' => $payments->map(static fn (object $payment): array => ['id' => (string) $payment->id, 'paidOn' => $payment->paid_on, 'dueOn' => $payment->due_on, 'amountMinor' => (int) $payment->amount_minor,
                'method' => $payment->method, 'reference' => $payment->reference, 'cancelled' => $payment->cancelled_at !== null, 'cancelReason' => $payment->cancel_reason,
                'files' => $files[$payment->id] ?? []])->values()->all(),
            'files' => $files[$bill->id] ?? [],
            'history' => $this->desk->history($viewer->companyId, 'bill', (string) $bill->id),
            'nobodyCanApprove' => $bill->state === 'waiting' && $this->needsDirector($bill, $settings) && $directors === [],
        ]];
    }

    /**
     * Enters a bill, or changes one that is not waiting or approved.
     *
     * @return array<string,mixed>
     */
    public function save(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($input): array {
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            $bill = $this->read($viewer, $input);
            if ($bill === null) {
                return ['status' => 'invalid'];
            }
            [$values, $lines] = $bill;
            $row = DB::table('accounting_bills')->where('id', $input['id'])->first();
            if ($row !== null && $row->company_id !== $viewer->companyId) {
                return ['status' => 'invalid'];
            }
            // The same new bill sent twice, for example after a lost answer, is one bill.
            if ($row !== null && $input['recordVersion'] === 0) {
                return $row->entered_by_account_id === $viewer->accountId && (int) $row->record_version === 1 && (int) $row->payable_minor === $values['payable_minor']
                    ? AccountingDesk::saved((string) $row->id, 1) : ['status' => 'conflict'];
            }
            if ($row !== null && ! in_array($row->state, ['draft', 'sent-back'], true)) {
                return ['status' => 'wrongState'];
            }
            if ((int) ($row->record_version ?? 0) !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            if ($values['number_key'] !== null && DB::table('accounting_bills')->where('company_id', $viewer->companyId)->where('supplier_key', $values['supplier_key'])
                ->where('number_key', $values['number_key'])->where('state', '!=', 'cancelled')->where('id', '!=', $input['id'])->exists()) {
                return ['status' => 'duplicateBill'];
            }
            $values += ['entered_by_account_id' => $viewer->accountId, 'record_version' => $input['recordVersion'] + 1, 'updated_at' => now()];
            if ($row === null) {
                DB::table('accounting_bills')->insert($values + ['id' => $input['id'], 'company_id' => $viewer->companyId, 'state' => 'draft', 'created_at' => now()]);
            } else {
                DB::table('accounting_bills')->where('id', $row->id)->update($values);
                DB::table('accounting_bill_lines')->where('bill_id', $row->id)->delete();
            }
            DB::table('accounting_bill_lines')->insert(array_map(static fn (array $line): array => $line + ['bill_id' => $input['id']], $lines));
            $this->desk->record($viewer, 'bill', $input['id'], $row === null ? 'entered' : 'changed');

            return AccountingDesk::saved($input['id'], $input['recordVersion'] + 1);
        });
    }

    /**
     * send | approve | send-back | cancel.
     *
     * @return array<string,mixed>
     */
    public function step(User $user, string $billId, string $step, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($billId, $step, $input): array {
            $bill = $this->find($viewer, $billId);
            if ($bill === null) {
                return ['status' => 'inaccessible'];
            }
            $reason = AccountingInput::has($input, ['recordVersion', 'reason']) ? AccountingInput::text($input['reason'], 300) : false;
            if ($reason === false) {
                return ['status' => 'invalid'];
            }
            if ($input['recordVersion'] !== (int) $bill->record_version) {
                return ['status' => 'conflict'];
            }
            $refusal = match ($step) {
                'send' => $this->refuseSend($bill, $viewer),
                'approve', 'send-back' => $this->refuseDecision($bill, $viewer, $settings),
                default => $this->refuseCancel($bill, $viewer),
            };
            if ($refusal !== null) {
                return ['status' => $refusal];
            }
            if ($reason === null && ($step === 'send-back' || ($step === 'cancel' && $bill->state === 'approved'))) {
                return ['status' => 'reasonNeeded'];
            }
            if ($step === 'approve') {
                $this->entries->write($viewer->companyId, $this->entry($bill));
            }
            if ($step === 'cancel' && $bill->state === 'approved') {
                $this->entries->reverse($viewer->companyId, 'bill:'.$bill->id);
            }
            DB::table('accounting_bills')->where('id', $bill->id)->update(match ($step) {
                'send' => ['state' => 'waiting', 'sent_at' => now(), 'decision_reason' => null],
                'approve' => ['state' => 'approved', 'decided_by_account_id' => $viewer->accountId, 'decided_at' => now()],
                'send-back' => ['state' => 'sent-back', 'decided_by_account_id' => $viewer->accountId, 'decided_at' => now(), 'decision_reason' => $reason],
                default => ['state' => 'cancelled', 'decision_reason' => $reason],
            } + ['record_version' => (int) $bill->record_version + 1, 'updated_at' => now()]);
            $this->desk->record($viewer, 'bill', (string) $bill->id, ['send' => 'sent', 'approve' => 'approved', 'send-back' => 'sent-back'][$step] ?? 'cancelled', $reason);

            return AccountingDesk::saved((string) $bill->id, (int) $bill->record_version + 1);
        });
    }

    /**
     * Records money the company has already paid, or a cheque it has given. The app moves no money. A cheque with a later
     * date pays the bill on that day, and its entry carries that day.
     *
     * @return array<string,mixed>
     */
    public function pay(User $user, string $billId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($billId, $input): array {
            $bill = $this->find($viewer, $billId);
            if ($bill === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['id', 'paidOn', 'dueOn', 'amountMinor', 'method', 'reference']) || ! AccountingInput::uuid($input['id'])
                || ! AccountingInput::minor($input['amountMinor'], 1) || ! in_array($input['method'], ['transfer', 'cheque'], true)) {
                return ['status' => 'invalid'];
            }
            $paidOn = AccountingInput::pastDate($input['paidOn']);
            $reference = AccountingInput::text($input['reference'], 80);
            $dueOn = $input['dueOn'] === null ? null : AccountingInput::date($input['dueOn']);
            if ($paidOn === null || $reference === false
                || ($input['dueOn'] !== null && ($dueOn === null || $input['method'] !== 'cheque' || $dueOn <= $paidOn || $dueOn > self::latestCheque($paidOn)))) {
                return ['status' => 'invalid'];
            }
            $before = DB::table('accounting_bill_payments')->where('id', $input['id'])->first();
            if ($before !== null) {
                return $before->bill_id === $bill->id && (int) $before->amount_minor === $input['amountMinor'] ? AccountingDesk::saved((string) $before->id, 1) : ['status' => 'conflict'];
            }
            if ($bill->state !== 'approved') {
                return ['status' => 'wrongState'];
            }
            if ($input['amountMinor'] > (int) $bill->payable_minor - $this->settled((string) $bill->id)) {
                return ['status' => 'tooMuch'];
            }
            DB::table('accounting_bill_payments')->insert(['id' => $input['id'], 'bill_id' => $bill->id, 'company_id' => $viewer->companyId, 'paid_on' => $paidOn, 'due_on' => $dueOn,
                'amount_minor' => $input['amountMinor'], 'method' => $input['method'], 'reference' => $reference, 'entered_by_account_id' => $viewer->accountId, 'created_at' => now(), 'updated_at' => now()]);
            $accounts = $this->entries->accounts($viewer->companyId);
            $this->entries->write($viewer->companyId, AccountingEntries::draft($bill->place_id, $dueOn ?? $paidOn, 'bill-payment', 'payment:'.$input['id'], $reference ?? $bill->bill_number, $bill->supplier_name, [
                [$accounts[$bill->kind === 'wages' ? 'wages' : 'suppliers'], $input['amountMinor'], 0], [$accounts['bank'], 0, $input['amountMinor']],
            ]));
            $this->desk->record($viewer, 'bill', (string) $bill->id, 'paid');

            return AccountingDesk::saved($input['id'], 1);
        });
    }

    /**
     * A payment written by mistake.
     *
     * @return array<string,mixed>
     */
    public function cancelPayment(User $user, string $paymentId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($paymentId, $input): array {
            $payment = DB::table('accounting_bill_payments')->where('id', $paymentId)->where('company_id', $viewer->companyId)->first();
            if ($payment === null || $this->find($viewer, (string) $payment->bill_id) === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            $reason = AccountingInput::has($input, ['reason']) ? AccountingInput::text($input['reason'], 300) : false;
            if (! is_string($reason)) {
                return ['status' => $reason === null ? 'reasonNeeded' : 'invalid'];
            }
            if ($payment->cancelled_at !== null) {
                return ['status' => 'wrongState'];
            }
            if (DB::table('accounting_bank_matches')->where('company_id', $viewer->companyId)->where('book_key', 'payment:'.$payment->id)->exists()) {
                return ['status' => 'onStatement'];
            }
            DB::table('accounting_bill_payments')->where('id', $payment->id)->update(['cancelled_at' => now(), 'cancel_reason' => $reason, 'updated_at' => now()]);
            $this->entries->reverse($viewer->companyId, 'payment:'.$payment->id);
            $this->desk->record($viewer, 'bill', (string) $payment->bill_id, 'payment-cancelled', $reason);

            return AccountingDesk::saved((string) $payment->id, 2);
        });
    }

    /** A bill this person may see. */
    public function find(AccountingViewer $viewer, string $billId): ?object
    {
        $bill = DB::table('accounting_bills')->where('id', $billId)->where('company_id', $viewer->companyId)->first();

        return $bill !== null && $viewer->seesMoneyOf($bill->place_id, $this->places->isContract($bill->place_id)) ? $bill : null;
    }

    public function mayApprove(object $bill, AccountingViewer $viewer, object $settings): bool
    {
        return $this->refuseDecision($bill, $viewer, $settings) === null;
    }

    /**
     * What is paid today. A dated cheque counts from its day.
     *
     * @param  list<string>  $billIds
     * @return array<string,int>
     */
    public function paid(array $billIds): array
    {
        return $this->payments($billIds, static fn (Builder $query) => $query->where(static fn (Builder $either) => $either->whereNull('due_on')->orWhere('due_on', '<=', AccountingInput::today())));
    }

    /**
     * Cheques given with a day that has not come.
     *
     * @param  list<string>  $billIds
     * @return array<string,int>
     */
    private function promised(array $billIds): array
    {
        return $this->payments($billIds, static fn (Builder $query) => $query->where('due_on', '>', AccountingInput::today()));
    }

    /** Paid or promised: this much cannot be paid again. */
    private function settled(string $billId): int
    {
        return ($this->paid([$billId])[$billId] ?? 0) + ($this->promised([$billId])[$billId] ?? 0);
    }

    /** A typing mistake in the year is caught here. It is no legal limit. */
    private static function latestCheque(string $paidOn): string
    {
        return CarbonImmutable::parse($paidOn)->addYears(self::CHEQUE_YEARS)->toDateString();
    }

    /**
     * @param  list<string>  $billIds
     * @param  Closure(Builder):Builder  $which
     * @return array<string,int>
     */
    private function payments(array $billIds, Closure $which): array
    {
        return $billIds === [] ? [] : $which(DB::table('accounting_bill_payments')->whereIn('bill_id', $billIds)->whereNull('cancelled_at'))
            ->groupBy('bill_id')->selectRaw('bill_id, SUM(amount_minor) as total')->pluck('total', 'bill_id')->map(static fn (mixed $total): int => (int) $total)->all();
    }

    /** @return list<array<string,mixed>> */
    public function costAccounts(string $companyId): array
    {
        return DB::table('accounting_accounts')->where('company_id', $companyId)->where('group_name', 'cost')->where('is_active', true)->orderBy('sort_order')->get()
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'costLine' => $row->cost_line, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en])->values()->all();
    }

    private function needsDirector(object $bill, object $settings): bool
    {
        return $settings->director_limit_minor === null || (int) $bill->payable_minor > (int) $settings->director_limit_minor;
    }

    private function refuseSend(object $bill, AccountingViewer $viewer): ?string
    {
        if (! $viewer->isAccountant) {
            return 'denied';
        }
        if (! in_array($bill->state, ['draft', 'sent-back'], true)) {
            return 'wrongState';
        }
        if ($bill->kind === 'supplier' && $this->files->owners('bill', [$bill->id]) === []) {
            return 'fileNeeded';
        }

        return $bill->kind === 'supplier' && ! ($bill->as_ordered && $bill->has_arrived) && $bill->check_note === null ? 'reasonNeeded' : null;
    }

    private function refuseDecision(object $bill, AccountingViewer $viewer, object $settings): ?string
    {
        if ($bill->state !== 'waiting') {
            return 'wrongState';
        }
        if ($bill->entered_by_account_id === $viewer->accountId) {
            return 'ownRecord';
        }
        if ($viewer->directs($bill->place_id, $this->places->isContract($bill->place_id))) {
            return null;
        }

        return $this->needsDirector($bill, $settings) ? 'needsDirector' : null;
    }

    private function refuseCancel(object $bill, AccountingViewer $viewer): ?string
    {
        if ($bill->state === 'cancelled') {
            return 'wrongState';
        }
        if ($bill->state !== 'approved') {
            return $viewer->isAccountant ? null : 'denied';
        }
        // An approved bill is undone by someone other than the person who entered it, and only while nothing is paid.
        if (! $viewer->isAccountant && ! $viewer->directs($bill->place_id, $this->places->isContract($bill->place_id))) {
            return 'denied';
        }
        if ($bill->entered_by_account_id === $viewer->accountId) {
            return 'ownRecord';
        }

        return $this->settled((string) $bill->id) > 0 ? 'hasPayments' : null;
    }

    /** @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>} */
    private function entry(object $bill): array
    {
        $accounts = $this->entries->accounts((string) $bill->company_id);
        $lines = DB::table('accounting_bill_lines')->where('bill_id', $bill->id)->orderBy('id')->get()
            ->map(static fn (object $line): array => [(string) $line->account_id, (int) $line->amount_minor, 0])->values()->all();

        return AccountingEntries::draft($bill->place_id, (string) $bill->bill_date, $bill->kind === 'wages' ? 'wages' : 'bill', 'bill:'.$bill->id, $bill->bill_number, $bill->supplier_name, [
            ...$lines,
            [$accounts['vat-in'], (int) $bill->vat_minor, 0],
            [$accounts[$bill->kind === 'wages' ? 'wages' : 'suppliers'], 0, (int) $bill->payable_minor],
            [$accounts['deductions-due'], 0, (int) $bill->deduction_minor],
        ]);
    }

    /** @return array{0:array<string,mixed>,1:list<array{account_id:string,description:string,amount_minor:int}>}|null */
    private function read(AccountingViewer $viewer, mixed $input): ?array
    {
        if (! AccountingInput::has($input, self::KEYS) || ! AccountingInput::uuid($input['id']) || ! in_array($input['kind'], ['supplier', 'wages'], true)
            || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0 || ! is_bool($input['asOrdered']) || ! is_bool($input['hasArrived'])
            || ! AccountingInput::minor($input['vatMinor']) || ! AccountingInput::minor($input['deductionMinor'])
            || ! is_array($input['lines']) || ! array_is_list($input['lines']) || $input['lines'] === [] || count($input['lines']) > self::MAX_LINES) {
            return null;
        }
        $place = $input['placeId'];
        if ($place !== null && (! is_string($place) || ! ($this->places->all($viewer->companyId)[$place]['active'] ?? false))) {
            return null;
        }
        $wages = $input['kind'] === 'wages';
        $supplier = AccountingInput::text($input['supplierName'], 160);
        $number = AccountingInput::text($input['billNumber'], 60);
        $tax = AccountingInput::text($input['taxNumber'], 40);
        $note = AccountingInput::text($input['checkNote'], 300);
        $billDate = AccountingInput::pastDate($input['billDate']);
        $dueDate = AccountingInput::date($input['dueDate']);
        if ($tax === false || $note === false || $billDate === null || $dueDate === null || $dueDate < $billDate
            || ($wages ? $supplier !== null || $number !== null || $tax !== null || $input['vatMinor'] !== 0 : ! is_string($supplier) || ! is_string($number))) {
            return null;
        }
        $accounts = array_column($this->costAccounts($viewer->companyId), 'costLine', 'id');
        $lines = [];
        $net = 0;
        foreach ($input['lines'] as $line) {
            $words = AccountingInput::has($line, ['accountId', 'description', 'amountMinor']) ? AccountingInput::text($line['description'], 200) : null;
            if (! is_string($words) || ! is_string($line['accountId']) || ! isset($accounts[$line['accountId']]) || ! AccountingInput::minor($line['amountMinor'], 1)
                || ($accounts[$line['accountId']] === AccountingSetup::OFFICE_LINE) !== ($place === null)) {
                return null;
            }
            $net += $line['amountMinor'];
            $lines[] = ['account_id' => $line['accountId'], 'description' => $words, 'amount_minor' => $line['amountMinor']];
        }
        $payable = $net + $input['vatMinor'] - $input['deductionMinor'];
        if ($payable < 1 || $net + $input['vatMinor'] > AccountingInput::MAX_MINOR) {
            return null;
        }

        return [[
            'place_id' => $place, 'kind' => $input['kind'], 'supplier_name' => $supplier, 'supplier_key' => is_string($supplier) ? AccountingInput::key($supplier) : null, 'tax_number' => $tax,
            'bill_number' => $number, 'number_key' => is_string($number) ? AccountingInput::key($number) : null, 'bill_date' => $billDate, 'due_date' => $dueDate, 'net_minor' => $net,
            'vat_minor' => $input['vatMinor'], 'deduction_minor' => $input['deductionMinor'], 'payable_minor' => $payable,
            'as_ordered' => ! $wages && $input['asOrdered'], 'has_arrived' => ! $wages && $input['hasArrived'], 'check_note' => $note,
        ], $lines];
    }

    /** @return array<string,mixed> */
    private function present(object $bill, AccountingViewer $viewer, object $settings, int $paid, int $promised): array
    {
        $open = in_array($bill->state, ['draft', 'sent-back'], true);
        $left = $bill->state === 'approved' ? (int) $bill->payable_minor - $paid : 0;

        return [
            'id' => (string) $bill->id, 'kind' => $bill->kind, 'state' => $bill->state, 'placeId' => $bill->place_id, 'supplierName' => $bill->supplier_name, 'taxNumber' => $bill->tax_number,
            'billNumber' => $bill->bill_number, 'billDate' => $bill->bill_date, 'dueDate' => $bill->due_date, 'netMinor' => (int) $bill->net_minor, 'vatMinor' => (int) $bill->vat_minor,
            'deductionMinor' => (int) $bill->deduction_minor, 'payableMinor' => (int) $bill->payable_minor, 'paidMinor' => $paid, 'leftMinor' => $left, 'chequeMinor' => $promised,
            'late' => $left > $promised && $bill->due_date < AccountingInput::today(), 'asOrdered' => (bool) $bill->as_ordered, 'hasArrived' => (bool) $bill->has_arrived,
            'checkNote' => $bill->check_note, 'reason' => $bill->decision_reason, 'needsDirector' => $bill->state === 'waiting' && $this->needsDirector($bill, $settings),
            'isMine' => $bill->entered_by_account_id === $viewer->accountId, 'recordVersion' => (int) $bill->record_version,
            'can' => [
                'edit' => $viewer->isAccountant && $open, 'send' => $viewer->isAccountant && $open, 'decide' => $this->mayApprove($bill, $viewer, $settings),
                'cancel' => $this->refuseCancel($bill, $viewer) === null, 'pay' => $viewer->isAccountant && $left > $promised,
            ],
        ];
    }
}
