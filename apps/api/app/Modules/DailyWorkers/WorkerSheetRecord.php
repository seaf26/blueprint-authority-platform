<?php

namespace App\Modules\DailyWorkers;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** The rows behind a day sheet (spec 373): locks it, writes it and its history, and reads it back. Decides no access. */
final readonly class WorkerSheetRecord
{
    /** Locks the sheet so that an approval and a late tick cannot pass each other. Call inside a transaction. */
    public function lockDay(string $companyId, string $place, string $day): object
    {
        $now = now();
        DB::table('company_worker_days')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'project_id' => $place, 'day' => $day,
            'state' => 'open', 'record_version' => 0, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return $this->dayQuery($companyId, $place, $day)->lockForUpdate()->firstOrFail();
    }

    /** Null while nothing has been saved on it. */
    public function day(string $companyId, string $place, string $day): ?object
    {
        return $this->dayQuery($companyId, $place, $day)->where('record_version', '>', 0)->first();
    }

    /** @param array<string,mixed> $values */
    public function changeDay(object $row, array $values): void
    {
        DB::table('company_worker_days')->where('id', $row->id)->update([...$values, 'record_version' => (int) $row->record_version + 1, 'updated_at' => now()]);
    }

    /** @param array{accountId:string,companyId:string} $viewer */
    public function tick(array $viewer, object $day, string $workerId, string $tradeId, ?object $current, bool $came, ?CarbonImmutable $savedAt): void
    {
        $this->write('company_worker_ticks', $viewer, $day, $current, ['worker_id' => $workerId, 'project_id' => $day->project_id, 'day' => $day->day], [
            'came' => $came, 'trade_id' => $tradeId,
        ], $savedAt);
    }

    /** @param array{accountId:string,companyId:string} $viewer */
    public function count(array $viewer, object $day, string $subcontractorId, string $tradeId, ?object $current, int $headcount, ?CarbonImmutable $savedAt): void
    {
        $this->write('company_worker_counts', $viewer, $day, $current, ['subcontractor_id' => $subcontractorId, 'trade_id' => $tradeId], ['headcount' => $headcount], $savedAt);
    }

    /**
     * One line of the append-only history. Details are identifiers, counts and names of fields, never a phone or a number.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array<string,mixed>|null  $details
     */
    public function history(array $viewer, string $action, ?string $dayId, ?string $workerId, ?array $details = null, ?string $reason = null): void
    {
        DB::table('company_worker_history')->insert([
            'company_id' => $viewer['companyId'], 'worker_day_id' => $dayId, 'worker_id' => $workerId, 'action' => $action,
            'details' => $details === null ? null : json_encode($details, JSON_THROW_ON_ERROR),
            'reason_encrypted' => $reason === null ? null : self::seal($reason),
            'actor_account_id' => $viewer['accountId'], 'occurred_at' => now()->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** Whoever ticked or counted anything on this sheet, at any time, cannot approve it. */
    public function filledIn(string $accountId, string $dayId): bool
    {
        return DB::table('company_worker_history')->where('worker_day_id', $dayId)->where('action', 'saved')->where('actor_account_id', $accountId)->exists();
    }

    /**
     * The other sheets on which these workers are ticked on that day.
     *
     * @param  list<string>  $workerIds
     * @return array<string,list<array{projectId:string,label:string}>> by worker
     */
    public function elsewhere(string $companyId, string $place, string $day, array $workerIds): array
    {
        $found = [];
        $rows = $workerIds === [] ? [] : DB::table('company_worker_ticks as tick')->join('projects as project', 'project.id', '=', 'tick.project_id')
            ->where('tick.company_id', $companyId)->where('tick.day', $day)->where('tick.came', true)->where('tick.project_id', '!=', $place)
            ->whereIn('tick.worker_id', $workerIds)->orderBy('project.label')->get(['tick.worker_id', 'tick.project_id', 'project.label']);
        foreach ($rows as $row) {
            $found[(string) $row->worker_id][] = ['projectId' => (string) $row->project_id, 'label' => (string) $row->label];
        }

        return $found;
    }

    /** @return Builder workers on the list of a site now */
    public function listed(string $companyId, string $place): Builder
    {
        return DB::table('company_worker_sites')->where('company_id', $companyId)->where('project_id', $place)->where('is_listed', true);
    }

    public static function seal(string $text): string
    {
        return Crypt::encryptString($text);
    }

    public static function open(?string $encrypted): ?string
    {
        return $encrypted === null ? null : Crypt::decryptString($encrypted);
    }

    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array<string,mixed>  $keys
     * @param  array<string,mixed>  $values
     */
    private function write(string $table, array $viewer, object $day, ?object $current, array $keys, array $values, ?CarbonImmutable $savedAt): void
    {
        $now = now();
        $row = [
            ...$values, 'saved_on_phone_at' => $savedAt, 'received_at' => $now, 'marked_by_account_id' => $viewer['accountId'],
            'record_version' => $current === null ? 1 : (int) $current->record_version + 1, 'updated_at' => $now,
        ];
        if ($current === null) {
            DB::table($table)->insert(['id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'worker_day_id' => $day->id, ...$keys, 'created_at' => $now, ...$row]);
        } else {
            DB::table($table)->where('id', $current->id)->update($row);
        }
    }

    private function dayQuery(string $companyId, string $place, string $day): Builder
    {
        return DB::table('company_worker_days')->where('company_id', $companyId)->where('project_id', $place)->where('day', $day);
    }
}
