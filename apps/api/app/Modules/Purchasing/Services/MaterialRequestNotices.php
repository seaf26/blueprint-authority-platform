<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Bell items about material requests (spec 364), read from the requests themselves: one that waits for this person, the
 * person's own once decided, and approved ones for the Buyer. Only the request number leaves Purchasing.
 */
final readonly class MaterialRequestNotices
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
        $rows = DB::table('purchasing_material_requests')->where('company_id', $companyId)->whereIn('project_id', array_keys($projects))
            ->where(static fn ($query) => $query->where('status', 'like', 'waiting-%')
                ->orWhere(static fn ($decided) => $decided->whereIn('status', ['approved', 'sent-back'])->where('decided_at', '>=', $since)))
            ->orderByDesc('updated_at')->limit(200)
            ->get(['id', 'project_id', 'contract_id', 'request_number', 'round', 'status', 'requested_by_customer_account_id', 'submitted_at', 'decided_at', 'updated_at']);
        $jobs = [];
        $items = [];
        foreach ($rows as $row) {
            $contractId = (string) $row->contract_id;
            if (! array_key_exists($contractId, $jobs)) {
                $contract = $this->contracts->contractForSite($contractId);
                $jobs[$contractId] = $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available' || $contract->awardedCompanyId !== $companyId
                    ? [] : $this->access->jobs($accountId, $contract, [PurchasingAccess::ENGINEER, PurchasingAccess::MANAGER, PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER]);
            }
            $held = $jobs[$contractId];
            $mine = $row->requested_by_customer_account_id === $accountId;
            $code = match (true) {
                $held === [] => null,
                $row->status === 'waiting-manager' => ! $mine && in_array(PurchasingAccess::MANAGER, $held, true) ? 'material-request-waiting' : null,
                $row->status === 'waiting-director' => ! $mine && in_array(PurchasingAccess::DIRECTOR, $held, true) ? 'material-request-waiting' : null,
                $mine => $row->status === 'approved' ? 'material-request-approved' : 'material-request-sent-back',
                $row->status === 'approved' && in_array(PurchasingAccess::BUYER, $held, true) => 'material-request-to-buy',
                default => null,
            };
            if ($code === null) {
                continue;
            }
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'material-request:'.$row->id.':'.$row->round.':'.$row->status,
                'kind' => 'material-request',
                'code' => $code,
                'projectId' => (string) $row->project_id,
                'projectLabel' => $projects[(string) $row->project_id],
                'drawingNumber' => sprintf('MR-%03d', (int) $row->request_number),
                'targetPath' => '/dashboard/site/material-requests?projectId='.$row->project_id.'&contractId='.$contractId,
                'readAt' => null,
                'occurredAt' => CarbonImmutable::parse((string) ($row->decided_at ?? ($row->status === 'waiting-director' ? $row->updated_at : $row->submitted_at)))->toISOString(),
            ];
            if (count($items) >= self::LIMIT) {
                break;
            }
        }

        return $items;
    }
}
