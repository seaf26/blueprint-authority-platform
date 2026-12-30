<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Bell items about purchase orders (spec 382): a change that waits for this Director, and the person's own change once a
 * Director answered. Only the order number leaves Purchasing: no supplier and no price.
 */
final readonly class PurchaseOrderNotices
{
    private const LIMIT = 15;

    public function __construct(private PurchasingAccess $access, private SiteContractSourceReader $contracts) {}

    /**
     * @param  array<string,string>  $projects  project id => label
     * @return list<array<string,mixed>>
     */
    public function forAccount(string $accountId, array $projects, CarbonInterface $since): array
    {
        $companyId = DB::table('customer_accounts')->where('id', $accountId)->value('company_id');
        if ($companyId === null || $projects === []) {
            return [];
        }
        $rows = DB::table('purchasing_order_versions as version')->join('purchasing_orders as order', 'order.id', '=', 'version.order_id')
            ->where('order.company_id', $companyId)->whereIn('order.project_id', array_keys($projects))->whereIn('order.status', ['draft', 'sent'])
            ->where(static fn ($query) => $query
                ->where(static fn ($waiting) => $waiting->where('version.state', 'waiting-director')->where('version.made_by_customer_account_id', '!=', $accountId))
                ->orWhere(static fn ($mine) => $mine->whereIn('version.state', ['ready', 'sent-back'])->whereNotNull('version.decision')->where('version.decided_at', '>=', $since)
                    ->where('version.made_by_customer_account_id', $accountId)))
            ->orderByDesc('order.updated_at')->limit(100)
            ->get(['version.id', 'version.state', 'version.made_at', 'version.decided_at', 'order.project_id', 'order.contract_id', 'order.order_number']);
        $jobs = [];
        $items = [];
        foreach ($rows as $row) {
            $contractId = (string) $row->contract_id;
            if (! array_key_exists($contractId, $jobs)) {
                $contract = $this->contracts->contractForSite($contractId);
                $jobs[$contractId] = $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available' || $contract->awardedCompanyId !== $companyId
                    ? [] : $this->access->jobs($accountId, $contract, [PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER]);
            }
            $waiting = $row->state === 'waiting-director';
            if ($jobs[$contractId] === [] || ($waiting && ! in_array(PurchasingAccess::DIRECTOR, $jobs[$contractId], true))) {
                continue;
            }
            $at = CarbonImmutable::parse((string) ($waiting ? $row->made_at : $row->decided_at));
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'purchase-order:'.$row->id.':'.$row->state.':'.$at->getTimestamp(),
                'kind' => 'purchase-order',
                'code' => match ((string) $row->state) {
                    'waiting-director' => 'order-change-waiting',
                    'ready' => 'order-change-approved',
                    default => 'order-change-sent-back',
                },
                'projectId' => (string) $row->project_id,
                'projectLabel' => $projects[(string) $row->project_id],
                'drawingNumber' => PurchaseOrderBoard::label((int) $row->order_number),
                'targetPath' => '/dashboard/site/purchase-orders?projectId='.$row->project_id.'&contractId='.$contractId,
                'readAt' => null,
                'occurredAt' => $at->toISOString(),
            ];
            if (count($items) >= self::LIMIT) {
                break;
            }
        }

        return $items;
    }
}
