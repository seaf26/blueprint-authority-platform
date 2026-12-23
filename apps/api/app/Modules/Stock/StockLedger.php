<?php

namespace App\Modules\Stock;

use Illuminate\Support\Facades\DB;

/**
 * The only place that changes a balance (spec 366). Every change is one added movement; movements are never changed or
 * deleted. The caller holds the store's row lock, so movements of one store happen one after another.
 */
final readonly class StockLedger
{
    /** Locks the store and answers it, or null when it is not the company's. */
    public function lockStore(string $storeId, string $companyId): ?object
    {
        return DB::table('stock_stores')->where('id', $storeId)->where('company_id', $companyId)->lockForUpdate()->first();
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
        $needsCount = $kind === 'opening' ? false : $after < 0 || (bool) ($known->needs_count ?? false);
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

        return true;
    }
}
