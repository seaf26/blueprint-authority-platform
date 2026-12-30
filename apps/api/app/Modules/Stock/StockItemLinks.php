<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Spec 381: the Estimator or Contracts Manager links a BOQ item to the rate library once. The figures are copied. */
final readonly class StockItemLinks
{
    public function __construct(private StockAccess $access, private CompanyRateLibrary $rates) {}

    /**
     * "materials" follows the library item's own material parts, in their order: the store material each one is, or null
     * when it is not kept in a store, and how many library units one store unit holds (50 kg in a bag).
     *
     * @return array<string,mixed>
     */
    public function save(User $user, string $contractId, mixed $input, int $expectedVersion): array
    {
        $viewer = $this->access->planner($user, $contractId);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['links']) {
            return ['status' => 'denied'];
        }
        if (! StockInput::has($input, ['workItemId', 'rateItemId', 'rateItemVersion', 'materials']) || ! StockInput::uuid($input['workItemId'])
            || ! StockInput::uuid($input['rateItemId']) || ! is_array($input['materials']) || ! array_is_list($input['materials'])) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($viewer, $contractId, $input, $expectedVersion): array {
            // One link at a time on a contract, so two people never both write the first one.
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first(['id', 'business_version']);
            $work = DB::table('contract_work_items')->where('id', $input['workItemId'])->where('contract_id', $contractId)
                ->where('contract_business_version', $contract->business_version)->first(['item_code', 'unit']);
            $item = collect($this->rates->materialNeeds($viewer['companyId']))->firstWhere('id', $input['rateItemId']);
            if ($work === null || $item === null || ! $item['active']) {
                return ['status' => 'invalid'];
            }
            if ($item['recordVersion'] !== $input['rateItemVersion']) {
                return ['status' => 'conflict'];
            }
            if (! StockItemPlans::sameUnit($item['unit'], $work->unit)) {
                return ['status' => 'unitDiffers'];
            }
            $materials = $this->materials($viewer['companyId'], array_values(array_filter($item['parts'], fn (array $part): bool => $part['kind'] === 'material')), $input['materials']);
            if (is_string($materials)) {
                return ['status' => $materials];
            }
            $key = ['contract_id' => $contractId, 'item_code' => $work->item_code];
            $known = DB::table('stock_item_links')->where($key)->first(['id', 'record_version']);
            if ((int) ($known->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = ['rate_code' => $item['code'], 'rate_name' => $item['name'], 'unit' => $work->unit, 'materials' => json_encode($materials, JSON_THROW_ON_ERROR),
                'linked_by_account_id' => $viewer['accountId'], 'linked_at' => $now, 'record_version' => $expectedVersion + 1, 'updated_at' => $now];
            $id = $known->id ?? (string) Str::uuid();
            $known === null
                ? DB::table('stock_item_links')->insert($key + $values + ['id' => $id, 'company_id' => $viewer['companyId'], 'created_at' => $now])
                : DB::table('stock_item_links')->where('id', $id)->update($values);

            return StockSteps::saved($id, $expectedVersion + 1);
        });
    }

    /**
     * @param  list<array<string,mixed>>  $parts
     * @param  list<mixed>  $chosen
     * @return list<array<string,mixed>>|string the copied figures, or why not
     */
    private function materials(string $companyId, array $parts, array $chosen): array|string
    {
        if ($parts === [] || count($parts) !== count($chosen)) {
            return 'invalid';
        }
        $stored = DB::table('stock_materials')->where('company_id', $companyId)->where('is_active', true)->pluck('unit', 'id');
        $copied = [];
        foreach ($parts as $index => $part) {
            $choice = $chosen[$index];
            if (! StockInput::has($choice, ['materialId', 'holds'])) {
                return 'invalid';
            }
            ['materialId' => $materialId, 'holds' => $holds] = $choice;
            if ($materialId !== null && (! is_string($materialId) || ! isset($stored[$materialId]))) {
                return 'invalid';
            }
            $amount = $holds === null ? null : StockQuantity::parse($holds);
            if ($holds !== null && ($materialId === null || $amount === null || $amount === 0)) {
                return 'invalid';
            }
            if ($materialId !== null && $amount === null && ! StockItemPlans::sameUnit((string) $part['unit'], (string) $stored[$materialId])) {
                return 'unitDiffers';
            }
            $copied[] = ['name' => $part['name'], 'libraryUnit' => $part['unit'], 'libraryQuantity' => $part['quantity'], 'wastePct' => $part['wastePct'], 'holds' => $amount === null ? null : $amount / 1000,
                'materialId' => $materialId, 'perUnit' => round($part['quantity'] / (($amount ?? 1000) / 1000), 9)];
        }

        return array_filter(array_column($copied, 'materialId')) === [] ? 'invalid' : $copied;
    }
}
