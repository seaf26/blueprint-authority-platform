<?php

namespace App\Modules\Stock;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * What the Storekeeper sets for the warnings of spec 380: the lowest level of a material in their store, and the
 * use-by date written on it. StockWarningReader works out the warnings themselves.
 */
final readonly class StockWarnings
{
    public function __construct(private StockSteps $steps, private StockLedger $ledger, private StockControlReader $control) {}

    /**
     * The lowest level of one material in one store. Null removes it, and with it the warning.
     *
     * @return array<string,mixed>
     */
    public function setLevel(User $user, string $storeId, mixed $input, int $expectedVersion): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input, $expectedVersion): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            $level = StockInput::has($input, ['materialId', 'quantity']) && $input['quantity'] !== null ? StockQuantity::parse($input['quantity']) : null;
            if (! StockInput::has($input, ['materialId', 'quantity']) || ($input['quantity'] !== null && ! $level) || ! $store->is_active
                || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            $key = ['store_id' => $store->id, 'material_id' => $input['materialId']];
            $known = DB::table('stock_levels')->where($key)->first();
            if ((int) ($known->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            if ($level === null) {
                DB::table('stock_levels')->where($key)->delete();

                return ['status' => 'saved', 'result' => ['materialId' => $input['materialId'], 'quantity' => null, 'recordVersion' => 0]];
            }
            $now = now();
            $low = $this->ledger->balance($store, $input['materialId']) < $level;
            DB::table('stock_levels')->updateOrInsert($key, ['company_id' => $store->company_id, 'quantity' => StockQuantity::decimal($level),
                'low_since' => $low ? ($known->low_since ?? $now) : null, 'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $viewer->accountId, 'updated_at' => $now] + ($known === null ? ['created_at' => $now] : []));

            return ['status' => 'saved', 'result' => ['materialId' => $input['materialId'], 'quantity' => $level / 1000, 'recordVersion' => $expectedVersion + 1]];
        });
    }

    /**
     * A use-by date on material that is already in the store.
     *
     * @return array<string,mixed>
     */
    public function addDate(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['id', 'materialId', 'useBy']) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_use_by_dates')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->store_id === $store->id && $known->recorded_by_account_id === $viewer->accountId);
            }
            $useBy = self::date($input['useBy']);
            if (! is_string($useBy) || ! $store->is_active || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            // The answer below would tell a person who counts the store blind whether anything should be there.
            if ($this->control->hides($store, $viewer)) {
                return ['status' => 'countOpen'];
            }
            if ($this->ledger->balance($store, $input['materialId']) <= 0) {
                return ['status' => 'noneInStore'];
            }
            self::record($store, $input['materialId'], $useBy, $viewer->accountId, null, $input['id']);

            return StockSteps::saved($input['id'], 1);
        });
    }

    /**
     * None of that delivery is left, or the date was written down wrongly.
     *
     * @return array<string,mixed>
     */
    public function closeDate(User $user, string $dateId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_use_by_dates', $dateId, function (object $date, StockViewer $viewer, array $stores) use ($input): array {
            if (! $viewer->keeps($stores[$date->store_id])) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            if ($date->closed_at !== null) {
                return ['status' => 'same'];
            }

            return (int) $date->record_version !== $input['recordVersion'] ? ['status' => 'conflict']
                : ['status' => 'ok', 'values' => ['closed_at' => now(), 'closed_by_account_id' => $viewer->accountId]];
        });
    }

    /** Written with a delivery or an arrival, or by hand. The caller holds the store lock and checked the values. */
    public static function record(object $store, string $materialId, string $useBy, string $actorId, ?string $receiptId, ?string $id = null): void
    {
        $now = now();
        DB::table('stock_use_by_dates')->insert(['id' => $id ?? (string) Str::uuid(), 'company_id' => $store->company_id, 'store_id' => $store->id,
            'material_id' => $materialId, 'receipt_id' => $receiptId, 'use_by' => $useBy, 'recorded_by_account_id' => $actorId, 'recorded_at' => $now,
            'record_version' => 1, 'created_at' => $now, 'updated_at' => $now]);
    }

    /** A real day like 2027-01-14, null when none was written, false when it cannot be a use-by date. */
    public static function date(mixed $value): string|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $part) !== 1 || ! checkdate((int) $part[2], (int) $part[3], (int) $part[1])) {
            return false;
        }
        $today = CarbonImmutable::now('UTC');

        return $value >= $today->subYears(2)->toDateString() && $value <= $today->addYears(10)->toDateString() ? $value : false;
    }
}
