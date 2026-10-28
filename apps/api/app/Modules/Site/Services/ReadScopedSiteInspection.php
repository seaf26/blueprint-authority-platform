<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;

/** Builds a non-storage Site projection only after current actor/company/contract authority is re-established. */
final readonly class ReadScopedSiteInspection
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private SiteGradeDNcrRepository $gradeDNcrs,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $contractId, string $inspectionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $inspection = $this->inspections->inspection($inspectionId);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $inspection === null || $contract === null || $contract->projectId !== $projectId
            || $inspection->project_id !== $projectId || $inspection->contract_id !== $contractId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available' || (int) $inspection->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }

        $isContractor = $account->company_id === $contract->awardedCompanyId
            && $inspection->submitted_by_customer_account_id === $account->id
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.ir.submit', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::None, now(), ['contractor-site-engineer'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state));
        $claim = $this->inspections->claimForRequest($inspectionId);
        $isConsultant = $claim !== null && $claim->customer_account_id === $account->id && $claim->consultant_company_id === $account->company_id
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $projectId, $contractId, now()) !== null
            && collect(['site.ir.grade-a', 'site.ir.grade-b', 'site.ir.grade-c', 'site.ir.grade-d'])->contains(fn (string $permission): bool => $this->access->allows(new ScopedAccessRequest($account->id, $permission, ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state)));
        $ncr = $this->inspections->ncrForInspection($inspectionId);
        $isGradeDNcrManager = $ncr !== null && $account->company_id === $contract->awardedCompanyId
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.ncr.respond', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: $ncr->discipline, recordState: 'open'));
        $isGradeDNcrReviewer = $ncr !== null
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $projectId, $contractId, now()) !== null
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.ncr.close', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', discipline: $ncr->discipline, recordState: 'open'));
        if (! $isContractor && ! $isConsultant && ! $isGradeDNcrManager && ! $isGradeDNcrReviewer) {
            return ['status' => 'inaccessible'];
        }

        $data = [
            'ref' => $this->ref('inspection-request', $inspection->id, (int) $inspection->business_version),
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId],
            'workItemId' => $inspection->contract_work_item_id,
            'locationGrid' => $inspection->location_grid,
            'activity' => $inspection->activity,
            'inspectionType' => $inspection->inspection_type,
            'discipline' => $inspection->discipline,
            'state' => $inspection->state,
            'submittedAt' => $inspection->submitted_at === null ? null : Carbon::parse($inspection->submitted_at)->toISOString(),
            'dueAt' => $inspection->due_at === null ? null : Carbon::parse($inspection->due_at)->toISOString(),
            'drawingRef' => $this->ref('shop-drawing', $inspection->site_contractor_drawing_id, (int) $inspection->drawing_business_version),
            'evidenceFileVersionIds' => $this->fileIds($inspection->evidence_refs),
        ];
        if ($inspection->grade_d_ncr_id !== null) {
            $linkedNcr = $this->gradeDNcrs->ncr($inspection->grade_d_ncr_id);
            if ($linkedNcr === null || $linkedNcr->contract_id !== $contractId || $linkedNcr->project_id !== $projectId
                || (int) $linkedNcr->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'inaccessible'];
            }
            $data['linkedNcrRef'] = $this->ref('ncr', $linkedNcr->id, (int) $linkedNcr->business_version);
        }
        if ($inspection->linked_rfi_answer_id !== null) {
            if ((int) $inspection->linked_rfi_answer_business_version < 1) {
                return ['status' => 'inaccessible'];
            }
            $data['linkedRfiAnswerRef'] = $this->ref('site-rfi-answer', $inspection->linked_rfi_answer_id, (int) $inspection->linked_rfi_answer_business_version);
        }
        if ($isConsultant) {
            $data['claim'] = ['claimedAt' => $claim->claimed_at, 'recordVersion' => (int) $claim->record_version];
            $workItem = $this->contracts->workItemForSite($contractId, $inspection->contract_work_item_id, $contract->businessVersion);
            if ($workItem !== null && $workItem->contractedQuantity !== null) {
                $data['quantityLimit'] = [
                    'contractedQuantity' => $workItem->contractedQuantity,
                    'previouslyAcceptedQuantity' => $this->inspections->acceptedQuantityTotalForWorkItem($contractId, $contract->businessVersion, $workItem->id),
                    'remainingQuantity' => $this->inspections->remainingAcceptedQuantityForWorkItem($contractId, $contract->businessVersion, $workItem->id, $workItem->contractedQuantity),
                    'unit' => $workItem->unit,
                ];
            }
        }
        $decision = $this->inspections->gradeCDecisionForInspection($inspectionId) ?? $this->inspections->gradeDDecisionForInspection($inspectionId);
        if ($decision !== null) {
            $data['decision'] = ['ref' => $this->ref('inspection-grade', $decision->id, (int) $decision->business_version), 'reason' => $decision->reason, 'inspectedAt' => $decision->inspected_at, 'photoFileVersionIds' => $this->fileIds($decision->inspection_photo_evidence_refs)];
        }
        $gradeAB = $this->inspections->gradeABDecisionForInspection($inspectionId);
        $acceptedQuantity = $this->inspections->acceptedQuantityForInspection($inspectionId);
        if ($gradeAB !== null && $acceptedQuantity !== null) {
            $data['gradeOutcome'] = [
                'ref' => $this->ref('inspection-grade', $gradeAB->id, (int) $gradeAB->business_version),
                'grade' => $gradeAB->grade,
                'outcomeState' => $gradeAB->outcome_state,
                'conditionDescription' => $gradeAB->condition_description,
                'conditionStatus' => $gradeAB->condition_status,
                'acceptedQuantity' => [
                    'ref' => $this->ref('accepted-quantity', $acceptedQuantity->id, (int) $acceptedQuantity->business_version),
                    'verifiedQuantity' => (string) $acceptedQuantity->verified_quantity,
                    'unit' => $acceptedQuantity->unit,
                ],
            ];
        }
        if ($ncr !== null) {
            $response = $this->gradeDNcrs->latestResponse($ncr->id);
            $ncrDecision = $this->gradeDNcrs->latestDecision($ncr->id);
            $responseHasReview = $response !== null && $ncrDecision !== null && $ncrDecision->response_id === $response->id;
            $eligibleRedo = $isGradeDNcrReviewer && $response !== null
                ? $this->gradeDNcrs->acceptedGradeARedoForNcr($ncr->id, $ncrDecision?->redo_inspection_request_id, $contractId, $contract->businessVersion)
                : null;
            $canRespond = $isGradeDNcrManager && ($response === null || ($responseHasReview && $ncrDecision->decision === 'further-instructions'));
            $canClose = $isGradeDNcrReviewer && $response !== null && $ncrDecision?->decision !== 'closed' && $eligibleRedo !== null;
            $data['ncr'] = [
                'ref' => $this->ref('ncr', $ncr->id, (int) $ncr->business_version),
                'reason' => $ncr->reason,
                'issuedAt' => $ncr->issued_at,
                'photoFileVersionIds' => $this->fileIds($ncr->inspection_photo_evidence_refs),
                'responseRef' => $response === null ? null : $this->ref('ncr-response', $response->id, (int) $response->business_version),
                'responseEvidenceFileVersionIds' => $response === null ? [] : $this->fileIds($response->evidence_refs),
                'nextResponseBusinessVersion' => $canRespond ? ($response === null ? 1 : (int) $response->business_version + 1) : null,
                'canRespond' => $canRespond,
                'canReview' => $isGradeDNcrReviewer && $response !== null && ! $responseHasReview,
                'canClose' => $canClose,
                'state' => $ncrDecision?->decision === 'closed' ? 'closed' : 'open',
                'redoInspectionRef' => $eligibleRedo === null ? null : $this->ref('inspection-request', $eligibleRedo->inspection_id, (int) $eligibleRedo->inspection_business_version),
                'acceptedQuantityRef' => $eligibleRedo === null ? null : $this->ref('accepted-quantity', $eligibleRedo->quantity_id, (int) $eligibleRedo->quantity_business_version),
                'latestDecision' => $ncrDecision === null ? null : [
                    'ref' => $this->ref('ncr-decision', $ncrDecision->id, (int) $ncrDecision->business_version),
                    'responseRef' => $this->ref('ncr-response', $ncrDecision->response_id, (int) $ncrDecision->response_business_version),
                    'decision' => $ncrDecision->decision,
                    'reason' => $ncrDecision->reason,
                    'furtherInstructions' => $ncrDecision->further_instructions,
                    'redoInspectionRef' => $ncrDecision->redo_inspection_request_id === null ? null : $this->ref('inspection-request', $ncrDecision->redo_inspection_request_id, (int) $ncrDecision->redo_inspection_business_version),
                ],
            ];
        }
        if (($followUp = $this->followUp($inspection)) !== null) {
            $followUp['canResubmit'] = $isContractor && $followUp['state'] === 'correction-required';
            $data['correctionFollowUp'] = $followUp;
        }

        return ['status' => 'ready', 'data' => $data];
    }

    /** @return array<string,mixed>|null */
    private function followUp(object $inspection): ?array
    {
        $decision = $this->inspections->gradeCDecisionForInspection($inspection->id);
        if ($decision === null) {
            return null;
        }
        $followUp = $this->inspections->inspection($decision->correction_inspection_request_id);
        if ($followUp === null) {
            return null;
        }
        $evidence = $this->inspections->correctionEvidenceForInspection($followUp->id, (int) $followUp->business_version);

        return ['ref' => $this->ref('inspection-request', $followUp->id, (int) $followUp->business_version), 'state' => $followUp->state, 'evidenceFileVersionIds' => array_map(static fn (object $row): string => $row->file_version_id, $evidence)];
    }

    /** @return list<string> */
    private function fileIds(mixed $refs): array
    {
        $refs = is_string($refs) ? json_decode($refs, true) : $refs;
        if (! is_array($refs)) {
            return [];
        }

        return array_values(array_filter(array_map(static fn (mixed $ref): mixed => is_array($ref) ? ($ref['fileVersionId'] ?? null) : null, $refs), 'is_string'));
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
