<?php

namespace App\Modules\CompanyOvertime;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Bell lines about overtime (spec 378), worked out from the records each time, so an answered request stops being
 * mentioned at once. No line holds a reason, a rate or anything about pay.
 */
final readonly class OvertimeReminders
{
    /** An answer stays in the person's bell this long. */
    private const ANSWER_DAYS = 14;

    private const LIMIT = 15;

    public function __construct(private OvertimeAccess $access, private OvertimeRules $rules, private OvertimeHours $hours, private OvertimeRequests $requests, private OvertimeMonths $months, private CompanyPeopleAccess $people) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        // Without rules there is no overtime, so most companies are answered with two short questions.
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()
            || ! DB::table('company_overtime_rule_versions')->where('company_id', $companyId)->exists()) {
            return [];
        }
        $personId = DB::table('company_people')->where('company_id', $companyId)->where('customer_account_id', $accountId)->value('id');
        $viewer = $this->access->viewerFor($accountId, $companyId, $personId === null ? null : (string) $personId, $this->people->isHrOfficer($accountId, $companyId));
        $work = $this->requests->work($viewer);

        return [
            ...array_map(fn (object $row): array => $this->line($row, 'overtime-to-agree', (string) $row->updated_at), array_slice($work['toAgree'], 0, self::LIMIT)),
            ...array_map(fn (object $row): array => $this->line($row, 'overtime-extra', (string) $row->marked_at, (string) $row->hours['extra']), array_slice($work['toAnswer'], 0, self::LIMIT)),
            ...$this->rulesToDecide($viewer), ...($viewer['personId'] === null ? [] : $this->mine($viewer)), ...$this->toCheck($viewer),
        ];
    }

    /**
     * @param  array{companyId:string,personId:?string}  $viewer
     * @return list<array<string,mixed>>
     */
    private function mine(array $viewer): array
    {
        $rows = $this->hours->read($viewer['companyId'], $this->hours->rows($viewer['companyId'])->where('request.person_id', $viewer['personId'])->whereIn('request.state', ['agreed', 'refused', 'called-off'])
            ->where('request.updated_at', '>=', now()->subDays(self::ANSWER_DAYS))->orderByDesc('request.updated_at')->limit(self::LIMIT));

        return array_map(fn (object $row): array => match (true) {
            $row->state !== 'agreed' => $this->line($row, 'overtime-'.$row->state, (string) $row->closed_at),
            in_array($row->hours['extraState'], ['accepted', 'refused'], true) => $this->line($row, 'overtime-extra-'.$row->hours['extraState'], (string) $row->extra_at, (string) $row->hours['extra']),
            $row->entered_by_account_id === $row->person_account => $this->line($row, 'overtime-agreed', (string) $row->agreed_at),
            default => $this->line($row, 'overtime-arranged', (string) $row->agreed_at),
        }, $rows);
    }

    /**
     * @param  array{accountId:string,companyId:string,isDirector:bool}  $viewer
     * @return list<array<string,mixed>>
     */
    private function rulesToDecide(array $viewer): array
    {
        $entry = $this->rules->toDecide($viewer);

        return $entry === null ? [] : [[
            ...$this->item((string) $entry->id, 'overtime-rules:'.$entry->id, 'overtime-rules-waiting', (string) $entry->created_at), 'targetPath' => '/dashboard/company/overtime/rules',
        ]];
    }

    /**
     * One line for each ended month with totals that can be checked now.
     *
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}  $viewer
     * @return list<array<string,mixed>>
     */
    private function toCheck(array $viewer): array
    {
        $lines = [];
        foreach ($this->months->toCheck($viewer) as $month) {
            if ($month['ready'] > 0) {
                $ended = $this->people->startOfNextDay(CarbonImmutable::parse($month['month'].'-01')->endOfMonth()->toDateString());
                $lines[] = [
                    ...$this->item($month['month'], 'overtime-month:'.$month['month'].':'.$viewer['companyId'], 'overtime-month', $ended),
                    'targetPath' => '/dashboard/company/overtime/months/'.$month['month'], 'day' => $month['month'].'-01',
                ];
            }
        }

        return $lines;
    }

    /** @return array<string,mixed> */
    private function line(object $row, string $code, string $occurredAt, string $figure = ''): array
    {
        return [
            // The hours are in the key: changed hours are unread again.
            ...$this->item((string) $row->id, implode(':', [$code, $row->id, $row->from_time, $row->to_time, $figure]), $code, $occurredAt),
            'targetPath' => '/dashboard/company/overtime/requests/'.$row->id, 'day' => (string) $row->day,
            'personLabel' => $row->person_en ?? $row->person_ar, 'personLabelAr' => $row->person_ar ?? $row->person_en,
        ];
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function item(string $id, string $key, string $code, string $occurredAt): array
    {
        return ['id' => $id, 'key' => $key, 'kind' => 'overtime', 'code' => $code, 'projectId' => null, 'projectLabel' => '', 'readAt' => null, 'occurredAt' => $occurredAt];
    }
}
