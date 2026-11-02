<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Facades\DB;

/** Materializes one overdue notification per source deadline, with stable deduplication. */
final readonly class ScanSiteNotificationDeadlines
{
    private const CONTRACTOR_NCR_ROLES = ['contractor-site-manager'];

    public function __construct(
        private SiteContractSourceReader $contracts,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
    ) {}

    public function scanContract(string $contractId): void
    {
        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return;
        }

        $today = now()->toDateString();
        $now = now();
        $minutesUrl = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id;
        $actions = DB::table('site_meeting_actions as action')
            ->join('site_meeting_minutes as minutes', 'minutes.id', '=', 'action.meeting_minutes_id')
            ->leftJoin('site_meeting_action_completions as completion', 'completion.action_id', '=', 'action.id')
            ->where('minutes.contract_id', $contract->id)
            ->where('minutes.project_id', $contract->projectId)
            ->where('minutes.contract_business_version', $contract->businessVersion)
            ->where('action.due_date', '<', $today)
            ->whereNull('completion.action_id')
            ->get(['action.id', 'action.title', 'action.owner_customer_account_id', 'action.due_date']);
        foreach ($actions as $action) {
            $this->notifications->record(
                'overdue:meeting-action:'.$action->id.':'.$action->due_date,
                $action->owner_customer_account_id,
                $contract->projectId,
                $contract->id,
                'overdue',
                $action->title,
                $minutesUrl.'#site-meeting-action-'.$action->id,
                'site.meeting.action.complete',
                false,
                null,
                $now,
            );
        }

        $inspections = DB::table('site_inspection_requests')
            ->where('contract_id', $contract->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_business_version', $contract->businessVersion)
            ->where('state', 'submitted')
            ->whereNotNull('due_at')
            ->where('due_at', '<', $now)
            ->get(['id', 'activity', 'discipline', 'submitted_by_customer_account_id', 'due_at']);
        foreach ($inspections as $inspection) {
            $this->notifications->record(
                'overdue:inspection:'.$inspection->id.':'.$inspection->due_at,
                $inspection->submitted_by_customer_account_id,
                $contract->projectId,
                $contract->id,
                'overdue',
                $inspection->activity,
                $minutesUrl.'#site-inspection-history',
                'site.ir.submit',
                false,
                $inspection->discipline,
                $now,
            );
        }

        $ncrs = DB::table('site_manual_ncrs')
            ->where('contract_id', $contract->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_business_version', $contract->businessVersion)
            ->where('state', 'open')
            ->where('deadline_at', '<', $now)
            ->get(['id', 'description', 'discipline', 'deadline_at']);
        foreach ($ncrs as $ncr) {
            $recipients = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $contract->awardedCompanyId,
                $contract->projectId,
                $contract->id,
                'site.ncr.respond',
                self::CONTRACTOR_NCR_ROLES,
                $now,
            );
            foreach ($recipients as $recipientId) {
                $this->notifications->record(
                    'overdue:ncr:'.$ncr->id.':'.$ncr->deadline_at,
                    $recipientId,
                    $contract->projectId,
                    $contract->id,
                    'overdue',
                    $ncr->description,
                    $minutesUrl.'#site-ncr-'.$ncr->id,
                    'site.ncr.respond',
                    false,
                    $ncr->discipline,
                    $now,
                );
            }
        }
    }

    public function scanActiveContracts(): int
    {
        $contractIds = DB::table('contracts')
            ->where('state', 'Active')
            ->where('site_activation', 'Available')
            ->orderBy('id')
            ->pluck('id');
        foreach ($contractIds as $contractId) {
            $this->scanContract((string) $contractId);
        }

        return $contractIds->count();
    }
}
