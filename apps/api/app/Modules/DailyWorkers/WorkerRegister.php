<?php

namespace App\Modules\DailyWorkers;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The company's list of daily-paid workers (spec 373): each person once, on the list of one or more sites. An ID number
 * goes in and only the HR Officer gets it out again, one at a time, with a line in the history.
 */
final readonly class WorkerRegister
{
    public function __construct(private WorkerAccess $access, private WorkerTrades $trades, private WorkerSheetRecord $record) {}

    /**
     * A new person on the company's list and on the list of this site.
     *
     * @return array<string,mixed>
     */
    public function add(User $user, string $place, mixed $value, mixed $sameNameSeen): array
    {
        $viewer = $this->lister($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $worker = WorkerValues::worker($value);
        if ($worker === null || ! is_bool($sameNameSeen) || ! $this->trades->exists($viewer['companyId'], $worker['tradeId'])) {
            return ['status' => 'invalid'];
        }
        $company = $viewer['companyId'];
        $hash = $worker['idNumber'] === null ? null : WorkerValues::fingerprint($company, $worker['idNumber']);
        if ($hash !== null && DB::table('company_workers')->where('company_id', $company)->where('id_number_hash', $hash)->exists()) {
            return ['status' => 'same-number'];
        }
        if (! $sameNameSeen && DB::table('company_workers')->where('company_id', $company)->where('name', $worker['name'])->exists()) {
            return ['status' => 'same-name'];
        }
        $id = (string) Str::uuid();
        try {
            DB::transaction(function () use ($viewer, $place, $worker, $hash, $id): void {
                DB::table('company_workers')->insert([
                    'id' => $id, 'company_id' => $viewer['companyId'], 'name' => $worker['name'], 'trade_id' => $worker['tradeId'],
                    'phone_encrypted' => $worker['phone'] === null ? null : Crypt::encryptString($worker['phone']),
                    'id_number_encrypted' => $worker['idNumber'] === null ? null : Crypt::encryptString($worker['idNumber']), 'id_number_hash' => $hash,
                    'record_version' => 1, 'created_by_account_id' => $viewer['accountId'], 'created_at' => now(), 'updated_at' => now(),
                ]);
                $this->record->history($viewer, 'added', null, $id);
                $this->putOnList($viewer, $id, $place, true);
            });
        } catch (UniqueConstraintViolationException) {
            // Two people added the same ID number at the same moment.
            return ['status' => 'same-number'];
        }

        return ['status' => 'ok', 'data' => ['id' => $id]];
    }

    /**
     * People of the company by a part of the name, so nobody is added twice.
     *
     * @return array<string,mixed>
     */
    public function find(User $user, string $place, mixed $name): array
    {
        $viewer = $this->lister($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $name = WorkerValues::name($name, 160);
        if ($name === null) {
            return ['status' => 'invalid'];
        }
        $listed = $this->record->listed($viewer['companyId'], $place)->pluck('worker_id')->flip();
        $workers = DB::table('company_workers')->where('company_id', $viewer['companyId'])->where('name', 'like', '%'.addcslashes($name, '%_\\').'%')
            ->orderBy('name')->orderBy('id')->limit(10)->get(['id', 'name', 'trade_id']);

        return ['status' => 'ok', 'data' => ['workers' => $workers->map(static fn (object $worker): array => [
            'id' => (string) $worker->id, 'name' => $worker->name, 'tradeId' => (string) $worker->trade_id, 'isHere' => $listed->has($worker->id),
        ])->all()]];
    }

    /** @return array<string,mixed> */
    public function list(User $user, string $place, string $workerId, bool $listed): array
    {
        $viewer = $this->lister($user, $place);
        if ($viewer === null || ! DB::table('company_workers')->where('company_id', $viewer['companyId'])->where('id', $workerId)->exists()) {
            return ['status' => 'inaccessible'];
        }
        DB::transaction(fn () => $this->putOnList($viewer, $workerId, $place, $listed), 3);

        return ['status' => 'ok', 'data' => ['id' => $workerId]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $workerId): array
    {
        [$viewer, $worker] = $this->keeper($user, $workerId);
        if ($viewer === null || $worker === null) {
            return ['status' => 'inaccessible'];
        }
        $visible = array_column($this->access->places($viewer), 'label', 'id');
        $sites = DB::table('company_worker_sites')->where('worker_id', $workerId)->where('is_listed', true)->pluck('project_id');
        $data = [
            'id' => (string) $worker->id, 'name' => $worker->name, 'tradeId' => (string) $worker->trade_id, 'phone' => WorkerSheetRecord::open($worker->phone_encrypted),
            'hasIdNumber' => $worker->id_number_encrypted !== null, 'recordVersion' => (int) $worker->record_version, 'canOpenNumber' => $viewer['isHr'],
            'sites' => $sites->filter(static fn (string $id): bool => isset($visible[$id]))->map(static fn (string $id): string => $visible[$id])->sort()->values()->all(),
        ];
        if ($viewer['isHr']) {
            $data['history'] = DB::table('company_worker_history as line')->leftJoin('customer_accounts as actor', 'actor.id', '=', 'line.actor_account_id')
                ->where('line.worker_id', $workerId)->orderByDesc('line.id')->limit(50)->get(['line.id', 'line.action', 'line.details', 'line.occurred_at', 'actor.label as actor'])
                ->map(static fn (object $line): array => [
                    'id' => (string) $line->id, 'action' => $line->action, 'by' => $line->actor, 'at' => substr((string) $line->occurred_at, 0, 19),
                    'fields' => $line->action === 'changed' ? (json_decode((string) $line->details, true)['fields'] ?? []) : [],
                ])->all();
        }

        return ['status' => 'ok', 'data' => $data];
    }

    /**
     * Site Manager or HR. An empty ID number leaves the one on record; only HR replaces one.
     *
     * @return array<string,mixed>
     */
    public function update(User $user, string $workerId, mixed $value, int $version): array
    {
        [$viewer, $worker] = $this->keeper($user, $workerId);
        if ($viewer === null || $worker === null) {
            return ['status' => 'inaccessible'];
        }
        $next = WorkerValues::worker($value);
        if ($next === null || ! $this->trades->exists($viewer['companyId'], $next['tradeId'])) {
            return ['status' => 'invalid'];
        }
        $hash = $next['idNumber'] === null ? null : WorkerValues::fingerprint($viewer['companyId'], $next['idNumber']);
        try {
            $status = DB::transaction(function () use ($viewer, $workerId, $next, $hash, $version): string {
                // Sheets are locked before the worker, as when a sheet is saved, so the two never wait for each other.
                $days = DB::table('company_worker_days')->where('company_id', $viewer['companyId'])->where('state', '!=', 'approved')
                    ->whereIn('id', DB::table('company_worker_ticks')->where('worker_id', $workerId)->select('worker_day_id'))->orderBy('id')->lockForUpdate()->get();
                $worker = DB::table('company_workers')->where('id', $workerId)->lockForUpdate()->firstOrFail();
                if ((int) $worker->record_version !== $version) {
                    return 'conflict';
                }
                $newNumber = $hash !== null && $hash !== $worker->id_number_hash;
                if ($newNumber && $worker->id_number_hash !== null && ! $viewer['isHr']) {
                    return 'denied';
                }
                $fields = array_keys(array_filter([
                    'name' => $worker->name !== $next['name'], 'trade' => $worker->trade_id !== $next['tradeId'],
                    'phone' => WorkerSheetRecord::open($worker->phone_encrypted) !== $next['phone'], 'idNumber' => $newNumber,
                ]));
                if ($fields === []) {
                    return 'saved';
                }
                DB::table('company_workers')->where('id', $workerId)->update([
                    'name' => $next['name'], 'trade_id' => $next['tradeId'], 'phone_encrypted' => $next['phone'] === null ? null : Crypt::encryptString($next['phone']),
                    ...($newNumber ? ['id_number_encrypted' => Crypt::encryptString((string) $next['idNumber']), 'id_number_hash' => $hash] : []),
                    'record_version' => $version + 1, 'updated_at' => now(),
                ]);
                $this->record->history($viewer, 'changed', null, $workerId, ['fields' => $fields]);
                if (in_array('trade', $fields, true)) {
                    // A corrected trade reaches the days nobody has approved yet; approved days stay as they were.
                    foreach ($days as $day) {
                        DB::table('company_worker_ticks')->where('worker_day_id', $day->id)->where('worker_id', $workerId)->update(['trade_id' => $next['tradeId'], 'updated_at' => now()]);
                        $this->record->changeDay($day, []);
                    }
                }

                return 'saved';
            }, 3);
        } catch (UniqueConstraintViolationException) {
            $status = 'same-number';
        }

        return $status === 'saved' ? $this->show($user, $workerId) : ['status' => $status];
    }

    /** HR Officer only, and every opening is written down. @return array<string,mixed> */
    public function showNumber(User $user, string $workerId): array
    {
        [$viewer, $worker] = $this->keeper($user, $workerId);
        if ($viewer === null || $worker === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        if ($worker->id_number_encrypted === null) {
            return ['status' => 'no-number'];
        }
        $this->record->history($viewer, 'number-opened', null, $workerId);

        return ['status' => 'ok', 'data' => ['idNumber' => WorkerSheetRecord::open($worker->id_number_encrypted)]];
    }

    /** @return array<string,mixed> */
    public function addTrade(User $user, mixed $nameAr, mixed $nameEn): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->seesRates($viewer)) {
            return ['status' => 'denied'];
        }
        $ar = $nameAr === null ? null : WorkerValues::name($nameAr, 80);
        $en = $nameEn === null ? null : WorkerValues::name($nameEn, 80);
        if (($nameAr !== null && $ar === null) || ($nameEn !== null && $en === null) || ($ar ?? $en) === null) {
            return ['status' => 'invalid'];
        }

        return $this->trades->add($viewer['companyId'], $viewer['accountId'], $ar, $en)
            ? ['status' => 'ok', 'data' => ['trades' => $this->trades->all($viewer['companyId'])]] : ['status' => 'same-name'];
    }

    /** Whoever keeps the list of a site names the subcontractors that work there. @return array<string,mixed> */
    public function addSubcontractor(User $user, mixed $name): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && $viewer['ticks'] === [] && $viewer['manages'] === [])) {
            return ['status' => 'inaccessible'];
        }
        $name = WorkerValues::name($name, 160);
        if ($name === null) {
            return ['status' => 'invalid'];
        }
        // The same name again is the same company.
        DB::table('company_worker_subcontractors')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'name' => $name, 'created_by_account_id' => $viewer['accountId'], 'created_at' => now(), 'updated_at' => now(),
        ]);

        return ['status' => 'ok', 'data' => ['subcontractors' => $this->subcontractors($viewer['companyId'])]];
    }

    /** @return list<array{id:string,name:string}> */
    public function subcontractors(string $companyId): array
    {
        return DB::table('company_worker_subcontractors')->where('company_id', $companyId)->orderBy('name')->limit(1000)->get(['id', 'name'])
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'name' => (string) $row->name])->all();
    }

    /** @param array{accountId:string,companyId:string} $viewer */
    private function putOnList(array $viewer, string $workerId, string $place, bool $listed): void
    {
        $row = DB::table('company_worker_sites')->where('worker_id', $workerId)->where('project_id', $place)->lockForUpdate()->first();
        if (($row !== null && (bool) $row->is_listed) === $listed) {
            return;
        }
        DB::table('company_worker_sites')->upsert(
            [['company_id' => $viewer['companyId'], 'worker_id' => $workerId, 'project_id' => $place, 'is_listed' => $listed, 'created_at' => now(), 'updated_at' => now()]],
            ['worker_id', 'project_id'], ['is_listed', 'updated_at'],
        );
        $this->record->history($viewer, $listed ? 'listed' : 'unlisted', null, $workerId, ['projectId' => $place]);
    }

    /** @return array<string,mixed>|null the viewer, when they keep the list of this site */
    private function lister(User $user, string $place): ?array
    {
        $viewer = $this->access->viewer($user);

        return $viewer !== null && $this->access->mayRead($viewer, $place) && $this->access->mayList($viewer, $place) ? $viewer : null;
    }

    /**
     * HR, or the Site Manager of a site where the person is on the list or was ticked. Not a Site Engineer.
     *
     * @return array{0:array<string,mixed>|null,1:object|null}
     */
    private function keeper(User $user, string $workerId): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && $viewer['manages'] === [])) {
            return [null, null];
        }
        $worker = DB::table('company_workers')->where('company_id', $viewer['companyId'])->where('id', $workerId)
            ->when(! $viewer['isHr'], fn (Builder $query) => $query->where(fn (Builder $mine) => $mine
                ->whereIn('id', DB::table('company_worker_sites')->where('is_listed', true)->whereIn('project_id', $viewer['manages'])->select('worker_id'))
                ->orWhereIn('id', DB::table('company_worker_ticks')->whereIn('project_id', $viewer['manages'])->select('worker_id'))))->first();

        return [$viewer, $worker];
    }
}
