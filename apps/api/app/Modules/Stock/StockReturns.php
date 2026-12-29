<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Part 4 of spec 372: good leftovers come back to the store and off the BOQ item they were given to. */
final readonly class StockReturns
{
    public function __construct(private StockSteps $steps, private StockLedger $ledger) {}

    /** @return array<string,mixed> */
    public function create(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['id', 'materialId', 'workItemId', 'quantity', 'savedOnSiteAt']) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_returns')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->store_id === $store->id && $known->returned_by_account_id === $viewer->accountId);
            }
            $quantity = StockQuantity::parse($input['quantity']);
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            $code = $this->ledger->itemCode($store, $input['workItemId']);
            if (! $quantity || $savedAt === false || ! $store->is_active || $code === null || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            $atWork = $this->ledger->atWork((string) $store->contract_id, $code, $input['materialId']);
            if ($quantity > $atWork) {
                return ['status' => 'moreThanGiven', 'details' => ['atWork' => $atWork / 1000]];
            }
            $now = now();
            DB::table('stock_returns')->insert([
                'id' => $input['id'], 'company_id' => $store->company_id, 'store_id' => $store->id, 'contract_id' => $store->contract_id,
                'material_id' => $input['materialId'], 'work_item_id' => $input['workItemId'], 'item_code' => $code,
                'return_number' => (int) DB::table('stock_returns')->where('store_id', $store->id)->max('return_number') + 1, 'state' => 'in-store',
                'quantity' => StockQuantity::decimal($quantity), 'returned_by_account_id' => $viewer->accountId, 'returned_at' => $now,
                'saved_on_site_at' => $savedAt, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->ledger->move($store, $input['materialId'], 'return', $quantity, $input['id'], $viewer->accountId);

            return StockSteps::saved($input['id'], 1);
        });
    }

    /**
     * A return written down wrongly: the quantity leaves the store again and is back with the BOQ item.
     *
     * @return array<string,mixed>
     */
    public function takeBack(User $user, string $returnId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_returns', $returnId, function (object $return, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$return->store_id];
            if (! $viewer->keeps($store) && ! $viewer->isSiteManager($store)) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $return, ['in-store']);
            $reason = $refused === 'invalid' ? null : StockInput::text($input['reason'], 300);
            if ($refused !== null || ! is_string($reason)) {
                return ['status' => $refused ?? 'invalid'];
            }
            if (! $this->ledger->move($store, $return->material_id, 'take-back', -StockQuantity::stored($return->quantity), $return->id, $viewer->accountId, $reason)) {
                return $this->ledger->notEnough($store, $return->material_id);
            }

            return ['status' => 'ok', 'values' => ['state' => 'taken-back', 'taken_back_reason' => $reason, 'taken_back_by_account_id' => $viewer->accountId]];
        });
    }
}
