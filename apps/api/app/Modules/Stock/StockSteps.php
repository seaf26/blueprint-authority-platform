<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Runs one stock command (spec 372): works out the person, locks the store or stores, then the record, and keeps
 * nothing when the command is refused. Stores are always locked in one order, so two moves never wait on each other.
 */
final readonly class StockSteps
{
    public function __construct(private StockAccess $access, private StockLedger $ledger) {}

    /**
     * A new record in a store this person sees. $decide answers "saved" with its result, or a refusal.
     *
     * @param  callable(object,StockViewer,?object):array<string,mixed>  $decide  store, person, the other store of a move
     * @return array<string,mixed>
     */
    public function create(User $user, string $storeId, callable $decide, mixed $otherStoreId = null): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $other = StockInput::uuid($otherStoreId) ? $otherStoreId : null;

        return $this->keep(function () use ($viewer, $storeId, $other, $decide): array {
            $stores = $this->ledger->lockStores(array_filter([$storeId, $other]), $viewer->companyId);
            $store = $stores[$storeId] ?? null;

            return $store === null || ! $viewer->sees($store) ? ['status' => 'inaccessible'] : $decide($store, $viewer, $stores[$other] ?? null);
        });
    }

    /**
     * One step on a record. $decide answers "ok" with the new values, "same" for a repeated request, or a refusal.
     *
     * @param  callable(object,StockViewer,array<string,object>):array<string,mixed>  $decide  record, person, its stores by id
     * @return array<string,mixed>
     */
    public function change(User $user, string $table, string $id, callable $decide): array
    {
        $viewer = $this->access->viewer($user);
        $known = $viewer === null ? null : DB::table($table)->where('id', $id)->where('company_id', $viewer->companyId)->first();
        if ($viewer === null || $known === null) {
            return ['status' => 'inaccessible'];
        }
        $storeIds = in_array($table, ['stock_moves', 'stock_move_requests'], true) ? [$known->from_store_id, $known->to_store_id] : [$known->store_id];

        return $this->keep(function () use ($viewer, $table, $id, $storeIds, $decide): array {
            $stores = $this->ledger->lockStores($storeIds, $viewer->companyId);
            if (array_filter($stores, $viewer->sees(...)) === []) {
                return ['status' => 'inaccessible'];
            }
            $record = DB::table($table)->where('id', $id)->lockForUpdate()->first();
            $outcome = $decide($record, $viewer, $stores);
            $version = (int) $record->record_version;
            if ($outcome['status'] === 'ok') {
                DB::table($table)->where('id', $id)->update($outcome['values'] + ['record_version' => ++$version, 'updated_at' => now()]);
            } elseif ($outcome['status'] !== 'same') {
                return $outcome;
            }

            return self::saved($id, $version);
        });
    }

    /** @return array<string,mixed> */
    public static function saved(string $id, int $version): array
    {
        return ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => $version]];
    }

    /**
     * The same new record sent twice by the same person changes nothing; anybody else's id is refused.
     *
     * @return array<string,mixed>|null
     */
    public static function replay(?object $known, bool $same): ?array
    {
        return $known === null ? null : ($same ? self::saved($known->id, (int) $known->record_version) : ['status' => 'conflict']);
    }

    /** The checks every step shares: the known keys, the state it needs and the version the person saw. */
    public static function refused(mixed $input, array $keys, object $record, array $states): ?string
    {
        return match (true) {
            ! StockInput::has($input, $keys) => 'invalid',
            ! in_array($record->state, $states, true) => 'wrongState',
            (int) $record->record_version !== $input['recordVersion'] => 'conflict',
            default => null,
        };
    }

    /**
     * @param  callable():array<string,mixed>  $work
     * @return array<string,mixed>
     */
    private function keep(callable $work): array
    {
        DB::beginTransaction();
        try {
            $result = $work();
            $result['status'] === 'saved' ? DB::commit() : DB::rollBack();
        } catch (Throwable $error) {
            DB::rollBack();
            throw $error;
        }

        return $result;
    }
}
