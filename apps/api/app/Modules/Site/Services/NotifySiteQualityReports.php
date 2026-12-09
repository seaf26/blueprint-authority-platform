<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Monthly quality report notice (spec 342, owner answer 9 Dec: page + in-app notice, no email). On the 1st of each
 * month from 08:00 project time, each active contract that recorded anything last month sends one in-app notice
 * linking to last month's report to the owner's CEO and project manager, the consultant's resident and site
 * engineers, and the contractor's director and site manager. The notice key carries the contract and month, so
 * the hourly run sends it once only. Months with nothing recorded are skipped.
 */
final readonly class NotifySiteQualityReports
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];

    private const CONSULTANT_ROLES = ['execution-resident-engineer', 'execution-site-engineer'];

    private const CONTRACTOR_ROLES = ['contractor-director', 'contractor-site-manager'];

    public function __construct(
        private SiteContractSourceReader $contracts,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
        private SiteQualityMonthlyReport $reports,
    ) {}

    /**
     * @param  string|null  $month  YYYY-MM to send now whatever the date (manual run); null = the scheduled rule
     * @return int how many contracts got a notice
     */
    public function run(?string $month = null): int
    {
        $sent = 0;
        foreach (DB::table('contracts')->where('state', 'Active')->where('site_activation', 'Available')->orderBy('id')->pluck('id') as $contractId) {
            $sent += $this->notifyContract((string) $contractId, $month) ? 1 : 0;
        }

        return $sent;
    }

    public function notifyContract(string $contractId, ?string $month = null): bool
    {
        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
            return false;
        }
        if ($month === null) {
            $local = now()->setTimezone(SiteQualityMonthlyReport::timeZone($contract->projectId));
            if ($local->day !== 1 || $local->hour < 8) {
                return false;
            }
            $month = $local->copy()->subMonthNoOverflow()->format('Y-m');
        }
        if (! $this->reports->hasActivity($contract, $month)) {
            return false;
        }
        $now = now();
        $recipients = [];
        $groups = [[$contract->ownerCompanyId, self::OWNER_ROLES], [$contract->awardedCompanyId, self::CONTRACTOR_ROLES]];
        foreach ($this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, Carbon::instance($now)) as $consultantId) {
            $groups[] = [$consultantId, self::CONSULTANT_ROLES];
        }
        foreach ($groups as [$companyId, $roles]) {
            foreach ($this->grants->activeCandidateCustomerAccountIdsForContractAction($companyId, $contract->projectId, $contract->id, 'contract.read', $roles, $now) as $id) {
                $recipients[$id] = true;
            }
        }
        $path = '/dashboard/site/quality-report?projectId='.$contract->projectId.'&contractId='.$contract->id.'&month='.$month;
        foreach (array_keys($recipients) as $recipientId) {
            $this->notifications->record(
                'quality-report:'.$contract->id.':'.$month,
                (string) $recipientId,
                $contract->projectId,
                $contract->id,
                'assigned',
                'Monthly quality report '.$month.' is ready',
                $path,
                'contract.read',
                false,
                null,
                $now,
            );
        }

        return $recipients !== [];
    }
}
