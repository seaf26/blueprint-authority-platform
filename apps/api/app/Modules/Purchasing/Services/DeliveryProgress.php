<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Stock\StockDeliveries;
use App\Modules\Stock\StockQuantity;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * What arrived on purchase orders (spec 383), read each time from where the truth is: the store's own receipt when the
 * material entered a store, and the consultant's answer on the inspection form. Quantities are in thousandths.
 */
final readonly class DeliveryProgress
{
    /**
     * @param  list<mixed>  $orderIds
     * @return array<string,list<stdClass>> order id => delivery lines, each with state, good, arrived and accepted
     */
    public function lines(array $orderIds): array
    {
        $rows = $orderIds === [] ? [] : DB::table('purchasing_delivery_lines as line')->join('purchasing_deliveries as delivery', 'delivery.id', '=', 'line.delivery_id')
            ->leftJoin('stock_receipts as receipt', 'receipt.id', '=', 'line.stock_receipt_id')
            ->leftJoin('site_forms as form', 'form.id', '=', DB::raw('coalesce(receipt.inspection_form_id, line.inspection_form_id)'))
            ->whereIn('delivery.order_id', $orderIds)->orderBy('delivery.delivery_number')
            ->get(['line.*', 'delivery.order_id', 'receipt.state as receipt_state', 'receipt.store_id', 'receipt.material_id as stock_material_id', 'receipt.taken_back_reason as receipt_taken_back_reason',
                'form.id as form_id', 'form.state as form_state', 'form.reply as form_reply', 'form.replied_at as form_replied_at', 'form.created_by_customer_account_id as form_created_by']);
        $found = [];
        foreach ($rows as $row) {
            $row->good = StockQuantity::stored($row->counted_quantity) - StockQuantity::stored($row->refused_quantity);
            $row->state = self::state($row);
            $row->arrived = in_array($row->state, ['taken-back', 'refused'], true) ? 0 : $row->good;
            $row->accepted = $row->state === 'accepted' ? $row->good : 0;
            $found[(string) $row->order_id][] = $row;
        }

        return $found;
    }

    /**
     * @param  list<stdClass>  $lines  of one order
     * @return array<string,array{arrived:int,accepted:int}> order line id => sums
     */
    public static function sums(array $lines): array
    {
        $sums = [];
        foreach ($lines as $line) {
            $id = (string) $line->order_line_id;
            $sums[$id] = ['arrived' => ($sums[$id]['arrived'] ?? 0) + $line->arrived, 'accepted' => ($sums[$id]['accepted'] ?? 0) + $line->accepted];
        }

        return $sums;
    }

    /** @return array<string,int> order line id => what arrived and was not sent back */
    public function arrived(string $orderId): array
    {
        return array_map(static fn (array $sum): int => $sum['arrived'], self::sums($this->lines([$orderId])[$orderId] ?? []));
    }

    /** taken-back, refused, accepted, inspection-not-sent or inspection-waiting. */
    private static function state(stdClass $row): string
    {
        return match (true) {
            $row->taken_back_at !== null || $row->receipt_state === 'taken-back' => 'taken-back',
            $row->good === 0 || $row->receipt_state === 'refused' => 'refused',
            ! $row->needs_inspection || $row->receipt_state === 'in-store' => 'accepted',
            default => match (StockDeliveries::answer($row->form_id === null ? null : (object) ['state' => $row->form_state, 'reply' => $row->form_reply])) {
                'accepted' => 'accepted', 'refused' => 'refused', 'waiting' => 'inspection-waiting', default => 'inspection-not-sent',
            },
        };
    }
}
