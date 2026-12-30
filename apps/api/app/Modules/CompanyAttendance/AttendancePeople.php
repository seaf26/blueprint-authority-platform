<?php

namespace App\Modules\CompanyAttendance;

use App\Models\User;
use App\Modules\CompanyLeave\ApprovedLeave;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/** What one person does and reads about their own days (spec 371); the HR Officer reads any person's month. */
final readonly class AttendancePeople
{
    public function __construct(private AttendanceAccess $access, private AttendanceRecord $record, private AttendanceDays $days, private CompanyPeopleAccess $people, private ApprovedLeave $leave) {}

    /**
     * "I am in" and "I am leaving", for office people. The time is the server's, never the phone's.
     *
     * @return array<string,mixed>
     */
    public function press(User $user, mixed $action): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || $viewer['personId'] === null) {
            return ['status' => 'inaccessible'];
        }
        if (! in_array($action, ['in', 'out'], true)) {
            return ['status' => 'invalid'];
        }
        $now = CarbonImmutable::now(CompanyPeopleAccess::TIME_ZONE);
        $today = $now->toDateString();
        $status = DB::transaction(function () use ($viewer, $action, $now, $today): string {
            $day = $this->record->lockDay($viewer['companyId'], AttendanceAccess::OFFICE, $today);
            $current = DB::table('company_attendance_marks')->where('company_id', $viewer['companyId'])->where('person_id', $viewer['personId'])->where('day', $today)->lockForUpdate()->first();
            if ($current === null ? ! $this->record->expected($viewer['companyId'], AttendanceAccess::OFFICE, $today)->where('id', $viewer['personId'])->exists() : $current->attendance_day_id !== $day->id) {
                return 'not-here';
            }
            if ($day->state !== 'open') {
                return 'closed';
            }
            $ready = $action === 'in' ? $current === null : $current !== null && $current->status === 'present' && $current->left_at === null;
            $mark = $ready ? AttendanceValues::mark($today, 'present', $action === 'in' ? $now->format('H:i') : $current->came_at, $action === 'in' ? null : $now->format('H:i')) : null;
            if ($mark === null) {
                return 'already';
            }
            $this->record->write($viewer, $day, $viewer['personId'], $current, $mark, $action === 'in' ? 'marked' : 'changed', 'self');

            return 'saved';
        });

        return $status === 'saved' ? $this->days->overview($user) : ['status' => $status];
    }

    /** @return array<string,mixed> */
    public function month(User $user, string $personId, string $month): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && $viewer['personId'] !== $personId)) {
            return ['status' => 'inaccessible'];
        }
        $person = DB::table('company_people')->where('id', $personId)->where('company_id', $viewer['companyId'])->first();
        if ($person === null) {
            return ['status' => 'inaccessible'];
        }
        if (! AttendanceValues::isDay($month.'-01')) {
            return ['status' => 'invalid'];
        }
        $first = CarbonImmutable::parse($month.'-01');
        $rows = $this->record->marks($viewer['companyId'])->join('company_attendance_days as attendance_day', 'attendance_day.id', '=', 'mark.attendance_day_id')
            ->leftJoin('projects as project', 'project.id', '=', 'attendance_day.project_id')
            ->addSelect(['attendance_day.state as day_state', 'attendance_day.place_key', 'project.label as project_label'])
            ->where('mark.person_id', $personId)->whereBetween('mark.day', [$first->toDateString(), $first->endOfMonth()->toDateString()])
            ->orderByDesc('mark.day')->get();
        $marks = $this->record->present($rows, true);

        return ['status' => 'ok', 'data' => [
            'person' => ['id' => (string) $person->id, 'nameAr' => $person->name_ar, 'nameEn' => $person->name_en, 'jobAr' => $person->job_ar, 'jobEn' => $person->job_en],
            'month' => $month, 'today' => $this->people->today()->toDateString(), 'canManage' => $viewer['isHr'], 'isMe' => $viewer['personId'] === $personId,
            'days' => $rows->map(static fn (object $row): array => [
                'day' => $row->day, 'place' => ['id' => $row->place_key, 'label' => $row->project_label], 'closed' => $row->day_state === 'closed',
                'mark' => $marks[$row->id],
            ])->all(),
            // Approved leave (spec 377), whole periods: a day of it may have no mark yet.
            'leave' => $this->leave->periods($viewer['companyId'], $personId, $first->toDateString(), $first->endOfMonth()->toDateString()),
        ]];
    }

    /**
     * Why someone was absent: written by the person once, or by HR for them. Encrypted, and read by those two only.
     *
     * @return array<string,mixed>
     */
    public function giveReason(User $user, string $markId, mixed $value, int $version): array
    {
        $viewer = $this->access->viewer($user);
        $reason = PeopleValues::note($value, 500);
        $result = $viewer === null ? ['status' => 'inaccessible'] : DB::transaction(function () use ($viewer, $markId, $reason, $version): array {
            $mark = DB::table('company_attendance_marks')->where('id', $markId)->where('company_id', $viewer['companyId'])->lockForUpdate()->first();
            if ($mark === null || (! $viewer['isHr'] && $viewer['personId'] !== $mark->person_id)) {
                return ['status' => 'inaccessible'];
            }
            if ($reason === null || $mark->status !== 'absent') {
                return ['status' => 'invalid'];
            }
            if ((int) $mark->record_version !== $version || ($mark->reason_encrypted !== null && ! $viewer['isHr'])) {
                return ['status' => 'conflict'];
            }
            DB::table('company_attendance_marks')->where('id', $mark->id)->update([
                'reason_encrypted' => Crypt::encryptString($reason), 'record_version' => $version + 1, 'updated_at' => now(),
            ]);
            $values = AttendanceRecord::values($mark);
            $this->record->history($viewer, (string) $mark->id, (string) $mark->person_id, 'reason-given', 'self', $values, $values);

            return ['status' => 'saved', 'personId' => (string) $mark->person_id, 'month' => substr((string) $mark->day, 0, 7)];
        });

        return $result['status'] === 'saved' ? $this->month($user, $result['personId'], $result['month']) : $result;
    }
}
