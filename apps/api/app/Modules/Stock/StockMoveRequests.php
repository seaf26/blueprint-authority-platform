<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Spec 380: a store that runs low asks another store of the company before anyone buys. A request moves nothing: the
 * asked Storekeeper sends the material with StockMoves, which closes the request, or says no with a reason.
 */
final readonly class StockMoveRequests
{
    public function __construct(private StockSteps $steps, private StockLedger $ledger) {}

    /**
     * $storeId is the store that needs the material.
     *
     * @return array<string,mixed>
     */
    public function ask(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer, ?object $from) use ($input): array {
            if (! self::asks($store, $viewer)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['id', 'fromStoreId', 'materialId', 'quantity']) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_move_requests')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->to_store_id === $store->id && $known->asked_by_account_id === $viewer->accountId);
            }
            $quantity = StockQuantity::parse($input['quantity']);
            if (! $quantity || ! $store->is_active || $from === null || ! $from->is_active || $from->id === $store->id
                || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            if (DB::table('stock_move_requests')->where('to_store_id', $store->id)->where('from_store_id', $from->id)
                ->where('material_id', $input['materialId'])->where('state', 'asked')->exists()) {
                return ['status' => 'alreadyAsked'];
            }
            $now = now();
            DB::table('stock_move_requests')->insert(['id' => $input['id'], 'company_id' => $store->company_id, 'from_store_id' => $from->id, 'to_store_id' => $store->id,
                'material_id' => $input['materialId'], 'request_number' => (int) DB::table('stock_move_requests')->where('to_store_id', $store->id)->max('request_number') + 1,
                'state' => 'asked', 'quantity' => StockQuantity::decimal($quantity), 'asked_by_account_id' => $viewer->accountId, 'asked_at' => $now,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now]);

            return StockSteps::saved($input['id'], 1);
        }, is_array($input) ? ($input['fromStoreId'] ?? null) : null);
    }

    /**
     * The asked Storekeeper cannot spare it.
     *
     * @return array<string,mixed>
     */
    public function decline(User $user, string $requestId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_move_requests', $requestId, function (object $request, StockViewer $viewer, array $stores) use ($input): array {
            if (! $viewer->keeps($stores[$request->from_store_id])) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $request, ['asked']);
            $reason = $refused === 'invalid' ? null : StockInput::text($input['reason'], 300);

            return $refused !== null || ! is_string($reason) ? ['status' => $refused ?? 'invalid']
                : ['status' => 'ok', 'values' => self::answered('declined', $viewer) + ['declined_reason' => $reason]];
        });
    }

    /** @return array<string,mixed> */
    public function cancel(User $user, string $requestId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_move_requests', $requestId, function (object $request, StockViewer $viewer, array $stores) use ($input): array {
            if (! self::cancels($request, $stores[$request->to_store_id], $viewer)) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion'], $request, ['asked']);

            return $refused !== null ? ['status' => $refused] : ['status' => 'ok', 'values' => self::answered('cancelled', $viewer)];
        });
    }

    /**
     * Closes the request a new move answers; the caller holds the locks of both stores. False when it does not fit or
     * is closed. $left: the truck is already on its way, so a request closed meanwhile no longer matters.
     */
    public static function send(mixed $requestId, object $from, object $to, string $materialId, string $moveId, StockViewer $viewer, bool $left): bool
    {
        if ($requestId === null) {
            return true;
        }
        $request = StockInput::uuid($requestId) ? DB::table('stock_move_requests')->where('id', $requestId)->where('from_store_id', $from->id)
            ->where('to_store_id', $to->id)->where('material_id', $materialId)->lockForUpdate()->first() : null;
        if ($request === null || $request->state !== 'asked') {
            return $request !== null && $left;
        }
        DB::table('stock_move_requests')->where('id', $request->id)->update(self::answered('sent', $viewer)
            + ['move_id' => $moveId, 'record_version' => (int) $request->record_version + 1, 'updated_at' => now()]);

        return true;
    }

    public static function asks(object $store, StockViewer $viewer): bool
    {
        return $viewer->keeps($store) || $viewer->isSiteManager($store);
    }

    public static function cancels(object $request, object $to, StockViewer $viewer): bool
    {
        return $request->asked_by_account_id === $viewer->accountId || self::asks($to, $viewer);
    }

    /** @return array<string,mixed> */
    private static function answered(string $state, StockViewer $viewer): array
    {
        return ['state' => $state, 'answered_by_account_id' => $viewer->accountId, 'answered_at' => now()];
    }
}
