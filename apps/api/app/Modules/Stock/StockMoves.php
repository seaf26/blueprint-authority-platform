<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Part 4 of spec 372: material moved between two stores of the company. It is on the road, in no balance, from the
 * moment it is sent until the receiving Storekeeper counts it. The Site Manager settles any difference.
 */
final readonly class StockMoves
{
    /** States in which something still has to happen. */
    public const OPEN = ['on-road', 'difference', 'director'];

    public function __construct(private StockSteps $steps, private StockLedger $ledger) {}

    /** @return array<string,mixed> */
    public function send(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer, ?object $to) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            [$input, $requestId] = StockInput::without($input, 'requestId');
            if (! StockInput::has($input, ['id', 'toStoreId', 'materialId', 'quantity', 'carrier', 'savedOnSiteAt']) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_moves')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->from_store_id === $store->id && $known->sent_by_account_id === $viewer->accountId);
            }
            $quantity = StockQuantity::parse($input['quantity']);
            $carrier = StockInput::text($input['carrier'], 160);
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            if (! $quantity || $carrier === false || $savedAt === false || ! $store->is_active || $to === null || ! $to->is_active || $to->id === $store->id
                || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            // Saved on a phone with no signal: the truck has already left, so it is kept and the material asks for a count.
            if (! $this->ledger->move($store, $input['materialId'], 'move-out', -$quantity, $input['id'], $viewer->accountId, belowZero: $savedAt !== null)) {
                return $this->ledger->notEnough($store, $input['materialId']);
            }
            if (! StockMoveRequests::send($requestId, $store, $to, $input['materialId'], $input['id'], $viewer, $savedAt !== null)) {
                return ['status' => 'wrongState'];
            }
            $now = now();
            DB::table('stock_moves')->insert([
                'id' => $input['id'], 'company_id' => $store->company_id, 'from_store_id' => $store->id, 'to_store_id' => $to->id, 'material_id' => $input['materialId'],
                'move_number' => (int) DB::table('stock_moves')->where('from_store_id', $store->id)->max('move_number') + 1, 'state' => 'on-road',
                'sent_quantity' => StockQuantity::decimal($quantity), 'carrier' => $carrier, 'sent_by_account_id' => $viewer->accountId, 'sent_at' => $now,
                'saved_on_site_at' => $savedAt, 'manager_involved' => $viewer->isSiteManager(self::siteStore($store, $to)),
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return StockSteps::saved($input['id'], 1);
        }, is_array($input) ? ($input['toStoreId'] ?? null) : null);
    }

    /**
     * The receiving Storekeeper counts what came off the truck. Exactly that enters the store.
     *
     * @return array<string,mixed>
     */
    public function receive(User $user, string $moveId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_moves', $moveId, function (object $move, StockViewer $viewer, array $stores) use ($input): array {
            $to = $stores[$move->to_store_id];
            if (! $viewer->keeps($to)) {
                return ['status' => 'denied'];
            }
            [$input, $written] = StockInput::without($input, 'useBy');
            $useBy = StockWarnings::date($written);
            $refused = StockSteps::refused($input, ['commandId', 'recordVersion', 'quantity', 'savedOnSiteAt'], $move, ['on-road']);
            if ($refused === 'invalid' || ! StockInput::uuid($input['commandId'])) {
                return ['status' => 'invalid'];
            }
            if ($move->receive_command_id === $input['commandId']) {
                return ['status' => 'same'];
            }
            $arrived = StockQuantity::parse($input['quantity']);
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            if ($refused !== null || $arrived === null || $savedAt === false || $useBy === false) {
                return ['status' => $refused ?? 'invalid'];
            }
            if ($arrived > 0) {
                $this->ledger->move($to, $move->material_id, 'move-in', $arrived, $move->id, $viewer->accountId);
                if ($useBy !== null) {
                    StockWarnings::record($to, $move->material_id, $useBy, $viewer->accountId, null);
                }
            }

            return ['status' => 'ok', 'values' => [
                'state' => $arrived === StockQuantity::stored($move->sent_quantity) ? 'received' : 'difference', 'arrived_quantity' => StockQuantity::decimal($arrived),
                'received_by_account_id' => $viewer->accountId, 'received_at' => now(), 'receive_command_id' => $input['commandId'],
                'manager_involved' => $move->manager_involved || $viewer->isSiteManager(self::siteStore($stores[$move->from_store_id], $to)),
            ]];
        });
    }

    /**
     * What happened to the difference: lost on the road, or one of the two stores counted wrong.
     *
     * @return array<string,mixed>
     */
    public function settle(User $user, string $moveId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_moves', $moveId, function (object $move, StockViewer $viewer, array $stores) use ($input): array {
            [$from, $to] = [$stores[$move->from_store_id], $stores[$move->to_store_id]];
            $site = self::siteStore($from, $to);
            $refused = StockSteps::refused($input, ['recordVersion', 'outcome', 'reason'], $move, ['difference']);
            if (! ($move->manager_involved ? $viewer->isDirector($site) : $viewer->isSiteManager($site))) {
                return ['status' => 'denied'];
            }
            if (self::handled($move, $viewer)) {
                return ['status' => 'ownRecord'];
            }
            $reason = $refused === 'invalid' ? null : StockInput::text($input['reason'], 300);
            if ($refused !== null || ! is_string($reason) || ! in_array($input['outcome'], ['lost', 'sender', 'receiver'], true)) {
                return ['status' => $refused ?? 'invalid'];
            }
            $sent = StockQuantity::stored($move->sent_quantity);
            $difference = $sent - StockQuantity::stored($move->arrived_quantity);
            $state = 'settled';
            if ($input['outcome'] === 'lost') {
                // More cannot arrive because something was lost.
                if ($difference < 0) {
                    return ['status' => 'invalid'];
                }
                $limit = DB::table('stock_settings')->where('company_id', $move->company_id)->value('loss_limit_pct');
                $state = StockApproval::overLimit($difference, $sent, $limit) && ! $viewer->isDirector($site) ? 'director' : 'settled';
            } else {
                $this->ledger->move($input['outcome'] === 'sender' ? $from : $to, $move->material_id, 'move-fix', $difference, $move->id, $viewer->accountId, $reason, belowZero: true);
            }

            return ['status' => 'ok', 'values' => ['state' => $state, 'outcome' => $input['outcome'], 'settle_reason' => $reason,
                'settled_by_account_id' => $viewer->accountId, 'settled_at' => now(), 'sent_back_reason' => null]];
        });
    }

    /**
     * The Contractor Director on a loss above the limit: accepts it, or sends it back to be settled again.
     *
     * @return array<string,mixed>
     */
    public function decide(User $user, string $moveId, mixed $input, bool $accept): array
    {
        return $this->steps->change($user, 'stock_moves', $moveId, function (object $move, StockViewer $viewer, array $stores) use ($input, $accept): array {
            if (! $viewer->isDirector(self::siteStore($stores[$move->from_store_id], $stores[$move->to_store_id]))) {
                return ['status' => 'denied'];
            }
            if (self::handled($move, $viewer)) {
                return ['status' => 'ownRecord'];
            }
            $refused = StockSteps::refused($input, $accept ? ['recordVersion'] : ['recordVersion', 'reason'], $move, ['director']);
            if ($refused !== null) {
                return ['status' => $refused === 'wrongState' && $accept && $move->director_approved_by_account_id === $viewer->accountId ? 'same' : $refused];
            }
            if ($accept) {
                return ['status' => 'ok', 'values' => ['state' => 'settled', 'director_approved_by_account_id' => $viewer->accountId, 'director_approved_at' => now()]];
            }
            $reason = StockInput::text($input['reason'], 300);

            return is_string($reason)
                ? ['status' => 'ok', 'values' => ['state' => 'difference', 'outcome' => null, 'settle_reason' => null, 'settled_by_account_id' => null,
                    'settled_at' => null, 'sent_back_reason' => $reason]]
                : ['status' => 'invalid'];
        });
    }

    /**
     * Written down wrongly, or the truck came back: the quantity returns to the sending store.
     *
     * @return array<string,mixed>
     */
    public function takeBack(User $user, string $moveId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_moves', $moveId, function (object $move, StockViewer $viewer, array $stores) use ($input): array {
            $from = $stores[$move->from_store_id];
            if (! $viewer->keeps($from) && ! $viewer->isSiteManager($from)) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $move, ['on-road']);
            $reason = $refused === 'invalid' ? null : StockInput::text($input['reason'], 300);
            if ($refused !== null || ! is_string($reason)) {
                return ['status' => $refused ?? 'invalid'];
            }
            $this->ledger->move($from, $move->material_id, 'take-back', StockQuantity::stored($move->sent_quantity), $move->id, $viewer->accountId, $reason);

            return ['status' => 'ok', 'values' => ['state' => 'taken-back', 'taken_back_reason' => $reason]];
        });
    }

    /** The site whose Site Manager answers for the move: the receiving one, or the sending one on the way to the main store. */
    public static function siteStore(object $from, object $to): object
    {
        return $to->kind === 'main' ? $from : $to;
    }

    /** Whether this person sent it or counted it, so may not settle it. */
    public static function handled(object $move, StockViewer $viewer): bool
    {
        return in_array($viewer->accountId, [$move->sent_by_account_id, $move->received_by_account_id], true);
    }
}
