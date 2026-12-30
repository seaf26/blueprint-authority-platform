<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use Illuminate\Support\Facades\DB;

/** Spec 381: planned against used for each BOQ item. No price or cost is read or answered here. */
final readonly class StockPlanReader
{
    public function __construct(private StockAccess $access, private CompanyRateLibrary $rates, private StockControlReader $control) {}

    /** @return array<string,mixed> the contracts this person may open here */
    public function contracts(User $user): array
    {
        $contracts = $this->access->plannedContracts($user);

        return $contracts === [] ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => ['contracts' => $contracts]];
    }

    /** @return array<string,mixed> */
    public function page(User $user, string $contractId): array
    {
        $viewer = $this->access->planner($user, $contractId);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['links'] && ! $viewer['reads']) {
            return ['status' => 'denied'];
        }
        $contract = DB::table('contracts as c')->join('projects as p', 'p.id', '=', 'c.project_id')->where('c.id', $contractId)->first(['c.id', 'c.project_id', 'c.business_version', 'p.label']);
        $items = DB::table('contract_work_items')->where('contract_id', $contractId)->where('contract_business_version', $contract->business_version)
            ->orderBy('item_code')->get(['id', 'item_code', 'description', 'unit', 'contracted_quantity']);
        $links = StockItemPlans::links($contractId);
        $people = $this->control->people(array_column($links, 'linked_by_account_id'));
        ['built' => $built, 'otherUnit' => $otherUnit] = StockItemPlans::built($contractId, $viewer['companyId'], $items->pluck('unit', 'item_code')->all());
        $accepted = StockItemPlans::accepted($contractId);
        $used = $viewer['reads'] ? $this->used($contractId) : [];
        $store = DB::table('stock_stores')->where('contract_id', $contractId)->first();

        return ['status' => 'ready', 'result' => [
            'contract' => ['id' => $contract->id, 'projectId' => $contract->project_id, 'projectLabel' => $contract->label],
            'storeId' => $viewer['reads'] ? $store?->id : null,
            'items' => $items->map(function (object $item) use ($links, $people, $built, $otherUnit, $accepted, $used, $viewer): array {
                $link = $links[$item->item_code] ?? null;
                $done = $built[$item->item_code] ?? null;

                return ['id' => $item->id, 'code' => $item->item_code, 'description' => $item->description, 'unit' => $item->unit, 'unitKey' => StockItemPlans::unitKey($item->unit),
                    'quantity' => StockQuantity::number($item->contracted_quantity), 'built' => $done === null ? null : $done / 1000,
                    'otherUnitLines' => $otherUnit[$item->item_code] ?? 0, 'accepted' => ($accepted[$item->item_code] ?? 0) / 1000,
                    'link' => $link === null ? null : ['rateCode' => $link->rate_code, 'rateName' => $link->rate_name, 'by' => $people[$link->linked_by_account_id] ?? null,
                        'at' => $this->control->iso($link->linked_at), 'recordVersion' => (int) $link->record_version, 'materials' => $link->materials],
                    'uses' => $viewer['reads'] ? self::uses($link, $done, $used[$item->item_code] ?? []) : []];
            })->all(),
            'materials' => DB::table('stock_materials')->where('company_id', $viewer['companyId'])->orderByRaw('COALESCE(name_en, name_ar)')->get()
                ->map(fn (object $row): array => ['id' => $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'unit' => $row->unit, 'unitKey' => StockItemPlans::unitKey($row->unit),
                    'active' => (bool) $row->is_active])->all(),
            'library' => $viewer['links'] ? $this->library($viewer['companyId']) : [],
            'questions' => $viewer['reads'] && $store !== null ? $this->questions($store, true) : [],
            'can' => ['link' => $viewer['links'], 'read' => $viewer['reads'], 'ask' => $viewer['reads'] && $store !== null && (bool) $store->is_active],
        ]];
    }

    /**
     * Used less planned. The waste recorded at the work explains part of what is above the plan, the rest is open.
     *
     * @param  array<string,array{used:int,broken:int}>  $used  material id => thousandths
     * @return list<array<string,mixed>>
     */
    public static function uses(?object $link, ?int $built, array $used): array
    {
        $planned = $link === null || $built === null ? [] : StockItemPlans::needs($link, $built);
        $named = $link === null ? [] : array_filter(array_column($link->materials, 'materialId'));
        $rows = [];
        foreach (array_unique([...$named, ...array_keys($used)]) as $materialId) {
            $use = $used[$materialId] ?? ['used' => 0, 'broken' => 0];
            $plan = $planned[$materialId] ?? null;
            $over = $plan === null ? null : max(0, $use['used'] - $plan);
            $rows[] = ['materialId' => $materialId, 'inLink' => in_array($materialId, $named, true), 'planned' => $plan === null ? null : $plan / 1000, 'used' => $use['used'] / 1000,
                'difference' => $plan === null ? null : ($use['used'] - $plan) / 1000, 'broken' => $use['broken'] / 1000,
                'notExplained' => $over === null ? null : max(0, $over - $use['broken']) / 1000];
        }

        return $rows;
    }

    /** What is above the plan and not explained for one item and material, in thousandths; null with no plan. */
    public function notExplained(string $contractId, string $companyId, string $itemCode, string $materialId): ?int
    {
        $link = StockItemPlans::links($contractId)[$itemCode] ?? null;
        $units = DB::table('contract_work_items')->where('contract_id', $contractId)->where('item_code', $itemCode)->pluck('unit', 'item_code')->all();
        $built = StockItemPlans::built($contractId, $companyId, $units)['built'][$itemCode] ?? null;
        $row = collect(self::uses($link, $built, $this->used($contractId)[$itemCode] ?? []))->firstWhere('materialId', $materialId);

        return $row === null || $row['notExplained'] === null ? null : StockQuantity::stored($row['notExplained']);
    }

    /**
     * Questions of one site store, open ones first. Answered ones stay beside the figures.
     *
     * @return list<array<string,mixed>>
     */
    public function questions(object $store, bool $asks, bool $answers = false): array
    {
        $rows = DB::table('stock_use_questions')->where('store_id', $store->id)->where('state', '<>', 'withdrawn')
            ->orderByRaw("state = 'asked' DESC")->orderByDesc('question_number')->limit(100)->get();
        $people = $this->control->people([...$rows->pluck('asked_by_account_id'), ...$rows->pluck('answered_by_account_id')]);

        return $rows->map(fn (object $row): array => ['id' => $row->id, 'number' => (int) $row->question_number, 'state' => $row->state, 'itemCode' => $row->item_code, 'materialId' => $row->material_id,
            'notExplained' => StockQuantity::number($row->not_explained), 'askedBy' => $people[$row->asked_by_account_id] ?? null, 'askedAt' => $this->control->iso($row->asked_at),
            'answer' => $row->answer, 'answeredBy' => $people[$row->answered_by_account_id] ?? null, 'answeredAt' => $row->answered_at === null ? null : $this->control->iso($row->answered_at),
            'recordVersion' => (int) $row->record_version, 'can' => ['answer' => $answers && $row->state === 'asked', 'withdraw' => $asks && $row->state === 'asked']])->all();
    }

    /**
     * An open question waits for the Site Engineer; its answer waits a week for the person who asked.
     *
     * @return list<array{id:string,code:string,number:int,at:string}>
     */
    public function waiting(object $store, StockViewer $viewer): array
    {
        $items = [];
        $rows = DB::table('stock_use_questions')->where('store_id', $store->id)->where(fn ($query) => $query->where('state', 'asked')
            ->orWhere(fn ($said) => $said->where('state', 'answered')->where('asked_by_account_id', $viewer->accountId)->where('answered_at', '>=', now()->subDays(7))))
            ->orderByDesc('updated_at')->limit(50)->get();
        foreach ($rows as $row) {
            if ($row->state === 'answered' || $viewer->isEngineer($store)) {
                $items[] = ['id' => (string) $row->id, 'code' => $row->state === 'answered' ? 'stock-use-answered' : 'stock-use-asked',
                    'number' => (int) $row->question_number, 'at' => (string) $this->control->iso($row->updated_at)];
            }
        }

        return $items;
    }

    /** @return array<string,array<string,array{used:int,broken:int}>> item code => material id => thousandths */
    private function used(string $contractId): array
    {
        $used = [];
        foreach (DB::table('stock_issues')->where('contract_id', $contractId)->whereIn('state', StockIssues::GIVEN)
            ->groupBy('item_code', 'material_id')->selectRaw('item_code, material_id, SUM(quantity) as quantity')->get() as $row) {
            $used[$row->item_code][$row->material_id] = ['used' => StockQuantity::stored($row->quantity), 'broken' => 0];
        }
        ['returned' => $returned, 'broken' => $broken] = $this->control->atWork($contractId);
        foreach ($used as $code => $materials) {
            foreach (array_keys($materials) as $materialId) {
                $used[$code][$materialId]['used'] -= $returned[$code.'|'.$materialId] ?? 0;
                $used[$code][$materialId]['broken'] = $broken[$code.'|'.$materialId] ?? 0;
            }
        }

        return $used;
    }

    /** @return list<array<string,mixed>> library items that name a material, with no price in them */
    private function library(string $companyId): array
    {
        $items = [];
        foreach ($this->rates->materialNeeds($companyId) as $item) {
            $parts = array_values(array_filter($item['parts'], fn (array $part): bool => $part['kind'] === 'material'));
            if ($item['active'] && $parts !== []) {
                $items[] = ['id' => $item['id'], 'code' => $item['code'], 'name' => $item['name'], 'unit' => $item['unit'], 'unitKey' => StockItemPlans::unitKey($item['unit']), 'recordVersion' => $item['recordVersion'],
                    'materials' => array_map(fn (array $part): array => ['name' => $part['name'], 'unit' => $part['unit'], 'unitKey' => StockItemPlans::unitKey($part['unit']), 'quantity' => $part['quantity'], 'wastePct' => $part['wastePct']], $parts)];
            }
        }

        return $items;
    }
}
