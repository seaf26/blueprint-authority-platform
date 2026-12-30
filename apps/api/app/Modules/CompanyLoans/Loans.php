<?php

namespace App\Modules\CompanyLoans;

use App\Models\User;
use App\Modules\CompanyLeave\LeaveDays;
use App\Modules\CompanyLeave\LeaveValues;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Loans and advances (spec 379): asked, checked by HR, approved by a director, recorded as paid, and followed until
 * nothing is left. The app moves no money and takes nothing from a salary; it keeps the record.
 */
final readonly class Loans
{
    private const LIMIT = 300;

    /** The first instalment is at most this many months ahead. */
    private const MONTHS_AHEAD = 12;

    public function __construct(
        private LoanAccess $access,
        private LoanBook $book,
        private LoanRules $rules,
        private LoanHistory $history,
        private LeaveDays $names,
        private CompanyPeopleAccess $people,
    ) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $readsAll = LoanAccess::readsAll($viewer);
        $person = $viewer['personId'] === null ? null : $this->names->person($viewer['companyId'], $viewer['personId']);
        $work = $this->work($viewer);
        $list = fn (array $loans): array => array_map($this->present(...), array_slice(array_values($loans), 0, self::LIMIT));
        $mine = $person === null ? [] : $this->book->read($this->book->loans($viewer['companyId'])->where('loan.person_id', $person->id)->orderByDesc('loan.created_at')->orderBy('loan.id')->limit(50));
        $others = fn (array $states): Builder => $this->book->loans($viewer['companyId'])->whereIn('loan.state', $states)->orderByDesc('loan.updated_at')->orderBy('loan.id')->limit(self::LIMIT);

        return ['status' => 'ok', 'data' => [
            'thisMonth' => $this->people->today()->format('Y-m'), 'hasRules' => $this->rules->inForce($viewer['companyId']) !== null, 'rulesWait' => $this->rules->toDecide($viewer) !== null,
            'readsAll' => $readsAll, 'readsRules' => $viewer['isHr'] || $viewer['isDirector'],
            'me' => $person === null ? null : [
                'personId' => (string) $person->id, 'loans' => $list($mine),
                'mayAsk' => $this->works($person) && array_filter($mine, static fn (object $loan): bool => in_array($loan->state, LoanBook::OPEN, true)) === [],
            ],
            'askFor' => $viewer['isHr'] ? $this->withoutSignIn($viewer['companyId']) : [],
            'toCheck' => $list($work['asked']), 'toApprove' => $list($work['checked']), 'toPay' => $list($work['approved']), 'toRecord' => $list($work['toRecord']),
            // Everything that is not finished, and the latest that is.
            'current' => $readsAll ? $list($this->book->read($others([...LoanBook::OPEN, 'running']))) : [],
            'ended' => $readsAll ? array_slice($list($this->book->read($others(['closed', 'refused', 'withdrawn']))), 0, 50) : [],
        ]];
    }

    /**
     * What waits for this reader. A person with no part in it never causes a read.
     *
     * @param  array{accountId:string,companyId:string,isHr:bool,isDirector:bool,isPayer:bool}  $viewer
     * @return array{asked:list<object>,checked:list<object>,approved:list<object>,toRecord:list<object>}
     */
    public function work(array $viewer): array
    {
        $work = ['asked' => [], 'checked' => [], 'approved' => [], 'toRecord' => []];
        if (! LoanAccess::readsAll($viewer)) {
            return $work;
        }
        $parts = $this->access->parts($viewer['companyId']);
        foreach ($this->book->read($this->book->loans($viewer['companyId'])->whereIn('loan.state', [...LoanBook::OPEN, 'running'])->orderBy('loan.created_at')->orderBy('loan.id')) as $loan) {
            $kind = $loan->state === 'running' ? 'toRecord' : $loan->state;
            if (($kind !== 'toRecord' || $loan->to_record !== []) && in_array($viewer['accountId'], LoanAccess::next($parts, $loan), true)) {
                $work[$kind][] = $loan;
            }
        }

        return $work;
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $loanId): array
    {
        $viewer = $this->access->viewer($user);
        $loan = $viewer === null ? null : $this->book->one($viewer['companyId'], $loanId);
        if ($loan === null || ! $this->mayRead($viewer, $loan)) {
            return ['status' => 'inaccessible'];
        }
        $parts = $this->access->parts($viewer['companyId']);
        $next = LoanAccess::next($parts, $loan);
        $isNext = in_array($viewer['accountId'], $next, true);
        $isApprover = in_array($viewer['accountId'], LoanAccess::approvers($parts, $loan->person_account, $loan->checked_by_account_id), true);
        $isMe = $viewer['personId'] === $loan->person_id;
        // Money people see the loan, never why somebody needs it.
        $readsWhy = $isMe || $viewer['isHr'] || $viewer['isDirector'];
        $rules = $this->rules->inForce($viewer['companyId']);
        $pay = $loan->pay_encrypted === null ? null : (int) Crypt::decryptString($loan->pay_encrypted);
        $others = $this->book->others($loan);
        $entries = $this->book->entries($loanId);
        $history = array_map(static fn (array $line): array => $readsWhy ? $line : [...$line, 'reason' => null], $this->history->of($loanId));

        return ['status' => 'ok', 'data' => [
            ...$this->present($loan), 'isMe' => $isMe, 'thisMonth' => $this->people->today()->format('Y-m'), 'today' => $this->people->today()->toDateString(),
            'approvedOn' => $loan->approved_at === null ? null : $this->dayOf($loan->approved_at),
            'reason' => $readsWhy && $loan->reason_encrypted !== null ? Crypt::decryptString($loan->reason_encrypted) : null,
            'answer' => $readsWhy && $loan->answer_encrypted !== null ? Crypt::decryptString($loan->answer_encrypted) : null,
            'payMinor' => $pay, 'mostMinor' => $rules === null ? null : LoanPlan::most($rules, $pay), 'hasRules' => $rules !== null, 'needsPay' => $rules !== null && $rules->most_share !== null,
            'mostShare' => $rules?->most_share === null ? null : (int) $rules->most_share, 'mostAmountMinor' => $rules?->most_minor === null ? null : (int) $rules->most_minor,
            'coming' => array_map(static fn (string $month, int $amount): array => ['month' => $month, 'amountMinor' => $amount, 'othersMinor' => $others[$month] ?? 0], array_keys($loan->coming), $loan->coming),
            'others' => array_map(static fn (string $month, int $amount): array => ['month' => $month, 'amountMinor' => $amount], array_keys($others), $others),
            'entries' => $entries, 'waitsFor' => in_array($loan->state, LoanBook::OPEN, true) ? $this->names->labels($next) : [],
            'mayCheck' => $loan->state === 'asked' && $isNext, 'mayApprove' => $loan->state === 'checked' && $isNext,
            'mayRefuse' => ($loan->state === 'asked' && $isNext) || (in_array($loan->state, ['checked', 'approved'], true) && $isApprover),
            'maySendBack' => in_array($loan->state, ['checked', 'approved'], true) && $isApprover, 'mayWithdraw' => in_array($loan->state, LoanBook::OPEN, true) && $this->mayWithdraw($viewer, $loan),
            'mayPay' => $loan->state === 'approved' && $isNext, 'mayUndoPaid' => $loan->state === 'running' && $isNext && $this->live($entries) === [],
            'mayRecord' => $loan->state === 'running' && $isNext, 'mayTakeOut' => in_array($loan->state, ['running', 'closed'], true) && $isNext,
            'history' => $history,
        ]];
    }

    /** @return array<string,mixed> */
    public function ask(User $user, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ($viewer['personId'] === null && ! $viewer['isHr'])) {
            return ['status' => 'inaccessible'];
        }
        if (! PeopleValues::hasExactly($value, ['amountMinor', 'months', 'personId', 'reason']) || ! PeopleValues::isUuid($value['personId'])) {
            return ['status' => 'invalid'];
        }
        $person = $this->names->person($viewer['companyId'], $value['personId']);
        // HR writes only for somebody who has no sign-in of their own.
        if ($person === null || ($viewer['personId'] !== $person->id && ! ($viewer['isHr'] && $person->customer_account_id === null))) {
            return ['status' => 'inaccessible'];
        }
        $reason = $value['reason'] === null ? null : PeopleValues::note($value['reason'], 500);
        if (($value['reason'] !== null && $reason === null) || ! LoanPlan::isAmount($value['amountMinor']) || ! is_int($value['months']) || ! LoanPlan::fits($value['amountMinor'], $value['months'])) {
            return ['status' => 'invalid'];
        }
        if (! $this->works($person)) {
            return ['status' => 'not-working'];
        }
        $parts = $this->access->parts($viewer['companyId']);
        $account = $person->customer_account_id;
        if (LoanAccess::checkers($parts, $account, $viewer['accountId']) === [] || LoanAccess::approvers($parts, $account, null) === [] || LoanAccess::payers($parts, $account) === []) {
            return ['status' => 'no-approver'];
        }
        $id = (string) Str::uuid();
        $isSaved = DB::transaction(function () use ($viewer, $person, $value, $reason, $id): bool {
            $this->names->lock((string) $person->id);
            if (DB::table('company_loans')->where('person_id', $person->id)->whereIn('state', LoanBook::OPEN)->exists()) {
                return false;
            }
            $now = now();
            DB::table('company_loans')->insert([
                'id' => $id, 'company_id' => $viewer['companyId'], 'person_id' => $person->id, 'amount_minor' => $value['amountMinor'], 'asked_months' => $value['months'], 'months' => $value['months'],
                'reason_encrypted' => $reason === null ? null : Crypt::encryptString($reason), 'state' => 'asked', 'entered_by_account_id' => $viewer['accountId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->history->record($viewer, 'asked', $id, ['amountMinor' => $value['amountMinor'], 'months' => $value['months']]);

            return true;
        }, 3);

        return $isSaved ? $this->show($user, $id) : ['status' => 'one-open'];
    }

    /**
     * HR sets the plan. The pay is asked for only when the company's limit is a share of it.
     *
     * @return array<string,mixed>
     */
    public function check(User $user, string $loanId, mixed $months, mixed $firstMonth, mixed $pay, int $version): array
    {
        return $this->change($user, $loanId, $version, 'asked', LoanAccess::next(...), function (object $loan, array $viewer) use ($months, $firstMonth, $pay): string|array {
            $rules = $this->rules->inForce((string) $loan->company_id);
            if ($rules === null) {
                return 'no-rules';
            }
            $thisMonth = $this->people->today()->format('Y-m');
            if (! is_int($months) || ! LoanPlan::fits((int) $loan->amount_minor, $months) || ! LoanPlan::isMonth($firstMonth) || $firstMonth < $thisMonth || $firstMonth > LoanPlan::after($thisMonth, self::MONTHS_AHEAD)
                || ($rules->most_share === null ? $pay !== null : ! LoanPlan::isAmount($pay))) {
                return 'invalid';
            }
            if ($this->isOver($loan, $months, $firstMonth, LoanPlan::most($rules, $pay))) {
                return 'over-limit';
            }

            return ['checked', [
                'state' => 'checked', 'months' => $months, 'first_month' => $firstMonth, 'pay_encrypted' => $pay === null ? null : Crypt::encryptString((string) $pay), 'answer_encrypted' => null,
                ...self::stamp('checked', $viewer),
            ], ['months' => $months, 'firstMonth' => $firstMonth], null];
        });
    }

    /** @return array<string,mixed> */
    public function approve(User $user, string $loanId, int $version): array
    {
        return $this->change($user, $loanId, $version, 'checked', LoanAccess::next(...), function (object $loan, array $viewer): string|array {
            $rules = $this->rules->inForce((string) $loan->company_id);
            // The limit may have changed since HR checked, and another loan may have been approved.
            $most = $rules === null ? null : LoanPlan::most($rules, $loan->pay_encrypted === null ? null : (int) Crypt::decryptString($loan->pay_encrypted));
            $first = max($loan->first_month, $this->people->today()->format('Y-m'));
            if ($most === null) {
                return 'check-again';
            }

            return $this->isOver($loan, (int) $loan->months, $first, $most) ? 'over-limit' : ['approved', ['state' => 'approved', 'first_month' => $first, ...self::stamp('approved', $viewer)], ['firstMonth' => $first], null];
        });
    }

    /**
     * HR stops a request that cannot go on; a director stops it until the money is paid.
     *
     * @return array<string,mixed>
     */
    public function refuse(User $user, string $loanId, mixed $reason, int $version): array
    {
        $who = static fn (array $parts, object $loan): array => $loan->state === 'approved' ? LoanAccess::approvers($parts, $loan->person_account, $loan->checked_by_account_id) : LoanAccess::next($parts, $loan);

        return $this->change($user, $loanId, $version, LoanBook::OPEN, $who, static function () use ($reason): string|array {
            $why = PeopleValues::note($reason, 500);

            return $why === null ? 'invalid' : ['refused', ['state' => 'refused', 'closed_at' => now(), 'answer_encrypted' => Crypt::encryptString($why)], null, $why];
        });
    }

    /** @return array<string,mixed> */
    public function sendBack(User $user, string $loanId, mixed $reason, int $version): array
    {
        $who = static fn (array $parts, object $loan): array => LoanAccess::approvers($parts, $loan->person_account, $loan->checked_by_account_id);

        return $this->change($user, $loanId, $version, ['checked', 'approved'], $who, static function () use ($reason): string|array {
            $why = PeopleValues::note($reason, 500);

            return $why === null ? 'invalid' : ['sent-back', [
                'state' => 'asked', 'answer_encrypted' => Crypt::encryptString($why), 'checked_by_account_id' => null, 'checked_at' => null, 'approved_by_account_id' => null, 'approved_at' => null,
            ], null, $why];
        });
    }

    /** @return array<string,mixed> */
    public function withdraw(User $user, string $loanId, int $version): array
    {
        return $this->change($user, $loanId, $version, LoanBook::OPEN, null, static fn (): array => ['withdrawn', ['state' => 'withdrawn', 'closed_at' => now()], null, null]);
    }

    /**
     * Records money that was already handed over. Paid later than planned, the plan moves with it.
     *
     * @return array<string,mixed>
     */
    public function pay(User $user, string $loanId, mixed $paidOn, int $version): array
    {
        return $this->change($user, $loanId, $version, 'approved', LoanAccess::next(...), function (object $loan, array $viewer) use ($paidOn): string|array {
            if (! LeaveValues::isRange($paidOn, $paidOn) || $paidOn < $this->dayOf($loan->approved_at) || $paidOn > $this->people->today()->toDateString()) {
                return 'invalid';
            }
            $first = max($loan->first_month, substr($paidOn, 0, 7));

            return ['paid', ['state' => 'running', 'paid_on' => $paidOn, 'first_month' => $first, ...self::stamp('paid', $viewer)], ['paidOn' => $paidOn, 'firstMonth' => $first], null];
        });
    }

    /** @return array<string,mixed> */
    public function undoPaid(User $user, string $loanId, mixed $reason, int $version): array
    {
        return $this->change($user, $loanId, $version, 'running', LoanAccess::next(...), function (object $loan) use ($reason): string|array {
            $why = PeopleValues::note($reason, 500);

            return match (true) {
                $this->live($this->book->entries((string) $loan->id)) !== [] => 'conflict',
                $why === null => 'invalid',
                default => ['paid-undone', ['state' => 'approved', 'paid_on' => null, 'paid_by_account_id' => null, 'paid_at' => null], null, $why],
            };
        });
    }

    /**
     * Records what came back: from a month's salary, by hand, or that nothing was taken in a month.
     *
     * @return array<string,mixed>
     */
    public function repay(User $user, string $loanId, mixed $entry, int $version): array
    {
        return $this->change($user, $loanId, $version, 'running', LoanAccess::next(...), function (object $loan, array $viewer) use ($entry): string|array {
            if (! PeopleValues::hasExactly($entry, ['amountMinor', 'day', 'kind', 'limitSeen', 'month', 'reason']) || ! is_bool($entry['limitSeen'])) {
                return 'invalid';
            }
            ['kind' => $kind, 'month' => $month, 'day' => $day, 'amountMinor' => $amount] = $entry;
            $today = $this->people->today();
            $why = $entry['reason'] === null ? null : PeopleValues::note($entry['reason'], 500);
            $isRight = match ($kind) {
                'salary' => $entry['reason'] === null && LoanPlan::isAmount($amount),
                'skipped' => $why !== null && $amount === 0,
                'hand' => $entry['reason'] === null && $month === null && LoanPlan::isAmount($amount) && LeaveValues::isRange($day, $day) && $day >= $loan->paid_on && $day <= $today->toDateString(),
                default => false,
            };
            // Nothing is taken before the plan starts, nor from a salary that is still to come.
            if (! $isRight || ($kind !== 'hand' && ($day !== null || ! LoanPlan::isMonth($month) || $month < $loan->first_month || $month > $today->format('Y-m')))) {
                return 'invalid';
            }
            if ($amount > $loan->left) {
                return 'more-than-left';
            }
            if ($kind !== 'hand' && DB::table('company_loan_repayments')->where('loan_id', $loan->id)->where('month', $month)->whereNull('taken_out_at')->exists()) {
                return 'recorded';
            }
            $rules = $this->rules->inForce((string) $loan->company_id);
            $most = $rules === null ? null : LoanPlan::most($rules, $loan->pay_encrypted === null ? null : (int) Crypt::decryptString($loan->pay_encrypted));
            // It already happened, so it can be written down; but not without seeing that it passes the limit.
            if ($kind === 'salary' && $most !== null && ! $entry['limitSeen'] && $this->book->takenIn((string) $loan->person_id, $month) + $amount > $most) {
                return 'limit-unseen';
            }
            DB::table('company_loan_repayments')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $loan->company_id, 'loan_id' => $loan->id, 'kind' => $kind, 'month' => $month, 'day' => $day, 'amount_minor' => $amount,
                'reason_encrypted' => $why === null ? null : Crypt::encryptString($why), 'entered_by_account_id' => $viewer['accountId'], 'created_at' => now(), 'updated_at' => now(),
            ]);

            return ['repaid', $amount === $loan->left ? ['state' => 'closed', 'closed_at' => now()] : [], ['kind' => $kind, 'month' => $month, 'day' => $day, 'amountMinor' => $amount], $why];
        });
    }

    /** @return array<string,mixed> */
    public function takeOut(User $user, string $loanId, mixed $entryId, mixed $reason, int $version): array
    {
        return $this->change($user, $loanId, $version, ['running', 'closed'], LoanAccess::next(...), static function (object $loan, array $viewer) use ($entryId, $reason): string|array {
            $why = PeopleValues::note($reason, 500);
            if ($why === null || ! PeopleValues::isUuid($entryId)) {
                return 'invalid';
            }
            $entry = DB::table('company_loan_repayments')->where('loan_id', $loan->id)->where('id', $entryId)->whereNull('taken_out_at')->first();
            if ($entry === null) {
                return 'conflict';
            }
            DB::table('company_loan_repayments')->where('id', $entryId)->update(['taken_out_by_account_id' => $viewer['accountId'], 'taken_out_at' => now(), 'updated_at' => now()]);

            return ['entry-taken-out', ['state' => 'running', 'closed_at' => null], ['kind' => $entry->kind, 'month' => $entry->month, 'day' => $entry->day, 'amountMinor' => (int) $entry->amount_minor], $why];
        });
    }

    /** @return array<string,mixed> */
    private function present(object $loan): array
    {
        return [
            'id' => (string) $loan->id, 'person' => LeaveDays::name((object) [...(array) $loan, 'id' => $loan->person_id]), 'hasLeft' => $loan->left_on !== null && $loan->left_on < $this->people->today()->toDateString(),
            'state' => $loan->state, 'amountMinor' => (int) $loan->amount_minor, 'askedMonths' => (int) $loan->asked_months, 'months' => (int) $loan->months, 'firstMonth' => $loan->first_month,
            'instalmentMinor' => $loan->instalment, 'paidOn' => $loan->paid_on, 'repaidMinor' => $loan->repaid, 'leftMinor' => $loan->left,
            'next' => $loan->coming === [] ? null : ['month' => array_key_first($loan->coming), 'amountMinor' => reset($loan->coming)], 'toRecord' => $loan->to_record,
            'askedAt' => $loan->created_at, 'recordVersion' => (int) $loan->record_version,
        ];
    }

    /**
     * One step on a loan, with the person locked so that two loans cannot both take the last of the limit.
     *
     * @param  string|list<string>  $states  the states this step belongs to
     * @param  (callable(array,object):list<string>)|null  $who  the accounts that may do it; null: whoever asked
     * @param  callable(object,array):(string|array{string,array<string,mixed>,array<string,mixed>|null,?string})  $step
     * @return array<string,mixed>
     */
    private function change(User $user, string $loanId, int $version, string|array $states, ?callable $who, callable $step): array
    {
        $viewer = $this->access->viewer($user);
        $loan = $viewer === null ? null : $this->book->one($viewer['companyId'], $loanId);
        if ($loan === null || ! $this->mayRead($viewer, $loan)) {
            return ['status' => 'inaccessible'];
        }
        $status = DB::transaction(function () use ($viewer, $loan, $version, $states, $who, $step): string {
            $this->names->lock((string) $loan->person_id);
            DB::table('company_loans')->where('id', $loan->id)->lockForUpdate()->value('id');
            $current = $this->book->one($viewer['companyId'], (string) $loan->id);
            if ($current === null || ! in_array($current->state, (array) $states, true)) {
                return 'conflict';
            }
            $may = $who === null ? $this->mayWithdraw($viewer, $current) : in_array($viewer['accountId'], $who($this->access->parts($viewer['companyId']), $current), true);
            if (! $may) {
                return $who !== null && $viewer['personId'] === $current->person_id ? 'own' : 'denied';
            }
            if ((int) $current->record_version !== $version) {
                return 'conflict';
            }
            $result = $step($current, $viewer);
            if (is_string($result)) {
                return $result;
            }
            [$action, $values, $details, $reason] = $result;
            DB::table('company_loans')->where('id', $current->id)->update([...$values, 'record_version' => $version + 1, 'updated_at' => now()]);
            $this->history->record($viewer, $action, (string) $current->id, $details, $reason);

            return 'saved';
        }, 3);

        return $status === 'saved' ? $this->show($user, $loanId) : ['status' => $status];
    }

    /** Whether some month of this plan, with the person's other loans, takes more than the most. */
    private function isOver(object $loan, int $months, string $first, int $most): bool
    {
        $others = $this->book->others($loan);
        foreach (LoanPlan::coming((int) $loan->amount_minor, LoanPlan::instalment((int) $loan->amount_minor, $months), $first) as $month => $amount) {
            if ($amount + ($others[$month] ?? 0) > $most) {
                return true;
            }
        }

        return false;
    }

    /** @return array<string,mixed> who and when */
    private static function stamp(string $step, array $viewer): array
    {
        return [$step.'_by_account_id' => $viewer['accountId'], $step.'_at' => now()];
    }

    /**
     * @param  list<array<string,mixed>>  $entries
     * @return list<array<string,mixed>>
     */
    private function live(array $entries): array
    {
        return array_values(array_filter($entries, static fn (array $entry): bool => ! $entry['takenOut']));
    }

    /** @param array{personId:?string,isHr:bool,isDirector:bool,isPayer:bool} $viewer */
    private function mayRead(array $viewer, object $loan): bool
    {
        return LoanAccess::readsAll($viewer) || $viewer['personId'] === $loan->person_id;
    }

    /** The person takes it back; HR does it for somebody who cannot sign in. */
    private function mayWithdraw(array $viewer, object $loan): bool
    {
        return $viewer['personId'] === $loan->person_id || ($viewer['isHr'] && $loan->person_account === null);
    }

    private function works(object $person): bool
    {
        $today = $this->people->today()->toDateString();

        return ($person->started_on === null || $person->started_on <= $today) && ($person->left_on === null || $person->left_on >= $today);
    }

    /** @return list<array<string,mixed>> */
    private function withoutSignIn(string $companyId): array
    {
        return DB::table('company_people')->where('company_id', $companyId)->whereNull('customer_account_id')->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->limit(2000)->get()
            ->filter($this->works(...))->map(LeaveDays::name(...))->values()->all();
    }

    private function dayOf(string $moment): string
    {
        return CarbonImmutable::parse($moment, config('app.timezone'))->setTimezone(CompanyPeopleAccess::TIME_ZONE)->toDateString();
    }
}
