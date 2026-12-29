<?php

namespace App\Modules\DailyWorkers;

use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** One site on one day (spec 373): the engineer ticks and counts, the manager approves or sends back, HR may reopen. */
final readonly class WorkerSheets
{
    /** How far back a sheet can be filled in. */
    private const TICK_DAYS = 31;

    public function __construct(
        private WorkerAccess $access, private WorkerRegister $register, private WorkerTrades $trades,
        private WorkerSheetRecord $record, private TradeRates $rates, private CompanyPeopleAccess $people,
    ) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today();
        $firstDay = $today->subDays(self::TICK_DAYS)->toDateString();
        $places = $this->access->places($viewer);
        $days = DB::table('company_worker_days')->where('company_id', $viewer['companyId'])->whereIn('project_id', array_column($places, 'id'))
            ->where('record_version', '>', 0)->whereIn('state', ['open', 'returned'])->where('day', '>=', $firstDay)
            ->orderBy('day')->get(['project_id', 'day', 'state'])->groupBy('project_id');
        $startedToday = DB::table('company_worker_days')->where('company_id', $viewer['companyId'])->where('day', $today->toDateString())
            ->where('record_version', '>', 0)->pluck('project_id')->flip();
        $listed = DB::table('company_worker_sites')->where('company_id', $viewer['companyId'])->where('is_listed', true)
            ->groupBy('project_id')->selectRaw('project_id, COUNT(*) as workers')->pluck('workers', 'project_id');

        return ['status' => 'ok', 'data' => [
            'today' => $today->toDateString(), 'firstDay' => $firstDay,
            'canManage' => $viewer['isHr'] || $viewer['manages'] !== [], 'isHr' => $viewer['isHr'],
            'seesRates' => $this->access->seesRates($viewer), 'canDecideRates' => $viewer['isDirector'],
            'waitingRates' => $viewer['isDirector'] ? DB::table('company_worker_rates')->where('company_id', $viewer['companyId'])->where('state', 'waiting')->count() : 0,
            'places' => array_map(fn (array $place): array => [
                ...$place, 'canTick' => $this->access->mayTick($viewer, $place['id']), 'canApprove' => $this->access->mayApprove($viewer, $place['id']),
                'canList' => $this->access->mayList($viewer, $place['id']), 'seesWages' => $this->access->seesWages($viewer, $place['id']),
                'workers' => (int) ($listed[$place['id']] ?? 0), 'startedToday' => $startedToday->has($place['id']),
                'waitingDays' => $days->get($place['id'], collect())->where('state', 'open')->pluck('day')->values()->all(),
                'returnedDays' => $days->get($place['id'], collect())->where('state', 'returned')->pluck('day')->values()->all(),
            ], $places),
            'trades' => $this->trades->all($viewer['companyId']), 'subcontractors' => $this->register->subcontractors($viewer['companyId']),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $place, string $day): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->isPast($day) ? ['status' => 'ok', 'data' => $this->read($viewer, $place, $day)] : ['status' => 'invalid'];
    }

    /**
     * The Site Engineer's ticks and numbers. The same sheet sent twice (a lost reply, a phone that tries again) changes
     * nothing; a different answer must have seen the one it replaces.
     *
     * @return array<string,mixed>
     */
    public function save(User $user, string $place, string $day, mixed $ticks, mixed $counts): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayTick($viewer, $place)) {
            return ['status' => 'denied'];
        }
        $sheet = WorkerValues::sheet($ticks, $counts);
        if ($sheet === null || ! $this->isPast($day) || $day < $this->people->today()->subDays(self::TICK_DAYS)->toDateString()) {
            return ['status' => 'invalid'];
        }
        $status = DB::transaction(fn (): string => $this->write($viewer, $place, $day, $sheet), 3);

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /**
     * The Site Manager, or HR in their place. Never the person who ticked, and always of the version that was on screen.
     *
     * @return array<string,mixed>
     */
    public function approve(User $user, string $place, string $day, int $version, mixed $twoSitesSeen): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayApprove($viewer, $place)) {
            return ['status' => 'denied'];
        }
        if (! $this->isPast($day) || ! is_bool($twoSitesSeen)) {
            return ['status' => 'invalid'];
        }
        $status = $this->change($viewer, $place, $day, $version, function (object $row) use ($viewer, $place, $day, $twoSitesSeen): string {
            if ($row->state !== 'open') {
                return 'conflict';
            }
            if ($this->record->filledIn($viewer['accountId'], (string) $row->id)) {
                return 'you-ticked';
            }
            $came = $this->ticks((string) $row->id)->where('came', true)->keys()->all();
            $twice = array_keys($this->record->elsewhere($viewer['companyId'], $place, $day, $came));
            if ($twice !== [] && ! $twoSitesSeen) {
                return 'two-sites';
            }
            $this->record->changeDay($row, ['state' => 'approved', 'approved_at' => now(), 'approved_by_account_id' => $viewer['accountId'], 'note_encrypted' => null]);
            $this->record->history($viewer, 'approved', (string) $row->id, null, ['workers' => count($came), 'alsoElsewhere' => $twice]);

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /** @return array<string,mixed> */
    public function sendBack(User $user, string $place, string $day, int $version, mixed $note): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayApprove($viewer, $place)) {
            return ['status' => 'denied'];
        }
        $note = PeopleValues::note($note, 500);
        if (! $this->isPast($day) || $note === null) {
            return ['status' => 'invalid'];
        }
        $status = $this->change($viewer, $place, $day, $version, function (object $row) use ($viewer, $note): string {
            if ($row->state !== 'open') {
                return 'conflict';
            }
            $this->record->changeDay($row, [
                'state' => 'returned', 'returned_at' => now(), 'returned_by_account_id' => $viewer['accountId'], 'note_encrypted' => WorkerSheetRecord::seal($note),
            ]);
            $this->record->history($viewer, 'sent-back', (string) $row->id, null, null, $note);

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /** HR only, with a reason. The day then needs an approval again. @return array<string,mixed> */
    public function reopen(User $user, string $place, string $day, int $version, mixed $reason): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        $reason = PeopleValues::note($reason, 500);
        if (! $this->isPast($day) || $reason === null) {
            return ['status' => 'invalid'];
        }
        $status = $this->change($viewer, $place, $day, $version, function (object $row) use ($viewer, $reason): string {
            if ($row->state !== 'approved') {
                return 'conflict';
            }
            $this->record->changeDay($row, ['state' => 'open', 'approved_at' => null, 'approved_by_account_id' => null]);
            $this->record->history($viewer, 'reopened', (string) $row->id, null, null, $reason);

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user, $place, $day) : ['status' => $status];
    }

    /**
     * What the daily report receives: numbers by trade, own workers and subcontractors' together, once approved. No
     * name, no company and no amount.
     *
     * @return array<string,mixed>
     */
    public function headcount(User $user, string $place, string $day): array
    {
        $viewer = $this->reader($user, $place);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->isPast($day)) {
            return ['status' => 'invalid'];
        }
        $row = $this->record->day($viewer['companyId'], $place, $day);
        if ($row === null || $row->state !== 'approved') {
            return ['status' => 'ok', 'data' => ['day' => $day, 'state' => $row === null ? 'none' : 'waiting', 'total' => null, 'trades' => []]];
        }
        $byTrade = [];
        foreach ($this->ticks((string) $row->id)->where('came', true) as $tick) {
            $byTrade[$tick->trade_id] = ($byTrade[$tick->trade_id] ?? 0) + 1;
        }
        foreach ($this->counts((string) $row->id) as $count) {
            $byTrade[$count->trade_id] = ($byTrade[$count->trade_id] ?? 0) + (int) $count->headcount;
        }
        $trades = array_values(array_filter($this->trades->all($viewer['companyId']), static fn (array $trade): bool => ($byTrade[$trade['id']] ?? 0) > 0));

        return ['status' => 'ok', 'data' => [
            'day' => $day, 'state' => 'approved', 'total' => array_sum($byTrade),
            'trades' => array_map(static fn (array $trade): array => ['nameAr' => $trade['nameAr'], 'nameEn' => $trade['nameEn'], 'count' => $byTrade[$trade['id']]], $trades),
        ]];
    }

    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array{ticks:list<array<string,mixed>>,counts:list<array<string,mixed>>}  $sheet
     */
    private function write(array $viewer, string $place, string $day, array $sheet): string
    {
        $company = $viewer['companyId'];
        $row = $this->record->lockDay($company, $place, $day);
        if ($sheet['ticks'] === [] && $sheet['counts'] === []) {
            if ((int) $row->record_version === 0) {
                return 'invalid';
            }
            if ($row->state === 'returned') {
                $this->record->changeDay($row, ['state' => 'open', 'note_encrypted' => null]);
                $this->record->history($viewer, 'saved', (string) $row->id, null, ['ticks' => [], 'counts' => []]);
            }

            return 'saved';
        }
        $ids = array_column($sheet['ticks'], 'workerId');
        // Held until the end, so a trade changed at this moment is either on this sheet already or corrected on it after.
        $workers = DB::table('company_workers')->where('company_id', $company)->whereIn('id', $ids)
            ->whereIn('id', DB::table('company_worker_sites')->where('project_id', $place)->select('worker_id'))->orderBy('id')->sharedLock()->get(['id', 'trade_id'])->keyBy('id');
        $ticks = $this->ticks((string) $row->id);
        $counts = $this->counts((string) $row->id)->keyBy(static fn (object $count): string => $count->subcontractor_id.$count->trade_id);
        $tickChanges = $countChanges = [];
        foreach ($sheet['ticks'] as $entry) {
            // Taken off the list while the phone had no signal is no reason to lose the day; never on it is.
            if (! $workers->has($entry['workerId'])) {
                return 'not-here';
            }
            $current = $ticks->get($entry['workerId']);
            if (($current !== null && (bool) $current->came) === $entry['came']) {
                continue;
            }
            if (($current === null ? 0 : (int) $current->record_version) !== $entry['version']) {
                return 'conflict';
            }
            $tickChanges[] = [$entry, $current];
        }
        foreach ($sheet['counts'] as $entry) {
            $current = $counts->get($entry['subcontractorId'].$entry['tradeId']);
            if (($current === null ? 0 : (int) $current->headcount) === $entry['headcount']) {
                continue;
            }
            if (($current === null ? 0 : (int) $current->record_version) !== $entry['version']) {
                return 'conflict';
            }
            if ($current === null && (! $this->trades->exists($company, $entry['tradeId'])
                || ! DB::table('company_worker_subcontractors')->where('company_id', $company)->where('id', $entry['subcontractorId'])->exists())) {
                return 'invalid';
            }
            $countChanges[] = [$entry, $current];
        }
        // "Nobody came" is an answer too: an empty first sheet is kept, so that it can be approved.
        if ($tickChanges === [] && $countChanges === [] && (int) $row->record_version > 0) {
            return 'saved';
        }
        if ($row->state === 'approved') {
            return 'approved';
        }
        foreach ($tickChanges as [$entry, $current]) {
            $this->record->tick($viewer, $row, $entry['workerId'], (string) $workers[$entry['workerId']]->trade_id, $current, $entry['came'], $entry['savedAt']);
        }
        foreach ($countChanges as [$entry, $current]) {
            $this->record->count($viewer, $row, $entry['subcontractorId'], $entry['tradeId'], $current, $entry['headcount'], $entry['savedAt']);
        }
        $this->record->changeDay($row, ['state' => 'open', 'note_encrypted' => null]);
        $this->record->history($viewer, 'saved', (string) $row->id, null, [
            'ticks' => array_map(static fn (array $change): array => ['workerId' => $change[0]['workerId'], 'came' => $change[0]['came']], $tickChanges),
            'counts' => array_map(static fn (array $change): array => ['subcontractorId' => $change[0]['subcontractorId'], 'tradeId' => $change[0]['tradeId'], 'headcount' => $change[0]['headcount']], $countChanges),
        ]);

        return 'saved';
    }

    /**
     * Locks a sheet that has something on it and checks that it is the one the person saw.
     *
     * @param  array{companyId:string}  $viewer
     * @param  callable(object):string  $change
     */
    private function change(array $viewer, string $place, string $day, int $version, callable $change): string
    {
        return DB::transaction(function () use ($viewer, $place, $day, $version, $change): string {
            if ($this->record->day($viewer['companyId'], $place, $day) === null) {
                return 'empty';
            }
            $row = $this->record->lockDay($viewer['companyId'], $place, $day);

            return (int) $row->record_version === $version ? $change($row) : 'conflict';
        }, 3);
    }

    /**
     * @param  array{accountId:string,companyId:string,isHr:bool,isDirector:bool,ticks:list<string>,manages:list<string>,directs:list<string>}  $viewer
     * @return array<string,mixed>
     */
    private function read(array $viewer, string $place, string $day): array
    {
        $company = $viewer['companyId'];
        $row = $this->record->day($company, $place, $day);
        $state = $row === null ? 'none' : (string) $row->state;
        $ticks = $row === null ? collect() : $this->ticks((string) $row->id);
        $counts = $row === null ? collect() : $this->counts((string) $row->id);
        $manages = $this->access->mayApprove($viewer, $place);
        $canTick = $this->access->mayTick($viewer, $place);
        // An approved day is the people who came; before that, everyone on the list of the site.
        $ids = $state === 'approved' ? $ticks->where('came', true)->keys()->all()
            : [...$ticks->where('came', true)->keys()->all(), ...$this->record->listed($company, $place)->pluck('worker_id')->all()];
        $workers = DB::table('company_workers')->where('company_id', $company)->whereIn('id', $ids)->orderBy('name')->orderBy('id')->get();
        $elsewhere = $this->record->elsewhere($company, $place, $day, $workers->pluck('id')->all());
        $visible = array_column($this->access->places($viewer), 'id');
        $listed = $this->record->listed($company, $place)->pluck('worker_id')->flip();

        $data = [
            'place' => ['id' => $place, 'label' => (string) DB::table('projects')->where('id', $place)->value('label')],
            'day' => $day, 'today' => $this->people->today()->toDateString(), 'state' => $state, 'recordVersion' => $row === null ? 0 : (int) $row->record_version,
            'note' => $state === 'returned' ? WorkerSheetRecord::open($row->note_encrypted) : null,
            'approvedAt' => $state === 'approved' ? $row->approved_at : null,
            'approvedBy' => $state === 'approved' ? DB::table('customer_accounts')->where('id', $row->approved_by_account_id)->value('label') : null,
            'canTick' => $canTick && $state !== 'approved' && $day >= $this->people->today()->subDays(self::TICK_DAYS)->toDateString(),
            'canList' => $this->access->mayList($viewer, $place), 'canApprove' => $manages && $state === 'open',
            'youTicked' => $row !== null && $this->record->filledIn($viewer['accountId'], (string) $row->id),
            'canReopen' => $viewer['isHr'] && $state === 'approved',
            'workers' => $workers->map(static fn (object $worker): array => [
                'id' => (string) $worker->id, 'name' => $worker->name, 'tradeId' => (string) ($ticks->get($worker->id)->trade_id ?? $worker->trade_id),
                'isListed' => $listed->has($worker->id), 'came' => (bool) ($ticks->get($worker->id)->came ?? false), 'recordVersion' => (int) ($ticks->get($worker->id)->record_version ?? 0),
                'elsewhere' => array_map(static fn (array $other): array => ['label' => $viewer['isHr'] || in_array($other['projectId'], $visible, true) ? $other['label'] : null], $elsewhere[$worker->id] ?? []),
                ...($manages ? ['hasPhone' => $worker->phone_encrypted !== null, 'hasIdNumber' => $worker->id_number_encrypted !== null] : []),
            ])->all(),
            // A line brought back to zero is still answered, with its version, until the day is approved.
            'counts' => ($state === 'approved' ? $counts->where('headcount', '>', 0) : $counts)->map(static fn (object $count): array => [
                'subcontractorId' => (string) $count->subcontractor_id, 'tradeId' => (string) $count->trade_id, 'headcount' => (int) $count->headcount, 'recordVersion' => (int) $count->record_version,
            ])->values()->all(),
        ];
        if ($this->access->seesWages($viewer, $place)) {
            $data['wages'] = $this->wages($company, $day, $ticks->where('came', true));
        }
        if ($manages) {
            $data['history'] = $row === null ? [] : $this->history((string) $row->id);
        }

        return $data;
    }

    /**
     * What the ticked days come to at the approved rates, by trade. Worked out each time, kept nowhere and owed to nobody.
     *
     * @param  Collection<string,object>  $came
     * @return array<string,mixed>
     */
    private function wages(string $companyId, string $day, Collection $came): array
    {
        $inForce = $this->rates->inForce($companyId);
        $total = 0;
        $trades = [];
        foreach ($came->groupBy('trade_id') as $tradeId => $ticks) {
            $rate = TradeRates::rateOn($inForce, (string) $tradeId, $day);
            $total += $rate === null ? 0 : $rate['piastres'] * $ticks->count();
            $trades[] = ['tradeId' => (string) $tradeId, 'workers' => $ticks->count(), 'rate' => $rate['amount'] ?? null, 'amount' => $rate === null ? null : $rate['piastres'] * $ticks->count() / 100];
        }

        return ['total' => $total / 100, 'trades' => $trades];
    }

    /** @return list<array<string,mixed>> */
    private function history(string $dayId): array
    {
        return DB::table('company_worker_history as line')->leftJoin('customer_accounts as actor', 'actor.id', '=', 'line.actor_account_id')
            ->where('line.worker_day_id', $dayId)->orderByDesc('line.id')->limit(50)->get(['line.id', 'line.action', 'line.details', 'line.reason_encrypted', 'line.occurred_at', 'actor.label as actor'])
            ->map(static function (object $line): array {
                $details = json_decode((string) $line->details, true);

                return [
                    'id' => (string) $line->id, 'action' => $line->action, 'by' => $line->actor, 'at' => substr((string) $line->occurred_at, 0, 19),
                    'reason' => WorkerSheetRecord::open($line->reason_encrypted),
                    'changes' => $line->action === 'saved' ? count($details['ticks'] ?? []) + count($details['counts'] ?? []) : null,
                ];
            })->all();
    }

    /** @return Collection<string,object> by worker */
    private function ticks(string $dayId): Collection
    {
        return DB::table('company_worker_ticks')->where('worker_day_id', $dayId)->get()->keyBy('worker_id');
    }

    /** @return Collection<int,object> */
    private function counts(string $dayId): Collection
    {
        return DB::table('company_worker_counts')->where('worker_day_id', $dayId)->orderBy('created_at')->orderBy('id')->get();
    }

    /** @return array<string,mixed>|null */
    private function reader(User $user, string $place): ?array
    {
        $viewer = $this->access->viewer($user);

        return $viewer !== null && $this->access->mayRead($viewer, $place) ? $viewer : null;
    }

    private function isPast(string $day): bool
    {
        return AttendanceValues::isDay($day) && $day <= $this->people->today()->toDateString();
    }
}
