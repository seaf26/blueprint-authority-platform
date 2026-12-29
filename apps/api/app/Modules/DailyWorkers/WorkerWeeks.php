<?php

namespace App\Modules\DailyWorkers;

use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Saturday to Friday, added up (spec 373): days per worker, numbers per trade and per subcontractor. Pays nothing. */
final readonly class WorkerWeeks
{
    public function __construct(private WorkerAccess $access, private TradeRates $rates, private CompanyPeopleAccess $people) {}

    /** @return array<string,mixed> */
    public function show(User $user, string $place, string $day): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ($place !== WorkerAccess::ALL && ! $this->access->mayRead($viewer, $place))) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today()->toDateString();
        if (! AttendanceValues::isDay($day) || $day > $today) {
            return ['status' => 'invalid'];
        }
        $start = CarbonImmutable::parse($day)->startOfWeek(CarbonInterface::SATURDAY);
        $week = array_map(static fn (int $offset): string => $start->addDays($offset)->toDateString(), range(0, 6));
        $places = $place === WorkerAccess::ALL ? array_column($this->access->places($viewer), 'id') : [$place];
        $sheets = DB::table('company_worker_days')->where('company_id', $viewer['companyId'])->whereIn('project_id', $places)
            ->whereIn('day', $week)->where('record_version', '>', 0)->get(['id', 'day', 'state']);
        $ticks = DB::table('company_worker_ticks as tick')->join('company_worker_days as sheet', 'sheet.id', '=', 'tick.worker_day_id')
            ->join('company_workers as worker', 'worker.id', '=', 'tick.worker_id')->whereIn('tick.worker_day_id', $sheets->pluck('id')->all())->where('tick.came', true)
            // Where a person is on two sheets of a day, the approved one counts.
            ->orderBy('worker.name')->orderBy('worker.id')->orderByRaw("sheet.state = 'approved' DESC")->orderBy('tick.id')
            ->get(['tick.worker_id', 'tick.day', 'tick.trade_id', 'sheet.state', 'worker.name', 'worker.trade_id as own_trade']);
        $wages = $places !== [] && array_filter($places, fn (string $id): bool => ! $this->access->seesWages($viewer, $id)) === [];

        $data = [
            'place' => $place === WorkerAccess::ALL ? null : ['id' => $place, 'label' => (string) DB::table('projects')->where('id', $place)->value('label')],
            'days' => array_map(static fn (string $date): array => ['day' => $date, 'state' => self::state($sheets->where('day', $date))], $week),
            'today' => $today, 'workers' => $this->workers($viewer['companyId'], $ticks, $week, $wages ? $this->rates->inForce($viewer['companyId']) : null),
            'trades' => $ticks->unique(static fn (object $tick): string => $tick->worker_id.$tick->day)->groupBy('trade_id')->map(static fn (Collection $mine, string $tradeId): array => [
                'tradeId' => $tradeId, 'days' => array_map(static fn (string $date): int => $mine->where('day', $date)->count(), $week),
            ])->values()->all(),
            'subcontractors' => $this->subcontractors($sheets->pluck('day', 'id'), $week),
        ];
        if ($wages) {
            $data['wages'] = ['total' => array_sum(array_map(static fn (array $worker): int => (int) round(($worker['amount'] ?? 0) * 100), $data['workers'])) / 100];
        }

        return ['status' => 'ok', 'data' => $data];
    }

    /**
     * One line per person. Approved days are the ones a later payment part may read; the amount is of those only.
     *
     * @param  Collection<int,object>  $ticks
     * @param  list<string>  $week
     * @param  Collection<string,Collection<int,object>>|null  $inForce  null for a reader who may not see wages
     * @return list<array<string,mixed>>
     */
    private function workers(string $companyId, Collection $ticks, array $week, ?Collection $inForce): array
    {
        $twice = DB::table('company_worker_ticks')->where('company_id', $companyId)->whereIn('day', $week)->where('came', true)
            ->whereIn('worker_id', $ticks->pluck('worker_id')->unique()->all())->groupBy('worker_id', 'day')->havingRaw('COUNT(*) > 1')
            ->get(['worker_id', 'day'])->mapWithKeys(static fn (object $row): array => [$row->worker_id.$row->day => true]);

        return $ticks->groupBy('worker_id')->map(static function (Collection $mine, string $workerId) use ($week, $inForce, $twice): array {
            $byDay = $mine->unique('day')->keyBy('day');
            $approved = $byDay->where('state', 'approved');
            $line = [
                'id' => $workerId, 'name' => $mine->first()->name, 'tradeId' => (string) $mine->first()->own_trade,
                'days' => array_map(static fn (string $date): array => [
                    'state' => ! $byDay->has($date) ? 'none' : ($approved->has($date) ? 'approved' : 'waiting'), 'twoSites' => $twice->has($workerId.$date),
                ], $week),
                'approvedDays' => $approved->count(), 'waitingDays' => $byDay->count() - $approved->count(),
            ];
            if ($inForce === null) {
                return $line;
            }
            $rates = $approved->map(static fn (object $tick): ?array => TradeRates::rateOn($inForce, (string) $tick->trade_id, (string) $tick->day));

            return [...$line, 'amount' => $rates->sum(static fn (?array $rate): int => $rate['piastres'] ?? 0) / 100, 'missingRate' => $rates->contains(null)];
        })->values()->all();
    }

    /**
     * @param  Collection<string,string>  $dayOf  the day of each sheet
     * @param  list<string>  $week
     * @return list<array<string,mixed>>
     */
    private function subcontractors(Collection $dayOf, array $week): array
    {
        return DB::table('company_worker_counts as line')->join('company_worker_subcontractors as subcontractor', 'subcontractor.id', '=', 'line.subcontractor_id')
            ->whereIn('line.worker_day_id', $dayOf->keys()->all())->where('line.headcount', '>', 0)->orderBy('subcontractor.name')->orderBy('line.trade_id')
            ->get(['line.worker_day_id', 'line.subcontractor_id', 'line.trade_id', 'line.headcount', 'subcontractor.name'])
            ->groupBy(static fn (object $line): string => $line->subcontractor_id.$line->trade_id)->map(static fn (Collection $mine): array => [
                'name' => $mine->first()->name, 'tradeId' => (string) $mine->first()->trade_id,
                'days' => array_map(static fn (string $date): int => (int) $mine->filter(static fn (object $line): bool => $dayOf[$line->worker_day_id] === $date)->sum('headcount'), $week),
            ])->values()->all();
    }

    /** @param Collection<int,object> $sheets */
    private static function state(Collection $sheets): string
    {
        return $sheets->isEmpty() ? 'none' : ($sheets->every(static fn (object $sheet): bool => $sheet->state === 'approved') ? 'approved' : 'waiting');
    }
}
