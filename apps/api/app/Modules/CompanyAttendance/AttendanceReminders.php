<?php

namespace App\Modules\CompanyAttendance;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Bell lines about attendance (spec 371), worked out from the records each time: a day that was closed or an absence
 * that was explained stops being mentioned at once. No line names another person, a time or a reason.
 */
final readonly class AttendanceReminders
{
    private const PERSON_DAYS = 30;

    private const LIMIT = 15;

    public function __construct(private CompanyPeopleAccess $access) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()) {
            return [];
        }
        $personId = DB::table('company_people')->where('company_id', $companyId)->where('customer_account_id', $accountId)->value('id');

        return [...$this->openDays($accountId, $companyId), ...($personId === null ? [] : $this->mine($accountId, (string) $personId))];
    }

    /** @return list<array<string,mixed>> one line per place, about its oldest open day */
    private function openDays(string $accountId, string $companyId): array
    {
        $isHr = $this->access->isHrOfficer($accountId, $companyId);
        $sites = $this->access->roleProjects($accountId, $companyId, CompanyPeopleAccess::CLOSING_ROLES);
        if (! $isHr && $sites === []) {
            return [];
        }
        $today = $this->access->today();

        return DB::table('company_attendance_days as attendance_day')->leftJoin('projects as project', 'project.id', '=', 'attendance_day.project_id')
            ->where('attendance_day.company_id', $companyId)->where('attendance_day.state', 'open')
            ->where('attendance_day.day', '<', $today->toDateString())->where('attendance_day.day', '>=', $today->subDays(AttendanceDays::WAITING_DAYS)->toDateString())
            // HR closes the office. On site it is the Site Manager who is asked, not both.
            ->where(fn (Builder $query) => $query->whereIn('attendance_day.place_key', $isHr ? [AttendanceAccess::OFFICE, ...$sites] : $sites))
            ->orderBy('attendance_day.day')->get(['attendance_day.id', 'attendance_day.place_key', 'attendance_day.day', 'project.label'])
            ->unique('place_key')->take(self::LIMIT)
            ->map(fn (object $day): array => $this->line(
                (string) $day->id, 'attendance-day:'.$day->id.':open', $day->place_key === AttendanceAccess::OFFICE ? 'attendance-office-open' : 'attendance-site-open',
                '/dashboard/company/attendance?place='.$day->place_key.'&day='.$day->day,
                $this->access->startOfNextDay((string) $day->day), (string) $day->day, (string) $day->label,
            ))->values()->all();
    }

    /** @return list<array<string,mixed>> absences to explain, and corrections made by HR */
    private function mine(string $accountId, string $personId): array
    {
        $since = $this->access->today()->subDays(self::PERSON_DAYS);
        $page = static fn (string $day): string => '/dashboard/company/attendance/'.$personId.'?month='.substr($day, 0, 7);
        $absences = DB::table('company_attendance_marks as mark')->join('company_attendance_days as attendance_day', 'attendance_day.id', '=', 'mark.attendance_day_id')
            ->where('mark.person_id', $personId)->where('mark.status', 'absent')->whereNull('mark.reason_encrypted')
            ->where('attendance_day.state', 'closed')->where('mark.day', '>=', $since->toDateString())
            ->orderByDesc('mark.day')->limit(self::LIMIT)->get(['mark.id', 'mark.day', 'attendance_day.closed_at'])
            ->map(fn (object $mark): array => $this->line((string) $mark->id, 'attendance-absent:'.$mark->id, 'attendance-absent', $page((string) $mark->day), (string) $mark->closed_at, (string) $mark->day));
        $corrections = DB::table('company_attendance_history as history')->join('company_attendance_marks as mark', 'mark.id', '=', 'history.mark_id')
            ->where('history.person_id', $personId)->where('history.action', 'corrected')->where('history.actor_account_id', '!=', $accountId)
            ->where('history.occurred_at', '>=', $since->utc())
            ->orderByDesc('history.id')->limit(self::LIMIT)->get(['history.id', 'history.occurred_at', 'mark.id as mark_id', 'mark.day'])
            ->map(fn (object $line): array => $this->line((string) $line->mark_id, 'attendance-corrected:'.$line->id, 'attendance-corrected', $page((string) $line->day), substr((string) $line->occurred_at, 0, 19), (string) $line->day));

        return [...$absences->all(), ...$corrections->all()];
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function line(string $id, string $key, string $code, string $targetPath, string $occurredAt, string $day, string $place = ''): array
    {
        return [
            'id' => $id, 'key' => $key, 'kind' => 'attendance', 'code' => $code, 'projectId' => null, 'projectLabel' => $place,
            'targetPath' => $targetPath, 'readAt' => null, 'occurredAt' => $occurredAt, 'day' => $day,
        ];
    }
}
