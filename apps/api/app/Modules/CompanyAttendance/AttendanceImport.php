<?php

namespace App\Modules\CompanyAttendance;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Days read from the office's fingerprint machine (spec 371). The file itself stays in the HR Officer's browser; only
 * the number, the day and the first and last time arrive here. A time a person entered is never replaced.
 */
final readonly class AttendanceImport
{
    private const ROWS = 1000;

    private const LINKS = 500;

    private const DAYS_BACK = 92;

    public function __construct(private AttendanceAccess $access, private AttendanceRecord $record, private CompanyPeopleAccess $people) {}

    /** @return array<string,mixed> */
    public function codes(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $viewer['isHr']) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ok', 'data' => [
            'codes' => DB::table('company_attendance_codes')->where('company_id', $viewer['companyId'])->orderBy('code')->get(['code', 'person_id'])
                ->map(static fn (object $row): array => ['code' => $row->code, 'personId' => (string) $row->person_id])->all(),
            'people' => DB::table('company_people')->where('company_id', $viewer['companyId'])->orderByRaw('COALESCE(name_en, name_ar)')->limit(2000)
                ->get(['id', 'name_ar', 'name_en', 'job_ar', 'job_en'])
                ->map(static fn (object $row): array => ['id' => (string) $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'jobAr' => $row->job_ar, 'jobEn' => $row->job_en])->all(),
        ]];
    }

    /** @return array<string,mixed> */
    public function import(User $user, mixed $links, mixed $rows): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $viewer['isHr']) {
            return ['status' => 'inaccessible'];
        }
        $links = self::list($links, self::LINKS, ['code', 'personId']);
        $rows = self::list($rows, self::ROWS, ['cameAt', 'code', 'day', 'leftAt']);
        if ($links === null || $rows === null) {
            return ['status' => 'invalid'];
        }
        foreach ($links as $link) {
            if (! self::isCode($link['code']) || ! PeopleValues::isUuid($link['personId'])) {
                return ['status' => 'invalid'];
            }
        }
        $today = $this->people->today();
        $oldest = $today->subDays(self::DAYS_BACK)->toDateString();
        foreach ($rows as $row) {
            if (! self::isCode($row['code']) || ! AttendanceValues::isDay($row['day'])) {
                return ['status' => 'invalid'];
            }
        }

        $counts = DB::transaction(function () use ($viewer, $links, $rows, $today, $oldest): ?array {
            $personIds = array_values(array_unique(array_column($links, 'personId')));
            if (DB::table('company_people')->where('company_id', $viewer['companyId'])->whereIn('id', $personIds)->count() !== count($personIds)) {
                return null;
            }
            foreach ($links as $link) {
                DB::table('company_attendance_codes')->upsert([
                    'id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'code' => $link['code'], 'person_id' => $link['personId'],
                    'created_at' => now(), 'updated_at' => now(),
                ], ['company_id', 'code'], ['person_id', 'updated_at']);
            }
            $people = DB::table('company_attendance_codes as code')->join('company_people as person', 'person.id', '=', 'code.person_id')
                ->where('code.company_id', $viewer['companyId'])->get(['code.code', 'person.id', 'person.project_id', 'person.started_on', 'person.left_on'])
                ->keyBy(static fn (object $row): string => 'n'.$row->code);
            $counts = ['added' => 0, 'updated' => 0, 'same' => 0, 'kept' => 0, 'closed' => 0, 'skipped' => 0];
            foreach ($rows as $row) {
                $person = $people->get('n'.$row['code']);
                $mark = $row['day'] > $today->toDateString() || $row['day'] < $oldest ? null : AttendanceValues::mark($row['day'], 'present', $row['cameAt'], $row['leftAt']);
                $counts[$person === null || $mark === null ? 'skipped' : $this->apply($viewer, $person, $row['day'], $mark)]++;
            }

            return $counts;
        });

        return $counts === null ? ['status' => 'invalid'] : ['status' => 'ok', 'data' => $counts];
    }

    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array{status:string,came_at:?string,left_at:?string}  $mark
     */
    private function apply(array $viewer, object $person, string $day, array $mark): string
    {
        $current = DB::table('company_attendance_marks')->where('person_id', $person->id)->where('day', $day)->first();
        if ($current !== null && AttendanceRecord::values($current) === $mark) {
            return 'same';
        }
        if ($current !== null && $current->source !== 'machine') {
            return 'kept';
        }
        if ($current === null && (($person->started_on !== null && $person->started_on > $day) || ($person->left_on !== null && $person->left_on < $day))) {
            return 'skipped';
        }
        $place = $current === null ? ($person->project_id ?? AttendanceAccess::OFFICE)
            : (string) DB::table('company_attendance_days')->where('id', $current->attendance_day_id)->value('place_key');
        // Read first: locking also opens the day, which a closed one does not need.
        $row = $this->record->day($viewer['companyId'], $place, $day);
        if ($row !== null && $row->state === 'closed') {
            return 'closed';
        }
        $row = $this->record->lockDay($viewer['companyId'], $place, $day);
        if ($row->state === 'closed') {
            return 'closed';
        }
        $this->record->write($viewer, $row, (string) $person->id, $current, $mark, $current === null ? 'marked' : 'changed', 'machine');

        return $current === null ? 'added' : 'updated';
    }

    /**
     * @param  list<string>  $keys  sorted
     * @return list<array<string,mixed>>|null
     */
    private static function list(mixed $value, int $limit, array $keys): ?array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > $limit) {
            return null;
        }
        foreach ($value as $entry) {
            if (! PeopleValues::hasExactly($entry, $keys)) {
                return null;
            }
        }

        return $value;
    }

    private static function isCode(mixed $value): bool
    {
        return is_string($value) && preg_match('/^[\p{L}\p{N}._\/-]{1,40}$/u', $value) === 1;
    }
}
