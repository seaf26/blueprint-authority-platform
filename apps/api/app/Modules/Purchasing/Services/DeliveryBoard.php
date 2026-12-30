<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Stock\StockQuantity;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Deliveries as the site sees them (spec 383): what was ordered, what arrived and what is still open. The same answer for
 * everyone who may open it, and never a price, a total, a tax or a payment term, whoever asks.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class DeliveryBoard
{
    public function __construct(private PurchasingAccess $access, private DeliveryProgress $progress, private PriceRequestBoard $clock) {}

    /** The contract's own site store that is in use, when there is one. */
    public static function store(string $contractId, string $companyId): ?stdClass
    {
        return DB::table('stock_stores')->where('contract_id', $contractId)->where('company_id', $companyId)->where('kind', 'site')->where('is_active', true)->first();
    }

    /** Chose the offer, or made, changed or sent the order: this person never receives it. */
    public static function ordered(string $orderId, string $accountId): bool
    {
        return in_array($accountId, self::buyers([$orderId])[$orderId] ?? [], true);
    }

    /**
     * @param  Member  $member
     * @return array<string,mixed>
     */
    public function present(array $member): array
    {
        $contract = $member['contract'];
        $store = self::store($contract->id, $member['companyId']);
        $keeps = $store !== null && in_array(PurchasingAccess::STOREKEEPER, $member['jobs'], true);
        $receives = array_intersect([PurchasingAccess::STOREKEEPER, PurchasingAccess::ENGINEER], $member['jobs']) !== [];
        $orders = DB::table('purchasing_orders as order')->join('purchasing_order_versions as version', static fn ($join) => $join->on('version.order_id', '=', 'order.id')->on('version.version', '=', 'order.sent_version'))
            ->join('purchasing_price_requests as request', 'request.id', '=', 'order.price_request_id')->join('purchasing_material_requests as material', 'material.id', '=', 'request.material_request_id')
            ->where('order.contract_id', $contract->id)->where('order.company_id', $member['companyId'])
            // A cancelled order has nothing to receive.
            ->whereIn('order.status', ['sent', 'closed'])->orderByDesc('order.order_number')->limit(300)
            ->get(['order.id', 'order.order_number', 'order.status', 'order.supplier_name', 'order.latest_version', 'order.sent_version', 'version.id as version_id', 'version.deliver_by', 'version.deliver_to', 'version.note', 'material.item_code', 'material.place', 'material.request_number']);

        return [
            'today' => $this->clock->today($contract), 'timeZone' => $this->clock->zone($contract->projectId),
            'store' => $store === null ? null : ['id' => (string) $store->id, 'name' => (string) $store->name, 'youKeepIt' => $keeps],
            'storeMaterials' => $keeps ? DB::table('stock_materials')->where('company_id', $member['companyId'])->where('is_active', true)->orderBy('name_en')->orderBy('name_ar')
                ->get(['id', 'name_en', 'name_ar', 'unit'])->map(static fn (stdClass $row): array => ['id' => (string) $row->id, 'nameEn' => $row->name_en, 'nameAr' => $row->name_ar, 'unit' => (string) $row->unit])->all() : [],
            'storeDeliveries' => $keeps ? $this->unattached($store) : [],
            'orders' => $this->orders($member, $orders, $receives),
        ];
    }

    /** Deliveries typed on the Stock page that belong to no order yet. @return list<array<string,mixed>> */
    private function unattached(stdClass $store): array
    {
        return DB::table('stock_receipts as receipt')->join('stock_materials as material', 'material.id', '=', 'receipt.material_id')
            ->where('receipt.store_id', $store->id)->whereIn('receipt.state', ['on-hold', 'in-store'])
            ->whereNotExists(static fn ($query) => $query->from('purchasing_delivery_lines')->whereColumn('purchasing_delivery_lines.stock_receipt_id', 'receipt.id'))
            ->orderByDesc('receipt.received_at')->limit(50)
            ->get(['receipt.id', 'receipt.receipt_number', 'receipt.note_number', 'receipt.supplier', 'receipt.counted_quantity', 'receipt.refused_quantity', 'receipt.received_at', 'material.name_en', 'material.name_ar', 'material.unit'])
            ->map(fn (stdClass $row): array => [
                'id' => (string) $row->id, 'number' => (int) $row->receipt_number, 'noteNumber' => $row->note_number, 'supplier' => $row->supplier, 'nameEn' => $row->name_en, 'nameAr' => $row->name_ar, 'unit' => (string) $row->unit,
                'quantity' => StockQuantity::decimal(StockQuantity::stored($row->counted_quantity) - StockQuantity::stored($row->refused_quantity)), 'receivedAt' => $this->iso($row->received_at),
            ])->all();
    }

    /**
     * @param  Member  $member
     * @param  Collection<int,stdClass>  $orders
     * @return list<array<string,mixed>>
     */
    private function orders(array $member, Collection $orders, bool $receives): array
    {
        $ids = $orders->pluck('id')->all();
        $lines = DB::table('purchasing_order_lines')->whereIn('version_id', $orders->pluck('version_id')->all())->orderBy('position')
            ->get(['version_id', 'line_id', 'material', 'detail', 'unit', 'quantity'])->groupBy('version_id');
        $arrivals = $this->progress->lines($ids);
        $deliveries = DB::table('purchasing_deliveries')->whereIn('order_id', $ids)->orderByDesc('delivery_number')->get()->groupBy('order_id');
        $names = $this->access->names([...$deliveries->flatten()->pluck('received_by_customer_account_id')->all(),
            ...array_filter(array_column(array_merge([], ...array_values($arrivals)), 'taken_back_by_customer_account_id'))]);
        $descriptions = DB::table('contract_work_items')->where('contract_id', $member['contract']->id)->where('contract_business_version', $member['contract']->businessVersion)->pluck('description', 'item_code')->all();
        $buyers = self::buyers($ids);
        $before = $this->pickedBefore($member['companyId']);
        $asks = array_intersect([PurchasingAccess::ENGINEER, PurchasingAccess::MANAGER], $member['jobs']) !== [];

        return $orders->map(function (stdClass $order) use ($member, $lines, $arrivals, $deliveries, $names, $descriptions, $buyers, $before, $receives, $asks): array {
            $own = $arrivals[$order->id] ?? [];
            $sums = DeliveryProgress::sums($own);
            $mine = in_array($member['accountId'], $buyers[$order->id] ?? [], true);
            $shown = ($lines[$order->version_id] ?? new Collection)->filter(static fn (stdClass $line): bool => StockQuantity::stored($line->quantity) > 0 || isset($sums[(string) $line->line_id]))
                ->map(static function (stdClass $line) use ($sums, $before): array {
                    $sum = $sums[(string) $line->line_id] ?? ['arrived' => 0, 'accepted' => 0];

                    return [
                        'id' => (string) $line->line_id, 'material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit, 'ordered' => (string) $line->quantity,
                        'arrived' => StockQuantity::decimal($sum['arrived']), 'accepted' => StockQuantity::decimal($sum['accepted']),
                        'open' => StockQuantity::decimal(max(0, StockQuantity::stored($line->quantity) - $sum['arrived'])),
                        'storeMaterialId' => $before[self::materialKey($line)] ?? null,
                    ];
                })->values()->all();
            $open = array_filter($shown, static fn (array $line): bool => $line['open'] !== '0.000') !== [];

            return [
                'id' => (string) $order->id, 'number' => (int) $order->order_number, 'status' => (string) $order->status, 'supplierName' => (string) $order->supplier_name,
                'deliverBy' => substr((string) $order->deliver_by, 0, 10), 'deliverTo' => (string) $order->deliver_to, 'note' => $order->note,
                'itemCode' => (string) $order->item_code, 'itemDescription' => $descriptions[$order->item_code] ?? null, 'place' => (string) $order->place, 'materialRequestNumber' => (int) $order->request_number,
                'changeComing' => (int) $order->latest_version > (int) $order->sent_version, 'complete' => ! $open,
                'youOrdered' => $mine, 'canReceive' => $receives && ! $mine && $order->status === 'sent' && $open,
                'lines' => $shown,
                'deliveries' => ($deliveries[$order->id] ?? new Collection)->map(fn (stdClass $delivery): array => [
                    'id' => (string) $delivery->id, 'number' => (int) $delivery->delivery_number, 'noteNumber' => $delivery->note_number, 'receivedBy' => $names[$delivery->received_by_customer_account_id] ?? '',
                    'receivedAt' => $this->iso($delivery->received_at), 'savedOnSiteAt' => $this->iso($delivery->saved_on_site_at), 'hasPhoto' => $delivery->photo_object_id !== null,
                    'canAddPhoto' => $delivery->photo_object_id === null && $delivery->received_by_customer_account_id === $member['accountId'],
                    'lines' => array_values(array_map(fn (stdClass $line): array => [
                        'id' => (string) $line->id, 'lineId' => (string) $line->order_line_id, 'noteQuantity' => (string) $line->note_quantity, 'countedQuantity' => (string) $line->counted_quantity,
                        'refusedQuantity' => (string) $line->refused_quantity, 'refusedReason' => $line->refused_reason, 'state' => $line->state,
                        'storeId' => $line->store_id, 'toPutInStore' => $line->receipt_state === 'on-hold' && $line->state === 'accepted',
                        'formId' => $line->form_id !== null && ($line->form_state !== 'draft' || $line->form_created_by === $member['accountId']) ? (string) $line->form_id : null,
                        'takenBackReason' => $line->taken_back_reason ?? $line->receipt_taken_back_reason, 'takenBackBy' => $names[$line->taken_back_by_customer_account_id ?? ''] ?? null,
                        'canAskInspection' => $asks && $line->state === 'inspection-not-sent',
                        'canTakeBack' => $line->state !== 'taken-back' && Deliveries::undoes($member, $delivery, $line),
                    ], array_filter($own, static fn (stdClass $line): bool => $line->delivery_id === $delivery->id))),
                ])->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * @param  list<mixed>  $orderIds
     * @return array<string,list<string>> order id => accounts
     */
    private static function buyers(array $orderIds): array
    {
        $found = [];
        foreach (DB::table('purchasing_orders as order')->join('purchasing_order_versions as version', 'version.order_id', '=', 'order.id')
            ->join('purchasing_price_requests as request', 'request.id', '=', 'order.price_request_id')->whereIn('order.id', $orderIds)
            ->get(['order.id', 'order.created_by_customer_account_id as made', 'version.made_by_customer_account_id as changed', 'version.sent_by_customer_account_id as sent', 'request.chosen_by_customer_account_id as chose']) as $row) {
            $found[(string) $row->id] = array_values(array_unique(array_filter([...($found[(string) $row->id] ?? []), $row->made, $row->changed, $row->sent, $row->chose])));
        }

        return $found;
    }

    /** The store material picked last time for the same name, size and unit. @return array<string,string> */
    private function pickedBefore(string $companyId): array
    {
        $found = [];
        foreach (DB::table('purchasing_delivery_lines as line')->join('purchasing_deliveries as delivery', 'delivery.id', '=', 'line.delivery_id')
            ->join('stock_receipts as receipt', 'receipt.id', '=', 'line.stock_receipt_id')->join('stock_materials as stock', 'stock.id', '=', 'receipt.material_id')
            ->join('purchasing_price_request_lines as material', 'material.id', '=', 'line.order_line_id')
            ->where('receipt.company_id', $companyId)->where('stock.is_active', true)->orderBy('delivery.received_at')
            ->get(['material.material', 'material.detail', 'material.unit', 'receipt.material_id']) as $row) {
            $found[self::materialKey($row)] = (string) $row->material_id;
        }

        return $found;
    }

    private static function materialKey(stdClass $line): string
    {
        return implode('|', array_map(PurchasingText::key(...), [(string) $line->material, (string) $line->detail, (string) $line->unit]));
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
