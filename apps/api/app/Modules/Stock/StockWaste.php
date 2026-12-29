<?php

namespace App\Modules\Stock;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Part 5 of spec 372: waste, with a reason and a photo. Broken in the store comes off the balance once approved. Broken
 * at the work left the store earlier, so it only explains the use of its BOQ item and moves nothing.
 */
final readonly class StockWaste
{
    public const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    /** Small losses of one material are added together over this many days before the limit is looked at. */
    private const WINDOW_DAYS = 30;

    public function __construct(private StockAccess $access, private StockSteps $steps, private StockLedger $ledger, private PrivateEvidenceObjectStore $objects) {}

    /** @return array<string,mixed> */
    public function create(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input): array {
            if (! StockInput::has($input, ['id', 'place', 'materialId', 'workItemId', 'workArea', 'quantity', 'reason', 'savedOnSiteAt'])
                || ! StockInput::uuid($input['id']) || ! in_array($input['place'], ['store', 'work'], true)) {
                return ['status' => $viewer->keeps($store) || $viewer->asks($store) ? 'invalid' : 'denied'];
            }
            $work = $input['place'] === 'work';
            if (! $viewer->keeps($store) && ! ($work && $viewer->asks($store))) {
                return ['status' => 'denied'];
            }
            $known = DB::table('stock_waste')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->store_id === $store->id && $known->recorded_by_account_id === $viewer->accountId);
            }
            $quantity = StockQuantity::parse($input['quantity']);
            $reason = StockInput::text($input['reason'], 300);
            $area = StockInput::text($input['workArea'], 160);
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            $code = $work ? $this->ledger->itemCode($store, $input['workItemId']) : null;
            if (! $quantity || ! is_string($reason) || $area === false || $savedAt === false || ! $store->is_active || ($work ? $code === null : $input['workItemId'] !== null || $area !== null)
                || ! $this->ledger->hasMaterial($store->company_id, $input['materialId'])) {
                return ['status' => 'invalid'];
            }
            [$lost, $base, $refused] = $work ? $this->atWork($store, $code, $input['materialId'], $quantity) : $this->inStore($store, $input['materialId'], $quantity, $savedAt !== null);
            if ($refused !== null) {
                return $refused;
            }
            $limit = DB::table('stock_settings')->where('company_id', $store->company_id)->value('loss_limit_pct');
            $now = now();
            DB::table('stock_waste')->insert([
                'id' => $input['id'], 'company_id' => $store->company_id, 'store_id' => $store->id, 'material_id' => $input['materialId'],
                'waste_number' => (int) DB::table('stock_waste')->where('store_id', $store->id)->max('waste_number') + 1, 'place' => $input['place'],
                'contract_id' => $work ? $store->contract_id : null, 'work_item_id' => $input['workItemId'], 'item_code' => $code, 'work_area' => $area, 'state' => 'waiting',
                'quantity' => StockQuantity::decimal($quantity), 'reason' => $reason, 'recorded_by_account_id' => $viewer->accountId, 'recorded_at' => $now,
                'saved_on_site_at' => $savedAt, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ] + StockApproval::needs($store, $viewer, StockApproval::overLimit($lost, $base, $limit)));

            return StockSteps::saved($input['id'], 1);
        });
    }

    /** @return array<string,mixed> */
    public function addPhoto(User $user, string $wasteId, UploadedFile $file): array
    {
        $type = (string) $file->getMimeType();
        $path = $file->getRealPath();
        $checksum = $path === false ? false : hash_file('sha256', $path);
        if (! in_array($type, self::PHOTO_TYPES, true) || $checksum === false) {
            return ['status' => 'invalid'];
        }
        $stored = null;
        try {
            return $this->steps->change($user, 'stock_waste', $wasteId, function (object $waste, StockViewer $viewer) use ($file, $type, $checksum, &$stored): array {
                if ($waste->recorded_by_account_id !== $viewer->accountId) {
                    return ['status' => 'denied'];
                }
                if ($waste->photo_object_id !== null || $waste->state !== 'waiting') {
                    return ['status' => $waste->photo_checksum === $checksum ? 'same' : 'wrongState'];
                }
                $stored = $this->objects->store($file, (string) Str::uuid());

                return ['status' => 'ok', 'values' => ['photo_object_id' => $stored->objectVersionId, 'photo_checksum' => $stored->checksumSha256, 'photo_media_type' => $type]];
            });
        } catch (Throwable $error) {
            if ($stored !== null) {
                $this->objects->discardUncommitted($stored->objectVersionId);
            }
            throw $error;
        }
    }

    /** @return array{status:string,mediaType?:string,stream?:resource} */
    public function openPhoto(User $user, string $wasteId): array
    {
        $viewer = $this->access->viewer($user);
        $waste = $viewer === null ? null : DB::table('stock_waste')->where('id', $wasteId)->where('company_id', $viewer->companyId)->first();
        $store = $waste === null ? null : DB::table('stock_stores')->where('id', $waste->store_id)->first();
        if ($viewer === null || $store === null || ! $viewer->sees($store) || $waste->photo_object_id === null) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open($waste->photo_object_id, $waste->photo_checksum);

        return is_resource($stream) ? ['status' => 'ready', 'mediaType' => $waste->photo_media_type, 'stream' => $stream] : ['status' => 'unavailable'];
    }

    /** @return array<string,mixed> */
    public function approve(User $user, string $wasteId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_waste', $wasteId, function (object $waste, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$waste->store_id];
            if (StockApproval::gave($waste, $store, $viewer, $waste->recorded_by_account_id)) {
                return ['status' => 'same'];
            }
            $refused = StockSteps::refused($input, ['recordVersion'], $waste, ['waiting']);
            if ($refused !== null) {
                return ['status' => $refused];
            }
            $approval = StockApproval::approve($waste, $store, $viewer, $waste->recorded_by_account_id);
            if ($approval['values'] === []) {
                return ['status' => StockApproval::refusal($viewer, $waste->recorded_by_account_id)];
            }
            if ($waste->photo_object_id === null) {
                return ['status' => 'photoNeeded'];
            }
            if ($approval['done'] && $waste->place === 'store') {
                $this->ledger->move($store, $waste->material_id, 'waste', -StockQuantity::stored($waste->quantity), $waste->id, $viewer->accountId, $waste->reason, belowZero: true);
            }

            return ['status' => 'ok', 'values' => $approval['values'] + ($approval['done']
                ? ['state' => 'approved', 'closed_by_account_id' => $viewer->accountId, 'closed_at' => now()] : [])];
        });
    }

    /** @return array<string,mixed> */
    public function refuse(User $user, string $wasteId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_waste', $wasteId, function (object $waste, StockViewer $viewer, array $stores) use ($input): array {
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $waste, ['waiting']);
            if ($refused !== null) {
                return ['status' => $refused];
            }
            if (StockApproval::turn($waste, $stores[$waste->store_id], $viewer, $waste->recorded_by_account_id) === null) {
                return ['status' => StockApproval::refusal($viewer, $waste->recorded_by_account_id)];
            }

            return $this->close($viewer, $input['reason'], 'refused');
        });
    }

    /**
     * Written down wrongly. Before approval the person who recorded it undoes it; after, whoever had to approve it last.
     *
     * @return array<string,mixed>
     */
    public function takeBack(User $user, string $wasteId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_waste', $wasteId, function (object $waste, StockViewer $viewer, array $stores) use ($input): array {
            $store = $stores[$waste->store_id];
            $refused = StockSteps::refused($input, ['recordVersion', 'reason'], $waste, ['waiting', 'approved']);
            if ($refused !== null || ! self::undoes($waste, $store, $viewer)) {
                return ['status' => $refused ?? 'denied'];
            }
            $outcome = $this->close($viewer, $input['reason'], 'taken-back');
            if ($outcome['status'] === 'ok' && $waste->state === 'approved' && $waste->place === 'store') {
                $this->ledger->move($store, $waste->material_id, 'take-back', StockQuantity::stored($waste->quantity), $waste->id, $viewer->accountId, $outcome['values']['closed_reason']);
            }

            return $outcome;
        });
    }

    public static function undoes(object $waste, object $store, StockViewer $viewer): bool
    {
        return match ($waste->state) {
            'waiting' => $waste->recorded_by_account_id === $viewer->accountId && $waste->manager_approved_by_account_id === null,
            'approved' => $waste->needs_director ? $viewer->isDirector($store) : $viewer->isSiteManager($store),
            default => false,
        };
    }

    /** @return array<string,mixed> */
    private function close(StockViewer $viewer, mixed $text, string $state): array
    {
        $reason = StockInput::text($text, 300);

        return ! is_string($reason) ? ['status' => 'invalid']
            : ['status' => 'ok', 'values' => ['state' => $state, 'closed_reason' => $reason, 'closed_by_account_id' => $viewer->accountId, 'closed_at' => now()]];
    }

    /**
     * What the limit is measured on for something broken in the store: the losses of the window against what was there.
     *
     * @return array{0:int,1:int,2:?array<string,mixed>}
     */
    private function inStore(object $store, string $materialId, int $quantity, bool $savedOffline): array
    {
        $balance = $this->ledger->balance($store, $materialId);
        $waiting = $this->ledger->wasteWaiting($store->id, $materialId);
        if ($quantity > $balance - $waiting && ! $savedOffline) {
            return [0, 0, $this->ledger->notEnough($store, $materialId)];
        }
        $approved = StockQuantity::stored(DB::table('stock_waste')->where('store_id', $store->id)->where('material_id', $materialId)->where('place', 'store')
            ->where('state', 'approved')->where('recorded_at', '>=', now()->subDays(self::WINDOW_DAYS))->sum('quantity'));

        return [$approved + $waiting + $quantity, $balance + $approved, null];
    }

    /** @return array{0:int,1:int,2:?array<string,mixed>} */
    private function atWork(object $store, string $code, string $materialId, int $quantity): array
    {
        $given = $this->ledger->given((string) $store->contract_id, $code, $materialId);
        $broken = $this->ledger->broken((string) $store->contract_id, $code, $materialId);

        return $quantity > $given - $broken
            ? [0, 0, ['status' => 'moreThanGiven', 'details' => ['atWork' => ($given - $broken) / 1000]]] : [$broken + $quantity, $given, null];
    }
}
