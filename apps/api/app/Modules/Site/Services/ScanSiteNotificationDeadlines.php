<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Ramsey\Uuid\Uuid;

/** Materializes one overdue notification per source deadline, with stable deduplication. */
final readonly class ScanSiteNotificationDeadlines
{
    private const CONTRACTOR_NCR_ROLES = ['contractor-site-manager'];

    private const CONSULTANT_INSPECTION_ROLES = ['execution-site-engineer'];

    public function __construct(
        private SiteContractSourceReader $contracts,
        private ScopedAccessGrantRepository $grants,
        private ScopedAccessPolicy $access,
        private RecordSiteNotification $notifications,
        private SiteInspectionDeadline $deadlines,
        private SiteInspectionResponseWindow $responseWindows,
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
            ->get(['action.id', 'action.title', 'action.owner_customer_account_id', 'action.due_date', 'action.business_version']);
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
                ['record_type' => 'site-meeting-action', 'record_id' => $action->id, 'business_version' => (int) $action->business_version],
            );
        }

        $inspections = DB::table('site_inspection_requests')
            ->where('contract_id', $contract->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_business_version', $contract->businessVersion)
            ->whereIn('state', ['submitted', 'claimed'])
            ->whereNotNull('due_at')
            ->get();
        foreach ($inspections as $inspection) {
            $clock = $this->deadlines->forInspection($inspection);
            $adjustedDueAt = $clock['adjustedDueAt'];
            if ($adjustedDueAt === null || ! $adjustedDueAt->lessThan($now)) {
                continue;
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($handover === null || $handover->handoverId !== $inspection->handover_id
                || $handover->revisionId !== $inspection->handover_revision_id
                || $handover->businessVersion !== (int) $inspection->handover_business_version) {
                continue;
            }

            $eventKey = 'overdue:inspection:'.$inspection->id.':'.$adjustedDueAt->toISOString();
            if ($inspection->state === 'submitted') {
                $this->notifications->record(
                    $eventKey,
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
                    ['record_type' => 'site.inspection-request', 'record_id' => $inspection->id, 'business_version' => (int) $inspection->business_version],
                );
            }

            $this->notifyConsultantInspectionOwners($inspection, $contract->projectId, $contract->id, $eventKey, $minutesUrl, $now);
            $responseWindow = $this->responseWindows->forInspection($inspection, $adjustedDueAt);
            $escalationDueAt = $responseWindow['endsAt'];
            if ($escalationDueAt->lessThan($now)) {
                $this->recordConsultantBreach(
                    $inspection,
                    $contract->awardedCompanyId,
                    $escalationDueAt,
                    $responseWindow['accountId'],
                    $now,
                );
            }
        }

        $ncrs = DB::table('site_manual_ncrs')
            ->where('contract_id', $contract->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_business_version', $contract->businessVersion)
            ->where('state', 'open')
            ->get(['id', 'description', 'discipline', 'deadline_at', 'business_version', 'origin', 'severity']);
        foreach ($ncrs as $ncr) {
            $deadlineRevision = DB::table('site_manual_ncr_deadline_revisions')
                ->where('ncr_id', $ncr->id)
                ->orderByDesc('business_version')
                ->first(['id', 'business_version', 'revised_deadline_at']);
            $effectiveDeadline = $deadlineRevision->revised_deadline_at ?? $ncr->deadline_at;
            if (! Carbon::parse($effectiveDeadline)->lessThan($now)) {
                continue;
            }
            $this->recordNcrDeadlineCandidateSource($contract, $ncr, $deadlineRevision, $effectiveDeadline, $now);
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
                    'overdue:ncr:'.$ncr->id.':'.$effectiveDeadline.':'.($deadlineRevision->business_version ?? 1),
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
                    ['record_type' => 'site.manual-ncr-deadline', 'record_id' => $ncr->id, 'business_version' => (int) ($deadlineRevision->business_version ?? 1)],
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

    private function recordNcrDeadlineCandidateSource(object $contract, object $ncr, ?object $revision, string $effectiveDeadline, Carbon $detectedAt): void
    {
        $deadlineBusinessVersion = $revision === null ? 1 : (int) $revision->business_version;
        $deadlineRecordType = $revision === null ? 'ncr-deadline' : 'ncr-deadline-revision';
        $deadlineRecordId = $revision === null ? (string) $ncr->id : (string) $revision->id;
        if ($deadlineBusinessVersion < 1) {
            return;
        }

        $eventId = Uuid::uuid5(
            Uuid::NAMESPACE_URL,
            'blueprint-authority:site.ncr.response-deadline-candidate:'.$ncr->id.':'.$deadlineRecordType.':'.$deadlineRecordId.':'.$deadlineBusinessVersion,
        )->toString();
        if ($this->outboxEventExists($eventId)) {
            return;
        }

        $occurredAt = $detectedAt->copy()->utc()->toISOString();
        $sourceRef = [
            'recordType' => $deadlineRecordType,
            'recordId' => $deadlineRecordId,
            'businessVersion' => $deadlineBusinessVersion,
        ];
        $eventType = 'site.ncr.response-deadline-candidate.recorded';
        $event = [
            'eventId' => $eventId,
            'eventType' => $eventType,
            'schemaVersion' => 1,
            'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
            'source' => $sourceRef,
            'scope' => ['projectId' => $contract->projectId, 'companyId' => $contract->awardedCompanyId, 'contractId' => $contract->id],
            'occurredAt' => $occurredAt,
            'recordedAt' => $occurredAt,
            'payload' => [
                'kind' => 'manual-ncr-response-deadline-candidate',
                'ncrRef' => ['recordType' => 'ncr', 'recordId' => (string) $ncr->id, 'businessVersion' => (int) $ncr->business_version],
                'deadlineRef' => $sourceRef,
                'contractBusinessVersion' => $contract->businessVersion,
                'origin' => (string) $ncr->origin,
                'severity' => (string) $ncr->severity,
                'originalDeadlineAt' => Carbon::parse($ncr->deadline_at)->utc()->toISOString(),
                'effectiveDeadlineAt' => Carbon::parse($effectiveDeadline)->utc()->toISOString(),
                'overdueDetectedAt' => $occurredAt,
            ],
        ];

        try {
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => $eventType,
                'schema_version' => 1,
                'aggregate_type' => 'site.manual-ncr-deadline',
                'aggregate_id' => (string) $ncr->id,
                'scope_company_id' => $contract->awardedCompanyId,
                'scope_project_id' => $contract->projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $occurredAt,
                'available_at' => $occurredAt,
                'created_at' => $occurredAt,
                'updated_at' => $occurredAt,
            ]);
        } catch (QueryException $exception) {
            if ($this->outboxEventExists($eventId)) {
                return;
            }

            throw $exception;
        }
    }

    /** @phpstan-impure */
    private function outboxEventExists(string $eventId): bool
    {
        return DB::table('outbox_messages')->where('event_id', $eventId)->exists();
    }

    private function notifyConsultantInspectionOwners(object $inspection, string $projectId, string $contractId, string $eventKey, string $targetPath, Carbon $at): void
    {
        $claim = DB::table('site_inspection_claims')->where('inspection_request_id', $inspection->id)->first();
        $appointment = $this->activeExecutionAppointment($projectId, $contractId, $at);
        if ($appointment === null || ($claim !== null && ($claim->execution_appointment_id !== $appointment->id
            || $claim->consultant_company_id !== $appointment->company_id))) {
            return;
        }

        $accountIds = $claim === null
            ? $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $appointment->company_id,
                $projectId,
                $contractId,
                'site.ir.claim',
                self::CONSULTANT_INSPECTION_ROLES,
                $at,
            )
            : [$claim->customer_account_id];

        foreach ($accountIds as $accountId) {
            if (! $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'site.ir.claim',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::Execution,
                $at,
                self::CONSULTANT_INSPECTION_ROLES,
                phase: 'Execution',
                discipline: $inspection->discipline,
            ))) {
                continue;
            }

            $this->notifications->record(
                $eventKey,
                $accountId,
                $projectId,
                $contractId,
                'overdue',
                $inspection->activity,
                $targetPath.'#site-inspection-history',
                'site.ir.claim',
                true,
                $inspection->discipline,
                $at,
                ['record_type' => 'site.inspection-request', 'record_id' => $inspection->id, 'business_version' => (int) $inspection->business_version],
            );
        }
    }

    private function recordConsultantBreach(
        object $inspection,
        string $scopeCompanyId,
        Carbon $escalationDueAt,
        ?string $responsibleAccountId,
        Carbon $evaluatedAt,
    ): void {
        DB::transaction(function () use ($inspection, $scopeCompanyId, $escalationDueAt, $responsibleAccountId, $evaluatedAt): void {
            $current = DB::table('site_inspection_requests')->where('id', $inspection->id)->lockForUpdate()->first();
            if ($current === null || ! in_array($current->state, ['submitted', 'claimed'], true)
                || $current->record_version !== $inspection->record_version) {
                return;
            }

            $clock = $this->deadlines->forInspection($current);
            $originalDueAt = $clock['originalDueAt'];
            $adjustedDueAt = $clock['adjustedDueAt'];
            $responseWindow = $adjustedDueAt === null ? null : $this->responseWindows->forInspection($current, $adjustedDueAt);
            if ($originalDueAt === null || $adjustedDueAt === null
                || $responseWindow === null
                || ! $responseWindow['endsAt']->equalTo($escalationDueAt)
                || $responseWindow['accountId'] !== $responsibleAccountId
                || ! $escalationDueAt->lessThan($evaluatedAt)) {
                return;
            }

            $appointment = $this->activeExecutionAppointment($current->project_id, $current->contract_id, $escalationDueAt);
            if ($appointment === null) {
                return;
            }

            $breachId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $recordedAt = $evaluatedAt;
            $inserted = DB::table('site_consultant_sla_breaches')->insertOrIgnore([
                'id' => $breachId,
                'inspection_request_id' => $current->id,
                'project_id' => $current->project_id,
                'contract_id' => $current->contract_id,
                'contract_business_version' => $current->contract_business_version,
                'execution_appointment_id' => $appointment->id,
                'responsible_company_id' => $appointment->company_id,
                'responsible_customer_account_id' => $responsibleAccountId,
                'submitted_at' => $current->submitted_at,
                'original_due_at' => $originalDueAt,
                'adjusted_due_at' => $adjustedDueAt,
                'escalation_due_at' => $escalationDueAt,
                'recorded_at' => $recordedAt,
                'business_version' => 1,
                'created_at' => $recordedAt,
                'updated_at' => $recordedAt,
            ]);
            if ($inserted !== 1) {
                return;
            }

            $recordRef = ['recordType' => 'consultant-sla-breach', 'recordId' => $breachId, 'businessVersion' => 1];
            $inspectionRef = ['recordType' => 'inspection-request', 'recordId' => $current->id, 'businessVersion' => (int) $current->business_version];
            $event = [
                'eventId' => $eventId,
                'eventType' => 'site.inspection.consultant-breach.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'evaluation' => ['kind' => 'supplied-source-deadline-evaluation', 'sourceContract' => 'site-contracts/v1', 'evaluatedAt' => $recordedAt->toISOString()],
                'source' => $recordRef,
                'scope' => ['projectId' => $current->project_id, 'companyId' => $scopeCompanyId, 'contractId' => $current->contract_id],
                'occurredAt' => $escalationDueAt->toISOString(),
                'recordedAt' => $recordedAt->toISOString(),
                'causation' => ['kind' => 'breach-recording', 'sourceRef' => $inspectionRef],
                'payload' => [
                    'kind' => 'inspection-breach',
                    'irRef' => $inspectionRef,
                    'breachRef' => $recordRef,
                    'submittedAt' => Carbon::parse($current->submitted_at)->toISOString(),
                    'originalDueAt' => $originalDueAt->toISOString(),
                    'adjustedDueAt' => $adjustedDueAt->toISOString(),
                    'escalationDueAt' => $escalationDueAt->toISOString(),
                    'responsibility' => 'Consultant',
                ],
            ];

            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => $event['eventType'],
                'schema_version' => 1,
                'aggregate_type' => 'site.consultant-sla-breach',
                'aggregate_id' => $breachId,
                'scope_company_id' => $scopeCompanyId,
                'scope_project_id' => $current->project_id,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $escalationDueAt,
                'created_at' => $recordedAt,
                'updated_at' => $recordedAt,
            ]);

            $recipientIds = $responsibleAccountId === null
                ? $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                    $scopeCompanyId,
                    $current->project_id,
                    $current->contract_id,
                    'site.ir.claim',
                    self::CONSULTANT_INSPECTION_ROLES,
                    $recordedAt,
                )
                : [$responsibleAccountId];
            foreach ($recipientIds as $recipientId) {
                if (! $this->access->allows(new ScopedAccessRequest(
                    (string) $recipientId,
                    'site.ir.claim',
                    ScopedGrantScope::contract($current->project_id, $current->contract_id),
                    AppointmentRequirement::Execution,
                    $recordedAt,
                    self::CONSULTANT_INSPECTION_ROLES,
                    phase: 'Execution',
                    discipline: $current->discipline,
                    recordState: $current->state,
                ))) {
                    continue;
                }

                $this->notifications->record(
                    'consultant-breach:'.$breachId,
                    (string) $recipientId,
                    $current->project_id,
                    $current->contract_id,
                    'overdue',
                    'A Site inspection response exceeded its four-hour window.',
                    '/dashboard/site/inspections/'.$current->id.'?projectId='.$current->project_id.'&contractId='.$current->contract_id,
                    'site.ir.claim',
                    true,
                    $current->discipline,
                    $recordedAt,
                    ['record_type' => 'site.consultant-sla-breach', 'record_id' => $breachId, 'business_version' => 1],
                    'site-inspection-sla-breach-recorded',
                );
            }
        }, 3);
    }

    private function activeExecutionAppointment(string $projectId, string $contractId, Carbon $at): ?object
    {
        $appointments = DB::table('execution_appointments')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->orderBy('id')
            ->limit(2)
            ->get(['id', 'company_id']);

        return $appointments->count() === 1 ? $appointments->first() : null;
    }
}
