<?php

namespace App\Modules\Stock;

use Illuminate\Support\Facades\DB;

/**
 * The only place that changes a balance (specs 366 and 372). Every change is one added movement; movements are never changed or
 * deleted. The caller holds the store's row lock, so movements of one store happen one after another.
 */
final readonly class StockLedger
{
    /** Locks the store and answers it, or null when it is not the company's. */
    public function lockStore(string $storeId, string $companyId): ?object
    {
        return DB::table('stock_stores')->where('id', $storeId)->where('company_id', $companyId)->lockForUpdate()->first();
    }

    /**
     * Locks several stores in one fixed order and answers those of the company, by id.
     *
     * @param  array<int,string>  $storeIds
     * @return array<string,object>
     */
    public function lockStores(array $storeIds, string $companyId): array
    {
        return DB::table('stock_stores')->whereIn('id', $storeIds)->where('company_id', $companyId)->orderBy('id')->lockForUpdate()->get()->keyBy('id')->all();
    }

    /** The code of a BOQ item of this store's contract, null when it is not one. */
    public function itemCode(object $store, mixed $workItemId): ?string
    {
        return $store->contract_id === null || ! StockInput::uuid($workItemId) ? null
            : DB::table('contract_work_items')->where('id', $workItemId)->where('contract_id', $store->contract_id)->value('item_code');
    }

    /** Whether it is a material the company still uses. */
    public function hasMaterial(string $companyId, mixed $materialId): bool
    {
        return StockInput::uuid($materialId) && DB::table('stock_materials')->where('id', $materialId)->where('company_id', $companyId)->where('is_active', true)->exists();
    }

    /** What a BOQ item was given and did not send back (spec 372). */
    public function given(string $contractId, string $itemCode, string $materialId): int
    {
        $of = fn (string $table) => DB::table($table)->where('contract_id', $contractId)->where('item_code', $itemCode)->where('material_id', $materialId);

        return StockQuantity::stored($of('stock_issues')->whereIn('state', StockIssues::GIVEN)->sum('quantity'))
            - StockQuantity::stored($of('stock_returns')->where('state', 'in-store')->sum('quantity'));
    }

    /** Recorded as broken at the work for a BOQ item, unless it was refused or undone. */
    public function broken(string $contractId, string $itemCode, string $materialId): int
    {
        return StockQuantity::stored(DB::table('stock_waste')->where('place', 'work')->where('contract_id', $contractId)->where('item_code', $itemCode)
            ->where('material_id', $materialId)->whereIn('state', ['waiting', 'approved'])->sum('quantity'));
    }

    /** The most that can still come back from a BOQ item, or be recorded as broken there. */
    public function atWork(string $contractId, string $itemCode, string $materialId): int
    {
        return $this->given($contractId, $itemCode, $materialId) - $this->broken($contractId, $itemCode, $materialId);
    }

    /** Recorded as broken in the store and not approved yet, so still inside the balance. */
    public function wasteWaiting(string $storeId, string $materialId): int
    {
        return StockQuantity::stored(DB::table('stock_waste')->where('store_id', $storeId)->where('place', 'store')->where('material_id', $materialId)
            ->where('state', 'waiting')->sum('quantity'));
    }

    /** The answer when a store does not hold enough. While it is being counted, nobody is told how much it holds. */
    public function notEnough(object $store, string $materialId): array
    {
        return ['status' => 'notEnough'] + (DB::table('stock_counts')->where('store_id', $store->id)->where('state', 'counting')->exists()
            ? [] : ['details' => ['inStore' => $this->balance($store, $materialId) / 1000]]);
    }

    public function balance(object $store, string $materialId): int
    {
        return StockQuantity::stored(DB::table('stock_balances')->where('store_id', $store->id)->where('material_id', $materialId)->value('quantity') ?? 0);
    }

    /**
     * Adds a movement of $change thousandths. False, with nothing written, when it would take the balance below zero;
     * $belowZero lets it through (work saved with no signal: the material has already left) and asks for a count.
     */
    public function move(object $store, string $materialId, string $kind, int $change, string $sourceId, string $actorId, ?string $reason = null, bool $belowZero = false): bool
    {
        $after = $this->balance($store, $materialId) + $change;
        if ($change < 0 && $after < 0 && ! $belowZero) {
            return false;
        }
        $now = now();
        $known = DB::table('stock_balances')->where('store_id', $store->id)->where('material_id', $materialId)->first(['needs_count']);
        // A count settles the balance; until then a material that went below zero keeps asking for one.
        $needsCount = $after < 0 || (! in_array($kind, ['opening', 'count'], true) && (bool) ($known->needs_count ?? false));
        DB::table('stock_balances')->updateOrInsert(
            ['store_id' => $store->id, 'material_id' => $materialId],
            ['company_id' => $store->company_id, 'quantity' => StockQuantity::decimal($after), 'needs_count' => $needsCount, 'updated_at' => $now]
                + ($known === null ? ['created_at' => $now] : []),
        );
        DB::table('stock_movements')->insert([
            'company_id' => $store->company_id, 'store_id' => $store->id, 'material_id' => $materialId, 'kind' => $kind,
            'quantity' => StockQuantity::decimal($change), 'balance_after' => StockQuantity::decimal($after), 'source_id' => $sourceId,
            'reason' => $reason, 'recorded_by_account_id' => $actorId, 'recorded_at' => $now,
        ]);
        // Spec 380: when the balance went below its lowest level, and dates on material of which nothing is left.
        $level = DB::table('stock_levels')->where('store_id', $store->id)->where('material_id', $materialId);
        (clone $level)->where('quantity', '>', StockQuantity::decimal($after))->whereNull('low_since')->update(['low_since' => $now]);
        (clone $level)->where('quantity', '<=', StockQuantity::decimal($after))->update(['low_since' => null]);
        if ($after <= 0) {
            DB::table('stock_use_by_dates')->where('store_id', $store->id)->where('material_id', $materialId)->whereNull('closed_at')
                ->where(fn ($query) => $query->whereNull('receipt_id')->orWhereIn('receipt_id', DB::table('stock_receipts')->where('state', 'in-store')->select('id')))
                ->update(['closed_at' => $now, 'updated_at' => $now]);
        }

        return true;
    }
}
