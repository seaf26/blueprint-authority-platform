<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Facades\DB;

/**
 * In-app notice to the contractor's site manager and site engineers for each ITP check that became overdue
 * (spec 341). One notice per missing check: the key carries the plan version, the line and which check it is, so a
 * later missing check gives a new notice and a repeated scan gives none. Information only; nothing is blocked.
 */
final readonly class ScanSiteItpOverdue
{
    private const CONTRACTOR_ROLES = ['contractor-site-manager', 'contractor-site-engineer'];

    public function __construct(
        private SiteContractSourceReader $contracts,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
        private SiteItpCompliance $compliance,
    ) {}

    /** @return int how many contracts with an issued plan were checked */
    public function scanAll(): int
    {
        $contractIds = DB::table('contract_itp_plans')->where('state', 'issued')->orderBy('contract_id')->pluck('contract_id')->unique();
        $scanned = 0;
        foreach ($contractIds as $contractId) {
            $scanned += $this->scanContract((string) $contractId) ? 1 : 0;
        }

        return $scanned;
    }

    public function scanContract(string $contractId): bool
    {
        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
            return false;
        }
        $result = $this->compliance->forContract($contract);
        $plan = $result['plan'];
        if ($plan === null) {
            return false;
        }
        $now = now();
        $recipients = null;
        $path = '/dashboard/site/itp?projectId='.$contract->projectId.'&contractId='.$contract->id;
        foreach ($result['lines'] as $line) {
            if (! $line['overdue']) {
                continue;
            }
            $recipients ??= $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $contract->awardedCompanyId, $contract->projectId, $contract->id, 'contract.read', self::CONTRACTOR_ROLES, $now,
            );
            foreach ($recipients as $recipientId) {
                $this->notifications->record(
                    'overdue:itp:'.$plan['id'].':'.$line['key'].':'.($line['done'] + 1),
                    $recipientId,
                    $contract->projectId,
                    $contract->id,
                    'overdue',
                    mb_substr('ITP: '.$line['activity'], 0, 255),
                    $path,
                    'contract.read',
                    false,
                    $line['discipline'],
                    $now,
                    ['record_type' => 'site-itp-plan', 'record_id' => $plan['id'], 'business_version' => $plan['version']],
                );
            }
        }

        return true;
    }
}
