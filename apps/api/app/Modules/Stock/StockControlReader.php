<?php

namespace App\Modules\Stock;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** What the Stock pages show about returns, moves, counts and waste (spec 372). The caller has checked the person sees the store. */
final readonly class StockControlReader
{
    private const LIST_LIMIT = 100;

    /** @return array<string,mixed> */
    public function store(object $store, StockViewer $viewer): array
    {
        $returns = $this->open('stock_returns', [], 'return_number')->where('store_id', $store->id)->get();
        $moves = $this->open('stock_moves', StockMoves::OPEN, 'sent_at')->where(fn (Builder $query) => $query->where('from_store_id', $store->id)->orWhere('to_store_id', $store->id))->get();
        $counts = $this->open('stock_counts', StockCounts::OPEN, 'count_number')->where('store_id', $store->id)->get();
        $waste = $this->open('stock_waste', ['waiting'], 'waste_number')->where('store_id', $store->id)->get();
        $lines = DB::table('stock_count_lines')->whereIn('count_id', $counts->pluck('id')->all())->get()->groupBy('count_id');
        $stores = $this->storesOf($moves);
        $people = $this->people(array_merge(...array_map(
            fn (Collection $rows): array => $rows->flatMap(fn (object $row): array => array_values(array_filter((array) $row, fn (string $key): bool => str_ends_with($key, '_account_id'), ARRAY_FILTER_USE_KEY)))->all(),
            [$returns, $moves, $counts, $waste],
        )));

        return [
            'returns' => $returns->map(fn (object $row): array => $this->returned($row, $store, $viewer, $people))->all(),
            'moves' => $moves->map(fn (object $row): array => $this->move($row, $store, $stores, $viewer, $people))->all(),
            'stocktakes' => $counts->map(fn (object $row): array => $this->count($row, $store, $viewer, $people, $lines[$row->id] ?? collect()))->all(),
            'waste' => $waste->map(fn (object $row): array => $this->waste($row, $store, $viewer, $people))->all(),
            'destinations' => $viewer->keeps($store) ? $this->destinations($store) : [],
            'lossLimitPct' => $this->settings($store->company_id)['lossLimitPct'],
            'balancesHidden' => $this->hides($store, $viewer),
        ];
    }

    /** The person who counts a store gets none of its balances until the count is sent. */
    public function hides(object $store, StockViewer $viewer): bool
    {
        return $viewer->keeps($store) && DB::table('stock_counts')->where('store_id', $store->id)->where('state', 'counting')->exists();
    }

    /** @return array{lossLimitPct:?float,recordVersion:int} */
    public function settings(string $companyId): array
    {
        $row = DB::table('stock_settings')->where('company_id', $companyId)->first();

        return ['lossLimitPct' => ($row->loss_limit_pct ?? null) === null ? null : (float) $row->loss_limit_pct, 'recordVersion' => (int) ($row->record_version ?? 0)];
    }

    /**
     * Open steps of this spec that this person can take now.
     *
     * @return list<array{id:string,code:string,number:int,at:string}>
     */
    public function waiting(object $store, StockViewer $viewer): array
    {
        $items = [];
        $add = function (?string $code, object $row, string $number) use (&$items): void {
            if ($code !== null) {
                $items[] = ['id' => (string) $row->id, 'code' => $code, 'number' => (int) $row->{$number}, 'at' => (string) $this->iso($row->updated_at)];
            }
        };
        $moves = DB::table('stock_moves')->whereIn('state', StockMoves::OPEN)->where(fn (Builder $query) => $query->where('from_store_id', $store->id)->orWhere('to_store_id', $store->id))
            ->orderByDesc('updated_at')->limit(50)->get();
        $stores = $this->storesOf($moves);
        foreach ($moves as $move) {
            // Each step belongs to one of the two stores, so it is never listed twice.
            $answers = StockMoves::siteStore($stores[$move->from_store_id], $stores[$move->to_store_id])->id === $store->id;
            $add(match (true) {
                $move->state === 'on-road' && $move->to_store_id === $store->id && $viewer->keeps($store) => 'stock-move-arrive',
                $answers && $this->settles($move, $store, $viewer) => 'stock-move-settle',
                $answers && $this->decides($move, $store, $viewer) => 'stock-move-director',
                default => null,
            }, $move, 'move_number');
        }
        foreach (DB::table('stock_counts')->where('store_id', $store->id)->orderByDesc('count_number')->limit(1)->get() as $count) {
            $mine = $count->counted_by_account_id === $viewer->accountId && $viewer->keeps($store);
            $add(match (true) {
                $count->state === 'explain' && $mine => 'stock-count-explain',
                $count->state === 'waiting' && StockApproval::turn($count, $store, $viewer, $count->counted_by_account_id) !== null => 'stock-count-approve',
                $count->state === 'recount' && $viewer->keeps($store) => 'stock-count-again',
                default => null,
            }, $count, 'count_number');
        }
        foreach (DB::table('stock_waste')->where('store_id', $store->id)->where('state', 'waiting')->orderByDesc('updated_at')->limit(50)->get() as $waste) {
            $add(match (true) {
                $waste->photo_object_id === null => $waste->recorded_by_account_id === $viewer->accountId ? 'stock-waste-photo' : null,
                StockApproval::turn($waste, $store, $viewer, $waste->recorded_by_account_id) !== null => 'stock-waste-approve',
                default => null,
            }, $waste, 'waste_number');
        }

        return $items;
    }

    /**
     * On the way to each store and not counted there yet, by material and then store.
     *
     * @param  array<int,string>  $storeIds
     * @return Collection<array-key,Collection<int,object>>
     */
    public function onRoad(array $storeIds): Collection
    {
        return DB::table('stock_moves')->whereIn('to_store_id', $storeIds)->where('state', 'on-road')->groupBy('material_id', 'to_store_id')
            ->selectRaw('material_id, to_store_id as store_id, SUM(sent_quantity) as quantity')->get()->groupBy('material_id');
    }

    /**
     * Sent back to the store, and recorded as broken at the work, in thousandths by "item code|material id".
     *
     * @return array{returned:array<string,int>,broken:array<string,int>}
     */
    public function atWork(string $contractId): array
    {
        $sums = fn (Builder $query): array => $query->where('contract_id', $contractId)->groupBy('item_code', 'material_id')->selectRaw('item_code, material_id, SUM(quantity) as quantity')->get()
            ->mapWithKeys(fn (object $row): array => [$row->item_code.'|'.$row->material_id => StockQuantity::stored($row->quantity)])->all();

        return ['returned' => $sums(DB::table('stock_returns')->where('state', 'in-store')),
            'broken' => $sums(DB::table('stock_waste')->where('place', 'work')->whereIn('state', ['waiting', 'approved']))];
    }

    /**
     * @param  array<int,mixed>  $ids
     * @return array<string,string>
     */
    public function people(array $ids): array
    {
        return DB::table('customer_accounts')->whereIn('id', array_values(array_unique(array_filter($ids))))->pluck('label', 'id')->all();
    }

    public function iso(mixed $value): ?string
    {
        return $value === null ? null : CarbonImmutable::parse((string) $value, 'UTC')->toIso8601ZuluString();
    }

    /** @param  list<string>  $states  shown before everything else, so open work never falls off the end of the list */
    private function open(string $table, array $states, string $order): Builder
    {
        return DB::table($table)->when($states !== [], fn (Builder $query) => $query->orderByRaw('state IN ('.implode(',', array_fill(0, count($states), '?')).') DESC', $states))
            ->orderByDesc($order)->limit(self::LIST_LIMIT);
    }

    /**
     * @param  Collection<int,object>  $moves
     * @return array<string,object>
     */
    private function storesOf(Collection $moves): array
    {
        return DB::table('stock_stores as s')->leftJoin('projects as p', 'p.id', '=', 's.project_id')
            ->whereIn('s.id', $moves->flatMap(fn (object $move): array => [$move->from_store_id, $move->to_store_id])->unique()->all())
            ->get(['s.*', 'p.label as project_label'])->keyBy('id')->all();
    }

    /** @return list<array<string,mixed>> */
    private function destinations(object $store): array
    {
        return DB::table('stock_stores as s')->leftJoin('projects as p', 'p.id', '=', 's.project_id')->where('s.company_id', $store->company_id)->where('s.is_active', true)
            ->where('s.id', '!=', $store->id)->orderByRaw("s.kind = 'main' DESC")->orderBy('p.label')->orderBy('s.name')->get(['s.id', 's.name', 's.kind', 'p.label'])
            ->map(fn (object $row): array => ['id' => $row->id, 'name' => $row->name, 'kind' => $row->kind, 'projectLabel' => $row->label])->all();
    }

    private function settles(object $move, object $site, StockViewer $viewer): bool
    {
        return $move->state === 'difference' && ! StockMoves::handled($move, $viewer) && ($move->manager_involved ? $viewer->isDirector($site) : $viewer->isSiteManager($site));
    }

    private function decides(object $move, object $site, StockViewer $viewer): bool
    {
        return $move->state === 'director' && ! StockMoves::handled($move, $viewer) && $viewer->isDirector($site);
    }

    /**
     * @param  array<string,string>  $people
     * @return array<string,mixed>
     */
    private function returned(object $row, object $store, StockViewer $viewer, array $people): array
    {
        return ['id' => $row->id, 'number' => (int) $row->return_number, 'materialId' => $row->material_id, 'itemCode' => $row->item_code, 'state' => $row->state,
            'quantity' => StockQuantity::number($row->quantity), 'returnedBy' => $people[$row->returned_by_account_id] ?? null, 'returnedAt' => $this->iso($row->returned_at),
            'savedOnSiteAt' => $this->iso($row->saved_on_site_at), 'takenBackReason' => $row->taken_back_reason, 'recordVersion' => (int) $row->record_version,
            'can' => ['takeBack' => $row->state === 'in-store' && ($viewer->keeps($store) || $viewer->isSiteManager($store))]];
    }

    /**
     * @param  array<string,object>  $stores
     * @param  array<string,string>  $people
     * @return array<string,mixed>
     */
    private function move(object $row, object $store, array $stores, StockViewer $viewer, array $people): array
    {
        [$from, $to] = [$stores[$row->from_store_id], $stores[$row->to_store_id]];
        $site = StockMoves::siteStore($from, $to);
        $place = fn (object $one): array => ['id' => $one->id, 'name' => $one->name, 'kind' => $one->kind, 'projectLabel' => $one->project_label];

        return ['id' => $row->id, 'number' => (int) $row->move_number, 'direction' => $row->from_store_id === $store->id ? 'out' : 'in', 'from' => $place($from), 'to' => $place($to),
            'materialId' => $row->material_id, 'state' => $row->state, 'sentQuantity' => StockQuantity::number($row->sent_quantity), 'arrivedQuantity' => StockQuantity::number($row->arrived_quantity),
            'carrier' => $row->carrier, 'sentBy' => $people[$row->sent_by_account_id] ?? null, 'sentAt' => $this->iso($row->sent_at),
            'receivedBy' => $people[$row->received_by_account_id] ?? null, 'receivedAt' => $this->iso($row->received_at), 'savedOnSiteAt' => $this->iso($row->saved_on_site_at),
            'outcome' => $row->outcome, 'settleReason' => $row->settle_reason, 'settledBy' => $people[$row->settled_by_account_id] ?? null,
            'approvedBy' => $people[$row->director_approved_by_account_id] ?? null, 'sentBackReason' => $row->sent_back_reason, 'takenBackReason' => $row->taken_back_reason,
            'waitsFor' => match ($row->state) {
                'on-road' => 'keeper', 'difference' => $row->manager_involved ? 'director' : 'manager', 'director' => 'director', default => null
            },
            'recordVersion' => (int) $row->record_version,
            'can' => ['receive' => $row->state === 'on-road' && $viewer->keeps($to), 'settle' => $this->settles($row, $site, $viewer), 'decide' => $this->decides($row, $site, $viewer),
                'takeBack' => $row->state === 'on-road' && ($viewer->keeps($from) || $viewer->isSiteManager($from))]];
    }

    /**
     * @param  array<string,string>  $people
     * @param  Collection<int,object>  $lines
     * @return array<string,mixed>
     */
    private function count(object $row, object $store, StockViewer $viewer, array $people, Collection $lines): array
    {
        $mine = $row->counted_by_account_id === $viewer->accountId;
        $turn = StockApproval::turn($row, $store, $viewer, $row->counted_by_account_id) !== null;
        $keeps = $viewer->keeps($store);

        return ['id' => $row->id, 'number' => (int) $row->count_number, 'state' => $row->state, 'countedBy' => $people[$row->counted_by_account_id] ?? null,
            'startedAt' => $this->iso($row->started_at), 'countedAt' => $this->iso($row->counted_at), 'savedOnSiteAt' => $this->iso($row->saved_on_site_at),
            'reason' => $row->reason, 'leftOut' => json_decode((string) ($row->left_out_material_ids ?? '[]'), true),
            'lines' => $lines->map(fn (object $line): array => ['materialId' => $line->material_id, 'appQuantity' => StockQuantity::number($line->app_quantity),
                'countedQuantity' => StockQuantity::number($line->counted_quantity), 'wasteWaiting' => StockQuantity::number($line->waste_waiting),
                'movedWhileCounting' => (bool) $line->moved_while_counting])->values()->all(),
            ...$this->approval($row, $people), 'recordVersion' => (int) $row->record_version,
            'can' => ['count' => $row->state === 'counting' && $mine && $keeps, 'explain' => $row->state === 'explain' && $mine, 'approve' => $row->state === 'waiting' && $turn,
                'askAgain' => in_array($row->state, ['explain', 'waiting'], true) && $turn,
                'cancel' => $row->state === 'counting' && ($keeps || $viewer->isSiteManager($store) || $viewer->isDirector($store))]];
    }

    /**
     * @param  array<string,string>  $people
     * @return array<string,mixed>
     */
    private function waste(object $row, object $store, StockViewer $viewer, array $people): array
    {
        $turn = $row->state === 'waiting' && StockApproval::turn($row, $store, $viewer, $row->recorded_by_account_id) !== null;

        return ['id' => $row->id, 'number' => (int) $row->waste_number, 'place' => $row->place, 'materialId' => $row->material_id, 'itemCode' => $row->item_code, 'workArea' => $row->work_area,
            'state' => $row->state, 'quantity' => StockQuantity::number($row->quantity), 'reason' => $row->reason, 'hasPhoto' => $row->photo_object_id !== null,
            'recordedBy' => $people[$row->recorded_by_account_id] ?? null, 'recordedAt' => $this->iso($row->recorded_at), 'savedOnSiteAt' => $this->iso($row->saved_on_site_at),
            ...$this->approval($row, $people), 'recordVersion' => (int) $row->record_version,
            'can' => ['photo' => $row->state === 'waiting' && $row->photo_object_id === null && $row->recorded_by_account_id === $viewer->accountId,
                'approve' => $turn && $row->photo_object_id !== null, 'refuse' => $turn, 'takeBack' => StockWaste::undoes($row, $store, $viewer)]];
    }

    /**
     * @param  array<string,string>  $people
     * @return array<string,mixed>
     */
    private function approval(object $row, array $people): array
    {
        return ['waitsFor' => $row->state === 'waiting' ? StockApproval::missing($row) : null, 'needsDirector' => (bool) $row->needs_director,
            'managerApprovedBy' => $people[$row->manager_approved_by_account_id] ?? null, 'directorApprovedBy' => $people[$row->director_approved_by_account_id] ?? null,
            'closedBy' => $people[$row->closed_by_account_id] ?? null, 'closedAt' => $this->iso($row->closed_at), 'closedReason' => $row->closed_reason];
    }
}
