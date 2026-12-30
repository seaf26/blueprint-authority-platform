<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Part 1 of spec 366: the company's stores, its one list of materials, the opening count and planned quantities; and the loss limit of spec 372. */
final readonly class StockSetup
{
    public function __construct(private StockAccess $access, private StockLedger $ledger) {}

    /** @return array<string,mixed> */
    public function openStore(User $user, mixed $input): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer->isAdministrator) {
            return ['status' => 'denied'];
        }
        if (! StockInput::has($input, ['kind', 'contractId', 'name', 'location'])) {
            return ['status' => 'invalid'];
        }
        $name = StockInput::text($input['name'], 120);
        $location = StockInput::text($input['location'], 200);
        $main = $input['kind'] === 'main' && $input['contractId'] === null;
        if (! is_string($name) || $location === false || (! $main && ($input['kind'] !== 'site' || ! StockInput::uuid($input['contractId'])))) {
            return ['status' => 'invalid'];
        }
        $contract = $main ? null : DB::table('contracts')->where('id', $input['contractId'])->where('awarded_company_id', $viewer->companyId)
            ->where('state', 'Active')->first(['id', 'project_id']);
        if (! $main && $contract === null) {
            return ['status' => 'inaccessible'];
        }
        $id = (string) Str::uuid();
        $now = now();
        $added = DB::table('stock_stores')->insertOrIgnore([
            'id' => $id, 'company_id' => $viewer->companyId, 'kind' => $main ? 'main' : 'site',
            'project_id' => $contract?->project_id, 'contract_id' => $contract?->id, 'place_key' => $contract->id ?? 'main',
            'name' => $name, 'location' => $location, 'is_active' => true, 'record_version' => 1,
            'created_by_account_id' => $viewer->accountId, 'updated_by_account_id' => $viewer->accountId,
            'created_at' => $now, 'updated_at' => $now,
        ]);

        return $added === 1 ? ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => 1]] : ['status' => 'duplicateStore'];
    }

    /** @return array<string,mixed> */
    public function changeStore(User $user, string $storeId, mixed $input, int $expectedVersion): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer->isAdministrator) {
            return ['status' => 'denied'];
        }
        if (! StockInput::has($input, ['name', 'location', 'active']) || ! is_bool($input['active'])) {
            return ['status' => 'invalid'];
        }
        $name = StockInput::text($input['name'], 120);
        $location = StockInput::text($input['location'], 200);
        if (! is_string($name) || $location === false) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $input, $name, $location, $expectedVersion): array {
            $store = $this->ledger->lockStore($storeId, $viewer->companyId);
            if ($store === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $store->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            // A store that still holds something, or has open work, cannot be closed.
            if (! $input['active'] && (DB::table('stock_balances')->where('store_id', $store->id)->where('quantity', '!=', 0)->exists()
                || DB::table('stock_receipts')->where('store_id', $store->id)->where('state', 'on-hold')->exists()
                || DB::table('stock_issues')->where('store_id', $store->id)->whereIn('state', ['asked', 'handed-over', 'questioned'])->exists()
                || DB::table('stock_moves')->whereIn('state', StockMoves::OPEN)->where(fn ($query) => $query->where('from_store_id', $store->id)->orWhere('to_store_id', $store->id))->exists()
                || DB::table('stock_move_requests')->where('state', 'asked')->where(fn ($query) => $query->where('from_store_id', $store->id)->orWhere('to_store_id', $store->id))->exists()
                || DB::table('stock_counts')->where('store_id', $store->id)->whereIn('state', StockCounts::OPEN)->exists()
                || DB::table('stock_waste')->where('store_id', $store->id)->where('state', 'waiting')->exists())) {
                return ['status' => 'inUse'];
            }
            DB::table('stock_stores')->where('id', $store->id)->update([
                'name' => $name, 'location' => $location, 'is_active' => $input['active'], 'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $viewer->accountId, 'updated_at' => now(),
            ]);

            return ['status' => 'saved', 'result' => ['id' => $store->id, 'recordVersion' => $expectedVersion + 1]];
        });
    }

    /** @return array<string,mixed> */
    public function saveMaterial(User $user, ?string $materialId, mixed $input, int $expectedVersion): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer->editsMaterials()) {
            return ['status' => 'denied'];
        }
        if (! StockInput::has($input, ['nameAr', 'nameEn', 'unit', 'active']) || ! is_bool($input['active'])) {
            return ['status' => 'invalid'];
        }
        $names = ['name_ar' => StockInput::text($input['nameAr'], 160), 'name_en' => StockInput::text($input['nameEn'], 160)];
        $unit = StockInput::text($input['unit'], 20);
        if (in_array(false, $names, true) || array_filter($names) === [] || ! is_string($unit)) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($viewer, $materialId, $input, $names, $unit, $expectedVersion): array {
            // The company row is the lock for its list, so two people cannot add the same name at once.
            DB::table('companies')->where('id', $viewer->companyId)->lockForUpdate()->value('id');
            $row = $materialId === null ? null : DB::table('stock_materials')->where('id', $materialId)->where('company_id', $viewer->companyId)->first();
            if ($materialId !== null && $row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) ($row->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            foreach (array_filter($names) as $column => $name) {
                if (DB::table('stock_materials')->where('company_id', $viewer->companyId)->where($column, $name)
                    ->when($materialId !== null, fn ($query) => $query->where('id', '!=', $materialId))->exists()) {
                    return ['status' => 'duplicateName'];
                }
            }
            if ($row !== null && $row->unit !== $unit && $this->isUsed((string) $row->id)) {
                return ['status' => 'unitFixed'];
            }
            if ($row !== null && ! $input['active'] && $this->hasOpenWork((string) $row->id)) {
                return ['status' => 'inUse'];
            }
            $id = $materialId ?? (string) Str::uuid();
            $values = $names + ['unit' => $unit, 'is_active' => $input['active'], 'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $viewer->accountId, 'updated_at' => now()];
            $row === null
                ? DB::table('stock_materials')->insert($values + ['id' => $id, 'company_id' => $viewer->companyId, 'created_by_account_id' => $viewer->accountId, 'created_at' => now()])
                : DB::table('stock_materials')->where('id', $id)->update($values);

            return ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => $expectedVersion + 1]];
        });
    }

    /**
     * The count on day one, once for each material in a store. It can be put right until the first delivery or
     * hand-over. Every later count, also below zero, goes through StockCounts and needs somebody's approval.
     *
     * @return array<string,mixed>
     */
    public function count(User $user, string $storeId, mixed $input): array
    {
        $viewer = $this->access->viewer($user);
        $quantity = StockInput::has($input, ['id', 'materialId', 'quantity']) ? StockQuantity::parse($input['quantity']) : null;
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $input, $quantity): array {
            $store = $this->ledger->lockStore($storeId, $viewer->companyId);
            if ($store === null || ! $viewer->sees($store)) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if ($quantity === null || ! StockInput::uuid($input['id']) || ! StockInput::uuid($input['materialId']) || ! $store->is_active
                || ! DB::table('stock_materials')->where('id', $input['materialId'])->where('company_id', $viewer->companyId)->where('is_active', true)->exists()) {
                return ['status' => 'invalid'];
            }
            $movements = DB::table('stock_movements')->where('store_id', $store->id)->where('material_id', $input['materialId']);
            if (! (clone $movements)->where('source_id', $input['id'])->exists()) {
                if (DB::table('stock_counts')->where('store_id', $store->id)->whereIn('state', StockCounts::OPEN)->exists()) {
                    return ['status' => 'countOpen'];
                }
                // Only before anything else happened to the material: later, a count is approved by somebody else.
                if ((clone $movements)->where('kind', '!=', 'opening')->exists()) {
                    return ['status' => 'alreadyCounted'];
                }
                $this->ledger->move($store, $input['materialId'], 'opening', $quantity - $this->ledger->balance($store, $input['materialId']),
                    $input['id'], $viewer->accountId);
            }

            return ['status' => 'saved', 'result' => ['materialId' => $input['materialId'],
                'quantity' => $this->ledger->balance($store, $input['materialId']) / 1000]];
        });
    }

    /**
     * How much of a material a BOQ item is planned to use. Null quantity removes the plan, and with it the warning.
     *
     * @return array<string,mixed>
     */
    public function plan(User $user, string $storeId, mixed $input, int $expectedVersion): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $input, $expectedVersion): array {
            $store = $this->ledger->lockStore($storeId, $viewer->companyId);
            if ($store === null || $store->contract_id === null || ! $viewer->sees($store)) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->plans($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['workItemId', 'materialId', 'quantity']) || ! StockInput::uuid($input['workItemId']) || ! StockInput::uuid($input['materialId'])) {
                return ['status' => 'invalid'];
            }
            $quantity = $input['quantity'] === null ? null : StockQuantity::parse($input['quantity']);
            $code = DB::table('contract_work_items')->where('id', $input['workItemId'])->where('contract_id', $store->contract_id)->value('item_code');
            if (($input['quantity'] !== null && ($quantity === null || $quantity === 0)) || $code === null
                || ! DB::table('stock_materials')->where('id', $input['materialId'])->where('company_id', $viewer->companyId)->exists()) {
                return ['status' => 'invalid'];
            }
            $key = ['contract_id' => $store->contract_id, 'item_code' => $code, 'material_id' => $input['materialId']];
            $row = DB::table('stock_plans')->where($key)->first();
            if ((int) ($row->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            if ($quantity === null) {
                DB::table('stock_plans')->where($key)->delete();

                return ['status' => 'saved', 'result' => ['itemCode' => $code, 'materialId' => $input['materialId'], 'quantity' => null, 'recordVersion' => 0]];
            }
            $values = ['quantity' => StockQuantity::decimal($quantity), 'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $viewer->accountId, 'updated_at' => now()];
            $row === null
                ? DB::table('stock_plans')->insert($key + $values + ['id' => (string) Str::uuid(), 'company_id' => $viewer->companyId, 'created_at' => now()])
                : DB::table('stock_plans')->where($key)->update($values);

            return ['status' => 'saved', 'result' => ['itemCode' => $code, 'materialId' => $input['materialId'], 'quantity' => $quantity / 1000, 'recordVersion' => $expectedVersion + 1]];
        });
    }

    /**
     * The share of a loss or difference above which the Contractor Director approves too. Null: always.
     *
     * @return array<string,mixed>
     */
    public function setLimit(User $user, mixed $input, int $expectedVersion): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer->isAdministrator) {
            return ['status' => 'denied'];
        }
        $limit = StockInput::has($input, ['lossLimitPct']) ? $input['lossLimitPct'] : false;
        if ($limit !== null && ((! is_int($limit) && ! is_float($limit)) || $limit < 0 || $limit > 100 || abs($limit * 100 - round($limit * 100)) > 0.0001)) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($viewer, $limit, $expectedVersion): array {
            DB::table('companies')->where('id', $viewer->companyId)->lockForUpdate()->value('id');
            $row = DB::table('stock_settings')->where('company_id', $viewer->companyId)->first();
            if ((int) ($row->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            DB::table('stock_settings')->updateOrInsert(['company_id' => $viewer->companyId], ['loss_limit_pct' => $limit, 'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $viewer->accountId, 'updated_at' => now()] + ($row === null ? ['created_at' => now()] : []));

            return ['status' => 'saved', 'result' => ['lossLimitPct' => $limit === null ? null : (float) $limit, 'recordVersion' => $expectedVersion + 1]];
        });
    }

    private function hasOpenWork(string $materialId): bool
    {
        return DB::table('stock_balances')->where('material_id', $materialId)->where('quantity', '!=', 0)->exists()
            || DB::table('stock_moves')->where('material_id', $materialId)->whereIn('state', StockMoves::OPEN)->exists()
            || DB::table('stock_move_requests')->where('material_id', $materialId)->where('state', 'asked')->exists()
            || DB::table('stock_waste')->where('material_id', $materialId)->where('state', 'waiting')->exists()
            || DB::table('stock_count_lines as l')->join('stock_counts as c', 'c.id', '=', 'l.count_id')->where('l.material_id', $materialId)->whereIn('c.state', StockCounts::OPEN)->exists();
    }

    private function isUsed(string $materialId): bool
    {
        foreach (['stock_movements', 'stock_receipts', 'stock_issues', 'stock_plans', 'stock_count_lines', 'stock_waste', 'stock_levels', 'stock_move_requests'] as $table) {
            if (DB::table($table)->where('material_id', $materialId)->exists()) {
                return true;
            }
        }

        // Spec 381: a link keeps quantities in the material's own unit.
        return DB::table('stock_item_links')->whereJsonContains('materials', ['materialId' => $materialId])->exists();
    }
}
