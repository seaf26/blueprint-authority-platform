<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Materializes only an explicit in-app intent; no provider or external delivery is invoked. */
final readonly class MaterializeInAppNotification implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'site.in-app-notification.v1';

    private const RFI_ASSIGNEE_ROLES = ['execution-site-engineer', 'execution-resident-engineer'];

    private const SYSTEM_NOTICE_TITLES = [
        'grade-d-ncr-recorded' => 'A Grade D NCR was recorded.',
        'grade-d-ncr-response-submitted' => 'A Contractor response was submitted for your Grade D NCR.',
        'meeting-action-completed' => 'A meeting action was completed.',
        'rfi-response-issued' => 'A response was issued for your Site RFI.',
        'site-team-change-approved' => 'The Consultant approved your proposed team member.',
        'site-team-change-rejected' => 'The Consultant returned your proposed team member request.',
    ];

    public function __construct(
        private WorkflowEventInbox $inbox,
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private SiteMeetingMinutesRepository $meetingMinutes,
        private SiteGradeDNcrRepository $gradeDNcrs,
        private SiteTeamApprovalRepository $teams,
        private RecordSiteNotification $notifications,
    ) {}

    public function eventTypes(): array
    {
        return ['communications.in-app.requested'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'communications.in-app.requested' && $event->schemaVersion === 1;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        $intent = $event->payload['in_app_notification'] ?? null;
        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $intent): void {
            $parsed = $this->parse($intent, $event);
            if ($parsed === null) {
                $this->attempt($event, null, null, 'failed', 'invalid-intent');

                return;
            }
            $contract = $this->contracts->contractForSite($parsed['contract_id']);
            $account = $this->authority->activeCustomerAccountForId($parsed['recipient_account_id']);
            $appointment = $parsed['requires_execution_appointment'] ? AppointmentRequirement::Execution : AppointmentRequirement::None;
            $roles = match ($parsed['source']['record_type']) {
                'site.inspection-grade' => [$parsed['recipient_role']],
                'site.team-change' => ['contractor-site-manager'],
                'site.rfi' => $parsed['category'] === 'assigned' ? self::RFI_ASSIGNEE_ROLES : [],
                'site.ncr-response' => ['execution-site-engineer'],
                default => [],
            };
            $sourceIsCurrent = $this->sourceIsCurrent($parsed, $contract, $account);
            $authorized = $sourceIsCurrent && $contract !== null && $account !== null
                && $contract->projectId === $parsed['project_id']
                && $contract->state === 'Active' && $contract->siteActivation === 'Available'
                && $contract->businessVersion === $parsed['contract_business_version']
                && $this->access->allows(new ScopedAccessRequest($account->id, $parsed['required_permission_id'], ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles === [] ? null : $roles, phase: 'Execution', discipline: $parsed['discipline'], recordState: $parsed['record_state']));
            if (! $authorized) {
                $this->attempt($event, $parsed['recipient_account_id'], $parsed['contract_id'], 'suppressed', 'current-authority-unavailable');

                return;
            }
            $this->notifications->record($parsed['source_event_key'], $parsed['recipient_account_id'], $parsed['project_id'], $parsed['contract_id'], $parsed['category'], $parsed['title'], $parsed['target_path'], $parsed['required_permission_id'], $parsed['requires_execution_appointment'], $parsed['discipline'], $event->occurredAt, $parsed['source'], $parsed['system_notice_code'] ?? null);
            $this->attempt($event, $parsed['recipient_account_id'], $parsed['contract_id'], 'materialized', null);
        });
    }

    /** @return array<string,mixed>|null */
    private function parse(mixed $intent, WorkflowOutboxMessagePublished $event): ?array
    {
        if (! is_array($intent)) {
            return null;
        }
        if (! $this->hasExpectedKeys($intent)
            || ! Str::isUuid($intent['source_event_key'] ?? null) || ! Str::isUuid($intent['recipient_account_id'] ?? null) || ! Str::isUuid($intent['project_id'] ?? null) || ! Str::isUuid($intent['contract_id'] ?? null)
            || ! is_int($intent['contract_business_version'] ?? null) || $intent['contract_business_version'] < 1 || ! is_array($intent['source'] ?? null)
            || ! $this->hasExactKeys($intent['source'], ['record_type', 'record_id', 'business_version'])
            || ! Str::isUuid($intent['source']['record_id'] ?? null) || ! is_string($intent['source']['record_type'] ?? null) || ! is_int($intent['source']['business_version'] ?? null) || $intent['source']['business_version'] < 1
            || ! in_array($intent['category'] ?? null, ['assigned', 'returned', 'approved', 'overdue'], true) || ! is_string($intent['title'] ?? null) || ! is_string($intent['target_path'] ?? null)
            || (! is_null($intent['system_notice_code'] ?? null) && (! is_string($intent['system_notice_code']) || (self::SYSTEM_NOTICE_TITLES[$intent['system_notice_code']] ?? null) !== $intent['title']))
            || ! is_string($intent['required_permission_id'] ?? null) || ! is_bool($intent['requires_execution_appointment'] ?? null) || (! is_null($intent['discipline'] ?? null) && ! is_string($intent['discipline'])) || ! is_string($intent['record_state'] ?? null)
            || ! in_array($intent['source']['record_type'], ['site.rfi', 'site-meeting-action', 'site.ncr-response', 'site.inspection-grade', 'site.team-change'], true) || $event->scopeProjectId !== $intent['project_id'] || $event->aggregateType !== ($intent['source']['record_type'] === 'site-meeting-action' ? 'site.meeting-action' : $intent['source']['record_type']) || $event->aggregateId !== $intent['source']['record_id']) {
            return null;
        }
        if ($intent['source']['record_type'] === 'site.team-change') {
            $approved = ($intent['system_notice_code'] ?? null) === 'site-team-change-approved';
            $expectedDecision = $approved ? 'approved' : 'rejected';
            $expectedCategory = $approved ? 'approved' : 'returned';
            $targetPath = '/dashboard/projects/'.$intent['project_id'].'/contracts/'.$intent['contract_id'].'/team#site-team-change-'.$intent['source']['record_id'];
            if (! in_array($intent['system_notice_code'] ?? null, ['site-team-change-approved', 'site-team-change-rejected'], true)
                || $intent['recipient_role'] !== 'contractor-site-manager' || $intent['required_permission_id'] !== 'site.team.change.request'
                || $intent['requires_execution_appointment'] !== false || $intent['discipline'] !== null || $intent['record_state'] !== 'Active'
                || $intent['category'] !== $expectedCategory || $intent['target_path'] !== $targetPath
                || $intent['title'] !== self::SYSTEM_NOTICE_TITLES[$intent['system_notice_code']]) {
                return null;
            }
            $intent['expected_decision'] = $expectedDecision;
        }
        if ($intent['source']['record_type'] === 'site-meeting-action'
            && ($intent['required_permission_id'] !== 'site.meeting.read' || $intent['requires_execution_appointment'] !== false
                || $intent['discipline'] !== null || $intent['record_state'] !== 'completed' || $intent['category'] !== 'approved'
                || ! is_array($intent['meeting_minutes'] ?? null) || ! $this->hasExactKeys($intent['meeting_minutes'], ['record_id', 'business_version'])
                || ! Str::isUuid($intent['meeting_minutes']['record_id'] ?? null) || ! is_int($intent['meeting_minutes']['business_version'] ?? null)
                || $intent['meeting_minutes']['business_version'] < 1)) {
            return null;
        }
        if ($intent['source']['record_type'] === 'site.ncr-response'
            && ($intent['required_permission_id'] !== 'site.ir.grade-d' || $intent['requires_execution_appointment'] !== true
                || ! is_string($intent['discipline']) || $intent['discipline'] === '' || $intent['record_state'] !== 'rejected' || $intent['category'] !== 'approved'
                || ! is_array($intent['ncr'] ?? null) || ! $this->hasExactKeys($intent['ncr'], ['record_id', 'business_version'])
                || ! Str::isUuid($intent['ncr']['record_id'] ?? null) || ! is_int($intent['ncr']['business_version'] ?? null)
                || $intent['ncr']['business_version'] < 1)) {
            return null;
        }
        if ($intent['source']['record_type'] === 'site.rfi') {
            $validAssignedIntent = $intent['category'] === 'assigned'
                && $intent['required_permission_id'] === 'site.rfi.receive'
                && $intent['requires_execution_appointment'] === true
                && $intent['discipline'] === null && $intent['record_state'] === 'routed';
            $validAnsweredIntent = $intent['category'] === 'approved'
                && $intent['required_permission_id'] === 'site.rfi.read'
                && $intent['requires_execution_appointment'] === false
                && is_string($intent['discipline']) && $intent['discipline'] !== ''
                && $intent['record_state'] === 'answered';
            if (! $validAssignedIntent && ! $validAnsweredIntent) {
                return null;
            }
        }
        if ($intent['source']['record_type'] === 'site.inspection-grade'
            && ($intent['required_permission_id'] !== 'site.ncr.read' || ! is_string($intent['discipline']) || $intent['discipline'] === ''
                || $intent['record_state'] !== 'open' || $intent['category'] !== 'returned'
                || ! is_string($intent['recipient_role'] ?? null) || ! in_array($intent['recipient_role'], ['execution-resident-engineer', 'contractor-site-manager', 'owner-project-manager'], true)
                || ! is_array($intent['ncr'] ?? null) || ! $this->hasExactKeys($intent['ncr'], ['record_id', 'business_version'])
                || ! Str::isUuid($intent['ncr']['record_id'] ?? null) || ! is_int($intent['ncr']['business_version'] ?? null) || $intent['ncr']['business_version'] < 1
                || ($intent['recipient_role'] === 'execution-resident-engineer') !== $intent['requires_execution_appointment'])) {
            return null;
        }

        return $intent;
    }

    /** @param array<string,mixed> $intent */
    private function hasExpectedKeys(array $intent): bool
    {
        $expected = ['category', 'contract_business_version', 'contract_id', 'discipline', 'project_id', 'recipient_account_id', 'record_state', 'required_permission_id', 'requires_execution_appointment', 'source', 'source_event_key', 'target_path', 'title'];
        if (array_key_exists('system_notice_code', $intent)) {
            $expected[] = 'system_notice_code';
        }
        if (($intent['source']['record_type'] ?? null) === 'site-meeting-action') {
            $expected[] = 'meeting_minutes';
        }
        if (($intent['source']['record_type'] ?? null) === 'site.ncr-response') {
            $expected[] = 'ncr';
        }
        if (($intent['source']['record_type'] ?? null) === 'site.inspection-grade') {
            $expected[] = 'ncr';
            $expected[] = 'recipient_role';
        }
        if (($intent['source']['record_type'] ?? null) === 'site.team-change') {
            $expected[] = 'recipient_role';
        }
        $keys = array_keys($intent);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    /** @param array<string,mixed> $value
     * @param  list<string>  $expected
     */
    private function hasExactKeys(array $value, array $expected): bool
    {
        $keys = array_keys($value);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    /** @param array<string,mixed> $intent */
    private function sourceIsCurrent(array $intent, ?object $contract, ?object $account): bool
    {
        if ($intent['source']['record_type'] === 'site.team-change') {
            $change = $this->teams->teamChange($intent['source']['record_id']);
            $review = $change === null ? null : $this->teams->currentReview($change->id);

            return $change !== null && $review !== null && $contract !== null && $account !== null
                && $change->project_id === $intent['project_id'] && $change->contract_id === $intent['contract_id']
                && $change->company_id === $contract->awardedCompanyId
                && $change->submitted_by_customer_account_id === $account->id
                && $account->company_id === $contract->awardedCompanyId
                && (int) $change->team_version === $intent['source']['business_version']
                && (int) $review->team_version === (int) $change->team_version
                && (int) $review->cv_version === (int) $change->cv_version
                && $review->decision === $change->state
                && $change->state === $intent['expected_decision'];
        }
        if ($intent['source']['record_type'] === 'site.rfi') {
            $source = $this->rfis->rfi($intent['source']['record_id']);
            if ($source === null || $contract === null || $account === null || $source->project_id !== $intent['project_id']
                || $source->contract_id !== $intent['contract_id'] || (int) $source->contract_business_version !== $intent['contract_business_version']
                || (int) $source->business_version !== $intent['source']['business_version']) {
                return false;
            }
            if ($intent['category'] === 'assigned') {
                $routes = $this->rfis->routes($source->id);
                $latestRoute = $routes === [] ? null : $routes[array_key_last($routes)];
                $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());

                return $source->state === 'routed' && $latestRoute !== null
                    && (int) $latestRoute->business_version === $intent['source']['business_version']
                    && $latestRoute->assigned_to_customer_account_id === $account->id
                    && $latestRoute->assigned_to_company_id === $account->company_id
                    && $appointmentId !== null && $latestRoute->execution_appointment_id === $appointmentId;
            }
            if ($intent['category'] === 'approved') {
                $answer = $this->rfis->answer($source->id);

                return $source->state === 'answered' && $source->submitted_by_customer_account_id === $account->id
                    && $answer !== null && $answer->issued_at !== null;
            }

            return false;
        }
        if ($intent['source']['record_type'] === 'site.ncr-response') {
            $response = $this->gradeDNcrs->response($intent['source']['record_id']);
            $ncr = $response === null ? null : $this->gradeDNcrs->ncr($response->ncr_id);
            $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);

            return $response !== null && $ncr !== null && $inspection !== null && $inspection->state === 'rejected'
                && $ncr->issued_by_customer_account_id === $intent['recipient_account_id']
                && (int) $response->business_version === $intent['source']['business_version']
                && $ncr->id === $intent['ncr']['record_id'] && (int) $ncr->business_version === $intent['ncr']['business_version']
                && $ncr->project_id === $intent['project_id'] && $ncr->contract_id === $intent['contract_id']
                && (int) $ncr->contract_business_version === $intent['contract_business_version']
                && $inspection->project_id === $intent['project_id'] && $inspection->contract_id === $intent['contract_id']
                && (int) $inspection->contract_business_version === $intent['contract_business_version'];
        }
        if ($intent['source']['record_type'] === 'site.inspection-grade') {
            $decision = $this->gradeDNcrs->decision($intent['source']['record_id']);
            $ncr = $decision === null ? null : $this->gradeDNcrs->ncrForDecision($decision->id);
            $inspection = $ncr === null ? null : $this->gradeDNcrs->inspectionForNcr($ncr->id);
            $latestNcrDecision = $ncr === null ? null : $this->gradeDNcrs->latestDecision($ncr->id);
            $handover = $contract === null ? null : $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($decision === null || $ncr === null || $inspection === null || $handover === null || $account === null
                || $inspection->state !== 'rejected' || (int) $decision->business_version !== $intent['source']['business_version']
                || $ncr->grade_d_decision_id !== $decision->id || $ncr->id !== $intent['ncr']['record_id'] || (int) $ncr->business_version !== $intent['ncr']['business_version']
                || $inspection->grade_d_ncr_id !== $ncr->id || $decision->project_id !== $intent['project_id'] || $decision->contract_id !== $intent['contract_id']
                || (int) $decision->contract_business_version !== $intent['contract_business_version'] || $ncr->project_id !== $intent['project_id'] || $ncr->contract_id !== $intent['contract_id']
                || (int) $ncr->contract_business_version !== $intent['contract_business_version'] || $inspection->project_id !== $intent['project_id'] || $inspection->contract_id !== $intent['contract_id']
                || (int) $inspection->contract_business_version !== $intent['contract_business_version'] || ! $this->latestNcrDecisionLeavesNoticeOpen($latestNcrDecision, $ncr)) {
                return false;
            }

            return match ($intent['recipient_role']) {
                'execution-resident-engineer' => $account->id === $handover->designatedResidentEngineerId,
                'contractor-site-manager' => $account->id === $handover->designatedContractorSiteManagerId && $contract->awardedCompanyId === $account->company_id,
                'owner-project-manager' => $account->id === $handover->designatedOwnerProjectManagerId && $contract->ownerCompanyId === $account->company_id,
                default => false,
            };
        }
        $action = $this->meetingMinutes->action($intent['source']['record_id']);
        $minutes = $action === null ? null : $this->meetingMinutes->minutes($action->meeting_minutes_id);

        return $action !== null && $minutes !== null && $action->state === 'completed'
            && $minutes->issued_by_customer_account_id === $intent['recipient_account_id']
            && (int) $action->business_version === $intent['source']['business_version']
            && (int) $action->meeting_minutes_business_version === (int) $minutes->business_version
            && $minutes->id === $intent['meeting_minutes']['record_id']
            && (int) $minutes->business_version === $intent['meeting_minutes']['business_version']
            && $minutes->project_id === $intent['project_id'] && $minutes->contract_id === $intent['contract_id']
            && (int) $minutes->contract_business_version === $intent['contract_business_version'];
    }

    private function latestNcrDecisionLeavesNoticeOpen(?object $decision, object $ncr): bool
    {
        return $decision === null || ($decision->ncr_id === $ncr->id
            && is_numeric($decision->business_version) && (int) $decision->business_version > 0
            && $decision->decision === 'further-instructions');
    }

    private function attempt(WorkflowOutboxMessagePublished $event, ?string $recipientId, ?string $contractId, string $outcome, ?string $failureCode): void
    {
        DB::table('in_app_notification_delivery_attempts')->insert(['id' => (string) Str::uuid(), 'event_id' => $event->eventId, 'recipient_customer_account_id' => $recipientId, 'contract_id' => $contractId, 'attempt_number' => $event->attempt, 'outcome' => $outcome, 'failure_code' => $failureCode, 'recorded_at' => now(), 'created_at' => now()]);
    }
}
