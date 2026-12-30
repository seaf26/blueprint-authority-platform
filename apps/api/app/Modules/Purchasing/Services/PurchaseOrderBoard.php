<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Stock\StockQuantity;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * The page of purchase orders as a Director or Buyer sees it (spec 382): chosen offers without an order yet, and every
 * order with the version the supplier has and the change that is not sent.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class PurchaseOrderBoard
{
    public function __construct(private PurchasingAccess $access, private PriceRequestBoard $clock, private DeliveryProgress $progress) {}

    public static function label(int $number): string
    {
        return sprintf('PO-%03d', $number);
    }

    /** Where a supplier's answer goes: the email this person signs in with. */
    public function answersTo(string $accountId): string
    {
        return (string) DB::table('customer_account_login_identities')->join('users', 'users.id', '=', 'customer_account_login_identities.user_id')
            ->where('customer_account_login_identities.customer_account_id', $accountId)->value('users.email');
    }

    /** At most one email a day, unless the last one failed or the order was only given on paper. */
    public function canEmailAgain(stdClass $sent, SiteContractSnapshot $contract): bool
    {
        return $sent->last_emailed_at === null || $sent->email_failed_at !== null
            || Carbon::parse((string) $sent->last_emailed_at)->setTimezone($this->clock->zone($contract->projectId))->toDateString() < $this->clock->today($contract);
    }

    /**
     * @param  Member  $member
     * @return array<string,mixed>
     */
    public function present(array $member): array
    {
        $contract = $member['contract'];
        $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
        $rates = ['materialsPercent' => OrderSums::percent($rules->vat_materials_percent ?? null), 'deliveryPercent' => OrderSums::percent($rules->vat_delivery_percent ?? null)];
        $requests = DB::table('purchasing_price_requests as request')->join('purchasing_material_requests as material', 'material.id', '=', 'request.material_request_id')
            ->where('request.contract_id', $contract->id)->where('request.company_id', $member['companyId'])
            ->get(['request.id', 'request.request_number', 'request.status', 'request.chosen_ask_id', 'request.chosen_total_minor', 'request.chosen_by_customer_account_id', 'request.chosen_at',
                'request.decision', 'request.decided_by_customer_account_id', 'request.decided_at', 'request.currency', 'material.request_number as material_number', 'material.item_code', 'material.needed_by'])->keyBy('id');
        $descriptions = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->businessVersion)
            ->pluck('description', 'item_code')->all();

        return [
            'today' => $this->clock->today($contract), 'timeZone' => $this->clock->zone($contract->projectId), 'answersTo' => $this->answersTo($member['accountId']),
            'vatRates' => $rates, 'canSetVatRates' => in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true),
            'toOrder' => $this->toOrder($contract, $requests, $descriptions),
            'orders' => $this->orders($member, $requests, $descriptions, $rates),
        ];
    }

    /**
     * @param  Collection<int|string,stdClass>  $requests
     * @param  array<string,mixed>  $descriptions
     * @return list<array<string,mixed>>
     */
    private function toOrder(SiteContractSnapshot $contract, Collection $requests, array $descriptions): array
    {
        $ordered = DB::table('purchasing_orders')->where('contract_id', $contract->id)->whereIn('status', PurchaseOrders::LIVE)->pluck('price_request_id')->all();
        $waiting = $requests->where('status', 'chosen')->whereNotIn('id', $ordered);
        $offers = DB::table('purchasing_price_asks')->whereIn('id', $waiting->pluck('chosen_ask_id')->all())->get()->keyBy('id');

        return $waiting->sortBy('needed_by')->map(fn (stdClass $row): array => [
            'priceRequestId' => (string) $row->id, 'priceRequestNumber' => (int) $row->request_number, 'itemCode' => (string) $row->item_code, 'itemDescription' => $descriptions[$row->item_code] ?? null,
            'supplierName' => (string) $offers[$row->chosen_ask_id]->supplier_name, 'totalMinor' => (int) $row->chosen_total_minor, 'currency' => (string) $row->currency,
            'arrivesBy' => $this->day($offers[$row->chosen_ask_id]->arrives_by), 'priceValidUntil' => $this->day($offers[$row->chosen_ask_id]->valid_until),
        ])->values()->all();
    }

    /**
     * @param  Member  $member
     * @param  Collection<int|string,stdClass>  $requests
     * @param  array<string,mixed>  $descriptions
     * @param  array{materialsPercent:?string,deliveryPercent:?string}  $rates
     * @return list<array<string,mixed>>
     */
    private function orders(array $member, Collection $requests, array $descriptions, array $rates): array
    {
        $contract = $member['contract'];
        $rows = DB::table('purchasing_orders')->where('contract_id', $contract->id)->where('company_id', $member['companyId'])->orderByDesc('order_number')->limit(300)->get();
        if ($rows->isEmpty()) {
            return [];
        }
        $versions = DB::table('purchasing_order_versions')->whereIn('order_id', $rows->pluck('id')->all())->orderBy('version')->get();
        $lines = DB::table('purchasing_order_lines')->whereIn('version_id', $versions->pluck('id')->all())->orderBy('position')->get()->groupBy('version_id');
        $events = DB::table('purchasing_events')->where('subject_type', 'order')->whereIn('subject_id', $rows->pluck('id')->all())->orderBy('sequence')->get()->groupBy('subject_id');
        $suppliers = DB::table('purchasing_suppliers')->whereIn('id', $rows->pluck('supplier_id')->all())->pluck('email', 'id');
        $holds = DB::table('purchasing_price_asks')->whereIn('id', $rows->pluck('offer_id')->all())->pluck('valid_until', 'id');
        $directors = $this->access->holders($contract, PurchasingAccess::DIRECTOR);
        $names = $this->access->names(array_values(array_filter([
            ...$requests->pluck('chosen_by_customer_account_id')->all(), ...$requests->pluck('decided_by_customer_account_id')->all(),
            ...$versions->pluck('made_by_customer_account_id')->all(), ...$versions->pluck('decided_by_customer_account_id')->all(), ...$versions->pluck('sent_by_customer_account_id')->all(),
            ...$events->flatten()->pluck('by_customer_account_id')->all(),
        ])));
        $byOrder = $versions->groupBy('order_id');
        $arrivals = $this->progress->lines($rows->pluck('id')->all());
        $director = in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true);

        return $rows->map(function (stdClass $row) use ($member, $contract, $requests, $descriptions, $rates, $byOrder, $lines, $events, $suppliers, $holds, $directors, $names, $director, $arrivals): array {
            $own = $byOrder[$row->id]->keyBy('version');
            $request = $requests[$row->price_request_id];
            $sent = $row->sent_version === null ? null : $own[$row->sent_version];
            $going = in_array($row->status, ['draft', 'sent'], true);
            $latest = $own[$row->latest_version];
            // A cancelled order that was never sent still shows what it would have been.
            $open = in_array($latest->state, PurchaseOrders::OPEN_VERSION, true) && ($going || $sent === null) ? $latest : null;
            $waiting = $going && $open?->state === 'waiting-director';
            $came = DeliveryProgress::sums($arrivals[$row->id] ?? []);
            $ordered = $sent === null ? [] : ($lines[$sent->id] ?? new Collection)->mapWithKeys(static fn (stdClass $line): array => [(string) $line->line_id => StockQuantity::stored($line->quantity)])->all();
            $arrived = array_sum(array_column($came, 'arrived')) > 0;
            $left = array_filter($ordered, static fn (int $quantity, string $id): bool => $quantity > ($came[$id]['arrived'] ?? 0), ARRAY_FILTER_USE_BOTH) !== [];
            $view = fn (stdClass $version): array => $this->version($version, $lines[$version->id] ?? new Collection, $names, $rates);

            return [
                'id' => (string) $row->id, 'number' => (int) $row->order_number, 'status' => (string) $row->status, 'currency' => (string) $row->currency,
                'supplierName' => (string) $row->supplier_name, 'supplierEmail' => $suppliers[$row->supplier_id] ?? null,
                'priceRequestNumber' => (int) $request->request_number, 'materialRequestNumber' => (int) $request->material_number,
                'itemCode' => (string) $request->item_code, 'itemDescription' => $descriptions[$request->item_code] ?? null, 'neededBy' => $this->day($request->needed_by),
                'priceValidUntil' => $this->day($holds[$row->offer_id] ?? null), 'approvedTotalMinor' => (int) $row->approved_total_minor,
                'choice' => [
                    'by' => $names[$request->chosen_by_customer_account_id] ?? '', 'at' => $this->iso($request->chosen_at),
                    'approvedBy' => $request->decision === 'approved' ? ($names[$request->decided_by_customer_account_id] ?? '') : null,
                    'approvedAt' => $request->decision === 'approved' ? $this->iso($request->decided_at) : null,
                ],
                'sent' => $sent === null ? null : $view($sent),
                'open' => $open === null ? null : $view($open),
                'approvers' => $waiting ? array_values(array_diff_key($directors, [$open->made_by_customer_account_id => true])) : [],
                'canChange' => $going,
                'canDecide' => $waiting && $director && $open->made_by_customer_account_id !== $member['accountId'],
                'canSend' => $going && $open?->state === 'ready',
                'canDrop' => $going && $open !== null && $sent !== null,
                'canEmailAgain' => $row->status === 'sent' && ($suppliers[$row->supplier_id] ?? null) !== null && $this->canEmailAgain($sent, $contract),
                'canCancel' => $going && ! $arrived,
                'canClose' => $row->status === 'sent' && $arrived && $left,
                // Spec 383: what came of it so far, quantities only.
                'deliveries' => count(array_unique(array_column(array_filter($arrivals[$row->id] ?? [], static fn (stdClass $line): bool => $line->state !== 'taken-back'), 'delivery_id'))),
                'complete' => $sent !== null && ! $left,
                'arrived' => array_map(static fn (string $id): array => [
                    'lineId' => $id, 'arrived' => StockQuantity::decimal($came[$id]['arrived'] ?? 0), 'accepted' => StockQuantity::decimal($came[$id]['accepted'] ?? 0),
                    'open' => StockQuantity::decimal(max(0, $ordered[$id] - ($came[$id]['arrived'] ?? 0))),
                ], array_keys($ordered)),
                'recordVersion' => (int) $row->record_version,
                'history' => ($events[$row->id] ?? new Collection)->map(function (stdClass $event) use ($names): array {
                    $details = json_decode((string) $event->details, true);

                    return [
                        'action' => (string) $event->action, 'by' => $names[$event->by_customer_account_id] ?? '', 'at' => $this->iso($event->occurred_at),
                        'note' => is_string($details['note'] ?? null) ? $details['note'] : null, 'version' => is_int($details['version'] ?? null) ? $details['version'] : null,
                        'totalMinor' => is_int($details['totalMinor'] ?? null) ? $details['totalMinor'] : null, 'email' => is_string($details['email'] ?? null) ? $details['email'] : null,
                    ];
                })->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int,stdClass>  $lines
     * @param  array<string,string>  $names
     * @param  array{materialsPercent:?string,deliveryPercent:?string}  $rates  the company's rates now; a sent version keeps its own
     * @return array<string,mixed>
     */
    private function version(stdClass $row, Collection $lines, array $names, array $rates): array
    {
        $materials = (int) $row->total_minor - (int) $row->delivery_minor;
        $locked = $row->sent_at !== null;

        return [
            'version' => (int) $row->version, 'state' => (string) $row->state, 'reason' => $row->reason, 'deliverTo' => (string) $row->deliver_to, 'deliverBy' => $this->day($row->deliver_by),
            'paymentDays' => $row->payment_days === null ? null : (int) $row->payment_days, 'note' => $row->note,
            'lines' => $lines->map(static fn (stdClass $line): array => [
                'id' => (string) $line->line_id, 'material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit, 'quantity' => (string) $line->quantity,
                'unitPriceMinor' => (int) $line->unit_price_minor, 'amountMinor' => (int) OfferTotals::amount((string) $line->quantity, (int) $line->unit_price_minor),
            ])->values()->all(),
            'materialsMinor' => $materials, 'deliveryMinor' => (int) $row->delivery_minor, 'totalMinor' => (int) $row->total_minor,
            'vat' => OrderSums::vat($materials, (int) $row->delivery_minor,
                $locked ? OrderSums::percent($row->vat_materials_percent) : $rates['materialsPercent'], $locked ? OrderSums::percent($row->vat_delivery_percent) : $rates['deliveryPercent']),
            'madeBy' => $names[$row->made_by_customer_account_id] ?? '', 'madeAt' => $this->iso($row->made_at),
            'decision' => $row->decision === null ? null : [
                'result' => (string) $row->decision, 'by' => $names[$row->decided_by_customer_account_id] ?? '', 'at' => $this->iso($row->decided_at), 'note' => $row->decision_note,
            ],
            'sentHow' => $row->sent_how, 'sentBy' => $names[$row->sent_by_customer_account_id ?? ''] ?? null, 'sentAt' => $this->iso($row->sent_at),
            'answersTo' => $row->reply_to, 'email' => $row->email, 'lastEmailedAt' => $this->iso($row->last_emailed_at), 'emailFailed' => $row->email_failed_at !== null,
        ];
    }

    private function day(mixed $value): ?string
    {
        return $value === null ? null : substr((string) $value, 0, 10);
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
