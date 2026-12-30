<?php

namespace App\Modules\CompanyOvertime;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Overtime beside attendance (spec 378), worked out from both records each time: what was agreed, what was worked inside
 * it, and what was worked beyond it. Attendance that is corrected later changes the figures by itself. Decides no access.
 */
final readonly class OvertimeHours
{
    /** Requests that take or may take time. */
    public const ACTIVE = ['waiting', 'agreed'];

    public function __construct(private OvertimeRules $rules, private CompanyPeopleAccess $people) {}

    /** @return Builder requests with the person, that day's attendance mark, and who did what */
    public function rows(string $companyId): Builder
    {
        return DB::table('company_overtime_requests as request')->join('company_people as person', 'person.id', '=', 'request.person_id')
            ->leftJoin('company_attendance_marks as mark', fn ($join) => $join->on('mark.person_id', '=', 'request.person_id')->on('mark.day', '=', 'request.day'))
            ->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'request.entered_by_account_id')->leftJoin('customer_accounts as agreer', 'agreer.id', '=', 'request.agreed_by_account_id')
            ->leftJoin('customer_accounts as answerer', 'answerer.id', '=', 'request.extra_by_account_id')->leftJoin('customer_accounts as closer', 'closer.id', '=', 'request.closed_by_account_id')
            ->where('request.company_id', $companyId)->select([
                'request.*', 'person.name_ar as person_ar', 'person.name_en as person_en', 'person.job_ar as person_job_ar', 'person.job_en as person_job_en',
                'person.project_id as person_project', 'person.customer_account_id as person_account',
                'mark.status as mark_status', 'mark.came_at', 'mark.left_at', 'mark.received_at as marked_at',
                'enterer.label as entered_by', 'agreer.label as agreed_by', 'answerer.label as extra_by', 'closer.label as closed_by',
            ]);
    }

    /**
     * Rows with their hours, as `hours`.
     *
     * @return list<object>
     */
    public function read(string $companyId, Builder $rows): array
    {
        $rules = $this->rules->confirmed($companyId);
        $today = $this->people->today()->toDateString();

        return $rows->get()->map(static function (object $row) use ($rules, $today): object {
            $month = substr((string) $row->day, 0, 7);
            foreach ($rules as $entry) {
                if ($entry->from_month <= $month) {
                    $row->hours = self::compare($row, $entry, $today);
                    break;
                }
            }
            // Rules that were confirmed stay, so every request has the ones it was asked under or newer ones.
            $row->hours ??= throw new \LogicException('Overtime without rules.');

            return $row;
        })->all();
    }

    /**
     * status: planned (still to come, or still at work), no-mark, no-leaving-time, or done.
     *
     * @return array{status:string,agreed:int,counted:int,countedNight:int,extra:int,extraNight:int,extraState:?string,total:int,totalNight:int}
     */
    public static function compare(object $row, object $rules, string $today): array
    {
        $agreed = OvertimeValues::span($row->from_time, $row->to_time);
        $hours = ['status' => 'done', 'agreed' => $agreed[1] - $agreed[0], 'counted' => 0, 'countedNight' => 0, 'extra' => 0, 'extraNight' => 0, 'extraState' => null, 'total' => 0, 'totalNight' => 0];
        if ($row->mark_status === null || ($row->mark_status === 'present' && $row->left_at === null)) {
            return [...$hours, 'status' => match (true) {
                (string) $row->day >= $today => 'planned',
                $row->mark_status === null => 'no-mark',
                default => 'no-leaving-time',
            }];
        }
        if ($row->mark_status !== 'present') {
            return $hours;
        }
        $worked = OvertimeValues::span($row->came_at, $row->left_at);
        // After a working day that ended past midnight: the agreed hours are on the next day too.
        $later = [$agreed[0] + OvertimeValues::DAY, $agreed[1] + OvertimeValues::DAY];
        if ($row->kind === 'after' && OvertimeValues::overlap($worked, $agreed) === 0 && OvertimeValues::overlap($worked, $later) > 0) {
            $agreed = $later;
        }
        $counted = [max($worked[0], $agreed[0]), min($worked[1], $agreed[1])];
        $extra = [
            ...($row->kind === 'before' ? [] : [[max($agreed[1], $worked[0]), $worked[1]]]),
            ...($row->kind === 'after' ? [] : [[$worked[0], min($agreed[0], $worked[1])]]),
        ];
        $hours['counted'] = max(0, $counted[1] - $counted[0]);
        $hours['countedNight'] = OvertimeValues::night($counted, $rules);
        $minutes = array_sum(array_map(static fn (array $span): int => max(0, $span[1] - $span[0]), $extra));
        if ($minutes >= (int) $rules->extra_from) {
            $hours['extra'] = $minutes;
            $hours['extraNight'] = array_sum(array_map(static fn (array $span): int => OvertimeValues::night($span, $rules), $extra));
            $answered = $row->extra_answer !== null && (int) $row->extra_minutes === $minutes;
            $hours['extraState'] = $answered ? $row->extra_answer : 'waiting';
        }
        $accepted = $hours['extraState'] === 'accepted';
        $hours['total'] = $hours['counted'] + ($accepted ? $hours['extra'] : 0);
        $hours['totalNight'] = $hours['countedNight'] + ($accepted ? $hours['extraNight'] : 0);

        return $hours;
    }

    /** Whether nothing about this row waits any more, so its month can be checked. */
    public static function isSettled(object $row): bool
    {
        return $row->state !== 'waiting' && ($row->state !== 'agreed' || ($row->hours['status'] === 'done' && $row->hours['extraState'] !== 'waiting'));
    }

    /**
     * Minutes by kind. Night on a rest day or a holiday stays apart: the company may have to pay it differently.
     *
     * @param  iterable<object>  $rows  as read()
     * @return array{total:int,day:int,night:int,rest:int,restNight:int,holiday:int,holidayNight:int}
     */
    public static function totals(iterable $rows): array
    {
        $totals = ['total' => 0, 'day' => 0, 'night' => 0, 'rest' => 0, 'restNight' => 0, 'holiday' => 0, 'holidayNight' => 0];
        foreach ($rows as $row) {
            if ($row->state !== 'agreed') {
                continue;
            }
            ['total' => $total, 'totalNight' => $night] = $row->hours;
            [$byDay, $byNight] = match ($row->kind) {
                'rest' => ['rest', 'restNight'],
                'holiday' => ['holiday', 'holidayNight'],
                default => ['day', 'night'],
            };
            $totals['total'] += $total;
            $totals[$byDay] += $total - $night;
            $totals[$byNight] += $night;
        }

        return $totals;
    }

    /**
     * What a person has in the day, month and year of a date, without one request: the time worked where it is known, else
     * the time agreed or asked for.
     *
     * @return array{day:int,month:int,year:int}
     */
    public function used(string $companyId, string $personId, string $day, ?string $exceptId): array
    {
        $year = substr($day, 0, 4);
        $used = ['day' => 0, 'month' => 0, 'year' => 0];
        $rows = $this->rows($companyId)->where('request.person_id', $personId)->whereIn('request.state', self::ACTIVE)->whereBetween('request.day', [$year.'-01-01', $year.'-12-31'])
            ->when($exceptId !== null, static fn (Builder $query) => $query->where('request.id', '!=', $exceptId));
        foreach ($this->read($companyId, $rows) as $row) {
            $minutes = $row->state === 'agreed' && $row->hours['status'] === 'done' ? $row->hours['total'] : $row->hours['agreed'];
            $used['year'] += $minutes;
            $used['month'] += substr((string) $row->day, 0, 7) === substr($day, 0, 7) ? $minutes : 0;
            $used['day'] += (string) $row->day === $day ? $minutes : 0;
        }

        return $used;
    }

    /** @param array{day:int,month:int,year:int} $used */
    public static function passes(array $used, int $minutes, object $rules): bool
    {
        foreach ($used as $period => $before) {
            $most = $rules->{'most_'.$period};
            if ($most !== null && $before + $minutes > (int) $most) {
                return true;
            }
        }

        return false;
    }

    /** The person of a request, as a row of company_people. */
    public static function personOf(object $row): object
    {
        return (object) [
            'id' => (string) $row->person_id, 'company_id' => (string) $row->company_id, 'project_id' => $row->person_project, 'customer_account_id' => $row->person_account,
            'name_ar' => $row->person_ar, 'name_en' => $row->person_en, 'job_ar' => $row->person_job_ar, 'job_en' => $row->person_job_en,
        ];
    }
}
