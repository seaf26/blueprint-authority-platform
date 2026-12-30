<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Everything the Stock pages show (specs 366, 372, 380 and 381). Only stores the person may see are ever read; no prices are read. */
final readonly class StockReader
{
    private const LIST_LIMIT = 100;

    public function __construct(private StockAccess $access, private CompanyRateLibrary $rates, private StockControlReader $control, private StockWarningReader $warnings, private StockPlanReader $plans) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $stores = $this->stores($viewer);
        $storeIds = $stores->pluck('id')->all();
        $balances = DB::table('stock_balances')->whereIn('store_id', $storeIds)->get()->groupBy('material_id');
        $onHold = DB::table('stock_receipts')->whereIn('store_id', $storeIds)->where('state', 'on-hold')
            ->groupBy('material_id', 'store_id')->selectRaw('material_id, store_id, SUM(counted_quantity - refused_quantity) as quantity')->get()->groupBy('material_id');
        $onRoad = $this->control->onRoad($storeIds);
        $levels = $this->warnings->levels($storeIds);
        $hidden = $stores->filter(fn (object $store): bool => $this->control->hides($store, $viewer))->pluck('id')->all();
        $materials = DB::table('stock_materials')->where('company_id', $viewer->companyId)->orderByRaw('COALESCE(name_en, name_ar)')->get()
            ->map(fn (object $row): array => $this->material($row) + ['balances' => $stores->map(function (object $store) use ($row, $balances, $onHold, $onRoad, $hidden, $levels): array {
                $balance = ($balances[$row->id] ?? collect())->firstWhere('store_id', $store->id);

                $counting = in_array($store->id, $hidden, true);

                return ['storeId' => $store->id, 'quantity' => $counting ? null : StockQuantity::number($balance?->quantity), 'hidden' => $counting,
                    'needsCount' => (bool) ($balance->needs_count ?? false),
                    'low' => ! $counting && (bool) $row->is_active && ($levels[$store->id.'|'.$row->id]->low_since ?? null) !== null,
                    'onRoad' => StockQuantity::number(($onRoad[$row->id] ?? collect())->firstWhere('store_id', $store->id)?->quantity) ?? 0.0,
                    'onHold' => StockQuantity::number(($onHold[$row->id] ?? collect())->firstWhere('store_id', $store->id)?->quantity) ?? 0.0];
            })->values()->all()])->all();

        return ['status' => 'ready', 'result' => [
            'stores' => $stores->map(fn (object $store): array => $this->store($store, $viewer) + ['waitingOnMe' => count($this->waiting($store, $viewer))])->values()->all(),
            'materials' => $materials,
            'places' => $viewer->isAdministrator ? $this->places($viewer) : [],
            'settings' => $this->control->settings($viewer->companyId),
            'can' => ['openStores' => $viewer->isAdministrator, 'setLimit' => $viewer->isAdministrator, 'editMaterials' => $viewer->editsMaterials()],
        ]];
    }

    /** @return array<string,mixed> */
    public function storePage(User $user, string $storeId): array
    {
        $viewer = $this->access->viewer($user);
        $store = $viewer === null ? null : $this->stores($viewer)->firstWhere('id', $storeId);
        if ($viewer === null || $store === null) {
            return ['status' => 'inaccessible'];
        }
        $balances = DB::table('stock_balances')->where('store_id', $store->id)->get()->keyBy('material_id');
        $kinds = DB::table('stock_movements')->where('store_id', $store->id)->select('material_id', 'kind')->distinct()->get()->groupBy('material_id');
        $materials = DB::table('stock_materials')->where('company_id', $viewer->companyId)->orderByRaw('COALESCE(name_en, name_ar)')->get();
        $receipts = DB::table('stock_receipts')->where('store_id', $store->id)
            ->orderByRaw("state = 'on-hold' DESC")->orderByDesc('receipt_number')->limit(self::LIST_LIMIT)->get();
        $issues = DB::table('stock_issues')->where('store_id', $store->id)
            ->orderByRaw("state IN ('asked','handed-over','questioned') DESC")->orderByDesc('issue_number')->limit(self::LIST_LIMIT)->get();
        // Asked of the table, not of the list above: an old delivery can be past the list's end.
        $direct = DB::table('stock_receipts')->whereIn('direct_issue_id', $issues->pluck('id')->all())->get(['id', 'receipt_number', 'direct_issue_id'])->keyBy('direct_issue_id');
        $people = $this->control->people([...$receipts->pluck('received_by_account_id'), ...$issues->pluck('asked_by_account_id'),
            ...$issues->pluck('handed_by_account_id'), ...$issues->pluck('confirmed_by_account_id')]);
        $forms = DB::table('site_forms')->whereIn('id', $receipts->pluck('inspection_form_id')->filter()->all())
            ->get(['id', 'state', 'reply', 'form_number', 'created_by_customer_account_id'])->keyBy('id');

        $control = $this->control->store($store, $viewer);
        $levels = $this->warnings->levels([$store->id]);

        return ['status' => 'ready', 'result' => [
            'store' => $this->store($store, $viewer),
            'materials' => $materials->map(function (object $row) use ($balances, $kinds, $control, $levels, $store): array {
                $balance = $balances[$row->id] ?? null;
                $moved = ($kinds[$row->id] ?? collect())->pluck('kind')->all();
                $level = $levels[$store->id.'|'.$row->id] ?? null;

                return $this->material($row) + ['quantity' => $control['balancesHidden'] ? null : StockQuantity::number($balance?->quantity),
                    'needsCount' => (bool) ($balance->needs_count ?? false), 'held' => $balance !== null && ((bool) $balance->needs_count || StockQuantity::stored($balance->quantity) !== 0),
                    // The opening count is open until the first delivery or hand-over; after that a count needs approval.
                    'canCount' => array_diff($moved, ['opening']) === [],
                    'counted' => in_array('opening', $moved, true),
                    'lowest' => $level === null ? null : ['quantity' => StockQuantity::number($level->quantity), 'recordVersion' => (int) $level->record_version]];
            })->all(),
            'receipts' => $receipts->map(fn (object $row): array => $this->receipt($row, $store, $viewer, $people, $forms))->all(),
            'issues' => $issues->map(fn (object $row): array => $this->issue($row, $store, $viewer, $people, $direct[$row->id] ?? null))->all(),
            'work' => $store->contract_id === null ? [] : $this->work($viewer, $store, $materials),
            'useQuestions' => $viewer->isEngineer($store) || $viewer->plans($store) ? $this->plans->questions($store, $viewer->plans($store), $viewer->isEngineer($store)) : [],
            'canSeePlan' => $viewer->plans($store),
            'waitingOnMe' => $this->waiting($store, $viewer),
        ] + $control + $this->warnings->store($store, $viewer)];
    }

    /** @return array<string,mixed> */
    public function movements(User $user, string $storeId, string $materialId): array
    {
        $viewer = $this->access->viewer($user);
        $store = $viewer === null ? null : $this->stores($viewer)->firstWhere('id', $storeId);
        $material = $viewer === null ? null : DB::table('stock_materials')->where('id', $materialId)->where('company_id', $viewer->companyId)->first();
        if ($store === null || $material === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->control->hides($store, $viewer)) {
            return ['status' => 'countOpen'];
        }
        $rows = DB::table('stock_movements as m')->leftJoin('stock_receipts as r', 'r.id', '=', 'm.source_id')->leftJoin('stock_issues as i', 'i.id', '=', 'm.source_id')
            ->leftJoin('stock_returns as b', 'b.id', '=', 'm.source_id')->leftJoin('stock_moves as v', 'v.id', '=', 'm.source_id')->leftJoin('stock_waste as w', 'w.id', '=', 'm.source_id')
            ->leftJoin('stock_count_lines as l', 'l.id', '=', 'm.source_id')->leftJoin('stock_counts as c', 'c.id', '=', 'l.count_id')
            ->leftJoin('stock_stores as f', 'f.id', '=', 'v.from_store_id')->leftJoin('stock_stores as t', 't.id', '=', 'v.to_store_id')
            ->where('m.store_id', $store->id)->where('m.material_id', $material->id)->orderByDesc('m.id')->limit(300)
            ->get(['m.*', 'r.receipt_number', 'i.issue_number', 'b.return_number', 'v.move_number', 'w.waste_number', 'c.count_number',
                'v.from_store_id', 'f.name as from_name', 't.name as to_name', DB::raw('COALESCE(i.item_code, b.item_code) as item_code')]);
        $people = $this->control->people($rows->pluck('recorded_by_account_id')->all());

        return ['status' => 'ready', 'result' => ['material' => $this->material($material), 'store' => $this->store($store, $viewer),
            'movements' => $rows->map(fn (object $row): array => [
                'id' => (int) $row->id, 'kind' => $row->kind, 'quantity' => StockQuantity::number($row->quantity), 'balanceAfter' => StockQuantity::number($row->balance_after),
                'receiptNumber' => $row->receipt_number === null ? null : (int) $row->receipt_number, 'issueNumber' => $row->issue_number === null ? null : (int) $row->issue_number,
                'returnNumber' => $row->return_number === null ? null : (int) $row->return_number, 'moveNumber' => $row->move_number === null ? null : (int) $row->move_number,
                'wasteNumber' => $row->waste_number === null ? null : (int) $row->waste_number, 'countNumber' => $row->count_number === null ? null : (int) $row->count_number,
                'otherStore' => $row->move_number === null ? null : ($row->from_store_id === $store->id ? $row->to_name : $row->from_name),
                'itemCode' => $row->item_code, 'reason' => $row->reason, 'by' => $people[$row->recorded_by_account_id] ?? null, 'at' => $this->control->iso($row->recorded_at),
            ])->all()]];
    }

    /**
     * For the bell: what waits for this person in the site stores of their projects and, for its Storekeeper and the
     * Contractor Director, in the main store. Never for anyone outside the contractor company, because the viewer is
     * worked out from their current roles.
     *
     * @return list<array{id:string,key:string,code:string,projectId:?string,storeName:string,storeId:string,number:int,at:string}>
     */
    public function bell(string $accountId): array
    {
        $viewer = $this->access->viewerForAccount($accountId);
        if ($viewer === null) {
            return [];
        }
        $items = [];
        foreach (DB::table('stock_stores')->where('company_id', $viewer->companyId)->where(fn ($query) => $query->whereIn('contract_id', array_keys($viewer->contractRoles))->orWhere('kind', 'main'))->get() as $store) {
            foreach ($this->waiting($store, $viewer) as $item) {
                $items[] = ['id' => $item['id'], 'key' => 'stock:'.$item['code'].':'.$item['id'], 'code' => $item['code'], 'projectId' => $store->project_id, 'storeName' => (string) $store->name,
                    'storeId' => (string) $store->id, 'number' => $item['number'], 'at' => $item['at']];
            }
            // Spec 380: at most one a day for each store, so its key carries the day and its link opens the list of warnings.
            $notice = $this->warnings->notice($store, $viewer);
            if ($notice !== null) {
                $items[] = ['id' => (string) $store->id, 'code' => 'stock-low', 'projectId' => $store->project_id, 'storeName' => (string) $store->name, 'storeId' => (string) $store->id] + $notice;
            }
        }

        return $items;
    }

    /**
     * Open steps this person can take now, plus, for the Site Manager, a week of hand-overs above the plan.
     *
     * @return list<array{id:string,code:string,number:int,at:string}>
     */
    private function waiting(object $store, StockViewer $viewer): array
    {
        $items = [...$this->control->waiting($store, $viewer), ...$this->warnings->waiting($store, $viewer), ...$this->plans->waiting($store, $viewer)];
        $since = now()->subDays(7);
        $issues = DB::table('stock_issues')->where('store_id', $store->id)->where(fn ($query) => $query->whereIn('state', ['asked', 'handed-over', 'questioned'])
            ->orWhere(fn ($over) => $over->where('over_plan', true)->where('state', 'confirmed')->where('updated_at', '>=', $since)))
            ->orderByDesc('updated_at')->limit(50)->get();
        foreach ($issues as $issue) {
            $code = match (true) {
                $issue->state === 'asked' && $viewer->keeps($store) => 'stock-asked',
                $viewer->confirms($store, $issue) && ($viewer->accountId === $issue->asked_by_account_id || $issue->asked_by_account_id === null
                    || $issue->asked_by_account_id === $issue->handed_by_account_id) => 'stock-confirm',
                $issue->state === 'questioned' && ($viewer->keeps($store) || $viewer->isSiteManager($store)) => 'stock-questioned',
                (bool) $issue->over_plan && $viewer->isSiteManager($store) => 'stock-over-plan',
                default => null,
            };
            if ($code !== null) {
                $items[] = ['id' => (string) $issue->id, 'code' => $code, 'number' => (int) $issue->issue_number, 'at' => $this->control->iso($issue->updated_at)];
            }
        }
        $receipts = DB::table('stock_receipts')->where('store_id', $store->id)->where('state', 'on-hold')->orderByDesc('received_at')->limit(50)->get();
        foreach ($receipts as $receipt) {
            $form = $receipt->inspection_form_id === null ? null : DB::table('site_forms')->where('id', $receipt->inspection_form_id)->first(['state', 'reply']);
            $answer = StockDeliveries::answer($form);
            $code = match (true) {
                $answer === 'not-sent' && $viewer->isEngineer($store) => 'stock-inspect',
                in_array($answer, ['accepted', 'refused'], true) && $viewer->keeps($store) => 'stock-settle',
                default => null,
            };
            if ($code !== null) {
                $items[] = ['id' => (string) $receipt->id, 'code' => $code, 'number' => (int) $receipt->receipt_number, 'at' => $this->control->iso($receipt->updated_at)];
            }
        }

        return $items;
    }

    /** @return Collection<int,object> */
    private function stores(StockViewer $viewer): Collection
    {
        return DB::table('stock_stores as s')->leftJoin('projects as p', 'p.id', '=', 's.project_id')->where('s.company_id', $viewer->companyId)
            ->orderByRaw("s.kind = 'main' DESC")->orderBy('p.label')->orderBy('s.name')->get(['s.*', 'p.label as project_label'])
            ->filter(fn (object $store): bool => $viewer->sees($store))->values();
    }

    /** @return array<string,mixed> */
    private function store(object $store, StockViewer $viewer): array
    {
        $now = now();
        $keepers = DB::table('scoped_access_grants as g')->join('customer_accounts as a', 'a.id', '=', 'g.customer_account_id')
            ->where('g.company_id', $store->company_id)->where('g.role_id', 'contractor-storekeeper')->where('g.status', 'active')->where('a.status', 'active')
            ->where('g.effective_from', '<=', $now)->where('g.effective_until', '>', $now)
            ->where(fn ($query) => $store->kind === 'main' ? $query->where('g.scope_company_id', $store->company_id) : $query->where('g.scope_contract_id', $store->contract_id))
            ->orderBy('a.label')->distinct()->pluck('a.label')->all();

        return [
            'id' => $store->id, 'kind' => $store->kind, 'name' => $store->name, 'location' => $store->location, 'active' => (bool) $store->is_active,
            'projectId' => $store->project_id, 'projectLabel' => $store->project_label ?? null, 'contractId' => $store->contract_id,
            'keepers' => $keepers, 'recordVersion' => (int) $store->record_version,
            'can' => ['keep' => $viewer->keeps($store), 'ask' => $viewer->asks($store), 'plan' => $viewer->plans($store), 'change' => $viewer->isAdministrator],
        ];
    }

    /** @return array<string,mixed> */
    private function material(object $row): array
    {
        return ['id' => $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'unit' => $row->unit, 'active' => (bool) $row->is_active, 'recordVersion' => (int) $row->record_version];
    }

    /** Places with no store yet, for the administrator. @return list<array<string,mixed>> */
    private function places(StockViewer $viewer): array
    {
        $taken = DB::table('stock_stores')->where('company_id', $viewer->companyId)->pluck('place_key')->all();
        $places = in_array('main', $taken, true) ? [] : [['kind' => 'main', 'contractId' => null, 'projectLabel' => null]];
        foreach (DB::table('contracts as c')->join('projects as p', 'p.id', '=', 'c.project_id')->where('c.awarded_company_id', $viewer->companyId)
            ->where('c.state', 'Active')->whereNotIn('c.id', $taken)->orderBy('p.label')->get(['c.id', 'p.label']) as $contract) {
            $places[] = ['kind' => 'site', 'contractId' => $contract->id, 'projectLabel' => $contract->label];
        }

        return $places;
    }

    /**
     * @param  array<string,string>  $people
     * @param  Collection<array-key,object>  $forms
     * @return array<string,mixed>
     */
    private function receipt(object $row, object $store, StockViewer $viewer, array $people, Collection $forms): array
    {
        $form = $forms[$row->inspection_form_id] ?? null;
        $answer = $row->needs_inspection ? StockDeliveries::answer($form) : null;
        $hold = $row->state === 'on-hold';

        return [
            'id' => $row->id, 'number' => (int) $row->receipt_number, 'materialId' => $row->material_id, 'state' => $row->state, 'noteNumber' => $row->note_number, 'supplier' => $row->supplier,
            'noteQuantity' => StockQuantity::number($row->note_quantity), 'countedQuantity' => StockQuantity::number($row->counted_quantity),
            'refusedQuantity' => StockQuantity::number($row->refused_quantity), 'refusedReason' => $row->refused_reason,
            'goodQuantity' => (StockQuantity::stored($row->counted_quantity) - StockQuantity::stored($row->refused_quantity)) / 1000,
            'direct' => $row->direct_issue_id !== null, 'hasPhoto' => $row->photo_object_id !== null, 'receivedBy' => $people[$row->received_by_account_id] ?? null,
            'receivedAt' => $this->control->iso($row->received_at), 'savedOnSiteAt' => $this->control->iso($row->saved_on_site_at), 'takenBackReason' => $row->taken_back_reason,
            'inspection' => $answer, 'recordVersion' => (int) $row->record_version,
            // The Storekeeper cannot open the contract's forms, so only those who can get the link.
            'formId' => $form !== null && $viewer->asks($store) && ($form->state !== 'draft' || $form->created_by_customer_account_id === $viewer->accountId) ? $form->id : null,
            'can' => [
                'inspect' => $hold && $answer === 'not-sent' && $viewer->asks($store),
                'settle' => $hold && in_array($answer, ['accepted', 'refused'], true) && $viewer->keeps($store),
                'takeBack' => in_array($row->state, ['on-hold', 'in-store'], true) && $viewer->keeps($store),
                'photo' => $row->photo_object_id === null && $viewer->keeps($store) && $row->received_by_account_id === $viewer->accountId,
            ],
        ];
    }

    /**
     * @param  array<string,string>  $people
     * @param  ?object  $delivery  the delivery that went straight to the work with this hand-over
     * @return array<string,mixed>
     */
    private function issue(object $row, object $store, StockViewer $viewer, array $people, ?object $delivery): array
    {
        $given = in_array($row->state, StockIssues::GIVEN, true);

        return [
            'id' => $row->id, 'number' => (int) $row->issue_number, 'materialId' => $row->material_id, 'workItemId' => $row->work_item_id, 'itemCode' => $row->item_code,
            'workArea' => $row->work_area, 'state' => $row->state, 'askedQuantity' => StockQuantity::number($row->asked_quantity), 'quantity' => StockQuantity::number($row->quantity),
            'overPlan' => (bool) $row->over_plan, 'overPlanReason' => $row->over_plan_reason,
            'askedBy' => $people[$row->asked_by_account_id] ?? null, 'askedAt' => $this->control->iso($row->asked_at), 'handedBy' => $people[$row->handed_by_account_id] ?? null,
            'handedAt' => $this->control->iso($row->handed_at), 'confirmedBy' => $people[$row->confirmed_by_account_id] ?? null, 'confirmedAt' => $this->control->iso($row->confirmed_at),
            'questionReason' => $row->question_reason, 'takenBackReason' => $row->taken_back_reason, 'savedOnSiteAt' => $this->control->iso($row->saved_on_site_at),
            'delivery' => $delivery === null ? null : ['id' => $delivery->id, 'number' => (int) $delivery->receipt_number], 'recordVersion' => (int) $row->record_version,
            'can' => [
                'handOver' => $row->state === 'asked' && $viewer->keeps($store),
                'confirm' => $viewer->confirms($store, $row),
                'cancel' => $row->state === 'asked' && ($row->asked_by_account_id === $viewer->accountId || $viewer->keeps($store) || $viewer->isSiteManager($store)),
                'takeBack' => $given && $delivery === null && ($viewer->isSiteManager($store) || ($viewer->keeps($store) && $row->state !== 'confirmed')),
            ],
        ];
    }

    /**
     * BOQ items of the signed contract with what was planned and given, and a plan suggested from the rate library.
     *
     * @param  Collection<int,object>  $materials
     * @return list<array<string,mixed>>
     */
    private function work(StockViewer $viewer, object $store, Collection $materials): array
    {
        $version = DB::table('contracts')->where('id', $store->contract_id)->value('business_version');
        $given = DB::table('stock_issues')->where('contract_id', $store->contract_id)->whereIn('state', StockIssues::GIVEN)
            ->groupBy('item_code', 'material_id')->selectRaw('item_code, material_id, SUM(quantity) as quantity')->get()->groupBy('item_code');
        ['returned' => $returned, 'broken' => $broken] = $this->control->atWork($store->contract_id);
        $plans = DB::table('stock_plans')->where('contract_id', $store->contract_id)->get()->groupBy('item_code');
        $links = StockItemPlans::links((string) $store->contract_id);
        $library = [];
        foreach ($this->rates->materialNeeds($viewer->companyId) as $item) {
            $library[mb_strtolower($item['code'])] = $item;
        }

        return DB::table('contract_work_items')->where('contract_id', $store->contract_id)->where('contract_business_version', $version)->orderBy('item_code')
            ->get(['id', 'item_code', 'description', 'unit', 'contracted_quantity'])->map(function (object $row) use ($given, $returned, $broken, $plans, $library, $materials, $links): array {
                $uses = [];
                foreach ($plans[$row->item_code] ?? [] as $plan) {
                    $uses[$plan->material_id] = ['planned' => StockQuantity::number($plan->quantity), 'planVersion' => (int) $plan->record_version];
                }
                // Spec 381: figures kept with the contract take the place of a plan typed by hand and of the library's suggestion.
                $link = $links[$row->item_code] ?? null;
                $needs = $link === null || $row->contracted_quantity === null ? [] : StockItemPlans::needs($link, StockQuantity::stored($row->contracted_quantity));
                foreach ($needs as $materialId => $need) {
                    $uses[$materialId] = ['planned' => $need / 1000, 'linked' => true] + ($uses[$materialId] ?? []);
                }
                foreach ($given[$row->item_code] ?? [] as $sum) {
                    $key = $row->item_code.'|'.$sum->material_id;
                    $kept = StockQuantity::stored($sum->quantity) - ($returned[$key] ?? 0);
                    // Sent back to the store no longer counts as given; broken at the work does, and explains part of it.
                    $uses[$sum->material_id] = ['given' => $kept / 1000, 'broken' => ($broken[$key] ?? 0) / 1000, 'atWork' => ($kept - ($broken[$key] ?? 0)) / 1000] + ($uses[$sum->material_id] ?? []);
                }
                foreach ($link !== null ? [] : $this->suggested($library[mb_strtolower($row->item_code)] ?? null, $row, $materials) as $materialId => $quantity) {
                    $uses[$materialId]['suggested'] = $quantity;
                }

                return ['id' => $row->id, 'code' => $row->item_code, 'description' => $row->description, 'unit' => $row->unit, 'quantity' => StockQuantity::number($row->contracted_quantity),
                    'uses' => array_map(fn (string $id, array $use): array => $use + ['materialId' => $id, 'planned' => null, 'planVersion' => 0, 'linked' => false, 'given' => 0.0, 'broken' => 0.0, 'atWork' => 0.0, 'suggested' => null], array_keys($uses), $uses)];
            })->all();
    }

    /**
     * Contract quantity x quantity for each unit x (1 + waste), for materials the library names the same way.
     *
     * @param  array<string,mixed>|null  $item
     * @param  Collection<int,object>  $materials
     * @return array<string,float>
     */
    private function suggested(?array $item, object $work, Collection $materials): array
    {
        if ($item === null || $work->contracted_quantity === null || mb_strtolower((string) $item['unit']) !== mb_strtolower((string) $work->unit)) {
            return [];
        }
        $found = [];
        foreach ($item['parts'] as $part) {
            $name = mb_strtolower(trim((string) $part['name']));
            $material = $materials->first(fn (object $row): bool => in_array($name, array_map(fn (?string $value): string => mb_strtolower((string) $value), [$row->name_en, $row->name_ar]), true)
                && mb_strtolower($row->unit) === mb_strtolower((string) $part['unit']));
            if ($material !== null && $name !== '') {
                $found[$material->id] = round(($found[$material->id] ?? 0) + (float) $work->contracted_quantity * (float) $part['quantity'] * (1 + (float) $part['wastePct'] / 100), 3);
            }
        }

        return $found;
    }
}
