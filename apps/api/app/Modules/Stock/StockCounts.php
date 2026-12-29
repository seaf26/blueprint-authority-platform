<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Part 5 of spec 372: counting a store. The Storekeeper counts without the app's balance, the app then shows the
 * difference, the Storekeeper says why, and somebody else approves. Only then does the balance change.
 */
final readonly class StockCounts
{
    /** States in which no other count of the store can start. */
    public const OPEN = ['counting', 'explain', 'waiting'];

    private const MAX_LINES = 500;

    public function __construct(private StockSteps $steps, private StockLedger $ledger) {}

    /** @return array<string,mixed> */
    public function start(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['id']) || ! StockInput::uuid($input['id']) || ! $store->is_active) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_counts')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->store_id === $store->id && $known->counted_by_account_id === $viewer->accountId);
            }
            if (DB::table('stock_counts')->where('store_id', $store->id)->whereIn('state', self::OPEN)->exists()) {
                return ['status' => 'countOpen'];
            }
            $now = now();
            DB::table('stock_counts')->insert([
                'id' => $input['id'], 'company_id' => $store->company_id, 'store_id' => $store->id,
                'count_number' => (int) DB::table('stock_counts')->where('store_id', $store->id)->max('count_number') + 1, 'state' => 'counting',
                'counted_by_account_id' => $viewer->accountId, 'started_at' => $now,
                'started_after_movement_id' => (int) DB::table('stock_movements')->where('store_id', $store->id)->max('id'),
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return StockSteps::saved($input['id'], 1);
        });
    }

    /** @return array<string,mixed> */
    public function submit(User $user, string $countId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_counts', $countId, function (object $count, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$count->store_id];
            if ($count->counted_by_account_id !== $viewer->accountId || ! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['commandId', 'recordVersion', 'lines', 'savedOnSiteAt'], $count, ['counting']);
            if ($refused === 'invalid' || ! StockInput::uuid($input['commandId'])) {
                return ['status' => 'invalid'];
            }
            if ($count->submit_command_id === $input['commandId']) {
                return ['status' => 'same'];
            }
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            $counted = $this->lines($store, $input['lines']);
            if ($refused !== null || $savedAt === false || $counted === null) {
                return ['status' => $refused ?? 'invalid'];
            }
            $limit = DB::table('stock_settings')->where('company_id', $store->company_id)->value('loss_limit_pct');
            $moved = DB::table('stock_movements')->where('store_id', $store->id)->where('id', '>', $count->started_after_movement_id)->distinct()->pluck('material_id')->all();
            $lines = [];
            $over = $different = false;
            foreach ($counted as $materialId => $quantity) {
                $waste = $this->ledger->wasteWaiting($store->id, $materialId);
                $expected = $this->ledger->balance($store, $materialId) - $waste;
                $different = $different || $quantity !== $expected;
                $over = $over || StockApproval::overLimit($quantity - $expected, $expected, $limit);
                $lines[] = ['id' => (string) Str::uuid(), 'count_id' => $count->id, 'material_id' => $materialId, 'app_quantity' => StockQuantity::decimal($expected),
                    'counted_quantity' => StockQuantity::decimal($quantity), 'waste_waiting' => StockQuantity::decimal($waste), 'moved_while_counting' => in_array($materialId, $moved, true)];
            }
            DB::table('stock_count_lines')->insert($lines);
            $leftOut = DB::table('stock_balances')->where('store_id', $store->id)->whereNotIn('material_id', array_keys($counted))
                ->where(fn ($query) => $query->where('quantity', '!=', 0)->orWhere('needs_count', true))->pluck('material_id')->all();
            if (! $different) {
                $this->settle($store, $count->id, $viewer);
            }

            return ['status' => 'ok', 'values' => [
                'state' => $different ? 'explain' : 'approved', 'counted_at' => now(), 'saved_on_site_at' => $savedAt, 'submit_command_id' => $input['commandId'],
                'left_out_material_ids' => json_encode($leftOut), 'closed_at' => $different ? null : now(),
            ] + ($different ? StockApproval::needs($store, $viewer, $over) : [])];
        });
    }

    /**
     * Why the count is different, in the counter's words. Then it goes for approval.
     *
     * @return array<string,mixed>
     */
    public function explain(User $user, string $countId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_counts', $countId, function (object $count, StockViewer $viewer) use ($input): array {
            if ($count->counted_by_account_id !== $viewer->accountId) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $count, ['explain']);
            $reason = $refused === 'invalid' ? null : StockInput::text($input['reason'], 300);

            return $refused !== null || ! is_string($reason) ? ['status' => $refused ?? 'invalid']
                : ['status' => 'ok', 'values' => ['state' => 'waiting', 'reason' => $reason]];
        });
    }

    /** @return array<string,mixed> */
    public function approve(User $user, string $countId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_counts', $countId, function (object $count, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$count->store_id];
            if (StockApproval::gave($count, $store, $viewer, $count->counted_by_account_id)) {
                return ['status' => 'same'];
            }
            $refused = StockSteps::refused($input, ['recordVersion'], $count, ['waiting']);
            if ($refused !== null) {
                return ['status' => $refused];
            }
            $approval = StockApproval::approve($count, $store, $viewer, $count->counted_by_account_id);
            if ($approval['values'] === []) {
                return ['status' => StockApproval::refusal($viewer, $count->counted_by_account_id)];
            }
            if ($approval['done']) {
                $this->settle($store, $count->id, $viewer);
            }

            return ['status' => 'ok', 'values' => $approval['values'] + ($approval['done']
                ? ['state' => 'approved', 'closed_by_account_id' => $viewer->accountId, 'closed_at' => now()] : [])];
        });
    }

    /**
     * The approver does not accept the count. It stays in the history and the Storekeeper counts again.
     *
     * @return array<string,mixed>
     */
    public function askAgain(User $user, string $countId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_counts', $countId, function (object $count, StockViewer $viewer, array $stores) use ($input): array {
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $count, ['explain', 'waiting']);
            if ($refused !== null) {
                return ['status' => $refused];
            }
            if (StockApproval::turn($count, $stores[$count->store_id], $viewer, $count->counted_by_account_id) === null) {
                return ['status' => StockApproval::refusal($viewer, $count->counted_by_account_id)];
            }
            $reason = StockInput::text($input['reason'], 300);

            return ! is_string($reason) ? ['status' => 'invalid']
                : ['status' => 'ok', 'values' => ['state' => 'recount', 'closed_reason' => $reason, 'closed_by_account_id' => $viewer->accountId, 'closed_at' => now()]];
        });
    }

    /**
     * Stops a count that was never sent, so the balances show again and another can start.
     *
     * @return array<string,mixed>
     */
    public function cancel(User $user, string $countId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_counts', $countId, function (object $count, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$count->store_id];
            if (! $viewer->keeps($store) && ! $viewer->isSiteManager($store) && ! $viewer->isDirector($store)) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion'], $count, ['counting']);

            return $refused !== null ? ['status' => $refused]
                : ['status' => 'ok', 'values' => ['state' => 'cancelled', 'closed_by_account_id' => $viewer->accountId, 'closed_at' => now()]];
        });
    }

    /** Adds each line's difference as one movement: what came in or went out since the count stays counted. */
    private function settle(object $store, string $countId, StockViewer $viewer): void
    {
        foreach (DB::table('stock_count_lines')->where('count_id', $countId)->orderBy('material_id')->get() as $line) {
            $this->ledger->move($store, $line->material_id, 'count', StockQuantity::stored($line->counted_quantity) - StockQuantity::stored($line->app_quantity),
                $line->id, $viewer->accountId, belowZero: true);
        }
    }

    /**
     * The counted quantities by material, or null when a line is not allowed.
     *
     * @return array<string,int>|null
     */
    private function lines(object $store, mixed $input): ?array
    {
        if (! is_array($input) || ! array_is_list($input) || $input === [] || count($input) > self::MAX_LINES) {
            return null;
        }
        $lines = [];
        foreach ($input as $line) {
            $quantity = StockInput::has($line, ['materialId', 'quantity']) ? StockQuantity::parse($line['quantity']) : null;
            if ($quantity === null || ! StockInput::uuid($line['materialId']) || isset($lines[$line['materialId']])) {
                return null;
            }
            $lines[$line['materialId']] = $quantity;
        }

        return DB::table('stock_materials')->where('company_id', $store->company_id)->where('is_active', true)->whereIn('id', array_keys($lines))->count() === count($lines) ? $lines : null;
    }
}
