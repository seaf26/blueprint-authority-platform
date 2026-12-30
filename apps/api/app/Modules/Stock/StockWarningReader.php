<?php

namespace App\Modules\Stock;

use App\Modules\BlockerHelp\Services\WorkingHours;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Works out the warnings of spec 380: what runs low and for how long it lasts, use-by dates, and the daily bell notice. */
final readonly class StockWarningReader
{
    /** The use of the last 14 days, and the fewest different days in them that still say something. */
    private const USE_DAYS = 14;

    private const FEWEST_DAYS = 3;

    private const NEAR_DAYS = 30;

    private const LIST_LIMIT = 100;

    public function __construct(private StockControlReader $control, private WorkingHours $hours) {}

    /**
     * The part of the store page about warnings and requests between stores.
     *
     * @return array<string,mixed>
     */
    public function store(object $store, StockViewer $viewer): array
    {
        $hidden = $this->control->hides($store, $viewer);
        $asks = $store->is_active && StockMoveRequests::asks($store, $viewer);
        $requests = DB::table('stock_move_requests')->where(fn (Builder $query) => $query->where('from_store_id', $store->id)->orWhere('to_store_id', $store->id))
            ->orderByRaw("state = 'asked' DESC")->orderByDesc('asked_at')->limit(self::LIST_LIMIT)->get();

        return [
            'low' => $hidden || ! $store->is_active ? [] : $this->low($store, $viewer, $asks, $requests),
            'useBy' => $this->dates($store, $viewer, $hidden),
            'moveRequests' => $this->requests($store, $viewer, $requests),
            'canAskStores' => $asks,
        ];
    }

    /**
     * Lowest levels of the stores, by "store id|material id".
     *
     * @param  array<int,string>  $storeIds
     * @return array<string,object>
     */
    public function levels(array $storeIds): array
    {
        return DB::table('stock_levels')->whereIn('store_id', $storeIds)->get()->keyBy(fn (object $row): string => $row->store_id.'|'.$row->material_id)->all();
    }

    /**
     * Requests between stores that wait for this person, on the page of the store they answer for.
     *
     * @return list<array{id:string,code:string,number:int,at:string}>
     */
    public function waiting(object $store, StockViewer $viewer): array
    {
        $items = [];
        $rows = DB::table('stock_move_requests')->where(fn (Builder $query) => $query
            ->where(fn (Builder $asked) => $asked->where('from_store_id', $store->id)->where('state', 'asked'))
            ->orWhere(fn (Builder $said) => $said->where('to_store_id', $store->id)->where('state', 'declined')
                ->where('asked_by_account_id', $viewer->accountId)->where('answered_at', '>=', now()->subDays(7))))
            ->orderByDesc('updated_at')->limit(50)->get();
        foreach ($rows as $row) {
            if ($row->state === 'declined' || $viewer->keeps($store)) {
                $items[] = ['id' => (string) $row->id, 'code' => $row->state === 'declined' ? 'stock-request-declined' : 'stock-request-asked',
                    'number' => (int) $row->request_number, 'at' => (string) $this->control->iso($row->updated_at)];
            }
        }

        return $items;
    }

    /**
     * One notice for each store on a working day, for its Storekeeper and the Contractor Site Manager: how many
     * materials need attention. What starts after hours waits for the next working morning.
     *
     * @return array{key:string,number:int,at:string}|null
     */
    public function notice(object $store, StockViewer $viewer): ?array
    {
        if (! $store->is_active || ! StockMoveRequests::asks($store, $viewer) || $this->control->hides($store, $viewer)) {
            return null;
        }
        [$opened, $closed, $day] = $this->hours->lastWorkingDay($store->project_id);
        $starts = [];
        foreach ($this->lowLevels($store->id) as $level) {
            $starts[$level->material_id] = CarbonImmutable::parse((string) $level->low_since, 'UTC');
        }
        $zone = $this->zone($store);
        foreach ($this->openDates($store->id, false)->where('d.use_by', '<=', CarbonImmutable::now($zone)->addDays(self::NEAR_DAYS)->toDateString())->get(['d.*']) as $date) {
            $near = CarbonImmutable::parse((string) $date->use_by, $zone)->subDays(self::NEAR_DAYS)->max(CarbonImmutable::parse((string) $date->recorded_at, 'UTC'));
            $starts[$date->material_id] = isset($starts[$date->material_id]) ? $near->min($starts[$date->material_id]) : $near;
        }
        $starts = array_filter($starts, fn (CarbonImmutable $start): bool => $start->lte($closed));

        return $starts === [] ? null : ['key' => 'stock:stock-low:'.$store->id.':'.$day, 'number' => count($starts),
            'at' => $opened->max(min($starts))->utc()->toIso8601ZuluString()];
    }

    /**
     * @param  Collection<int,\stdClass>  $requests
     * @return list<array<string,mixed>>
     */
    private function low(object $store, StockViewer $viewer, bool $asks, Collection $requests): array
    {
        $levels = $this->lowLevels($store->id);
        $materialIds = $levels->pluck('material_id')->all();
        if ($materialIds === []) {
            return [];
        }
        $use = $this->use($store, $materialIds);
        $onRoad = $this->control->onRoad([$store->id]);
        $others = $asks ? $this->others($store, $viewer, $materialIds, $requests) : [];

        return $levels->map(function (object $level) use ($use, $onRoad, $others): array {
            $balance = StockQuantity::stored($level->balance ?? 0);
            $used = $use[$level->material_id];

            return ['materialId' => $level->material_id, 'quantity' => $balance / 1000, 'lowest' => StockQuantity::number($level->quantity),
                'usedPerDay' => $used['unknown'] === null ? round($used['quantity'] / self::USE_DAYS / 1000, 3) : null, 'useUnknown' => $used['unknown'],
                'daysLeft' => $used['unknown'] === null ? max(0, intdiv($balance * self::USE_DAYS, $used['quantity'])) : null,
                'onRoad' => StockQuantity::number(($onRoad[$level->material_id] ?? collect())->first()?->quantity) ?? 0.0,
                'others' => $others[$level->material_id] ?? []];
        })->all();
    }

    /**
     * What left the store in the last 14 days, in thousandths, and why it says too little when it does: "new" to the
     * store, or "little" use. Direct deliveries never lay in the store, so they are not part of it.
     *
     * @param  array<int,string>  $materialIds
     * @return array<string,array{quantity:int,unknown:?string}>
     */
    private function use(object $store, array $materialIds): array
    {
        $since = now()->subDays(self::USE_DAYS);
        $first = DB::table('stock_movements')->where('store_id', $store->id)->whereIn('material_id', $materialIds)->groupBy('material_id')
            ->selectRaw('material_id, MIN(recorded_at) as at')->pluck('at', 'material_id');
        if ($store->kind === 'main') {
            $left = DB::table('stock_moves')->where('from_store_id', $store->id)->where('state', '!=', 'taken-back')->where('sent_at', '>=', $since)
                ->whereIn('material_id', $materialIds)->get(['material_id', 'sent_quantity as quantity', 'sent_at as at']);
            $back = collect();
        } else {
            $given = DB::table('stock_issues')->where('store_id', $store->id)->whereIn('state', StockIssues::GIVEN)->where('handed_at', '>=', $since)
                ->whereIn('material_id', $materialIds)->get(['id', 'material_id', 'quantity', 'handed_at as at']);
            $direct = DB::table('stock_receipts')->where('store_id', $store->id)->whereIn('direct_issue_id', $given->pluck('id')->all())->pluck('direct_issue_id')->all();
            $left = $given->whereNotIn('id', $direct);
            $back = DB::table('stock_returns')->where('store_id', $store->id)->where('state', 'in-store')->where('returned_at', '>=', $since)
                ->whereIn('material_id', $materialIds)->groupBy('material_id')->selectRaw('material_id, SUM(quantity) as quantity')->pluck('quantity', 'material_id');
        }
        $zone = $this->zone($store);
        $use = [];
        foreach ($materialIds as $id) {
            $rows = $left->where('material_id', $id);
            $quantity = $rows->sum(fn (object $row): int => StockQuantity::stored($row->quantity)) - StockQuantity::stored($back[$id] ?? 0);
            $days = $rows->map(fn (object $row): string => CarbonImmutable::parse((string) $row->at, 'UTC')->setTimezone($zone)->toDateString())->unique()->count();
            $use[$id] = ['quantity' => $quantity, 'unknown' => match (true) {
                ! isset($first[$id]) || CarbonImmutable::parse((string) $first[$id], 'UTC')->gt($since) => 'new',
                $days < self::FEWEST_DAYS || $quantity <= 0 => 'little',
                default => null,
            }];
        }

        return $use;
    }

    /**
     * The company's other open stores that hold the materials, the main store first.
     *
     * @param  array<int,string>  $materialIds
     * @param  Collection<int,\stdClass>  $requests
     * @return array<string,list<array<string,mixed>>>
     */
    private function others(object $store, StockViewer $viewer, array $materialIds, Collection $requests): array
    {
        $rows = DB::table('stock_balances as b')->join('stock_stores as s', 's.id', '=', 'b.store_id')->leftJoin('projects as p', 'p.id', '=', 's.project_id')
            ->leftJoin('stock_levels as l', fn ($join) => $join->on('l.store_id', '=', 'b.store_id')->on('l.material_id', '=', 'b.material_id'))
            ->where('s.company_id', $store->company_id)->where('s.is_active', true)->where('s.id', '!=', $store->id)->whereIn('b.material_id', $materialIds)
            ->orderByRaw("s.kind = 'main' DESC")->orderByDesc('b.quantity')->get(['s.*', 'p.label as project_label', 'b.material_id', 'b.quantity as balance', 'l.low_since']);
        $hidden = $rows->unique('id')->filter(fn (object $row): bool => $this->control->hides($row, $viewer))->pluck('id')->all();
        $found = [];
        foreach ($rows as $row) {
            $hides = in_array($row->id, $hidden, true);
            if (! $hides && StockQuantity::stored($row->balance) <= 0) {
                continue;
            }
            $open = $requests->first(fn (object $one): bool => $one->state === 'asked' && $one->to_store_id === $store->id && $one->from_store_id === $row->id && $one->material_id === $row->material_id);
            $found[$row->material_id][] = ['id' => $row->id, 'name' => $row->name, 'kind' => $row->kind, 'projectLabel' => $row->project_label,
                'quantity' => $hides ? null : StockQuantity::number($row->balance), 'low' => ! $hides && $row->low_since !== null,
                'asked' => $open === null ? null : ['id' => $open->id, 'quantity' => StockQuantity::number($open->quantity)]];
        }

        return $found;
    }

    /** @return list<array<string,mixed>> */
    private function dates(object $store, StockViewer $viewer, bool $hidden): array
    {
        $zone = $this->zone($store);
        $today = CarbonImmutable::now($zone)->startOfDay();

        return $this->openDates($store->id, $hidden)->orderBy('d.use_by')->limit(self::LIST_LIMIT)
            ->get(['d.*', 'r.receipt_number'])->map(function (object $row) use ($store, $viewer, $zone, $today): array {
                $left = (int) round($today->diffInDays(CarbonImmutable::parse((string) $row->use_by, $zone)->startOfDay()));

                return ['id' => $row->id, 'materialId' => $row->material_id, 'useBy' => substr((string) $row->use_by, 0, 10), 'daysLeft' => $left, 'near' => $left <= self::NEAR_DAYS,
                    'receiptNumber' => $row->receipt_number === null ? null : (int) $row->receipt_number, 'recordVersion' => (int) $row->record_version,
                    'can' => ['close' => $viewer->keeps($store)]];
            })->all();
    }

    /**
     * @param  Collection<int,\stdClass>  $rows
     * @return list<array<string,mixed>>
     */
    private function requests(object $store, StockViewer $viewer, Collection $rows): array
    {
        $stores = DB::table('stock_stores as s')->leftJoin('projects as p', 'p.id', '=', 's.project_id')
            ->whereIn('s.id', $rows->flatMap(fn (object $row): array => [$row->from_store_id, $row->to_store_id])->unique()->all())->get(['s.*', 'p.label as project_label'])->keyBy('id');
        $people = $this->control->people([...$rows->pluck('asked_by_account_id'), ...$rows->pluck('answered_by_account_id')]);
        $place = fn (object $one): array => ['id' => $one->id, 'name' => $one->name, 'kind' => $one->kind, 'projectLabel' => $one->project_label];

        return $rows->map(function (object $row) use ($store, $viewer, $stores, $people, $place): array {
            $open = $row->state === 'asked';
            $answers = $open && $row->from_store_id === $store->id && $viewer->keeps($stores[$row->from_store_id]);

            return ['id' => $row->id, 'number' => (int) $row->request_number, 'direction' => $row->to_store_id === $store->id ? 'mine' : 'theirs',
                'from' => $place($stores[$row->from_store_id]), 'to' => $place($stores[$row->to_store_id]), 'materialId' => $row->material_id, 'state' => $row->state,
                'quantity' => StockQuantity::number($row->quantity), 'askedBy' => $people[$row->asked_by_account_id] ?? null, 'askedAt' => $this->control->iso($row->asked_at),
                'answeredBy' => $people[$row->answered_by_account_id] ?? null, 'answeredAt' => $this->control->iso($row->answered_at), 'declinedReason' => $row->declined_reason,
                'recordVersion' => (int) $row->record_version,
                'can' => ['send' => $answers && $store->is_active, 'decline' => $answers, 'cancel' => $open && StockMoveRequests::cancels($row, $stores[$row->to_store_id], $viewer)]];
        })->all();
    }

    /** @return Collection<int,\stdClass> */
    private function lowLevels(string $storeId): Collection
    {
        return DB::table('stock_levels as l')->join('stock_materials as m', 'm.id', '=', 'l.material_id')
            ->leftJoin('stock_balances as b', fn ($join) => $join->on('b.store_id', '=', 'l.store_id')->on('b.material_id', '=', 'l.material_id'))
            ->where('l.store_id', $storeId)->whereNotNull('l.low_since')->where('m.is_active', true)->orderBy('l.low_since')->get(['l.*', 'b.quantity as balance']);
    }

    /** Dates that still count: not closed, on a delivery that is in the store, and with something left of the material. */
    private function openDates(string $storeId, bool $hidden): Builder
    {
        return DB::table('stock_use_by_dates as d')->leftJoin('stock_receipts as r', 'r.id', '=', 'd.receipt_id')
            ->join('stock_balances as b', fn ($join) => $join->on('b.store_id', '=', 'd.store_id')->on('b.material_id', '=', 'd.material_id'))
            ->where('d.store_id', $storeId)->whereNull('d.closed_at')->where(fn (Builder $query) => $query->whereNull('d.receipt_id')->orWhere('r.state', 'in-store'))
            // Somebody who counts the store blind is not told by a missing date that nothing should be left.
            ->when(! $hidden, fn (Builder $query) => $query->where('b.quantity', '>', 0));
    }

    private function zone(object $store): string
    {
        return $store->project_id === null ? WorkingHours::DEFAULT_ZONE : $this->hours->timezone($store->project_id);
    }
}
