<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;
use RuntimeException;

/** Transfers the current Consultant assignee under Resident Engineer authority within the current response window. */
final readonly class ReassignSiteInspection
{
    private const ACTOR_ROLES = ['execution-resident-engineer'];

    private const TARGET_ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private CustomerAccountRepository $accounts,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private SiteInspectionDeadline $deadlines,
        private SiteInspectionResponseWindow $responseWindows,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array{command_id:string,inspection_id:string,target_account_id:string,record_version:int} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, string $contractId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $contractId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
            if (! $this->access->allows(new ScopedAccessRequest(
                $actor->id, 'site.ir.claim', $scope, AppointmentRequirement::Execution, now(), self::ACTOR_ROLES,
                phase: 'Execution', recordState: 'claimed',
            ))) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode([
                'actorId' => $actor->id, 'contractId' => $contract->id, 'inspectionId' => $input['inspection_id'],
                'targetAccountId' => $input['target_account_id'], 'recordVersion' => $input['record_version'],
            ], JSON_THROW_ON_ERROR));
            $inspection = $this->inspections->inspectionForUpdate($input['inspection_id']);
            $claim = $inspection === null ? null : $this->inspections->claimForRequest($inspection->id);
            $isNewCommandSource = $inspection !== null && $inspection->state === 'claimed'
                && (int) $inspection->record_version === $input['record_version'];
            $isReplayCommandSource = $inspection !== null && $inspection->state === 'claimed'
                && (int) $inspection->record_version === $input['record_version'] + 1;
            if ($inspection === null || $inspection->contract_id !== $contract->id || $inspection->project_id !== $contract->projectId
                || (! $isNewCommandSource && ! $isReplayCommandSource) || $claim === null) {
                return ['status' => 'source-changed'];
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ((int) $inspection->contract_business_version !== $contract->businessVersion || $handover === null
                || $handover->handoverId !== $inspection->handover_id || $handover->revisionId !== $inspection->handover_revision_id
                || $handover->businessVersion !== (int) $inspection->handover_business_version
                || $claim->consultant_company_id !== $actor->company_id) {
                return ['status' => 'source-changed'];
            }
            $currentAppointmentId = $this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now());
            if ($currentAppointmentId === null || ($isNewCommandSource && $claim->execution_appointment_id !== $currentAppointmentId)) {
                return ['status' => 'source-changed'];
            }
            if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
                return ['status' => 'release-required'];
            }

            $target = $this->accounts->findWithCompany($input['target_account_id']);
            if ($target === null || $target->status !== 'active' || $target->company_id !== $claim->consultant_company_id
                || ($isNewCommandSource && $target->id === $actor->id)
                || ($isNewCommandSource && $target->id === $claim->customer_account_id)
                || ($isReplayCommandSource && $target->id !== $claim->customer_account_id)
                || ! $this->access->allows(new ScopedAccessRequest(
                    $target->id, 'site.ir.claim', $scope, AppointmentRequirement::Execution, now(), self::TARGET_ROLES,
                    phase: 'Execution', discipline: $inspection->discipline, recordState: 'claimed',
                ))) {
                return ['status' => 'target-unavailable'];
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($target->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null || $appointmentId !== $currentAppointmentId || ! $this->sourceIsCurrent($contract, $inspection, $handover)) {
                return ['status' => 'source-changed'];
            }
            $prior = $this->inspections->reassignmentForCommand($input['command_id']);
            if ($prior !== null) {
                if (! $isReplayCommandSource || $prior->inspection_request_id !== $inspection->id
                    || $prior->actor_customer_account_id !== $actor->id || $prior->to_customer_account_id !== $target->id
                    || (int) $prior->source_record_version !== $input['record_version']
                    || (int) $prior->result_record_version !== (int) $inspection->record_version
                    || $prior->execution_appointment_id !== $claim->execution_appointment_id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                try {
                    $priorResult = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $event = $this->inspections->reassignmentEventForCommandForUpdate($input['command_id'], $inspection->id);
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                $assignmentRef = is_array($priorResult) ? ($priorResult['assignmentRef'] ?? null) : null;
                $assignedTo = is_array($priorResult) && is_array($priorResult['assignedTo'] ?? null) ? $priorResult['assignedTo'] : [];
                if (! is_array($priorResult) || ($priorResult['outcome'] ?? null) !== 'committed'
                    || ! Json::sameValue($priorResult['inspectionRef'] ?? null, ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version])
                    || ! is_array($assignmentRef) || ! Json::sameValue($assignmentRef, ['recordType' => 'inspection-assignment', 'recordId' => $prior->id, 'businessVersion' => 1])
                    || ($assignedTo['accountId'] ?? null) !== $target->id || ! is_string($assignedTo['label'] ?? null)
                    || $event === null || $event->scope_company_id !== $actor->company_id
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $event->event_id
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $actor->id
                    || ($eventAttribution['organisationId'] ?? null) !== $actor->company_id
                    || ($eventAttribution['roleReference'] ?? null) !== 'execution-resident-engineer'
                    || ($eventBody['transition'] ?? null) !== 'site.ir.reassign'
                    || ! Json::sameValue($eventBody['result'] ?? null, ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version])
                    || ($eventBody['assignmentRef'] ?? null) !== $assignmentRef
                    || ($eventBody['assignedToAccountId'] ?? null) !== $target->id) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->historical($prior->result)];
            }
            if (! $isNewCommandSource) {
                return ['status' => 'source-changed'];
            }

            $adjustedDueAt = $this->deadlines->forInspection($inspection)['adjustedDueAt'];
            if ($adjustedDueAt === null) {
                return ['status' => 'window-unavailable'];
            }
            $responseWindow = $this->responseWindows->forInspection($inspection, $adjustedDueAt);
            if ($responseWindow['breached'] || now()->greaterThan($responseWindow['endsAt'])) {
                return ['status' => 'window-expired'];
            }

            $at = now();
            $nextRecordVersion = (int) $inspection->record_version + 1;
            $nextBusinessVersion = (int) $inspection->business_version + 1;
            if (! $this->inspections->updateInspectionAssignment($inspection, $at)
                || ! $this->inspections->updateClaimAssignee($claim, $target->id, $target->company_id, $appointmentId, (int) $claim->record_version + 1, $at)) {
                throw new RuntimeException('The Site inspection assignment changed during reassignment.');
            }

            $reassignmentId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $result = [
                'outcome' => 'committed', 'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => $nextBusinessVersion],
                'assignmentRef' => ['recordType' => 'inspection-assignment', 'recordId' => $reassignmentId, 'businessVersion' => 1],
                'assignedTo' => ['accountId' => $target->id, 'label' => $target->label], 'assignedAt' => $at->toISOString(),
            ];
            $this->inspections->createReassignment([
                'id' => $reassignmentId, 'inspection_request_id' => $inspection->id, 'command_id' => $input['command_id'],
                'command_fingerprint' => $fingerprint, 'actor_customer_account_id' => $actor->id,
                'from_customer_account_id' => $claim->customer_account_id, 'to_customer_account_id' => $target->id,
                'execution_appointment_id' => $appointmentId, 'source_record_version' => (int) $inspection->record_version,
                'result_business_version' => $nextBusinessVersion, 'result_record_version' => $nextRecordVersion,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'occurred_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.ir.reassign', 'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id, 'project_id' => $contract->projectId, 'record_id' => $inspection->id,
                'metadata' => json_encode(['assignmentId' => $reassignmentId, 'fromAccountId' => $claim->customer_account_id,
                    'toAccountId' => $target->id, 'appointmentId' => $appointmentId,
                    'submittedAt' => $inspection->submitted_at, 'dueAt' => $inspection->due_at,
                    'resultBusinessVersion' => $nextBusinessVersion, 'resultRecordVersion' => $nextRecordVersion], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $this->inspections->appendOutboxMessage($this->event($contract->projectId, $contract->id, $actor->id,
                $actor->company_id, $input['command_id'], $inspection->id, $nextBusinessVersion, $reassignmentId, $target->id, $eventId, $at));
            $this->notifications->record($eventId, $target->id, $contract->projectId, $contract->id, 'assigned',
                $inspection->activity, '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-inspection-'.$inspection->id,
                'site.ir.claim', true, $inspection->discipline, $at, [
                    'record_type' => 'site.inspection-reassignment',
                    'record_id' => $reassignmentId,
                    'business_version' => 1,
                ]);

            return ['status' => 'reassigned', 'result' => $result];
        }, 3);
    }

    private function sourceIsCurrent(object $contract, object $inspection, object $handover): bool
    {
        $item = $this->contracts->workItemForSite($contract->id, $inspection->contract_work_item_id, $contract->businessVersion);
        $drawing = $this->inspections->contractorDrawing($inspection->site_contractor_drawing_id);
        if ($item === null || ! SiteDisciplineMap::covers($item->discipline, $inspection->discipline)
            || $item->contractBusinessVersion !== $contract->businessVersion
            || $item->sourceFileVersionId !== $contract->termsFileVersionId
            || $drawing === null || $drawing->contract_id !== $contract->id || $drawing->project_id !== $contract->projectId
            || $drawing->contractor_company_id !== $contract->awardedCompanyId
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || $drawing->discipline !== $inspection->discipline || $drawing->status !== 'approved-for-field'
            || (int) $drawing->business_version !== (int) $inspection->drawing_business_version) {
            return false;
        }
        $design = $this->designRevisions->findCurrentApproved($contract->projectId, $drawing->design_drawing_id,
            $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id);
        if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $drawing->discipline)) {
            return false;
        }
        $evidence = is_string($drawing->evidence_ref) ? json_decode($drawing->evidence_ref, true) : $drawing->evidence_ref;
        $owner = is_array($evidence) ? ($evidence['owningBusinessVersion'] ?? null) : null;
        $evidenceVersion = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
        if (! is_int($evidenceVersion) || $evidenceVersion < 1) {
            return false;
        }
        $file = $this->fileVersions->findOriginalVersionForOwner($drawing->file_version_id, $contract->projectId,
            $contract->awardedCompanyId, 'shop-drawing', $drawing->id, $evidenceVersion, $contract->id);
        $fileEvidence = $file?->evidenceRef;
        if (! is_array($fileEvidence)) {
            return false;
        }
        $scope = $fileEvidence['scope'] ?? null;
        $fileOwner = $fileEvidence['owningBusinessVersion'] ?? null;

        return $file->id === $drawing->file_version_id && $file->uploaderCompanyId === $contract->awardedCompanyId
            && is_array($scope) && ($scope['projectId'] ?? null) === $contract->projectId
            && ($scope['companyId'] ?? null) === $contract->awardedCompanyId && ($scope['contractId'] ?? null) === $contract->id
            && is_array($fileOwner) && ($fileOwner['recordType'] ?? null) === 'shop-drawing'
            && ($fileOwner['recordId'] ?? null) === $drawing->id && (int) ($fileOwner['businessVersion'] ?? 0) === $evidenceVersion
            && $this->sameEvidence($evidence, $fileEvidence)
            && $item->contractBusinessVersion === $contract->businessVersion
            && $handover->handoverId === $inspection->handover_id;
    }

    /**
     * @param  array<string, mixed>  $right
     */
    private function sameEvidence(mixed $left, array $right): bool
    {
        if (is_string($left)) {
            $left = json_decode($left, true);
        }
        if (! is_array($left)) {
            return false;
        }

        return hash_equals(
            hash('sha256', json_encode($this->sortKeys($left), JSON_THROW_ON_ERROR)),
            hash('sha256', json_encode($this->sortKeys($right), JSON_THROW_ON_ERROR)),
        );
    }

    /**
     * @param  array<string, mixed>  $value  /
     * @return array<string, mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$item) {
            if (is_array($item)) {
                $item = $this->sortKeys($item);
            }
        }
        unset($item);
        ksort($value);

        return $value;
    }

    /**
     * @return array<string, mixed>
     */
    private function historical(string $result): array
    {
        $value = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($value)) {
            throw new RuntimeException('Invalid persisted Site inspection reassignment result.');
        }
        $value['outcome'] = 'historical-result';

        return $value;
    }

    /**
     * @return array<string, mixed>
     */
    private function event(string $projectId, string $contractId, string $actorId, string $companyId, string $commandId,
        string $inspectionId, int $version, string $reassignmentId, string $targetId, string $eventId, mixed $at): array
    {
        $ref = ['recordType' => 'inspection-request', 'recordId' => $inspectionId, 'businessVersion' => $version];
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'site-contract', 'version' => '1.0.0'], 'source' => $ref,
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId], 'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'execution-resident-engineer'],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ir.reassign', 'result' => $ref,
                'assignmentRef' => ['recordType' => 'inspection-assignment', 'recordId' => $reassignmentId, 'businessVersion' => 1],
                'assignedToAccountId' => $targetId, 'evidenceRefs' => []]];

        return ['id' => (string) Str::uuid(), 'event_id' => $event['eventId'], 'event_type' => $event['eventType'],
            'schema_version' => 2, 'aggregate_type' => 'site.inspection-request', 'aggregate_id' => $inspectionId,
            'scope_company_id' => $companyId, 'scope_project_id' => $projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at];
    }
}
