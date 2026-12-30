<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Stock\StockQuantity;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Bell items about deliveries (spec 383): the receivers hear that an order was sent, the Buyer what came of it, and the
 * Site Engineer that an inspection must be asked for. Only the order number leaves Purchasing.
 */
final readonly class DeliveryNotices
{
    private const LIMIT = 15;

    public function __construct(private PurchasingAccess $access, private SiteContractSourceReader $contracts, private DeliveryProgress $progress) {}

    /**
     * @param  array<string,string>  $projects  project id => label
     * @return list<array<string,mixed>>
     */
    public function forAccount(string $accountId, array $projects, CarbonInterface $since): array
    {
        $companyId = DB::table('customer_accounts')->where('id', $accountId)->value('company_id');
        $orders = $companyId === null || $projects === [] ? collect() : DB::table('purchasing_orders')->where('company_id', $companyId)->whereIn('project_id', array_keys($projects))
            ->whereIn('status', ['sent', 'closed'])->orderByDesc('updated_at')->limit(100)->get(['id', 'project_id', 'contract_id', 'order_number', 'status', 'sent_version']);
        if ($orders->isEmpty()) {
            return [];
        }
        $jobs = [];
        foreach ($orders->pluck('contract_id')->unique() as $contractId) {
            $contract = $this->contracts->contractForSite((string) $contractId);
            $open = $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available' && $contract->awardedCompanyId === $companyId;
            $jobs[(string) $contractId] = $open ? $this->access->jobs($accountId, $contract, [PurchasingAccess::BUYER, PurchasingAccess::DIRECTOR, PurchasingAccess::ENGINEER, PurchasingAccess::STOREKEEPER]) : [];
        }
        $orders = $orders->filter(static fn (stdClass $order): bool => $jobs[(string) $order->contract_id] !== []);
        $ids = $orders->pluck('id')->all();
        $lines = $this->progress->lines($ids);
        $deliveries = DB::table('purchasing_deliveries')->whereIn('order_id', $ids)->get()->groupBy('order_id');
        $sent = DB::table('purchasing_order_versions')->whereIn('order_id', $ids)->whereIn('state', ['sent', 'replaced'])->orderBy('version')->pluck('sent_at', 'order_id');
        $items = [];
        foreach ($orders as $order) {
            $held = $jobs[(string) $order->contract_id];
            $own = $lines[(string) $order->id] ?? [];
            $came = $deliveries[$order->id] ?? collect();
            $item = static fn (string $id, string $code, mixed $at): array => [
                'id' => $id, 'key' => "purchase-delivery:{$id}:{$code}", 'kind' => 'purchase-delivery', 'code' => $code,
                'projectId' => (string) $order->project_id, 'projectLabel' => $projects[(string) $order->project_id], 'drawingNumber' => PurchaseOrderBoard::label((int) $order->order_number),
                'targetPath' => '/dashboard/site/deliveries?projectId='.$order->project_id.'&contractId='.$order->contract_id,
                'readAt' => null, 'occurredAt' => CarbonImmutable::parse((string) $at)->toISOString(),
            ];
            $store = in_array(PurchasingAccess::STOREKEEPER, $held, true)
                || (in_array(PurchasingAccess::ENGINEER, $held, true) && DeliveryBoard::store((string) $order->contract_id, (string) $companyId) === null);
            if ($store && $order->status === 'sent' && $came->isEmpty() && ! DeliveryBoard::ordered((string) $order->id, $accountId)) {
                $items[] = $item((string) $order->id, 'delivery-expected', $sent[$order->id]);
            }
            // The Buyers, and a Director who ordered it themself.
            $told = $came->isNotEmpty() && (in_array(PurchasingAccess::BUYER, $held, true) || (in_array(PurchasingAccess::DIRECTOR, $held, true) && DeliveryBoard::ordered((string) $order->id, $accountId)));
            foreach ($came as $delivery) {
                $parts = array_filter($own, static fn (stdClass $line): bool => $line->delivery_id === $delivery->id && $line->state !== 'taken-back');
                if ($parts === []) {
                    continue;
                }
                if ($told) {
                    $refused = array_filter($parts, static fn (stdClass $line): bool => $line->state === 'refused' && $line->form_replied_at !== null);
                    $short = array_filter($parts, static fn (stdClass $line): bool => StockQuantity::stored($line->counted_quantity) < StockQuantity::stored($line->note_quantity) || StockQuantity::stored($line->refused_quantity) > 0);
                    if ($refused !== []) {
                        $items[] = $item((string) $delivery->id, 'delivery-refused', max(array_column($refused, 'form_replied_at')));
                    } else {
                        $items[] = $item((string) $delivery->id, $short === [] ? 'delivery-arrived' : 'delivery-problem', $delivery->received_at);
                    }
                }
                if (in_array(PurchasingAccess::ENGINEER, $held, true)) {
                    foreach ($parts as $line) {
                        // For a store delivery the store's own bell already says it.
                        if ($line->state === 'inspection-not-sent' && $line->stock_receipt_id === null) {
                            $items[] = $item((string) $delivery->id, 'delivery-inspection', $delivery->received_at);
                            break;
                        }
                    }
                }
            }
        }
        $items = array_values(array_filter($items, static fn (array $item): bool => $item['code'] === 'delivery-inspection' || $item['occurredAt'] >= CarbonImmutable::instance($since)->toISOString()));
        usort($items, static fn (array $a, array $b): int => $b['occurredAt'] <=> $a['occurredAt']);

        return array_slice($items, 0, self::LIMIT);
    }
}
