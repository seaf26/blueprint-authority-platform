<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Lists and acknowledges notifications only while the recipient retains the exact Site authority. */
final readonly class ListSiteNotifications
{
    /** @var list<string> */
    public const CATEGORIES = ['assigned', 'returned', 'approved', 'overdue'];

    /** @var array<string,string> */
    private const SITE_PERMISSION_STATES = [
        'site.rfi.receive' => 'routed',
        'site.rfi.submit' => 'submitted',
        'site.rfi.read' => 'answered',
        'site.meeting.action.complete' => 'open',
        'site.ir.claim' => 'submitted',
        'site.ir.submit' => 'submitted',
        'site.ir.grade-d' => 'rejected',
        'site.drawing.submit' => 'draft',
        'site.ncr.close' => 'open',
        'site.ncr.respond' => 'open',
        'site.ncr.raise' => 'open',
        'site.ncr.read' => 'open',
        'site.meeting.issue' => 'issued',
        'site.meeting.read' => 'completed',
        'site.team.change.request' => 'Active',
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private SiteMeetingMinutesRepository $meetingMinutes,
        private SiteGradeDNcrRepository $gradeDNcrs,
        private SiteInspectionRepository $inspections,
        private SiteManualNcrRepository $manualNcrs,
        private SiteContractorDrawingRepository $drawings,
        private SiteTeamApprovalRepository $teams,
        private SiteInspectionDeadline $deadlines,
    ) {}

    /**
     * @return array{status:string,items:list<array<string,mixed>>,unreadCount:int,mutedCategories:list<string>}
     *
     * @phpstan-impure
     */
    public function list(User $user, string $contractId, ?string $category = null): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'inaccessible', 'items' => [], 'unreadCount' => 0, 'mutedCategories' => []];
        }

        if ($category !== null && ! in_array($category, self::CATEGORIES, true)) {
            return ['status' => 'inaccessible', 'items' => [], 'unreadCount' => 0, 'mutedCategories' => []];
        }
        $muted = $this->mutedCategories($account, $contract);

        $rows = DB::table('site_notifications')
            ->where('recipient_customer_account_id', $account->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_id', $contract->id)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->cursor();

        $visible = [];
        $unreadCount = 0;
        $hasReadableNotification = false;
        foreach ($rows as $row) {
            if (! $this->canRead($account, $contract, $row)) {
                continue;
            }
            $hasReadableNotification = true;
            if (($category !== null && $row->category !== $category) || in_array($row->category, $muted, true)) {
                continue;
            }
            if ($row->read_at === null) {
                $unreadCount++;
            }
            if (count($visible) >= 50) {
                continue;
            }
            $visible[] = [
                'id' => $row->id,
                'category' => $row->category,
                'title' => $row->title,
                'systemNoticeCode' => $row->system_notice_code,
                'targetPath' => $row->target_path,
                'readAt' => $row->read_at,
                'occurredAt' => $row->occurred_at,
            ];
        }

        if (! $this->hasAnySiteAuthority($account, $contract) && ! $hasReadableNotification) {
            return ['status' => 'inaccessible', 'items' => [], 'unreadCount' => 0, 'mutedCategories' => []];
        }

        return ['status' => 'ready', 'items' => $visible, 'unreadCount' => $unreadCount, 'mutedCategories' => $muted];
    }

    /** @return array{status:string} */
    public function markRead(User $user, string $contractId, string $notificationId): array
    {
        if (! Str::isUuid($notificationId)) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $contractId, $notificationId): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            $contract = $this->contracts->contractForSite($contractId);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id
                || ! $this->contractIsAvailable($contract)) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('site_notifications')
                ->where('id', $notificationId)
                ->where('recipient_customer_account_id', $currentAccount->id)
                ->where('project_id', $contract->projectId)
                ->where('contract_id', $contract->id)
                ->first();
            if ($row === null || ! $this->canRead($currentAccount, $contract, $row)) {
                return ['status' => 'inaccessible'];
            }
            DB::table('site_notifications')->where('id', $row->id)->whereNull('read_at')->update(['read_at' => now(), 'updated_at' => now()]);

            return ['status' => 'ready'];
        });
    }

    /** @return array{status:string,changedCount?:int} */
    public function markAllRead(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $contractId): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            $contract = $this->contracts->contractForSite($contractId);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id
                || ! $this->contractIsAvailable($contract)) {
                return ['status' => 'inaccessible'];
            }
            $changed = 0;
            $hasReadableNotification = false;
            foreach (DB::table('site_notifications')->where('recipient_customer_account_id', $currentAccount->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->get() as $row) {
                if ($this->canRead($currentAccount, $contract, $row)) {
                    $hasReadableNotification = true;
                    if ($row->read_at === null) {
                        $changed += DB::table('site_notifications')->where('id', $row->id)->whereNull('read_at')->update(['read_at' => now(), 'updated_at' => now()]);
                    }
                }
            }

            if (! $hasReadableNotification && ! $this->hasAnySiteAuthority($currentAccount, $contract)) {
                return ['status' => 'inaccessible'];
            }

            return ['status' => 'ready', 'changedCount' => $changed];
        });
    }

    /** @param list<string> $mutedCategories
     * @return array{status:string,mutedCategories?:list<string>}
     */
    public function updatePreferences(User $user, string $contractId, array $mutedCategories): array
    {
        if (count($mutedCategories) !== count(array_unique($mutedCategories)) || array_diff($mutedCategories, self::CATEGORIES) !== []) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract)
            || (! $this->hasAnySiteAuthority($account, $contract) && ! $this->hasReadableSiteNotification($account, $contract))) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $contractId, $mutedCategories): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            $contract = $this->contracts->contractForSite($contractId);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id
                || ! $this->contractIsAvailable($contract)
                || (! $this->hasAnySiteAuthority($currentAccount, $contract) && ! $this->hasReadableSiteNotification($currentAccount, $contract))) {
                return ['status' => 'inaccessible'];
            }
            DB::table('site_notification_preferences')->where('customer_account_id', $currentAccount->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->delete();
            $at = now();
            foreach ($mutedCategories as $category) {
                DB::table('site_notification_preferences')->insert(['customer_account_id' => $currentAccount->id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'category' => $category, 'created_at' => $at, 'updated_at' => $at]);
            }

            return ['status' => 'ready', 'mutedCategories' => $mutedCategories];
        });
    }

    /** @return list<string> */
    private function mutedCategories(CustomerAccount $account, SiteContractSnapshot $contract): array
    {
        return DB::table('site_notification_preferences')->where('customer_account_id', $account->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->orderBy('category')->pluck('category')->filter(fn ($category) => in_array($category, self::CATEGORIES, true))->values()->all();
    }

    private function hasAnySiteAuthority(CustomerAccount $account, SiteContractSnapshot $contract): bool
    {
        foreach (self::SITE_PERMISSION_STATES as $permission => $recordState) {
            if ($this->access->allows(new ScopedAccessRequest(
                $account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), phase: 'Execution', recordState: $recordState,
            ))) {
                return true;
            }
        }

        return false;
    }

    private function hasReadableSiteNotification(CustomerAccount $account, SiteContractSnapshot $contract): bool
    {
        foreach (DB::table('site_notifications')
            ->where('recipient_customer_account_id', $account->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_id', $contract->id)
            ->cursor() as $row) {
            if ($this->canRead($account, $contract, $row)) {
                return true;
            }
        }

        return false;
    }

    private function canRead(CustomerAccount $account, SiteContractSnapshot $contract, object $row): bool
    {
        if (! $this->sourceIsCurrent($row, $contract, $account)) {
            return false;
        }
        if (in_array($row->source_record_type, ['site.inspection-grade-ab', 'site.inspection-grade-c', 'site.ncr-decision', 'site.grade-dispute-action'], true)
            && $account->company_id !== $contract->awardedCompanyId
            && ! (in_array($row->source_record_type, ['site.inspection-grade-ab', 'site.inspection-grade-c'], true) && $account->company_id === $contract->ownerCompanyId)) {
            return false;
        }
        if ((bool) $row->requires_execution_appointment
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) === null) {
            return false;
        }
        $appointment = (bool) $row->requires_execution_appointment ? AppointmentRequirement::Execution : AppointmentRequirement::None;
        $roles = $this->noticeRoles($row, $contract, $account);
        if ($roles === null) {
            return false;
        }
        $recordState = self::SITE_PERMISSION_STATES[$row->required_permission_id] ?? null;
        if ($row->source_record_type === 'site.inspection-request' && $row->required_permission_id === 'site.ir.claim') {
            $recordState = $this->inspections->inspection($row->source_record_id)?->state;
        }
        if ($row->source_record_type === 'site.manual-ncr-decision') {
            $decision = DB::table('site_manual_ncr_decisions')->where('id', $row->source_record_id)->first();
            $recordState = $decision === null ? null : $this->manualNcrs->ncr($decision->ncr_id)?->state;
        }
        if ($row->source_record_type === 'site.inspection-reassignment') {
            $recordState = 'claimed';
        }
        if ($row->source_record_type === 'site.consultant-sla-breach') {
            $breach = DB::table('site_consultant_sla_breaches')->where('id', $row->source_record_id)->first();
            $inspection = $breach === null ? null : $this->inspections->inspection($breach->inspection_request_id);
            $recordState = $inspection?->state;
        }
        if ($row->source_record_type === 'site.grade-dispute-action') {
            $action = DB::table('site_grade_dispute_actions')->where('id', $row->source_record_id)->first();
            $dispute = $action === null ? null : DB::table('site_grade_disputes')->where('id', $action->grade_dispute_id)->first();
            $inspection = $dispute === null ? null : $this->inspections->inspection($dispute->inspection_request_id);
            if (! is_string($inspection?->state)) {
                return false;
            }
            $recordState = $inspection->state;
        }

        return $this->access->allows(new ScopedAccessRequest(
            $account->id,
            $row->required_permission_id,
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            $appointment,
            now(),
            $roles === [] ? null : $roles, phase: 'Execution',
            discipline: $row->discipline,
            recordState: $recordState,
        ));
    }

    /** @return list<string>|null */
    private function noticeRoles(object $row, SiteContractSnapshot $contract, CustomerAccount $account): ?array
    {
        if (in_array($row->source_record_type, ['site.inspection-grade-ab', 'site.inspection-grade-c'], true)) {
            if ($account->company_id === $contract->awardedCompanyId) {
                return [];
            }
            if ($account->company_id !== $contract->ownerCompanyId) {
                return null;
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);

            return $handover !== null && $account->id === $handover->designatedOwnerProjectManagerId ? ['owner-project-manager'] : null;
        }
        if ($row->source_record_type === 'site.ncr-decision') {
            return ['contractor-site-manager'];
        }
        if ($row->source_record_type === 'site.team-change') {
            return $account->company_id === $contract->awardedCompanyId ? ['contractor-site-manager'] : null;
        }
        if ($row->source_record_type === 'site.grade-dispute-action') {
            return ['contractor-site-manager'];
        }
        if ($row->source_record_type === 'site.inspection-request' && $row->required_permission_id === 'site.ir.claim') {
            $inspection = $this->inspections->inspection($row->source_record_id);
            $recordState = $inspection?->state;
        }
        if ($row->source_record_type === 'site.inspection-reassignment') {
            return ['execution-site-engineer'];
        }
        if ($row->source_record_type === 'site.inspection-reassignment') {
            return ['execution-site-engineer'];
        }
        if ($row->source_record_type === 'site.consultant-sla-breach') {
            return ['execution-site-engineer'];
        }
        if ($row->source_record_type === 'site.contractor-drawing-review') {
            if ($row->system_notice_code === 'shop-drawing-third-rejection-escalation') {
                $source = $this->drawings->reviewNotificationSource((string) $row->source_record_id);
                if ($source === null || ! in_array($account->company_id, [$contract->awardedCompanyId, $contract->ownerCompanyId, $source->consultant_company_id], true)) {
                    return null;
                }

                return match ($account->company_id) {
                    $contract->awardedCompanyId => ['execution-site-engineer'],
                    $contract->ownerCompanyId => ['owner-administrator', 'owner-ceo', 'owner-project-manager'],
                    default => ['execution-site-engineer'],
                };
            }

            return $account->company_id === $contract->awardedCompanyId ? ['contractor-site-engineer'] : null;
        }
        if ($row->source_record_type === 'site.manual-ncr-response') {
            return ['execution-resident-engineer'];
        }
        if ($row->source_record_type === 'site.manual-ncr-decision') {
            return ['contractor-site-manager'];
        }
        if ($row->source_record_type === 'site.ncr-response') {
            return ['execution-site-engineer'];
        }
        if ($row->source_record_type === 'site.manual-ncr-deadline') {
            return ['contractor-site-manager'];
        }
        if ($row->source_record_type === 'site.inspection-request' && $row->required_permission_id === 'site.ir.claim') {
            return ['execution-site-engineer'];
        }
        if ($row->source_record_type === 'site.rfi' && $row->category === 'assigned') {
            return ['execution-site-engineer', 'execution-resident-engineer'];
        }
        if ($row->source_record_type !== 'site.inspection-grade') {
            return [];
        }
        $decision = $this->gradeDNcrs->decision($row->source_record_id);
        $ncr = $decision === null ? null : $this->gradeDNcrs->ncrForDecision($decision->id);
        $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);
        $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
        if ($decision === null || $ncr === null || $inspection === null || $handover === null || $inspection->state !== 'rejected'
            || $ncr->grade_d_decision_id !== $decision->id || $inspection->grade_d_ncr_id !== $ncr->id) {
            return null;
        }

        return match (true) {
            $account->id === $handover->designatedResidentEngineerId => ['execution-resident-engineer'],
            $account->id === $handover->designatedContractorSiteManagerId && $account->company_id === $contract->awardedCompanyId => ['contractor-site-manager'],
            $account->id === $handover->designatedOwnerProjectManagerId && $account->company_id === $contract->ownerCompanyId => ['owner-project-manager'],
            default => null,
        };
    }

    private function sourceIsCurrent(object $row, SiteContractSnapshot $contract, CustomerAccount $account): bool
    {
        // Direct legacy Site workflows do not yet persist a source tuple. Preserve
        // their existing scoped-permission and appointment gate; partial tuples are
        // never treated as legacy and remain fail-closed below.
        if ($row->source_record_type === null && $row->source_record_id === null && $row->source_business_version === null) {
            return true;
        }
        if (! in_array($row->source_record_type, ['site.rfi', 'site-meeting-action', 'site.ncr-response', 'site.manual-ncr-response', 'site.manual-ncr-decision', 'site.manual-ncr-deadline', 'site.inspection-grade', 'site.inspection-grade-ab', 'site.inspection-grade-c', 'site.ncr-decision', 'site.grade-dispute-action', 'site.inspection-request', 'site.inspection-reassignment', 'site.consultant-sla-breach', 'site.contractor-drawing-review', 'site.team-change'], true) || ! is_string($row->source_record_id) || ! is_numeric($row->source_business_version)) {
            return false;
        }
        if ($row->source_record_type === 'site.team-change') {
            $change = $this->teams->teamChange($row->source_record_id);
            $review = $change === null ? null : $this->teams->currentReview($change->id);
            $approved = $change?->state === 'approved';
            $expectedCode = $approved ? 'site-team-change-approved' : 'site-team-change-rejected';
            $expectedCategory = $approved ? 'approved' : 'returned';

            return $change !== null && $review !== null
                && $change->project_id === $contract->projectId && $change->contract_id === $contract->id
                && $change->company_id === $contract->awardedCompanyId
                && $change->submitted_by_customer_account_id === $row->recipient_customer_account_id
                && (int) $change->team_version === (int) $row->source_business_version
                && (int) $review->team_version === (int) $change->team_version
                && (int) $review->cv_version === (int) $change->cv_version
                && $review->decision === $change->state
                && in_array($change->state, ['approved', 'rejected'], true)
                && $row->category === $expectedCategory && $row->system_notice_code === $expectedCode
                && $row->required_permission_id === 'site.team.change.request'
                && ! (bool) $row->requires_execution_appointment && $row->discipline === null
                && $row->target_path === '/dashboard/projects/'.$contract->projectId.'/contracts/'.$contract->id.'/team#site-team-change-'.$change->id;
        }
        if ($row->source_record_type === 'site.rfi') {
            $source = $this->rfis->rfi($row->source_record_id);
            if ($source === null || $source->project_id !== $contract->projectId || $source->contract_id !== $contract->id
                || (int) $source->contract_business_version !== $contract->businessVersion
                || (int) $source->business_version !== (int) $row->source_business_version) {
                return false;
            }
            if ($row->category === 'assigned') {
                $routes = $this->rfis->routes($source->id);
                $latestRoute = $routes === [] ? null : $routes[array_key_last($routes)];

                return $source->state === 'routed' && $latestRoute !== null
                    && (int) $latestRoute->business_version === (int) $row->source_business_version
                    && $latestRoute->assigned_to_customer_account_id === $row->recipient_customer_account_id
                    && $latestRoute->assigned_to_company_id === $account->company_id
                    && $row->required_permission_id === 'site.rfi.receive'
                    && (bool) $row->requires_execution_appointment && $row->discipline === null;
            }
            if ($row->category === 'approved') {
                return $source->state === 'answered'
                    && $source->submitted_by_customer_account_id === $row->recipient_customer_account_id
                    && $row->required_permission_id === 'site.rfi.read'
                    && ! (bool) $row->requires_execution_appointment;
            }

            return false;
        }
        if ($row->source_record_type === 'site-meeting-action') {
            $action = $this->meetingMinutes->action($row->source_record_id);
            $minutes = $action === null ? null : $this->meetingMinutes->minutes($action->meeting_minutes_id);
            if ($action === null || $minutes === null
                || (int) $action->business_version !== (int) $row->source_business_version
                || $minutes->project_id !== $contract->projectId || $minutes->contract_id !== $contract->id
                || (int) $minutes->contract_business_version !== $contract->businessVersion
                || (int) $minutes->business_version !== (int) $row->source_business_version) {
                return false;
            }

            if ($row->category === 'assigned') {
                return $action->state === 'open'
                    && $action->owner_customer_account_id === $row->recipient_customer_account_id;
            }

            if ($row->category === 'overdue') {
                return $action->state === 'open'
                    && $action->owner_customer_account_id === $row->recipient_customer_account_id
                    && $action->due_date < now()->toDateString();
            }

            return $row->category === 'approved'
                && $action->state === 'completed'
                && $minutes->issued_by_customer_account_id === $row->recipient_customer_account_id;
        }
        if ($row->source_record_type === 'site.inspection-request') {
            $inspection = $this->inspections->inspection($row->source_record_id);
            if ($inspection === null || (int) $inspection->business_version !== (int) $row->source_business_version
                || $inspection->project_id !== $contract->projectId || $inspection->contract_id !== $contract->id
                || (int) $inspection->contract_business_version !== $contract->businessVersion) {
                return false;
            }
            if ($row->category !== 'overdue') {
                return $inspection->state === 'submitted';
            }

            $adjustedDueAt = $this->deadlines->forInspection($inspection)['adjustedDueAt'];
            if ($adjustedDueAt === null || ! $adjustedDueAt->lessThan(now())) {
                return false;
            }
            if ($row->required_permission_id === 'site.ir.submit') {
                return $inspection->state === 'submitted'
                    && $inspection->submitted_by_customer_account_id === $row->recipient_customer_account_id;
            }
            if ($row->required_permission_id !== 'site.ir.claim' || ! in_array($inspection->state, ['submitted', 'claimed'], true)) {
                return false;
            }
            $claim = $this->inspections->claimForRequest($inspection->id);
            if ($inspection->state === 'submitted') {
                return $claim === null;
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());

            return $claim !== null && $claim->customer_account_id === $row->recipient_customer_account_id
                && $appointmentId !== null && $claim->execution_appointment_id === $appointmentId;
        }
        if ($row->source_record_type === 'site.manual-ncr-deadline') {
            $ncr = $this->manualNcrs->ncr($row->source_record_id);
            $revision = $ncr === null ? null : $this->manualNcrs->latestDeadlineRevision($ncr->id);
            $effectiveDeadline = $revision->revised_deadline_at ?? $ncr?->deadline_at;
            $effectiveVersion = (int) ($revision->business_version ?? 1);

            return $ncr !== null && $row->category === 'overdue' && $ncr->state === 'open'
                && $effectiveVersion === (int) $row->source_business_version
                && $effectiveDeadline !== null && Carbon::parse($effectiveDeadline)->lessThan(now())
                && $account->company_id === $contract->awardedCompanyId
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.contractor-drawing-review') {
            $review = $this->drawings->reviewNotificationSource((string) $row->source_record_id);
            $isThirdRejectionEscalation = $row->system_notice_code === 'shop-drawing-third-rejection-escalation';

            return $review !== null
                && (int) $review->review_business_version === (int) $row->source_business_version
                && in_array($review->decision, ['rejected', 'revise-and-resubmit'], true)
                && $review->project_id === $contract->projectId
                && $review->contract_id === $contract->id
                && (int) $review->contract_business_version === $contract->businessVersion
                && $review->contractor_company_id === $contract->awardedCompanyId
                && ($isThirdRejectionEscalation
                    ? in_array($account->company_id, [$contract->awardedCompanyId, $contract->ownerCompanyId, $review->consultant_company_id], true)
                    : $account->company_id === $contract->awardedCompanyId);
        }
        if ($row->source_record_type === 'site.inspection-reassignment') {
            $reassignment = DB::table('site_inspection_reassignments')->where('id', $row->source_record_id)->first();
            $inspection = $reassignment === null ? null : $this->inspections->inspection($reassignment->inspection_request_id);
            $claim = $inspection === null ? null : $this->inspections->claimForRequest($inspection->id);
            $appointmentId = $this->contracts->activeExecutionAppointmentId(
                $account->company_id,
                $contract->projectId,
                $contract->id,
                now(),
            );

            return $reassignment !== null && $inspection !== null && $claim !== null && $inspection->state === 'claimed'
                && (int) $row->source_business_version === 1
                && (int) $reassignment->result_business_version === (int) $inspection->business_version
                && $reassignment->to_customer_account_id === $row->recipient_customer_account_id
                && $claim->customer_account_id === $row->recipient_customer_account_id
                && $appointmentId !== null && $reassignment->execution_appointment_id === $appointmentId
                && $claim->execution_appointment_id === $appointmentId
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.consultant-sla-breach') {
            $breach = DB::table('site_consultant_sla_breaches')->where('id', $row->source_record_id)->first();
            $inspection = $breach === null ? null : $this->inspections->inspection($breach->inspection_request_id);
            $claim = $inspection === null ? null : $this->inspections->claimForRequest($inspection->id);
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());
            $claimedForRecipient = $breach !== null && $breach->responsible_customer_account_id !== null
                && $breach->responsible_customer_account_id === $row->recipient_customer_account_id
                && $inspection?->state === 'claimed' && $claim?->customer_account_id === $row->recipient_customer_account_id
                && $claim->execution_appointment_id === $breach->execution_appointment_id;
            $unclaimedForCurrentCandidates = $breach !== null && $breach->responsible_customer_account_id === null
                && $inspection?->state === 'submitted' && $claim === null;

            return $breach !== null && $inspection !== null && (int) $row->source_business_version === 1
                && (int) $breach->business_version === 1
                && $breach->project_id === $contract->projectId && $breach->contract_id === $contract->id
                && (int) $breach->contract_business_version === $contract->businessVersion
                && $breach->inspection_request_id === $inspection->id
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion
                && $breach->responsible_company_id === $account->company_id
                && $breach->execution_appointment_id === $appointmentId && $appointmentId !== null
                && ($claimedForRecipient || $unclaimedForCurrentCandidates);
        }
        if ($row->source_record_type === 'site.manual-ncr-response') {
            $response = DB::table('site_manual_ncr_responses')->where('id', $row->source_record_id)->first();
            $ncr = $response === null ? null : $this->manualNcrs->ncr($response->ncr_id);
            $latestResponse = $ncr === null ? null : $this->manualNcrs->latestResponse($ncr->id);
            $reviewed = $ncr === null
                ? []
                : array_filter(
                    $this->manualNcrs->decisionsForNcr($ncr->id),
                    static fn (object $decision): bool => $decision->response_id === $response->id,
                );

            return $response !== null && $ncr !== null && $latestResponse !== null && $ncr->state === 'open'
                && $latestResponse->id === $response->id && $reviewed === []
                && (int) $response->business_version === (int) $row->source_business_version
                && $row->recipient_customer_account_id === $ncr->issued_by_customer_account_id
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.manual-ncr-decision') {
            $decision = DB::table('site_manual_ncr_decisions')->where('id', $row->source_record_id)->first();
            $ncr = $decision === null ? null : $this->manualNcrs->ncr($decision->ncr_id);
            $response = $ncr === null ? null : $this->manualNcrs->responseForNcr($decision->response_id, $ncr->id);
            $latestResponse = $ncr === null ? null : $this->manualNcrs->latestResponse($ncr->id);
            $expectedCategory = $decision?->decision === 'closed' ? 'approved'
                : ($decision?->decision === 'further-instructions' ? 'returned' : null);
            $expectedState = $decision?->decision === 'closed' ? 'closed' : 'open';

            return $decision !== null && $ncr !== null && $response !== null && $latestResponse !== null
                && $latestResponse->id === $response->id
                && (int) $decision->business_version === (int) $row->source_business_version
                && $response->submitted_by_customer_account_id === $row->recipient_customer_account_id
                && $row->category === $expectedCategory && $ncr->state === $expectedState
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion
                && $account->company_id === $contract->awardedCompanyId;
        }
        if ($row->source_record_type === 'site.ncr-response') {
            $response = $this->gradeDNcrs->response($row->source_record_id);
            $ncr = $response === null ? null : $this->gradeDNcrs->ncr($response->ncr_id);
            $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);

            return $response !== null && $ncr !== null && $inspection !== null && $inspection->state === 'rejected'
                && (int) $response->business_version === (int) $row->source_business_version
                && $ncr->issued_by_customer_account_id === $row->recipient_customer_account_id
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.inspection-grade') {
            $decision = $this->gradeDNcrs->decision($row->source_record_id);
            $ncr = $decision === null ? null : $this->gradeDNcrs->ncrForDecision($decision->id);
            $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);
            $latestNcrDecision = $ncr === null ? null : $this->gradeDNcrs->latestDecision($ncr->id);

            return $decision !== null && $ncr !== null && $inspection !== null && $inspection->state === 'rejected'
                && (int) $decision->business_version === (int) $row->source_business_version
                && $ncr->grade_d_decision_id === $decision->id && $inspection->grade_d_ncr_id === $ncr->id
                && $decision->project_id === $contract->projectId && $decision->contract_id === $contract->id
                && (int) $decision->contract_business_version === $contract->businessVersion
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion
                && $this->latestNcrDecisionLeavesNoticeOpen($latestNcrDecision, $ncr);
        }
        if ($row->source_record_type === 'site.inspection-grade-ab') {
            $decision = $this->inspections->gradeABDecision($row->source_record_id);
            $inspection = $decision === null ? null : $this->inspections->inspection($decision->inspection_request_id);
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);

            return $decision !== null && $inspection !== null && $inspection->state === 'accepted'
                && (int) $decision->business_version === (int) $row->source_business_version
                && $decision->inspection_request_id === $inspection->id
                && ($row->recipient_customer_account_id === $inspection->submitted_by_customer_account_id
                    || ($handover !== null && $row->recipient_customer_account_id === $handover->designatedOwnerProjectManagerId
                        && $account->company_id === $contract->ownerCompanyId))
                && $decision->project_id === $contract->projectId && $decision->contract_id === $contract->id
                && (int) $decision->contract_business_version === $contract->businessVersion
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.inspection-grade-c') {
            $decision = $this->inspections->gradeCDecision($row->source_record_id);
            $inspection = $decision === null ? null : $this->inspections->inspection($decision->inspection_request_id);
            $correction = $decision === null ? null : $this->inspections->inspection($decision->correction_inspection_request_id);
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);

            return $decision !== null && $inspection !== null && $correction !== null && $inspection->state === 'correction-required'
                && (int) $decision->business_version === (int) $row->source_business_version
                && $decision->inspection_request_id === $inspection->id && $decision->correction_inspection_request_id === $correction->id
                && $correction->predecessor_inspection_request_id === $inspection->id
                && ($row->recipient_customer_account_id === $inspection->submitted_by_customer_account_id
                    || ($handover !== null && $row->recipient_customer_account_id === $handover->designatedOwnerProjectManagerId
                        && $account->company_id === $contract->ownerCompanyId))
                && $decision->project_id === $contract->projectId && $decision->contract_id === $contract->id
                && (int) $decision->contract_business_version === $contract->businessVersion
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion
                && $correction->project_id === $contract->projectId && $correction->contract_id === $contract->id
                && (int) $correction->contract_business_version === $contract->businessVersion;
        }
        if ($row->source_record_type === 'site.ncr-decision') {
            $decision = $this->gradeDNcrs->ncrDecision($row->source_record_id);
            $ncr = $decision === null ? null : $this->gradeDNcrs->ncr($decision->ncr_id);
            $response = $ncr === null ? null : $this->gradeDNcrs->responseForNcr($decision->response_id, $ncr->id);
            $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);
            $latestDecision = $ncr === null ? null : $this->gradeDNcrs->latestDecision($ncr->id);

            return $decision !== null && $ncr !== null && $response !== null && $inspection !== null && $latestDecision !== null
                && $latestDecision->id === $decision->id && $inspection->state === 'rejected'
                && (int) $decision->business_version === (int) $row->source_business_version
                && $decision->response_id === $response->id && (int) $decision->response_business_version === (int) $response->business_version
                && $ncr->project_id === $contract->projectId && $ncr->contract_id === $contract->id
                && (int) $ncr->contract_business_version === $contract->businessVersion
                && $inspection->project_id === $contract->projectId && $inspection->contract_id === $contract->id
                && (int) $inspection->contract_business_version === $contract->businessVersion;
        }

        return $this->gradeDisputeActionNoticeIsCurrent($row, $contract);
    }

    private function gradeDisputeActionNoticeIsCurrent(object $row, SiteContractSnapshot $contract): bool
    {
        $action = DB::table('site_grade_dispute_actions')->where('id', $row->source_record_id)->first();
        $dispute = $action === null ? null : DB::table('site_grade_disputes')->where('id', $action->grade_dispute_id)->first();
        $inspection = $dispute === null ? null : $this->inspections->inspection($dispute->inspection_request_id);
        $originalDecision = $dispute === null ? null : match ($dispute->original_grade) {
            'C' => $this->inspections->gradeCDecision($dispute->original_decision_id),
            'D' => $this->gradeDNcrs->decision($dispute->original_decision_id),
            default => null,
        };
        if ($action === null || $dispute === null || $inspection === null || $originalDecision === null
            || $action->action_type !== 'decision' || ! in_array($action->decision_level, ['re', 'owner'], true)
            || (int) $action->business_version !== (int) $row->source_business_version
            || $action->grade_dispute_id !== $dispute->id || $dispute->inspection_request_id !== $inspection->id
            || (int) $originalDecision->business_version !== (int) $dispute->original_decision_business_version
            || $originalDecision->inspection_request_id !== $inspection->id
            || $row->recipient_customer_account_id !== $dispute->submitted_by_customer_account_id
            || ! in_array($inspection->state, ['correction-required', 'rejected'], true)
            || $dispute->project_id !== $contract->projectId || $dispute->contract_id !== $contract->id
            || (int) $dispute->contract_business_version !== $contract->businessVersion
            || $inspection->project_id !== $contract->projectId || $inspection->contract_id !== $contract->id
            || (int) $inspection->contract_business_version !== $contract->businessVersion) {
            return false;
        }

        if ($action->decision_level === 're') {
            return in_array($action->outcome, ['upheld', 'overturned'], true)
                && $action->source_record_type === 'inspection-grade'
                && $action->source_record_id === $dispute->original_decision_id
                && (int) $action->source_business_version === (int) $dispute->original_decision_business_version;
        }

        $escalation = $action->prior_action_id === null ? null
            : DB::table('site_grade_dispute_actions')->where('id', $action->prior_action_id)->first();
        $review = $escalation === null || $escalation->prior_action_id === null ? null
            : DB::table('site_grade_dispute_actions')->where('id', $escalation->prior_action_id)->first();

        return (bool) $action->is_final && $escalation !== null && $review !== null
            && $escalation->action_type === 'escalate' && $escalation->grade_dispute_id === $dispute->id
            && $escalation->source_record_type === 'site-grade-dispute-action'
            && $escalation->source_record_id === $review->id
            && (int) $escalation->source_business_version === (int) $review->business_version
            && $review->action_type === 'decision' && $review->decision_level === 're' && $review->outcome === 'upheld'
            && $review->grade_dispute_id === $dispute->id
            && $review->source_record_type === 'inspection-grade'
            && $review->source_record_id === $dispute->original_decision_id
            && (int) $review->source_business_version === (int) $dispute->original_decision_business_version
            && $action->source_record_type === 'site-grade-dispute-action'
            && $action->source_record_id === $escalation->id
            && (int) $action->source_business_version === (int) $escalation->business_version;
    }

    private function latestNcrDecisionLeavesNoticeOpen(?object $decision, object $ncr): bool
    {
        return $decision === null || ($decision->ncr_id === $ncr->id
            && is_numeric($decision->business_version) && (int) $decision->business_version > 0
            && $decision->decision === 'further-instructions');
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
