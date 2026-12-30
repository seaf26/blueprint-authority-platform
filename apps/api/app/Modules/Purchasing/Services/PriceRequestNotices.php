<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Bell items about chosen offers (spec 364, part 5): one that waits for this Director, and the person's own choice once
 * a Director answered. Only the request number leaves Purchasing: no supplier and no price.
 */
final readonly class PriceRequestNotices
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
        $rows = DB::table('purchasing_price_requests')->where('company_id', $companyId)->whereIn('project_id', array_keys($projects))
            ->where(static fn ($query) => $query
                ->where(static fn ($waiting) => $waiting->where('status', 'waiting-director')->where('chosen_by_customer_account_id', '!=', $accountId))
                ->orWhere(static fn ($mine) => $mine->whereIn('status', ['chosen', 'asking'])->whereNotNull('decision')->where('decided_at', '>=', $since)
                    ->where('chosen_by_customer_account_id', $accountId)))
            ->orderByDesc('updated_at')->limit(100)->get(['id', 'project_id', 'contract_id', 'request_number', 'status', 'chosen_at', 'decided_at']);
        $jobs = [];
        $items = [];
        foreach ($rows as $row) {
            $contractId = (string) $row->contract_id;
            if (! array_key_exists($contractId, $jobs)) {
                $contract = $this->contracts->contractForSite($contractId);
                $jobs[$contractId] = $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available' || $contract->awardedCompanyId !== $companyId
                    ? [] : $this->access->jobs($accountId, $contract, [PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER]);
            }
            $waiting = $row->status === 'waiting-director';
            if ($jobs[$contractId] === [] || ($waiting && ! in_array(PurchasingAccess::DIRECTOR, $jobs[$contractId], true))) {
                continue;
            }
            $at = CarbonImmutable::parse((string) ($waiting ? $row->chosen_at : $row->decided_at));
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'price-request:'.$row->id.':'.$row->status.':'.$at->getTimestamp(),
                'kind' => 'price-request',
                'code' => match (true) {
                    $waiting => 'price-choice-waiting',
                    $row->status === 'chosen' => 'price-choice-approved',
                    default => 'price-choice-sent-back',
                },
                'projectId' => (string) $row->project_id,
                'projectLabel' => $projects[(string) $row->project_id],
                'drawingNumber' => PriceRequestBoard::label((int) $row->request_number),
                'targetPath' => '/dashboard/site/price-requests?projectId='.$row->project_id.'&contractId='.$contractId,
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
