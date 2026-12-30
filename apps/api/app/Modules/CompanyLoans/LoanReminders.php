<?php

namespace App\Modules\CompanyLoans;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Support\Facades\DB;

/**
 * Bell lines about loans (spec 379), worked out from the records each time. No line holds an amount, a reason or
 * anything about pay, and none reaches a manager on site.
 */
final readonly class LoanReminders
{
    /** An answer stays in the person's bell this long. */
    private const ANSWER_DAYS = 14;

    private const LIMIT = 15;

    public function __construct(private LoanAccess $access, private LoanRules $rules, private LoanBook $book, private Loans $loans, private CompanyPeopleAccess $people) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        // Most companies are answered with short questions only.
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()
            || (! DB::table('company_loans')->where('company_id', $companyId)->exists() && ! DB::table('company_loan_rule_versions')->where('company_id', $companyId)->exists())) {
            return [];
        }
        $personId = DB::table('company_people')->where('company_id', $companyId)->where('customer_account_id', $accountId)->value('id');
        $viewer = $this->access->viewerFor($accountId, $companyId, $personId === null ? null : (string) $personId, $this->people->isHrOfficer($accountId, $companyId));
        $work = $this->loans->work($viewer);
        $rules = $this->rules->toDecide($viewer);
        $lines = $rules === null ? [] : [[...$this->item((string) $rules->id, 'loan-rules:'.$rules->id, 'loan-rules-waiting', (string) $rules->created_at), 'targetPath' => '/dashboard/company/loans/rules']];
        foreach (['asked' => 'loan-to-check', 'checked' => 'loan-to-approve', 'approved' => 'loan-to-pay'] as $kind => $code) {
            foreach (array_slice($work[$kind], 0, self::LIMIT) as $loan) {
                $lines[] = $this->line($loan, $code, (string) $loan->updated_at, (string) $loan->record_version);
            }
        }

        return [...$lines, ...$this->toRecord($work['toRecord'], $companyId), ...($personId === null ? [] : $this->mine($companyId, (string) $personId))];
    }

    /**
     * One line for each ended month whose instalments nobody recorded.
     *
     * @param  list<object>  $loans
     * @return list<array<string,mixed>>
     */
    private function toRecord(array $loans, string $companyId): array
    {
        $months = array_values(array_unique(array_merge([], ...array_map(static fn (object $loan): array => $loan->to_record, $loans))));
        rsort($months);

        return array_map(fn (string $month): array => [
            ...$this->item($month, 'loan-instalments:'.$month.':'.$companyId, 'loan-instalments', $this->people->startOfNextDay(date('Y-m-t', (int) strtotime($month.'-01')))),
            'targetPath' => '/dashboard/company/loans', 'day' => $month.'-01',
        ], array_slice($months, 0, 3));
    }

    /** @return list<array<string,mixed>> */
    private function mine(string $companyId, string $personId): array
    {
        $since = now()->subDays(self::ANSWER_DAYS);
        $lines = [];
        foreach ($this->book->loans($companyId)->where('loan.person_id', $personId)->where('loan.updated_at', '>=', $since)->orderByDesc('loan.updated_at')->limit(self::LIMIT)->get() as $loan) {
            $at = match ($loan->state) {
                'approved' => $loan->approved_at,
                'running' => $loan->paid_at,
                'refused', 'closed' => $loan->closed_at,
                default => null,
            };
            // A loan that is running stays quiet; only the news itself is told.
            if ($at !== null && $at >= $since->toDateTimeString()) {
                $lines[] = $this->line($loan, $loan->state === 'running' ? 'loan-paid' : 'loan-'.$loan->state, (string) $at, (string) $at);
            }
        }

        return $lines;
    }

    /** @return array<string,mixed> */
    private function line(object $loan, string $code, string $occurredAt, string $mark): array
    {
        return [
            ...$this->item((string) $loan->id, implode(':', [$code, $loan->id, $mark]), $code, $occurredAt), 'targetPath' => '/dashboard/company/loans/requests/'.$loan->id,
            'personLabel' => $loan->name_en ?? $loan->name_ar, 'personLabelAr' => $loan->name_ar ?? $loan->name_en,
        ];
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function item(string $id, string $key, string $code, string $occurredAt): array
    {
        return ['id' => $id, 'key' => $key, 'kind' => 'loan', 'code' => $code, 'projectId' => null, 'projectLabel' => '', 'readAt' => null, 'occurredAt' => $occurredAt];
    }
}
