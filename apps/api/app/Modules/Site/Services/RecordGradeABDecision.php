<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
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

/** Records payable Grade A/B quantity against the exact signed Contract work item. */
final readonly class RecordGradeABDecision
{
    /** @var list<string> */
    private const ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private RecordSiteNotification $notifications,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     * @return array{status: string, result?: array<string, mixed>}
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
            if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
                return ['status' => 'release-required'];
            }
            $permission = 'site.ir.grade-'.strtolower($input['grade']);
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null || ! $this->access->allows(new ScopedAccessRequest(
                $account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution,
                now(), self::ROLES, phase: 'Execution', discipline: $inspection->discipline, recordState: 'claimed',
            ))) {
                return ['status' => 'denied'];
            }
            $sourceInspection = clone $inspection;
            $sourceInspection->business_version = $input['inspection_business_version'];
            $photos = $this->photos($input['photo_file_version_ids'], $sourceInspection, $contract, $account->id, $account->company_id);
            $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $inspection->contract_work_item_id, $contract->businessVersion);
            $drawing = $this->inspections->contractorDrawing($input['drawing_id']);
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($handover === null || $workItem === null || $workItem->contractedQuantity === null || $workItem->id !== $inspection->contract_work_item_id
                || $handover->handoverId !== $inspection->handover_id || $handover->revisionId !== $inspection->handover_revision_id
                || $handover->businessVersion !== (int) $inspection->handover_business_version || ! SiteDisciplineMap::covers($workItem->discipline, $inspection->discipline)
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId || ! $this->drawingIsCurrent($drawing, $inspection, $contract, $input)
                || ! $this->drawingEvidenceIsExact($drawing, $contract) || $photos === null) {
                return ['status' => 'source-changed'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $account->id, 'commandType' => 'site.ir.grade-'.$input['grade'], 'command' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->inspections->gradeABCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = $this->inspections->gradeABDecision($prior->grade_ab_decision_id);
                $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                $savedPhotoRefs = $decision === null ? null : json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                $requestedPhotoRefs = array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos);
                if ($decision === null || $decision->inspection_request_id !== $inspection->id || $decision->contract_id !== $contract->id
                    || $decision->inspected_by_customer_account_id !== $account->id || $decision->site_contractor_drawing_id !== $input['drawing_id']
                    || (int) $decision->drawing_business_version !== $input['drawing_business_version'] || $decision->grade !== $input['grade']
                    || ! Json::sameValue($savedPhotoRefs, $requestedPhotoRefs) || $decision->contract_work_item_id !== $workItem->id
                    || $inspection->state !== 'accepted' || (int) $inspection->business_version !== $input['inspection_business_version'] + 1
                    || ($result['result_id'] ?? null) !== $decision->id || ($result['record_ref']['recordId'] ?? null) !== $inspection->id
                    || ($result['operative_decision_ref']['recordId'] ?? null) !== $decision->id) {
                    return ['status' => 'source-changed'];
                }
                $result['outcome'] = 'historical-result';

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($inspection->state !== 'claimed' || (int) $inspection->business_version !== $input['inspection_business_version']
                || $claim->customer_account_id !== $account->id || $claim->consultant_company_id !== $account->company_id) {
                return ['status' => 'source-changed'];
            }
            if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
                return ['status' => 'release-required'];
            }
            // The current-version work-item row lock serializes quantity decisions for a signed item.
            if (! $this->inspections->quantityFitsContractTotal($contract->id, $contract->businessVersion, $workItem->id, $workItem->contractedQuantity, $input['verified_quantity'])) {
                return ['status' => 'quantity-exceeded'];
            }

            $at = now();
            $decisionId = (string) Str::uuid();
            $quantityId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $grade = $input['grade'];
            $transition = 'site.ir.grade-'.strtolower($grade);
            $outcomeState = $grade === 'B' ? 'accepted-with-conditions' : 'accepted';
            $recordRef = $this->ref('inspection-request', $inspection->id, ((int) $inspection->business_version) + 1);
            $decisionRef = $this->ref('inspection-grade', $decisionId, 1);
            $quantityRef = $this->ref('accepted-quantity', $quantityId, 1);
            $result = [
                'result_id' => $decisionId, 'event_id' => $eventId, 'outcome' => 'committed', 'grade' => $grade,
                'outcome_state' => $outcomeState, 'warnings' => $grade === 'B' ? ['condition remains visible'] : [],
                'record_ref' => $recordRef, 'operative_decision_ref' => $decisionRef, 'accepted_quantity_ref' => $quantityRef,
            ];
            $this->inspections->createGradeABDecision([
                'id' => $decisionId, 'inspection_request_id' => $inspection->id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'contract_work_item_id' => $workItem->id,
                'site_contractor_drawing_id' => $drawing->id, 'drawing_business_version' => $input['drawing_business_version'],
                'inspected_by_customer_account_id' => $account->id, 'consultant_company_id' => $account->company_id, 'execution_appointment_id' => $appointmentId,
                'grade' => $grade, 'outcome_state' => $outcomeState, 'reason' => $grade === 'A' ? null : $input['reason'],
                'condition_description' => $grade === 'B' ? $input['reason'] : null,
                'condition_responsible_company_id' => $grade === 'B' ? $contract->awardedCompanyId : null,
                'condition_status' => $grade === 'B' ? 'open' : null,
                'inspection_photo_evidence_refs' => json_encode(array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos), JSON_THROW_ON_ERROR),
                'inspected_at' => $at, 'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->inspections->createAcceptedQuantity([
                'id' => $quantityId, 'grade_ab_decision_id' => $decisionId, 'inspection_request_id' => $inspection->id, 'project_id' => $contract->projectId,
                'contract_id' => $contract->id, 'contract_business_version' => $contract->businessVersion, 'contract_work_item_id' => $workItem->id,
                'source_file_version_id' => $workItem->sourceFileVersionId, 'source_locator' => $workItem->sourceLocator,
                'contracted_quantity' => $workItem->contractedQuantity, 'verified_quantity' => $input['verified_quantity'], 'unit' => $workItem->unit,
                'accepted_by_customer_account_id' => $account->id, 'accepted_at' => $at, 'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            if (! $this->inspections->markAccepted($inspection, $at)) {
                throw new RuntimeException('The Site inspection state changed while Grade A/B was being recorded.');
            }
            $this->inspections->createGradeABCommand([
                'command_id' => $input['command_id'], 'grade_ab_decision_id' => $decisionId, 'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id,
                'project_id' => $contract->projectId, 'record_id' => $decisionId,
                'metadata' => json_encode(['inspectionRequestId' => $inspection->id, 'acceptedQuantityId' => $quantityId, 'appointmentId' => $appointmentId], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = [
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'execution-site-engineer'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $decisionRef, 'recordRef' => $recordRef,
                    'acceptedQuantityRef' => $quantityRef, 'conditionOpen' => $grade === 'B',
                    'evidenceRefs' => array_merge([$this->decodeEvidence($drawing->evidence_ref)], array_map(static fn (FileVersionMetadata $photo): array => $photo->evidenceRef, $photos))],
            ];
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'site.inspection-grade', 'aggregate_id' => $decisionId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->notifications->record(
                $eventId, $inspection->submitted_by_customer_account_id, $contract->projectId, $contract->id, 'approved', $inspection->activity,
                '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-inspection-history',
                'site.ir.submit', false, $inspection->discipline, $at, [
                    'record_type' => 'site.inspection-grade-ab',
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
                    $eventId, $owner->id, $contract->projectId, $contract->id, 'approved', 'A Site inspection outcome was recorded.',
                    '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id,
                    'site.ncr.read', false, $inspection->discipline, $at, [
                        'record_type' => 'site.inspection-grade-ab',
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

    /**
     * @param  list<string>  $requested
     * @return list<FileVersionMetadata>|null
     */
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
            || (int) $drawing->business_version !== $input['drawing_business_version'] || (int) $inspection->drawing_business_version !== $input['drawing_business_version']
            || (int) $drawing->contract_business_version !== $contract->businessVersion) {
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

        return $version !== null && $version->uploaderCompanyId === $contract->awardedCompanyId
            && hash_equals(hash('sha256', json_encode($this->sortKeys($evidence), JSON_THROW_ON_ERROR)), hash('sha256', json_encode($this->sortKeys($version->evidenceRef), JSON_THROW_ON_ERROR)));
    }

    /** @return array<string,mixed> */
    private function decodeEvidence(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($value) ? $value : [];
    }

    /**
     * @param  array<array-key, mixed>  $value
     * @return array<array-key, mixed>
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

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
