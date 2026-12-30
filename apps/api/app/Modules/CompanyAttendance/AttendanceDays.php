<?php

namespace App\Modules\CompanyAttendance;

use App\Models\User;
use App\Modules\CompanyLeave\ApprovedLeave;
use App\Modules\CompanyOvertime\AgreedOvertime;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Support\Facades\DB;

/** One place on one day (spec 371): the roll call, closing it, and what HR corrects afterwards. */
final readonly class AttendanceDays
{
    /** How far back a roll call reaches. HR corrections of a closed day have no such limit. */
    private const ROLL_CALL_DAYS = 31;

    /** Unclosed days are mentioned this long. */
    public const WAITING_DAYS = 14;

    public function __construct(private AttendanceAccess $access, private AttendanceRecord $record, private CompanyPeopleAccess $people, private ApprovedLeave $leave, private AgreedOvertime $overtime) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today();
        $places = $this->access->places($viewer);
        $waiting = DB::table('company_attendance_days')->where('company_id', $viewer['companyId'])->where('state', 'open')
            ->where('day', '<', $today->toDateString())->where('day', '>=', $today->subDays(self::WAITING_DAYS)->toDateString())
            ->orderBy('day')->get(['place_key', 'day'])->groupBy('place_key');

        return ['status' => 'ok', 'data' => [
            'today' => $today->toDateString(), 'firstDay' => $today->subDays(self::ROLL_CALL_DAYS)->toDateString(),
            'canManage' => $viewer['isHr'], 'me' => $this->me($viewer, $today->toDateString()),
            'places' => array_map(fn (array $place): array => [
                ...$place, 'canClose' => $this->access->mayClose($viewer, $place['id']),
                'waitingDays' => $waiting->get($place['id'], collect())->pluck('day')->all(),
            ], $places),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $place, string $day): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->mayMark($viewer, $place) || ! $this->isPlace($viewer, $place)) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today()->toDateString();
        if (! AttendanceValues::isDay($day) || $day > $today) {
            return ['status' => 'invalid'];
        }

        return ['status' => 'ok', 'data' => $this->read($viewer, $place, $day, $today)];
    }

    /** @return array<string,mixed> */
    public function mark(User $user, string $place, string $day, mixed $marks): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->mayMark($viewer, $place) || ! $this->isPlace($viewer, $place)) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today();
        if (! AttendanceValues::isDay($day) || $day > $today->toDateString() || $day < $today->subDays(self::ROLL_CALL_DAYS)->toDateString()) {
            return ['status' => 'invalid'];
        }
        $entries = AttendanceValues::rollCall($day, $marks);
        if ($entries === null) {
            return ['status' => 'invalid'];
        }

        $status = DB::transaction(function () use ($viewer, $place, $day, $entries): string {
            $row = $this->record->lockDay($viewer['companyId'], $place, $day);
            $ids = array_column($entries, 'personId');
            $current = DB::table('company_attendance_marks')->where('company_id', $viewer['companyId'])->where('day', $day)->whereIn('person_id', $ids)->lockForUpdate()->get()->keyBy('person_id');
            $expected = $this->record->expected($viewer['companyId'], $place, $day)->whereIn('id', $ids)->pluck('id')->flip();
            $changes = [];
            foreach ($entries as $entry) {
                $mark = $current->get($entry['personId']);
                if ($mark !== null ? $mark->attendance_day_id !== $row->id : ! $expected->has($entry['personId'])) {
                    return 'not-here';
                }
                // The same answer again (a resend after a lost reply) changes nothing, whatever version it carries.
                if ($mark !== null && AttendanceRecord::values($mark) === $entry['mark']) {
                    continue;
                }
                if (($mark === null ? 0 : (int) $mark->record_version) !== $entry['version']) {
                    return 'conflict';
                }
                $changes[] = [$entry, $mark];
            }
            if ($changes !== [] && $row->state !== 'open') {
                return 'closed';
            }
            foreach ($changes as [$entry, $mark]) {
                $this->record->write($viewer, $row, $entry['personId'], $mark, $entry['mark'], $mark === null ? 'marked' : 'changed', 'roll-call', $entry['savedAt']);
            }

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /** @return array<string,mixed> */
    public function close(User $user, string $place, string $day, int $version): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->mayMark($viewer, $place) || ! $this->isPlace($viewer, $place)) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayClose($viewer, $place)) {
            return ['status' => 'denied'];
        }
        if (! AttendanceValues::isDay($day) || $day > $this->people->today()->toDateString()) {
            return ['status' => 'invalid'];
        }
        $status = DB::transaction(function () use ($viewer, $place, $day, $version): string {
            $row = $this->record->day($viewer['companyId'], $place, $day);
            if ($row === null) {
                return 'unmarked';
            }
            $row = $this->record->lockDay($viewer['companyId'], $place, $day);
            if ((int) $row->record_version !== $version || $row->state !== 'open') {
                return 'conflict';
            }
            // Someone on approved leave (spec 377) needs no roll call: closing writes the mark.
            $unmarked = $this->record->expected($viewer['companyId'], $place, $day)->pluck('id')->map(static fn (mixed $id): string => (string) $id)->all();
            $onLeave = $this->leave->on($viewer['companyId'], $day, $unmarked);
            if (count($onLeave) !== count($unmarked)) {
                return 'unmarked';
            }
            foreach ($onLeave as $personId) {
                $this->record->write($viewer, $row, $personId, null, AttendanceRecord::LEAVE, 'marked', 'leave');
            }
            DB::table('company_attendance_days')->where('id', $row->id)->update([
                'state' => 'closed', 'closed_at' => now(), 'closed_by_account_id' => $viewer['accountId'], 'record_version' => $version + 1, 'updated_at' => now(),
            ]);

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /**
     * HR changes a closed day: always with a reason, and the old values stay.
     *
     * @return array<string,mixed>
     */
    public function correct(User $user, string $place, string $day, string $personId, mixed $value, int $version): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->mayMark($viewer, $place) || ! $this->isPlace($viewer, $place)) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        if (! AttendanceValues::isDay($day) || $day > $this->people->today()->toDateString()
            || ! PeopleValues::hasExactly($value, ['cameAt', 'leftAt', 'reason', 'status'])) {
            return ['status' => 'invalid'];
        }
        $mark = AttendanceValues::mark($day, $value['status'], $value['cameAt'], $value['leftAt']);
        $reason = PeopleValues::note($value['reason'], 500);
        if ($mark === null || $reason === null) {
            return ['status' => 'invalid'];
        }
        $status = DB::transaction(function () use ($viewer, $place, $day, $personId, $mark, $reason, $version): string {
            if ($this->record->day($viewer['companyId'], $place, $day) === null) {
                return 'inaccessible';
            }
            $row = $this->record->lockDay($viewer['companyId'], $place, $day);
            $current = DB::table('company_attendance_marks')->where('company_id', $viewer['companyId'])->where('person_id', $personId)->where('day', $day)->lockForUpdate()->first();
            if ($current !== null ? $current->attendance_day_id !== $row->id : ! $this->record->expected($viewer['companyId'], $place, $day)->where('id', $personId)->exists()) {
                return 'not-here';
            }
            // An open day is changed by the roll call; a second correction must have seen the first.
            if ($row->state !== 'closed' || ($current === null ? 0 : (int) $current->record_version) !== $version) {
                return 'conflict';
            }
            if ($current === null || AttendanceRecord::values($current) !== $mark) {
                $this->record->write($viewer, $row, $personId, $current, $mark, 'corrected', 'correction', null, $reason);
            }

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /**
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,marks:list<string>,closes:list<string>}  $viewer
     * @return array<string,mixed>
     */
    private function read(array $viewer, string $place, string $day, string $today): array
    {
        $row = $this->record->day($viewer['companyId'], $place, $day);
        $closed = $row !== null && $row->state === 'closed';
        $canClose = $this->access->mayClose($viewer, $place);
        $data = [
            'place' => ['id' => $place, 'label' => $place === AttendanceAccess::OFFICE ? null : (string) DB::table('projects')->where('id', $place)->value('label')],
            'day' => $day, 'today' => $today, 'state' => $closed ? 'closed' : 'open', 'recordVersion' => $row === null ? 0 : (int) $row->record_version,
            'closedAt' => $closed ? $row->closed_at : null,
            'closedBy' => $closed ? DB::table('customer_accounts')->where('id', $row->closed_by_account_id)->value('label') : null,
            'canMark' => ! $closed && $day >= $this->people->today()->subDays(self::ROLL_CALL_DAYS)->toDateString(), 'canClose' => ! $closed && $canClose, 'canCorrect' => $closed && $viewer['isHr'],
            'people' => [],
        ];
        // A site engineer takes the roll call and no more: a closed day is not theirs to read.
        if ($closed && ! $canClose) {
            return $data;
        }
        $marks = $row === null ? [] : $this->record->present($this->record->marks($viewer['companyId'])->where('mark.attendance_day_id', $row->id)->get(), $viewer['isHr']);
        $byPerson = $row === null ? [] : DB::table('company_attendance_marks')->where('attendance_day_id', $row->id)->pluck('id', 'person_id')->all();
        $missing = $closed && ! $viewer['isHr'] ? [] : $this->record->expected($viewer['companyId'], $place, $day)->pluck('id')->all();
        $people = DB::table('company_people')->where('company_id', $viewer['companyId'])->whereIn('id', [...array_keys($byPerson), ...$missing])
            ->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->get(['id', 'name_ar', 'name_en', 'job_ar', 'job_en', 'customer_account_id']);
        $unsafe = $this->access->endedSafety($viewer, $place, $people->pluck('id')->all());
        $onLeave = $this->leave->on($viewer['companyId'], $day, array_values(array_map(strval(...), array_diff($people->pluck('id')->all(), array_keys($byPerson)))));
        $overtime = $this->overtime->on($viewer['companyId'], $day, array_map(strval(...), $people->pluck('id')->all()));
        $data['people'] = $people->map(static fn (object $person): array => [
            'id' => (string) $person->id, 'nameAr' => $person->name_ar, 'nameEn' => $person->name_en, 'jobAr' => $person->job_ar, 'jobEn' => $person->job_en,
            'hasSignIn' => $person->customer_account_id !== null, 'safetyEnded' => in_array((string) $person->id, $unsafe, true),
            'mark' => isset($byPerson[$person->id]) ? $marks[$byPerson[$person->id]] : null,
            // Approved leave on a day without a mark yet.
            'onLeave' => in_array((string) $person->id, $onLeave, true),
            // Agreed overtime (spec 378) is counted from the leaving time.
            'overtime' => $overtime[(string) $person->id] ?? [],
        ])->all();

        return $data;
    }

    /**
     * HR may name any place, so it must be the office or a project the company really has people or days at.
     *
     * @param  array{companyId:string,isHr:bool,marks:list<string>}  $viewer
     */
    private function isPlace(array $viewer, string $place): bool
    {
        return ! $viewer['isHr'] || in_array($place, $viewer['marks'], true) || in_array($place, array_column($this->access->places($viewer), 'id'), true);
    }

    /**
     * @param  array{companyId:string,personId:?string}  $viewer
     * @return array<string,mixed>|null
     */
    private function me(array $viewer, string $today): ?array
    {
        $person = $viewer['personId'] === null ? null : DB::table('company_people')->where('id', $viewer['personId'])->first();
        if ($person === null) {
            return null;
        }
        $mark = $this->record->present($this->record->marks($viewer['companyId'])->where('mark.person_id', $person->id)->where('mark.day', $today)->get(), true);
        $day = $this->record->day($viewer['companyId'], AttendanceAccess::OFFICE, $today);

        return [
            'personId' => (string) $person->id, 'mark' => array_values($mark)[0] ?? null,
            'onLeave' => $mark === [] && $this->leave->on($viewer['companyId'], $today, [(string) $person->id]) !== [],
            'canPress' => $person->project_id === null && ($person->started_on === null || $person->started_on <= $today)
                && ($person->left_on === null || $person->left_on >= $today) && ($day === null || $day->state === 'open'),
        ];
    }
}
