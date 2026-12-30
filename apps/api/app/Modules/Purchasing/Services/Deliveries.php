<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\Site\Services\SiteForms;
use App\Modules\Stock\StockDeliveries;
use App\Modules\Stock\StockInput;
use App\Modules\Stock\StockQuantity;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use stdClass;
use Throwable;

/**
 * Part 7 of Purchasing (spec 383): what the gate counted on a purchase order. Material for the store goes through the
 * store's own receiving step, so it is typed once and counted once; Stock's rules and records are its own.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class Deliveries
{
    private const FORM = 'material-delivery-inspection';

    private const LINE_KEYS = ['countedQuantity', 'lineId', 'needsInspection', 'noteQuantity', 'refusedQuantity', 'refusedReason', 'sameUnit', 'storeMaterialId'];

    public function __construct(
        private PurchasingAccess $access,
        private DeliveryBoard $board,
        private DeliveryProgress $progress,
        private PurchasingHistory $history,
        private StockDeliveries $stock,
        private SiteForms $forms,
        private PrivateEvidenceObjectStore $objects,
        private PriceRequestBoard $clock,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        $member = $this->access->deliveries($user, $contractId);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => $this->board->present($member)];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function receive(User $user, string $contractId, string $deliveryId, array $input): array
    {
        return $this->change($user, $contractId, function (array $member) use ($user, $deliveryId, $input): array {
            $order = $this->order($member, $input['orderId']);
            $known = DB::table('purchasing_deliveries')->where('id', $deliveryId)->first();
            if ($order === null) {
                return ['status' => 'inaccessible'];
            }
            if ($known !== null) {
                // The phone sent the same delivery again.
                return ['status' => $known->order_id === $order->id && $known->received_by_customer_account_id === $member['accountId'] ? 'ready' : 'conflict'];
            }
            $refusal = $this->mayReceive($member, $order);
            if ($refusal !== null) {
                return ['status' => $refusal];
            }
            $noteNumber = PurchasingText::clean($input['noteNumber'], 60);
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            $lines = $this->read($input['lines']);
            if ($noteNumber === false || $savedAt === false || $lines === null) {
                return ['status' => 'invalid'];
            }
            if ($noteNumber !== null && $this->noteKnown((string) $order->id, $noteNumber)) {
                return ['status' => 'same-note'];
            }
            $ordered = $this->ordered($order);
            $arrived = $this->progress->arrived((string) $order->id);
            $store = DeliveryBoard::store($member['contract']->id, $member['companyId']);
            $keeps = $store !== null && in_array(PurchasingAccess::STOREKEEPER, $member['jobs'], true);
            foreach ($lines as $id => $line) {
                if (! isset($ordered[$id])) {
                    return ['status' => 'invalid'];
                }
                if ($line['good'] > StockQuantity::stored($ordered[$id]->quantity) - ($arrived[$id] ?? 0)) {
                    return ['status' => 'more-than-ordered'];
                }
                if ($line['storeMaterialId'] !== null) {
                    if (! $keeps) {
                        return ['status' => 'denied'];
                    }
                    $unit = DB::table('stock_materials')->where('id', $line['storeMaterialId'])->where('company_id', $member['companyId'])->where('is_active', true)->value('unit');
                    if ($unit === null) {
                        return ['status' => 'invalid'];
                    }
                    if (! $line['sameUnit'] && PurchasingText::key((string) $unit) !== PurchasingText::key((string) $ordered[$id]->unit)) {
                        return ['status' => 'store-units-differ'];
                    }
                }
            }
            $this->insert($member, $order, $deliveryId, ['note_number' => $noteNumber, 'saved_on_site_at' => $savedAt]);
            foreach ($lines as $id => $line) {
                $receiptId = null;
                // Nothing good on the truck never reaches the store.
                if ($line['storeMaterialId'] !== null && $line['good'] > 0) {
                    $receiptId = (string) Str::uuid();
                    $saved = $this->stock->receive($user, (string) $store->id, [
                        'id' => $receiptId, 'materialId' => $line['storeMaterialId'], 'noteNumber' => $noteNumber, 'supplier' => (string) $order->supplier_name,
                        'noteQuantity' => $line['note'] / 1000, 'countedQuantity' => $line['counted'] / 1000, 'refusedQuantity' => $line['refused'] / 1000, 'refusedReason' => $line['reason'],
                        'needsInspection' => $line['needsInspection'], 'direct' => null, 'savedOnSiteAt' => $input['savedOnSiteAt'],
                    ]);
                    if ($saved['status'] !== 'saved') {
                        return ['status' => 'store-refused'];
                    }
                }
                DB::table('purchasing_delivery_lines')->insert([
                    'id' => (string) Str::uuid(), 'delivery_id' => $deliveryId, 'order_line_id' => $id, 'note_quantity' => StockQuantity::decimal($line['note']), 'counted_quantity' => StockQuantity::decimal($line['counted']),
                    'refused_quantity' => StockQuantity::decimal($line['refused']), 'refused_reason' => $line['reason'], 'needs_inspection' => $line['needsInspection'] && $line['good'] > 0, 'stock_receipt_id' => $receiptId,
                ]);
            }

            return ['status' => 'created'];
        });
    }

    /** A delivery that was already typed on the Stock page joins its order. @return array{status:string,result?:array<string,mixed>} */
    public function attach(User $user, string $contractId, string $deliveryId, string $orderId, string $lineId, string $receiptId, bool $sameUnit): array
    {
        return $this->change($user, $contractId, function (array $member) use ($deliveryId, $orderId, $lineId, $receiptId, $sameUnit): array {
            $order = $this->order($member, $orderId);
            $store = DeliveryBoard::store($member['contract']->id, $member['companyId']);
            if ($order === null) {
                return ['status' => 'inaccessible'];
            }
            $refusal = $this->mayReceive($member, $order);
            if ($refusal !== null || $store === null || ! in_array(PurchasingAccess::STOREKEEPER, $member['jobs'], true)) {
                return ['status' => $refusal ?? 'denied'];
            }
            $line = $this->ordered($order)[$lineId] ?? null;
            $receipt = DB::table('stock_receipts')->where('id', $receiptId)->where('store_id', $store->id)->lockForUpdate()->first();
            if ($line === null || $receipt === null) {
                return ['status' => 'invalid'];
            }
            if (DeliveryBoard::ordered((string) $order->id, (string) $receipt->received_by_account_id)) {
                return ['status' => 'own-order'];
            }
            if (! in_array($receipt->state, ['on-hold', 'in-store'], true) || DB::table('purchasing_delivery_lines')->where('stock_receipt_id', $receiptId)->exists()
                || DB::table('purchasing_deliveries')->where('id', $deliveryId)->exists()) {
                return ['status' => 'conflict'];
            }
            $good = StockQuantity::stored($receipt->counted_quantity) - StockQuantity::stored($receipt->refused_quantity);
            if ($good > StockQuantity::stored($line->quantity) - ($this->progress->arrived((string) $order->id)[$lineId] ?? 0)) {
                return ['status' => 'more-than-ordered'];
            }
            $unit = (string) DB::table('stock_materials')->where('id', $receipt->material_id)->value('unit');
            if (! $sameUnit && PurchasingText::key($unit) !== PurchasingText::key((string) $line->unit)) {
                return ['status' => 'store-units-differ'];
            }
            $this->insert($member, $order, $deliveryId, [
                'note_number' => $receipt->note_number, 'saved_on_site_at' => $receipt->saved_on_site_at, 'received_at' => $receipt->received_at, 'received_by_customer_account_id' => $receipt->received_by_account_id,
                'photo_object_id' => $receipt->photo_object_id, 'photo_checksum' => $receipt->photo_checksum, 'photo_media_type' => $receipt->photo_media_type,
            ]);
            DB::table('purchasing_delivery_lines')->insert([
                'id' => (string) Str::uuid(), 'delivery_id' => $deliveryId, 'order_line_id' => $lineId, 'note_quantity' => $receipt->note_quantity, 'counted_quantity' => $receipt->counted_quantity,
                'refused_quantity' => $receipt->refused_quantity, 'refused_reason' => $receipt->refused_reason, 'needs_inspection' => $receipt->needs_inspection, 'stock_receipt_id' => $receiptId,
            ]);

            return ['status' => 'created'];
        });
    }

    /** One photo of the delivery note, by the person who received it. @return array{status:string,result?:array<string,mixed>} */
    public function addPhoto(User $user, string $contractId, string $deliveryId, UploadedFile $file): array
    {
        $type = (string) $file->getMimeType();
        $path = $file->getRealPath();
        $checksum = $path === false ? false : hash_file('sha256', $path);
        if (! in_array($type, StockDeliveries::PHOTO_TYPES, true) || $checksum === false) {
            return ['status' => 'invalid'];
        }
        $stored = null;
        try {
            return $this->change($user, $contractId, function (array $member) use ($deliveryId, $file, $type, $checksum, &$stored): array {
                $delivery = $this->delivery($member, $deliveryId);
                if ($delivery === null) {
                    return ['status' => 'inaccessible'];
                }
                if ($delivery->received_by_customer_account_id !== $member['accountId']) {
                    return ['status' => 'denied'];
                }
                if ($delivery->photo_object_id !== null) {
                    return ['status' => $delivery->photo_checksum === $checksum ? 'ready' : 'conflict'];
                }
                $stored = $this->objects->store($file, (string) Str::uuid());
                DB::table('purchasing_deliveries')->where('id', $deliveryId)->update([
                    'photo_object_id' => $stored->objectVersionId, 'photo_checksum' => $stored->checksumSha256, 'photo_media_type' => $type, 'updated_at' => now(),
                ]);

                return ['status' => 'ready'];
            });
        } catch (Throwable $error) {
            if ($stored !== null) {
                $this->objects->discardUncommitted($stored->objectVersionId);
            }
            throw $error;
        }
    }

    /** @return array{mediaType:string,stream:resource}|null */
    public function openPhoto(User $user, string $contractId, string $deliveryId): ?array
    {
        $member = $this->access->deliveries($user, $contractId);
        $delivery = $member === null ? null : $this->delivery($member, $deliveryId);
        $stream = $delivery?->photo_object_id === null ? null : $this->objects->open($delivery->photo_object_id, $delivery->photo_checksum);

        return is_resource($stream) ? ['mediaType' => (string) $delivery->photo_media_type, 'stream' => $stream] : null;
    }

    /** Makes the draft of the existing inspection form. @return array{status:string,result?:array<string,mixed>} */
    public function askInspection(User $user, string $contractId, string $deliveryId, string $deliveryLineId): array
    {
        return $this->change($user, $contractId, function (array $member) use ($user, $deliveryId, $deliveryLineId): array {
            [$delivery, $line] = $this->line($member, $deliveryId, $deliveryLineId);
            if ($line === null) {
                return ['status' => 'inaccessible'];
            }
            if (array_intersect([PurchasingAccess::ENGINEER, PurchasingAccess::MANAGER], $member['jobs']) === []) {
                return ['status' => 'denied'];
            }
            if ($line->form_id !== null && ($line->form_state !== 'draft' || $line->form_created_by === $member['accountId'])) {
                return ['status' => 'ready', 'extra' => ['formId' => (string) $line->form_id]];
            }
            if ($line->state !== 'inspection-not-sent') {
                return ['status' => 'conflict'];
            }
            if ($line->stock_receipt_id !== null) {
                $version = (int) DB::table('stock_receipts')->where('id', $line->stock_receipt_id)->value('record_version');
                $asked = $this->stock->requestInspection($user, (string) $line->stock_receipt_id, ['recordVersion' => $version]);

                return $asked['status'] === 'saved' ? ['status' => 'ready', 'extra' => ['formId' => (string) $asked['result']['formId']]] : ['status' => 'denied'];
            }
            $created = $this->forms->create($user, $member['contract']->id, self::FORM);
            if ($created['status'] !== 'created') {
                return ['status' => 'denied'];
            }
            $formId = (string) $created['result']['id'];
            $order = DB::table('purchasing_orders')->where('id', $delivery->order_id)->first();
            $material = $this->ordered($order)[$line->order_line_id];
            $address = DB::table('purchasing_order_versions')->where('order_id', $order->id)->where('version', $delivery->order_version)->value('deliver_to');
            // The consultant reads this form: no supplier and no order number on it.
            $saved = $this->forms->save($user, $member['contract']->id, $formId, [
                'description' => implode(' · ', array_filter([$material->material, $material->detail])).': '.rtrim(rtrim(StockQuantity::decimal($line->good), '0'), '.').' '.$material->unit
                    .($delivery->note_number === null ? '' : ' (delivery note / إذن التوريد '.$delivery->note_number.')'),
                'receivedDate' => CarbonImmutable::parse((string) $delivery->received_at, 'UTC')->setTimezone($this->clock->zone($member['contract']->projectId))->toDateString(), 'storage' => mb_substr((string) $address, 0, 120),
            ], (int) $created['result']['recordVersion']);
            if ($saved['status'] !== 'saved') {
                throw new RuntimeException('The delivery inspection form refused the delivery details.');
            }
            DB::table('purchasing_delivery_lines')->where('id', $line->id)->update(['inspection_form_id' => $formId]);

            return ['status' => 'ready', 'extra' => ['formId' => $formId]];
        });
    }

    /** A delivery written down wrongly. @return array{status:string,result?:array<string,mixed>} */
    public function takeBack(User $user, string $contractId, string $deliveryId, string $deliveryLineId, mixed $reason): array
    {
        return $this->change($user, $contractId, function (array $member) use ($user, $deliveryId, $deliveryLineId, $reason): array {
            [$delivery, $line] = $this->line($member, $deliveryId, $deliveryLineId);
            if ($line === null) {
                return ['status' => 'inaccessible'];
            }
            if (! self::undoes($member, $delivery, $line)) {
                return ['status' => 'denied'];
            }
            $reason = PurchasingText::clean($reason, 300, true);
            if ($reason === false) {
                return ['status' => 'invalid'];
            }
            if ($line->state === 'taken-back') {
                return ['status' => 'conflict'];
            }
            if ($line->stock_receipt_id !== null && in_array($line->receipt_state, ['on-hold', 'in-store'], true)) {
                $version = (int) DB::table('stock_receipts')->where('id', $line->stock_receipt_id)->value('record_version');
                if ($this->stock->takeBack($user, (string) $line->stock_receipt_id, ['recordVersion' => $version, 'reason' => $reason])['status'] !== 'saved') {
                    // Part of it was already given out, for example. The Stock page says which step comes first.
                    return ['status' => 'store-refused'];
                }
            }
            DB::table('purchasing_delivery_lines')->where('id', $line->id)->update(['taken_back_reason' => $reason, 'taken_back_by_customer_account_id' => $member['accountId'], 'taken_back_at' => now()]);
            $this->history->record($member['companyId'], 'order', (string) $delivery->order_id, 'delivery-undone', ['delivery' => (int) $delivery->delivery_number, 'note' => $reason], $member['accountId']);

            return ['status' => 'ready'];
        });
    }

    /**
     * A store delivery is undone by the store's keeper, as on the Stock page; any other by who received it or the Site Manager.
     *
     * @param  Member  $member
     */
    public static function undoes(array $member, stdClass $delivery, stdClass $line): bool
    {
        return $line->stock_receipt_id !== null ? in_array(PurchasingAccess::STOREKEEPER, $member['jobs'], true)
            : $delivery->received_by_customer_account_id === $member['accountId'] || in_array(PurchasingAccess::MANAGER, $member['jobs'], true);
    }

    /**
     * Everything or nothing, under the contract lock: a refusal also undoes what the store already wrote.
     *
     * @param  callable(Member):array<string,mixed>  $work
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function change(User $user, string $contractId, callable $work): array
    {
        DB::beginTransaction();
        try {
            $member = $this->access->deliveries($user, $contractId, true);
            $outcome = $member === null ? ['status' => 'inaccessible'] : $work($member);
            $done = in_array($outcome['status'], ['ready', 'created'], true);
            $answer = $done ? ['status' => $outcome['status'], 'result' => $this->board->present($member) + ($outcome['extra'] ?? [])] : ['status' => (string) $outcome['status']];
            $done ? DB::commit() : DB::rollBack();
        } catch (Throwable $error) {
            DB::rollBack();
            throw $error;
        }

        return $answer;
    }

    /** @param  Member  $member */
    private function order(array $member, mixed $orderId): ?stdClass
    {
        return ! Str::isUuid($orderId) ? null : DB::table('purchasing_orders')->where('id', strtolower($orderId))->where('contract_id', $member['contract']->id)
            ->where('company_id', $member['companyId'])->whereNotNull('sent_version')->lockForUpdate()->first();
    }

    /** @param  Member  $member */
    private function delivery(array $member, string $deliveryId): ?stdClass
    {
        return DB::table('purchasing_deliveries as delivery')->join('purchasing_orders as order', 'order.id', '=', 'delivery.order_id')->where('delivery.id', $deliveryId)
            ->where('order.contract_id', $member['contract']->id)->where('order.company_id', $member['companyId'])->first(['delivery.*']);
    }

    /**
     * @param  Member  $member
     * @return array{0:?stdClass,1:?stdClass}
     */
    private function line(array $member, string $deliveryId, string $deliveryLineId): array
    {
        $delivery = $this->delivery($member, $deliveryId);
        foreach ($delivery === null ? [] : ($this->progress->lines([$delivery->order_id])[$delivery->order_id] ?? []) as $line) {
            if ($line->id === $deliveryLineId && $line->delivery_id === $delivery->id) {
                return [$delivery, $line];
            }
        }

        return [$delivery, null];
    }

    /** @param  Member  $member */
    private function mayReceive(array $member, stdClass $order): ?string
    {
        return match (true) {
            array_intersect([PurchasingAccess::STOREKEEPER, PurchasingAccess::ENGINEER], $member['jobs']) === [] => 'denied',
            $order->status !== 'sent' => 'order-stopped',
            DeliveryBoard::ordered((string) $order->id, $member['accountId']) => 'own-order',
            default => null,
        };
    }

    /** The materials of the version the supplier has. @return array<string,stdClass> */
    private function ordered(stdClass $order): array
    {
        return DB::table('purchasing_order_lines as line')->join('purchasing_order_versions as version', 'version.id', '=', 'line.version_id')
            ->where('version.order_id', $order->id)->where('version.version', $order->sent_version)->get(['line.line_id', 'line.material', 'line.detail', 'line.unit', 'line.quantity'])->keyBy('line_id')->all();
    }

    private function noteKnown(string $orderId, string $noteNumber): bool
    {
        foreach (DB::table('purchasing_deliveries as delivery')->join('purchasing_delivery_lines as line', 'line.delivery_id', '=', 'delivery.id')->leftJoin('stock_receipts as receipt', 'receipt.id', '=', 'line.stock_receipt_id')
            ->where('delivery.order_id', $orderId)->whereNotNull('delivery.note_number')->whereNull('line.taken_back_at')
            ->where(static fn ($query) => $query->whereNull('receipt.state')->orWhere('receipt.state', '!=', 'taken-back'))->distinct()->pluck('delivery.note_number') as $known) {
            if (PurchasingText::key((string) $known) === PurchasingText::key($noteNumber)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  Member  $member
     * @param  array<string,mixed>  $row
     */
    private function insert(array $member, stdClass $order, string $deliveryId, array $row): void
    {
        $now = now();
        $number = (int) DB::table('purchasing_deliveries')->where('order_id', $order->id)->max('delivery_number') + 1;
        DB::table('purchasing_deliveries')->insert($row + [
            'id' => $deliveryId, 'order_id' => $order->id, 'delivery_number' => $number, 'order_version' => $order->sent_version, 'received_by_customer_account_id' => $member['accountId'],
            'received_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $this->history->record($member['companyId'], 'order', (string) $order->id, 'delivered', ['delivery' => $number], $member['accountId']);
    }

    /**
     * @return array<string,array{note:int,counted:int,refused:int,good:int,reason:?string,needsInspection:bool,storeMaterialId:?string,sameUnit:bool}>|null
     */
    private function read(mixed $input): ?array
    {
        if (! is_array($input) || ! array_is_list($input) || $input === [] || count($input) > MaterialRequestInput::MAX_LINES) {
            return null;
        }
        $lines = [];
        foreach ($input as $row) {
            $keys = is_array($row) ? array_keys($row) : [];
            sort($keys);
            if ($keys !== self::LINE_KEYS || ! Str::isUuid($row['lineId']) || isset($lines[$row['lineId']]) || ! is_bool($row['needsInspection']) || ! is_bool($row['sameUnit'])
                || ($row['storeMaterialId'] !== null && ! Str::isUuid($row['storeMaterialId']))) {
                return null;
            }
            foreach (['noteQuantity', 'countedQuantity', 'refusedQuantity'] as $key) {
                if (! is_string($row[$key]) || preg_match('/^\d{1,9}(\.\d{1,3})?$/', $row[$key]) !== 1) {
                    return null;
                }
            }
            [$note, $counted, $refused] = [StockQuantity::stored($row['noteQuantity']), StockQuantity::stored($row['countedQuantity']), StockQuantity::stored($row['refusedQuantity'])];
            $reason = PurchasingText::clean($row['refusedReason'], 300);
            if ($note === 0 || $refused > $counted || $reason === false || ($refused > 0) !== ($reason !== null)) {
                return null;
            }
            $lines[$row['lineId']] = [
                'note' => $note, 'counted' => $counted, 'refused' => $refused, 'good' => $counted - $refused, 'reason' => $reason,
                'needsInspection' => $row['needsInspection'], 'storeMaterialId' => $row['storeMaterialId'], 'sameUnit' => $row['sameUnit'],
            ];
        }

        return $lines;
    }
}
