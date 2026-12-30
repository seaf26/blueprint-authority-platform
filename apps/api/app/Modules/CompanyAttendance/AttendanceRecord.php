<?php

namespace App\Modules\CompanyAttendance;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** The rows behind a day: writes a mark together with its history line, and reads marks back. Decides no access. */
final readonly class AttendanceRecord
{
    /** The values of a day on leave (spec 377). */
    public const LEAVE = ['status' => 'leave', 'came_at' => null, 'left_at' => null];

    /** Locks the day so that a closing and a late roll call cannot pass each other. Call inside a transaction. */
    public function lockDay(string $companyId, string $place, string $day): object
    {
        $now = now();
        DB::table('company_attendance_days')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'project_id' => $place === AttendanceAccess::OFFICE ? null : $place,
            'place_key' => $place, 'day' => $day, 'state' => 'open', 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return $this->dayQuery($companyId, $place, $day)->lockForUpdate()->firstOrFail();
    }

    public function day(string $companyId, string $place, string $day): ?object
    {
        return $this->dayQuery($companyId, $place, $day)->first();
    }

    /**
     * People who belong on the list of a day: assigned to the place, working there on that day, and not marked elsewhere.
     *
     * @return Builder a query on company_people
     */
    public function expected(string $companyId, string $place, string $day): Builder
    {
        return DB::table('company_people')->where('company_id', $companyId)
            ->when($place === AttendanceAccess::OFFICE, fn (Builder $query) => $query->whereNull('project_id'), fn (Builder $query) => $query->where('project_id', $place))
            ->where(fn (Builder $query) => $query->whereNull('started_on')->orWhere('started_on', '<=', $day))
            ->where(fn (Builder $query) => $query->whereNull('left_on')->orWhere('left_on', '>=', $day))
            ->whereNotIn('id', DB::table('company_attendance_marks')->where('company_id', $companyId)->where('day', $day)->select('person_id'));
    }

    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array{status:string,came_at:?string,left_at:?string}  $value
     */
    public function write(array $viewer, object $day, string $personId, ?object $current, array $value, string $action, string $source, ?CarbonImmutable $savedAt = null, ?string $reason = null): void
    {
        $now = now();
        $id = $current === null ? (string) Str::uuid() : (string) $current->id;
        $row = [
            ...$value, 'source' => $source, 'saved_on_phone_at' => $savedAt, 'received_at' => $now,
            'marked_by_account_id' => $viewer['accountId'], 'record_version' => $current === null ? 1 : (int) $current->record_version + 1, 'updated_at' => $now,
            // A reason explains an absence; it goes when the person was not absent after all.
            ...($value['status'] === 'absent' ? [] : ['reason_encrypted' => null]),
        ];
        if ($current === null) {
            DB::table('company_attendance_marks')->insert([
                'id' => $id, 'company_id' => $viewer['companyId'], 'attendance_day_id' => $day->id, 'person_id' => $personId, 'day' => $day->day, 'created_at' => $now, ...$row,
            ]);
        } else {
            DB::table('company_attendance_marks')->where('id', $id)->update($row);
        }
        $this->history($viewer, $id, $personId, $action, $source, $current === null ? null : self::values($current), $value, $savedAt, $reason);
    }

    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array{status:string,came_at:?string,left_at:?string}|null  $before
     * @param  array{status:string,came_at:?string,left_at:?string}  $after
     */
    public function history(array $viewer, string $markId, string $personId, string $action, string $source, ?array $before, array $after, ?CarbonImmutable $savedAt = null, ?string $reason = null): void
    {
        DB::table('company_attendance_history')->insert([
            'company_id' => $viewer['companyId'], 'mark_id' => $markId, 'person_id' => $personId, 'action' => $action, 'source' => $source,
            'before' => $before === null ? null : json_encode($before, JSON_THROW_ON_ERROR), 'after' => json_encode($after, JSON_THROW_ON_ERROR),
            'reason_encrypted' => $reason === null ? null : Crypt::encryptString($reason), 'saved_on_phone_at' => $savedAt,
            'actor_account_id' => $viewer['accountId'], 'occurred_at' => now()->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** @return array{status:string,came_at:?string,left_at:?string} */
    public static function values(object $mark): array
    {
        return ['status' => $mark->status, 'came_at' => $mark->came_at, 'left_at' => $mark->left_at];
    }

    /**
     * Marks as they are sent out. Reasons go only to a reader who may see them.
     *
     * @param  iterable<object>  $rows  marks joined with the account that marked, as `marked_by`
     * @return array<string,array<string,mixed>> mark id => mark
     */
    public function present(iterable $rows, bool $withReasons): array
    {
        $marks = [];
        foreach ($rows as $row) {
            $marks[(string) $row->id] = [
                'id' => (string) $row->id, 'status' => $row->status, 'cameAt' => $row->came_at, 'leftAt' => $row->left_at, 'source' => $row->source, 'by' => $row->marked_by,
                'savedOnPhoneAt' => $row->saved_on_phone_at, 'receivedAt' => $row->received_at,
                'reasonGiven' => $row->reason_encrypted !== null, 'reason' => $withReasons ? self::open($row->reason_encrypted) : null,
                'recordVersion' => (int) $row->record_version, 'earlier' => [],
            ];
        }
        $corrections = $marks === [] ? [] : DB::table('company_attendance_history as history')
            ->leftJoin('customer_accounts as actor', 'actor.id', '=', 'history.actor_account_id')
            ->whereIn('history.mark_id', array_keys($marks))->where('history.action', 'corrected')->orderByDesc('history.id')
            ->get(['history.mark_id', 'history.before', 'history.reason_encrypted', 'history.occurred_at', 'actor.label as actor']);
        foreach ($corrections as $line) {
            $before = $line->before === null ? null : json_decode($line->before, true, 8, JSON_THROW_ON_ERROR);
            $marks[(string) $line->mark_id]['earlier'][] = [
                'status' => $before['status'] ?? null, 'cameAt' => $before['came_at'] ?? null, 'leftAt' => $before['left_at'] ?? null,
                'by' => $line->actor, 'at' => $line->occurred_at, 'reason' => $withReasons ? self::open($line->reason_encrypted) : null,
            ];
        }

        return $marks;
    }

    /** @return Builder marks with the name of the account that marked them */
    public function marks(string $companyId): Builder
    {
        return DB::table('company_attendance_marks as mark')->leftJoin('customer_accounts as marker', 'marker.id', '=', 'mark.marked_by_account_id')
            ->where('mark.company_id', $companyId)->select(['mark.*', 'marker.label as marked_by']);
    }

    private function dayQuery(string $companyId, string $place, string $day): Builder
    {
        return DB::table('company_attendance_days')->where('company_id', $companyId)->where('place_key', $place)->where('day', $day);
    }

    private static function open(?string $encrypted): ?string
    {
        return $encrypted === null ? null : Crypt::decryptString($encrypted);
    }
}
