<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractInspectionSlaReader;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Records the single currently-supported failed Grade C outcome; it never accepts quantity or creates an NCR. */
final readonly class RecordGradeCCorrection
{
    /** @var list<string> */
    private const ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractInspectionSlaReader $inspectionSla,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private RecordSiteNotification $notifications,
    ) {}

    /**
     * @param  array{command_id:string,inspection_id:string,inspection_business_version:int,contract_id:string,drawing_id:string,drawing_business_version:int,reason:string,photo_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $account = $currentAccount;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->siteIsAvailable($contract)) {
                return ['status' => 'inaccessible'];
            }
            $inspection = $this->inspections->inspectionForUpdate($input['inspection_id']);
            if ($inspection === null || $inspection->contract_id !== $contract->id || $inspection->project_id !== $contract->projectId
                || (int) $inspection->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'inaccessible'];
            }
            $claim = $this->inspections->claimForRequest($inspection->id);
            if ($claim === null || $claim->customer_account_id !== $account->id || $claim->consultant_company_id !== $account->company_id) {
                return ['status' => 'source-changed'];
            }
            if (! $this->authorized($account->id, $contract, $inspection->discipline)) {
                return ['status' => 'denied'];
            }
            if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
                return ['status' => 'release-required'];
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null) {
                return ['status' => 'denied'];
            }
            $sourceInspection = clone $inspection;
            $sourceInspection->business_version = $input['inspection_business_version'];
            $photos = $this->photos($input['photo_file_version_ids'], $sourceInspection, $contract, $account->id, $account->company_id);
            $drawing = $this->inspections->contractorDrawing($input['drawing_id']);
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            $workItem = $this->contracts->workItemForSite($contract->id, $inspection->contract_work_item_id, $contract->businessVersion);
            if ($handover === null || $workItem === null || (int) $inspection->contract_business_version !== $contract->businessVersion
                || $handover->handoverId !== $inspection->handover_id || $handover->revisionId !== $inspection->handover_revision_id
                || $handover->businessVersion !== (int) $inspection->handover_business_version || ! SiteDisciplineMap::covers($workItem->discipline, $inspection->discipline)
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId || ! $this->drawingIsCurrent($drawing, $inspection, $contract, $input)
                || ! $this->drawingEvidenceIsExact($drawing, $contract) || $photos === null) {
                return ['status' => 'source-changed'];
            }
            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->inspections->gradeCCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = $this->inspections->gradeCDecision($prior->grade_c_decision_id);
                $result = $this->historicalResult($prior->result);
                $savedPhotoRefs = $decision === null ? null : json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                $requestedPhotoRefs = array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos);
                if ($decision === null || $decision->inspection_request_id !== $inspection->id || $decision->contract_id !== $contract->id
                    || $decision->project_id !== $contract->projectId || $decision->inspected_by_customer_account_id !== $account->id
                    || $decision->site_contractor_drawing_id !== $input['drawing_id'] || (int) $decision->drawing_business_version !== $input['drawing_business_version']
                    || ! Json::sameValue($savedPhotoRefs, $requestedPhotoRefs)
                    || $inspection->state !== 'correction-required' || (int) $inspection->business_version !== $input['inspection_business_version'] + 1
                    || ($result['result_id'] ?? null) !== $decision->id
                    || ($result['correction_ir_ref']['recordId'] ?? null) !== $decision->correction_inspection_request_id) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($inspection->state !== 'claimed' || (int) $inspection->business_version !== $input['inspection_business_version']
                || $claim->customer_account_id !== $account->id || $claim->consultant_company_id !== $account->company_id) {
                return ['status' => 'source-changed'];
            }
            if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
                return ['status' => 'release-required'];
            }

            $correctionNumber = $this->inspections->nextInspectionNumberForContract($contract->id);
            $at = now();
            $slaTerms = $this->inspectionSla->siteInspectionSlaTermsForSite($contract->id, $contract->businessVersion);
            $dueAt = $slaTerms?->dueAtFor($workItem->inspectionClass, $at);
            $decisionId = (string) Str::uuid();
            $correctionId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $recordRef = $this->ref('inspection-request', $inspection->id, ((int) $inspection->business_version) + 1);
            $decisionRef = $this->ref('inspection-grade', $decisionId, 1);
            $correctionRef = $this->ref('inspection-request', $correctionId, 1);
            $result = [
                'result_id' => $decisionId,
                'event_id' => $eventId,
                'outcome' => 'committed',
                'warnings' => ['correction and linked new IR required'],
                'record_ref' => $recordRef,
                'operative_decision_ref' => $decisionRef,
                'correction_ir_ref' => $correctionRef,
                'correction_ir_number' => $correctionNumber,
            ];
            $this->inspections->createInspection([
                'id' => $correctionId, 'inspection_number' => $correctionNumber, 'predecessor_inspection_request_id' => $inspection->id,
                'grade_d_ncr_id' => $inspection->grade_d_ncr_id,
                'project_id' => $inspection->project_id, 'contract_id' => $inspection->contract_id,
                'contract_business_version' => $inspection->contract_business_version, 'handover_id' => $inspection->handover_id,
                'handover_revision_id' => $inspection->handover_revision_id, 'handover_business_version' => $inspection->handover_business_version,
                'contract_work_item_id' => $inspection->contract_work_item_id, 'site_contractor_drawing_id' => $inspection->site_contractor_drawing_id,
                'evidence_refs' => $inspection->evidence_refs, 'drawing_business_version' => $inspection->drawing_business_version,
                'location_grid' => $inspection->location_grid, 'activity' => $inspection->activity, 'discipline' => $inspection->discipline,
                'inspection_type' => $inspection->inspection_type, 'state' => 'correction-required',
                'submitted_by_customer_account_id' => $inspection->submitted_by_customer_account_id, 'submitted_at' => $at, 'due_at' => $dueAt,
                'business_version' => 1, 'record_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->inspections->createGradeCDecision([
                'id' => $decisionId, 'inspection_request_id' => $inspection->id, 'correction_inspection_request_id' => $correctionId,
                'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'contract_business_version' => $contract->businessVersion,
                'site_contractor_drawing_id' => $drawing->id, 'drawing_business_version' => $input['drawing_business_version'],
                'inspected_by_customer_account_id' => $account->id, 'consultant_company_id' => $account->company_id,
                'execution_appointment_id' => $appointmentId, 'reason' => $input['reason'],
                'inspection_photo_evidence_refs' => json_encode(array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos), JSON_THROW_ON_ERROR),
                'inspected_at' => $at, 'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            if (! $this->inspections->markCorrectionRequired($inspection, $at)) {
                throw new RuntimeException('The Site inspection state changed while Grade C was being recorded.');
            }
            $this->inspections->createGradeCCommand([
                'command_id' => $input['command_id'], 'grade_c_decision_id' => $decisionId, 'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.ir.grade-c', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $decisionId,
                'metadata' => json_encode(['inspectionRequestId' => $inspection->id, 'correctionInspectionRequestId' => $correctionId, 'appointmentId' => $appointmentId], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = [
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'execution-site-engineer'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ir.grade-c', 'result' => $decisionRef, 'recordRef' => $recordRef, 'correctionIrRef' => $correctionRef,
                    'evidenceRefs' => array_merge([$this->decodeEvidence($drawing->evidence_ref)], array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos))],
            ];
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'site.inspection-grade', 'aggregate_id' => $decisionId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->notifications->record(
                $eventId, $inspection->submitted_by_customer_account_id, $contract->projectId, $contract->id, 'returned', $inspection->activity,
                '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-inspection-history',
                'site.ir.submit', false, $inspection->discipline, $at, [
                    'record_type' => 'site.inspection-grade-c',
                    'record_id' => $decisionId,
                    'business_version' => 1,
                ],
            );

            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            $ownerAccountId = $handover?->designatedOwnerProjectManagerId;
            $owner = is_string($ownerAccountId) ? $this->authority->activeCustomerAccountForId($ownerAccountId) : null;
            if ($owner !== null && $owner->company_id === $contract->ownerCompanyId
                && $this->access->allows(new ScopedAccessRequest(
                    $owner->id, 'site.ncr.read', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None,
                    now(), ['owner-project-manager'], phase: 'Execution', discipline: $inspection->discipline, recordState: 'open',
                ))) {
                $this->notifications->record(
                    $eventId, $owner->id, $contract->projectId, $contract->id, 'returned', 'A Site inspection outcome was recorded.',
                    '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id,
                    'site.ncr.read', false, $inspection->discipline, $at, [
                        'record_type' => 'site.inspection-grade-c',
                        'record_id' => $decisionId,
                        'business_version' => 1,
                    ], 'site-grade-outcome-recorded',
                );
            }

            return ['status' => 'committed', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, 'site.ir.grade-c', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', discipline: $discipline, recordState: 'claimed'));
    }

    /** @param list<string> $requested
     * @return list<FileVersionMetadata>|null */
    private function photos(array $requested, object $inspection, SiteContractSnapshot $contract, string $actorId, string $companyId): ?array
    {
        $photos = [];
        foreach ($requested as $photo) {
            $version = $this->fileVersions->findOriginalVersionForOwner($photo, $contract->projectId, $companyId, 'inspection-evidence', $inspection->id, (int) $inspection->business_version, $contract->id);
            $scope = $version?->evidenceRef['scope'] ?? null;
            $owner = $version?->evidenceRef['owningBusinessVersion'] ?? null;
            if ($version === null || ! str_starts_with($version->mediaType, 'image/') || $version->uploaderActorId !== $actorId || ! is_array($scope) || ! is_array($owner)
                || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['companyId'] ?? null) !== $companyId || ($scope['contractId'] ?? null) !== $contract->id
                || ($owner['recordType'] ?? null) !== 'inspection-evidence' || ($owner['recordId'] ?? null) !== $inspection->id || (int) ($owner['businessVersion'] ?? 0) !== (int) $inspection->business_version) {
                return null;
            }
            $photos[] = $version;
        }

        return count($photos) === count($requested) && count(array_unique($requested)) === count($requested) ? $photos : null;
    }

    /** @param array{drawing_id:string,drawing_business_version:int} $input */
    private function drawingIsCurrent(?object $drawing, object $inspection, SiteContractSnapshot $contract, array $input): bool
    {
        if ($drawing === null || $drawing->id !== $inspection->site_contractor_drawing_id || $drawing->id !== $input['drawing_id'] || $drawing->contract_id !== $contract->id
            || $drawing->project_id !== $contract->projectId || $drawing->status !== 'approved-for-field' || $drawing->discipline !== $inspection->discipline
            || (int) $drawing->business_version !== $input['drawing_business_version'] || (int) $inspection->drawing_business_version !== $input['drawing_business_version'] || (int) $drawing->contract_business_version !== $contract->businessVersion) {
            return false;
        }

        $design = $this->designRevisions->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id);

        return $design !== null && SiteDisciplineMap::covers($design->discipline, $drawing->discipline);
    }

    private function drawingEvidenceIsExact(object $drawing, SiteContractSnapshot $contract): bool
    {
        $evidence = $this->decodeEvidence($drawing->evidence_ref);
        $owner = $evidence['owningBusinessVersion'] ?? null;
        if (! is_array($owner) || ! isset($owner['businessVersion']) || ! is_int($owner['businessVersion'])) {
            return false;
        }
        $version = $this->fileVersions->findOriginalVersionForOwner($drawing->file_version_id, $contract->projectId, $contract->awardedCompanyId, 'shop-drawing', $drawing->id, $owner['businessVersion'], $contract->id);

        return $version !== null && $version->uploaderCompanyId === $contract->awardedCompanyId && hash_equals(hash('sha256', json_encode($this->sortKeys($evidence), JSON_THROW_ON_ERROR)), hash('sha256', json_encode($this->sortKeys($version->evidenceRef), JSON_THROW_ON_ERROR)));
    }

    /** @return array<string,mixed> */
    private function decodeEvidence(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($value) ? $value : [];
    }

    /**
     * @param  array<mixed>  $value
     * @return array<mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$item) {
            if (is_array($item)) {
                $item = $this->sortKeys($item);
            }
        }
        unset($item);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.ir.grade-c', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Grade C result.');
        } $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
