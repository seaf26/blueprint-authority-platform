<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\CompanyRates\PlannedMaterialCosts;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * The page of price requests as a Director or Buyer sees it (spec 364, parts 4 and 5): what can still be asked for,
 * every supplier's answer beside the others, and what the company's own library planned to pay.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class PriceRequestBoard
{
    public function __construct(private PurchasingAccess $access, private MaterialNeeds $needs, private PlannedMaterialCosts $costs) {}

    public static function label(int $number): string
    {
        return sprintf('RFQ-%03d', $number);
    }

    public function today(SiteContractSnapshot $contract): string
    {
        return now($this->zone($contract->projectId))->toDateString();
    }

    /** A supplier is written to at most once a day. */
    public function canRemind(stdClass $ask, SiteContractSnapshot $contract): bool
    {
        return $ask->state === 'asked' && $ask->email !== null && ($ask->last_emailed_at === null
            || Carbon::parse((string) $ask->last_emailed_at)->setTimezone($this->zone($contract->projectId))->toDateString() < $this->today($contract));
    }

    /**
     * @param  Member  $member
     * @return array<string,mixed>
     */
    public function present(array $member): array
    {
        $contract = $member['contract'];
        $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
        $descriptions = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->businessVersion)
            ->pluck('description', 'item_code')->all();
        $materialRequests = DB::table('purchasing_material_requests')->where('contract_id', $contract->id)->where('company_id', $member['companyId'])
            ->get(['id', 'request_number', 'status', 'item_code', 'needed_by', 'place'])->keyBy('id');
        $rows = DB::table('purchasing_price_requests')->where('contract_id', $contract->id)->where('company_id', $member['companyId'])
            ->orderByDesc('request_number')->limit(300)->get();

        return [
            'today' => $this->today($contract),
            'timeZone' => $this->zone($contract->projectId),
            'answersTo' => (string) DB::table('customer_account_login_identities')->join('users', 'users.id', '=', 'customer_account_login_identities.user_id')
                ->where('customer_account_login_identities.customer_account_id', $member['accountId'])->value('users.email'),
            'rules' => [
                'buyerLimitMinor' => ($rules->buyer_limit_minor ?? null) === null ? null : (int) $rules->buyer_limit_minor,
                'currency' => (string) ($rules->currency ?? 'EGP'),
                'suppliersToAsk' => (int) ($rules->suppliers_to_ask ?? SupplierBook::DEFAULT_SUPPLIERS_TO_ASK),
            ],
            'suppliers' => DB::table('purchasing_suppliers')->where('company_id', $member['companyId'])->where('is_active', true)->orderBy('name')
                ->get(['id', 'name', 'sells', 'email'])->map(static fn (stdClass $row): array => [
                    'id' => (string) $row->id, 'name' => (string) $row->name, 'sells' => $row->sells, 'email' => $row->email,
                ])->all(),
            'toAsk' => $this->toAsk($contract, $materialRequests, $descriptions),
            'priceRequests' => $this->priceRequests($member, $rows, $materialRequests, $descriptions),
        ];
    }

    /**
     * Approved material requests with materials nobody is being asked about.
     *
     * @param  Collection<int|string,stdClass>  $materialRequests
     * @param  array<string,mixed>  $descriptions
     * @return list<array<string,mixed>>
     */
    private function toAsk(SiteContractSnapshot $contract, Collection $materialRequests, array $descriptions): array
    {
        $approved = $materialRequests->where('status', 'approved');
        $taken = DB::table('purchasing_price_request_lines as line')->join('purchasing_price_requests as request', 'request.id', '=', 'line.price_request_id')
            ->where('request.contract_id', $contract->id)->whereIn('request.status', PriceRequestStore::LIVE)->pluck('line.material_request_line_id')->all();
        $lines = $approved->isEmpty() ? new Collection : DB::table('purchasing_material_request_lines')->whereIn('request_id', $approved->pluck('id')->all())
            ->whereNotIn('id', $taken)->orderBy('position')->get()->groupBy('request_id');

        return $approved->filter(static fn (stdClass $row): bool => isset($lines[$row->id]))->sortBy('needed_by')->map(static fn (stdClass $row): array => [
            'id' => (string) $row->id, 'number' => (int) $row->request_number, 'itemCode' => (string) $row->item_code, 'itemDescription' => $descriptions[$row->item_code] ?? null,
            'neededBy' => substr((string) $row->needed_by, 0, 10), 'place' => (string) $row->place,
            'lines' => $lines[$row->id]->map(static fn (stdClass $line): array => [
                'id' => (string) $line->id, 'material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit, 'quantity' => (string) $line->quantity,
            ])->values()->all(),
        ])->values()->all();
    }

    /**
     * @param  Member  $member
     * @param  Collection<int,stdClass>  $rows
     * @param  Collection<int|string,stdClass>  $materialRequests
     * @param  array<string,mixed>  $descriptions
     * @return list<array<string,mixed>>
     */
    private function priceRequests(array $member, Collection $rows, Collection $materialRequests, array $descriptions): array
    {
        if ($rows->isEmpty()) {
            return [];
        }
        $contract = $member['contract'];
        $ids = $rows->pluck('id')->all();
        $lines = DB::table('purchasing_price_request_lines')->whereIn('price_request_id', $ids)->orderBy('position')->get()->groupBy('price_request_id');
        $asks = DB::table('purchasing_price_asks')->whereIn('price_request_id', $ids)->orderBy('asked_at')->orderBy('supplier_name')->get()->groupBy('price_request_id');
        $prices = [];
        foreach (DB::table('purchasing_offer_prices')->whereIn('ask_id', $asks->flatten()->pluck('id')->all())->get() as $price) {
            $prices[(string) $price->ask_id][(string) $price->line_id] = (int) $price->unit_price_minor;
        }
        $events = DB::table('purchasing_events')->where('subject_type', 'price-request')->whereIn('subject_id', $ids)->orderBy('sequence')->get()->groupBy('subject_id');
        $directors = $this->access->holders($contract, PurchasingAccess::DIRECTOR);
        $names = $this->access->names(array_values(array_filter([
            ...$rows->pluck('asked_by_customer_account_id')->all(), ...$rows->pluck('chosen_by_customer_account_id')->all(), ...$rows->pluck('decided_by_customer_account_id')->all(),
            ...$asks->flatten()->pluck('answered_by_customer_account_id')->all(), ...$events->flatten()->pluck('by_customer_account_id')->all(),
        ])));
        $planned = $this->plannedPrices($member);
        $orders = DB::table('purchasing_orders')->whereIn('price_request_id', $ids)->whereIn('status', PurchaseOrders::LIVE)->pluck('order_number', 'price_request_id');

        return $rows->map(function (stdClass $row) use ($member, $contract, $lines, $asks, $prices, $events, $directors, $names, $planned, $materialRequests, $descriptions, $rows, $orders): array {
            $code = (string) ($materialRequests[$row->material_request_id]->item_code ?? '');
            $own = $lines[$row->id] ?? new Collection;
            $quantities = $own->mapWithKeys(static fn (stdClass $line): array => [(string) $line->id => (string) $line->quantity])->all();
            $plan = $own->mapWithKeys(static fn (stdClass $line): array => [
                (string) $line->id => $planned[$code][MaterialNeeds::key((string) $line->material, (string) $line->unit)] ?? null,
            ])->all();
            $offers = ($asks[$row->id] ?? new Collection)->map(function (stdClass $ask) use ($quantities, $prices, $names, $contract): array {
                $own = $prices[$ask->id] ?? [];

                return [
                    'id' => (string) $ask->id, 'supplierId' => (string) $ask->supplier_id, 'supplierName' => (string) $ask->supplier_name, 'email' => $ask->email, 'state' => (string) $ask->state,
                    'prices' => array_map(static fn (string $lineId): array => ['lineId' => $lineId, 'unitPriceMinor' => $own[$lineId] ?? null], array_keys($quantities)),
                    'deliveryMinor' => $ask->delivery_minor === null ? null : (int) $ask->delivery_minor,
                    'totalMinor' => $ask->state === 'priced' ? OfferTotals::total($quantities, $own, (int) $ask->delivery_minor) : null,
                    'arrivesBy' => $this->day($ask->arrives_by), 'validUntil' => $this->day($ask->valid_until),
                    'paymentDays' => $ask->payment_days === null ? null : (int) $ask->payment_days, 'note' => $ask->note, 'fileName' => $ask->file_name,
                    'lastEmailedAt' => $this->iso($ask->last_emailed_at), 'emailFailed' => $ask->email_failed_at !== null, 'reminders' => (int) $ask->reminders,
                    'answeredAt' => $this->iso($ask->answered_at), 'answeredBy' => $names[$ask->answered_by_customer_account_id ?? ''] ?? null,
                    'canRemind' => $this->canRemind($ask, $contract),
                ];
            })->values()->all();
            $totals = array_filter(array_column($offers, 'totalMinor'), static fn (?int $total): bool => $total !== null);
            $asking = $row->status === 'asking';
            $waiting = $row->status === 'waiting-director';
            $director = in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true);
            $myChoice = $row->chosen_by_customer_account_id === $member['accountId'];

            return [
                'id' => (string) $row->id, 'number' => (int) $row->request_number, 'status' => (string) $row->status,
                'materialRequestNumber' => (int) ($materialRequests[$row->material_request_id]->request_number ?? 0), 'itemCode' => $code, 'itemDescription' => $descriptions[$code] ?? null,
                'neededBy' => $this->day($row->needed_by), 'answerBy' => $this->day($row->answer_by), 'deliverTo' => (string) $row->deliver_to, 'message' => $row->message,
                'answersTo' => (string) $row->reply_to, 'currency' => (string) $row->currency,
                'askedBy' => $names[$row->asked_by_customer_account_id] ?? '', 'askedAt' => $this->iso($row->asked_at),
                'lines' => $own->map(static fn (stdClass $line): array => [
                    'id' => (string) $line->id, 'material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit, 'quantity' => (string) $line->quantity,
                    'plannedUnitMinor' => $plan[(string) $line->id],
                ])->values()->all(),
                // Without delivery, which the library does not know. Only when every material is listed there.
                'plannedTotalMinor' => in_array(null, $plan, true) ? null : OfferTotals::total($quantities, $plan, 0),
                'offers' => $offers,
                'lowestTotalMinor' => $totals === [] ? null : min($totals),
                // Already chosen for the same material request: it counts towards the Buyer's limit.
                'chosenBeforeMinor' => (int) $rows->where('material_request_id', $row->material_request_id)->where('status', 'chosen')->where('id', '!=', $row->id)->sum('chosen_total_minor'),
                'choice' => $row->chosen_ask_id === null ? null : [
                    'offerId' => (string) $row->chosen_ask_id, 'totalMinor' => (int) $row->chosen_total_minor, 'lowestTotalMinor' => (int) $row->lowest_total_minor,
                    'limitMinor' => $row->buyer_limit_minor === null ? null : (int) $row->buyer_limit_minor,
                    'notLowestReason' => $row->not_lowest_reason, 'fewSuppliersReason' => $row->few_suppliers_reason,
                    'by' => $names[$row->chosen_by_customer_account_id] ?? '', 'at' => $this->iso($row->chosen_at),
                ],
                'decision' => $row->decision === null ? null : [
                    'result' => (string) $row->decision, 'by' => $names[$row->decided_by_customer_account_id] ?? '', 'at' => $this->iso($row->decided_at), 'note' => $row->decision_note,
                ],
                'approvers' => $waiting ? array_values(array_diff_key($directors, [$row->chosen_by_customer_account_id => true])) : [],
                'canEdit' => $asking,
                'canRemind' => $asking && in_array(true, array_column($offers, 'canRemind'), true),
                'canDecide' => $waiting && $director && ! $myChoice,
                // Spec 382: while an order holds the chosen offer, the order is cancelled first.
                'orderNumber' => isset($orders[$row->id]) ? (int) $orders[$row->id] : null,
                'canCancel' => in_array($row->status, PriceRequestStore::LIVE, true) && ! isset($orders[$row->id]),
                'recordVersion' => (int) $row->record_version,
                'history' => ($events[$row->id] ?? new Collection)->map(function (stdClass $event) use ($names): array {
                    $details = json_decode((string) $event->details, true);

                    return [
                        'action' => (string) $event->action, 'by' => $names[$event->by_customer_account_id] ?? '', 'at' => $this->iso($event->occurred_at),
                        'note' => is_string($details['note'] ?? null) ? $details['note'] : null, 'suppliers' => is_array($details['suppliers'] ?? null) ? array_values($details['suppliers']) : [],
                    ];
                })->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * What the library says each material costs, per BOQ line that is linked to an item.
     *
     * @param  Member  $member
     * @return array<string,array<string,int|null>> item code => material key => piastres for one unit; null when the item lists two different costs
     */
    private function plannedPrices(array $member): array
    {
        $links = $this->needs->links($member['contract']);
        $costs = $this->costs->forItems($member['companyId'], array_values(array_unique(array_column($links, 'itemId'))));
        $found = [];
        foreach ($links as $code => $link) {
            foreach ($costs[$link['itemId']] ?? [] as $material) {
                $key = MaterialNeeds::key($material['name'], $material['unit']);
                $minor = BigDecimal::of($material['unitCost'])->multipliedBy(100)->toScale(0, RoundingMode::HalfUp)->toInt();
                $found[$code][$key] = array_key_exists($key, $found[$code] ?? []) && $found[$code][$key] !== $minor ? null : $minor;
            }
        }

        return $found;
    }

    public function zone(string $projectId): string
    {
        return (string) (DB::table('projects')->where('id', $projectId)->value('timezone') ?: 'Africa/Cairo');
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
