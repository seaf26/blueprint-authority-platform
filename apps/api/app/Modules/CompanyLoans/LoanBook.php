<?php

namespace App\Modules\CompanyLoans;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Reads loans with what came back and what is still to be taken (spec 379). Every figure is worked out from the entries. */
final readonly class LoanBook
{
    /** A plan that holds a place in someone's salary. */
    public const PLANNED = ['checked', 'approved', 'running'];

    /** Not paid out yet, and not ended. */
    public const OPEN = ['asked', 'checked', 'approved'];

    public function __construct(private CompanyPeopleAccess $people) {}

    public function loans(string $companyId): Builder
    {
        return DB::table('company_loans as loan')->join('company_people as person', 'person.id', '=', 'loan.person_id')->where('loan.company_id', $companyId)->select([
            'loan.*', 'person.name_ar', 'person.name_en', 'person.job_ar', 'person.job_en', 'person.left_on', 'person.customer_account_id as person_account',
        ]);
    }

    /**
     * Each loan with ->repaid, ->left, ->instalment, ->coming (month => piastres) and ->to_record (ended months with no entry).
     *
     * @return list<object>
     */
    public function read(Builder $query): array
    {
        $loans = $query->get()->all();
        $entries = $loans === [] ? collect() : DB::table('company_loan_repayments')->whereIn('loan_id', array_map(static fn (object $loan): string => (string) $loan->id, $loans))
            ->whereNull('taken_out_at')->get(['loan_id', 'kind', 'month', 'amount_minor'])->groupBy('loan_id');
        $thisMonth = $this->people->today()->format('Y-m');
        foreach ($loans as $loan) {
            $own = $entries->get($loan->id, collect());
            $loan->repaid = (int) $own->sum('amount_minor');
            $loan->left = (int) $loan->amount_minor - $loan->repaid;
            $loan->instalment = LoanPlan::instalment((int) $loan->amount_minor, (int) $loan->months);
            $recorded = $own->max('month');
            $loan->coming = $loan->first_month === null || ! in_array($loan->state, self::PLANNED, true) ? []
                : LoanPlan::coming($loan->left, $loan->instalment, $recorded === null ? $loan->first_month : max($loan->first_month, LoanPlan::after($recorded)));
            $loan->to_record = $loan->state !== 'running' ? [] : array_values(array_filter(array_keys($loan->coming), static fn (string $month): bool => $month < $thisMonth));
        }

        return $loans;
    }

    public function one(string $companyId, string $loanId): ?object
    {
        return $this->read($this->loans($companyId)->where('loan.id', $loanId))[0] ?? null;
    }

    /**
     * What the person's other loans already take, month by month.
     *
     * @return array<string,int>
     */
    public function others(object $loan): array
    {
        $taken = [];
        foreach ($this->read($this->loans((string) $loan->company_id)->where('loan.person_id', $loan->person_id)->where('loan.id', '!=', $loan->id)->whereIn('loan.state', self::PLANNED)) as $other) {
            foreach ($other->coming as $month => $amount) {
                $taken[$month] = ($taken[$month] ?? 0) + $amount;
            }
        }

        return $taken;
    }

    /** What was taken from the person's salary of a month, over all their loans. */
    public function takenIn(string $personId, string $month): int
    {
        return (int) DB::table('company_loan_repayments as entry')->join('company_loans as loan', 'loan.id', '=', 'entry.loan_id')
            ->where('loan.person_id', $personId)->where('entry.month', $month)->whereNull('entry.taken_out_at')->sum('entry.amount_minor');
    }

    /** @return list<array<string,mixed>> newest first; a wrong entry stays in the list */
    public function entries(string $loanId): array
    {
        return DB::table('company_loan_repayments as entry')->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'entry.entered_by_account_id')
            ->where('entry.loan_id', $loanId)->orderByRaw('COALESCE(entry.month, LEFT(entry.day, 7)) DESC')->orderByDesc('entry.created_at')->orderBy('entry.id')->get(['entry.*', 'enterer.label as entered_by'])
            ->map(static fn (object $entry): array => [
                'id' => (string) $entry->id, 'kind' => $entry->kind, 'month' => $entry->month, 'day' => $entry->day, 'amountMinor' => (int) $entry->amount_minor,
                'enteredBy' => $entry->entered_by, 'takenOut' => $entry->taken_out_at !== null,
            ])->values()->all();
    }
}
