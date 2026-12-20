<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/** Builds a non-storage Site projection only after current actor/company/contract authority is re-established. */
final readonly class ReadScopedSiteInspection
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private SiteGradeDNcrRepository $gradeDNcrs,
        private SiteInspectionDeadline $deadlines,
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
        // Owner request 20 Dec 2026: the Resident Engineer hands requests out ("Send to engineer"), so they may open one
        // before or after an engineer takes it. Same check as handing out: an execution appointment and site.ir.claim as RE.
        $isResidentEngineer = $account->company_id !== $contract->awardedCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $projectId, $contractId, now()) !== null
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.ir.claim', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::Execution, now(), ['execution-resident-engineer'], phase: 'Execution', recordState: 'claimed'));
        if (! $isContractor && ! $isConsultant && ! $isGradeDNcrManager && ! $isGradeDNcrReviewer && ! $isResidentEngineer) {
            return ['status' => 'inaccessible'];
        }

        $correctionHistory = $this->correctionHistory($inspection, $contract);
        if ($correctionHistory === null) {
            return ['status' => 'inaccessible'];
        }
        if (($inspection->inspection_window_start_date === null) !== ($inspection->inspection_window_end_date === null)
            || ($inspection->inspection_window_start_date !== null
                && $inspection->inspection_window_end_date < $inspection->inspection_window_start_date)) {
            return ['status' => 'inaccessible'];
        }

        $clock = $this->deadlines->forInspection($inspection);
        $data = [
            'ref' => $this->ref('inspection-request', $inspection->id, (int) $inspection->business_version),
            'inspectionNumber' => $inspection->inspection_number === null ? null : (int) $inspection->inspection_number,
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId],
            'workItemId' => $inspection->contract_work_item_id,
            'locationGrid' => $inspection->location_grid,
            'inspectionWindow' => $inspection->inspection_window_start_date === null && $inspection->inspection_window_end_date === null
                ? null
                : ['startDate' => (string) $inspection->inspection_window_start_date, 'endDate' => (string) $inspection->inspection_window_end_date],
            'activity' => $inspection->activity,
            'inspectionType' => $inspection->inspection_type,
            'discipline' => $inspection->discipline,
            'state' => $inspection->state,
            'submittedAt' => $inspection->submitted_at === null ? null : Carbon::parse($inspection->submitted_at)->toISOString(),
            'dueAt' => $inspection->due_at === null ? null : Carbon::parse($inspection->due_at)->toISOString(),
            'originalDueAt' => $clock['originalDueAt']?->toISOString(),
            'adjustedDueAt' => $clock['adjustedDueAt']?->toISOString(),
            'drawingRef' => $this->ref('shop-drawing', $inspection->site_contractor_drawing_id, (int) $inspection->drawing_business_version),
            'evidenceFileVersionIds' => $this->fileIds($inspection->evidence_refs),
            'correctionHistory' => $correctionHistory,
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
            $gradeD = $this->inspections->gradeDDecisionForInspection($inspectionId);
            $history = $this->gradeDNcrHistory($ncr, $gradeD, $contract);
            if ($history === null) {
                return ['status' => 'inaccessible'];
            }
            $response = $this->gradeDNcrs->latestResponse($ncr->id);
            $ncrDecision = $this->gradeDNcrs->latestDecision($ncr->id);
            if (($response === null) !== ($history['responseHistory'] === [])
                || ($response !== null && $response->id !== $history['responseHistory'][array_key_last($history['responseHistory'])]['ref']['recordId'])
                || ($ncrDecision === null) !== ($history['decisionHistory'] === [])
                || ($ncrDecision !== null && $ncrDecision->id !== $history['decisionHistory'][array_key_last($history['decisionHistory'])]['ref']['recordId'])) {
                return ['status' => 'inaccessible'];
            }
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
                ...$history,
            ];
        }
        if (($followUp = $this->followUp($inspection, $contract)) !== null) {
            $followUp['canResubmit'] = $isContractor && $followUp['state'] === 'correction-required';
            $data['correctionFollowUp'] = $followUp;
        }

        return ['status' => 'ready', 'data' => $data];
    }

    /** @return array<string,mixed>|null */
    private function followUp(object $inspection, object $contract): ?array
    {
        $decision = $this->inspections->gradeCDecisionForInspection($inspection->id);
        if ($decision === null) {
            return null;
        }
        $followUp = $this->inspections->inspection($decision->correction_inspection_request_id);
        if ($followUp === null || ! $this->validCorrectionLink($inspection, $followUp, $decision, $contract)) {
            return [];
        }
        $evidence = $this->inspections->correctionEvidenceForInspection($followUp->id, (int) $followUp->business_version);

        return ['ref' => $this->ref('inspection-request', $followUp->id, (int) $followUp->business_version), 'state' => $followUp->state, 'evidenceFileVersionIds' => array_map(static fn (object $row): string => $row->file_version_id, $evidence)];
    }

    /** @return list<array<string,mixed>>|null */
    private function correctionHistory(object $inspection, object $contract): ?array
    {
        $seen = [];
        $root = $inspection;
        // A Grade D re-inspection points at the graded request only to name its NCR; its own correction history starts here.
        while ($root->predecessor_inspection_request_id !== null && ! $this->startsGradeDRedo($root)) {
            if (isset($seen[$root->id])) {
                return null;
            }
            $seen[$root->id] = true;
            $predecessor = $this->inspections->inspection($root->predecessor_inspection_request_id);
            $decision = $predecessor === null ? null : $this->inspections->gradeCDecisionForInspection($predecessor->id);
            if ($predecessor === null || $decision === null || ! $this->validCorrectionLink($predecessor, $root, $decision, $contract)) {
                return null;
            }
            $root = $predecessor;
        }
        if ($this->inspections->gradeCDecisionForCorrection($root->id) !== null) {
            return null;
        }

        // The reverse walk has its own cycle set; the forward pass must revisit those nodes once.
        $seen = [];
        $history = [];
        $current = $root;
        while (true) {
            if (isset($seen[$current->id])) {
                return null;
            }
            $seen[$current->id] = true;
            $gradeC = $this->inspections->gradeCDecisionForInspection($current->id);
            $gradeCEvidence = $gradeC === null ? null : $this->strictFileIds($gradeC->inspection_photo_evidence_refs);
            $gradeAB = $this->inspections->gradeABDecisionForInspection($current->id);
            $acceptedQuantity = $this->inspections->acceptedQuantityForInspection($current->id);
            $gradeD = $this->inspections->gradeDDecisionForInspection($current->id);
            $gradeDEvidence = $gradeD === null ? null : $this->strictFileIds($gradeD->inspection_photo_evidence_refs);
            $gradeDNcr = $gradeD === null ? null : $this->inspections->ncrForInspection($current->id);
            if ((int) $current->business_version < 1 || $current->project_id !== $contract->projectId
                || $current->contract_id !== $contract->id || (int) $current->contract_business_version !== $contract->businessVersion) {
                return null;
            }
            if (count(array_filter([$gradeC, $gradeAB, $gradeD])) > 1 || (($gradeAB === null) !== ($acceptedQuantity === null))) {
                return null;
            }
            if ($gradeC !== null && ($gradeC->inspection_request_id !== $current->id
                || $gradeC->project_id !== $current->project_id
                || $gradeC->contract_id !== $current->contract_id
                || (int) $gradeC->contract_business_version !== (int) $current->contract_business_version
                || $gradeC->site_contractor_drawing_id !== $current->site_contractor_drawing_id
                || (int) $gradeC->drawing_business_version !== (int) $current->drawing_business_version
                || (int) $gradeC->business_version < 1
                || $gradeCEvidence === null)) {
                return null;
            }
            if ($gradeAB !== null && ($gradeAB->inspection_request_id !== $current->id
                || $gradeAB->project_id !== $current->project_id
                || $gradeAB->contract_id !== $current->contract_id
                || (int) $gradeAB->contract_business_version !== (int) $current->contract_business_version
                || $gradeAB->contract_work_item_id !== $current->contract_work_item_id
                || $gradeAB->site_contractor_drawing_id !== $current->site_contractor_drawing_id
                || (int) $gradeAB->drawing_business_version !== (int) $current->drawing_business_version
                || (int) $gradeAB->business_version < 1
                || ! in_array($gradeAB->grade, ['A', 'B'], true)
                || ! in_array($gradeAB->outcome_state, ['accepted', 'accepted-with-conditions'], true)
                || $acceptedQuantity->grade_ab_decision_id !== $gradeAB->id
                || $acceptedQuantity->inspection_request_id !== $current->id
                || $acceptedQuantity->project_id !== $current->project_id
                || $acceptedQuantity->contract_id !== $current->contract_id
                || (int) $acceptedQuantity->contract_business_version !== (int) $current->contract_business_version
                || $acceptedQuantity->contract_work_item_id !== $current->contract_work_item_id
                || (int) $acceptedQuantity->business_version < 1)) {
                return null;
            }
            if ($gradeD !== null && ($gradeD->inspection_request_id !== $current->id
                || $gradeD->project_id !== $current->project_id
                || $gradeD->contract_id !== $current->contract_id
                || (int) $gradeD->contract_business_version !== (int) $current->contract_business_version
                || $gradeD->site_contractor_drawing_id !== $current->site_contractor_drawing_id
                || (int) $gradeD->drawing_business_version !== (int) $current->drawing_business_version
                || (int) $gradeD->business_version < 1
                || ! is_string($gradeD->reason) || trim($gradeD->reason) === ''
                || $gradeDEvidence === null
                || $gradeDNcr === null
                || $gradeDNcr->grade_d_decision_id !== $gradeD->id
                || $gradeDNcr->inspection_request_id !== $current->id
                || $gradeDNcr->project_id !== $current->project_id
                || $gradeDNcr->contract_id !== $current->contract_id
                || (int) $gradeDNcr->contract_business_version !== (int) $current->contract_business_version
                || $gradeDNcr->site_contractor_drawing_id !== $current->site_contractor_drawing_id
                || (int) $gradeDNcr->drawing_business_version !== (int) $current->drawing_business_version
                || (int) $gradeDNcr->business_version < 1)) {
                return null;
            }
            $history[] = [
                'ref' => $this->ref('inspection-request', $current->id, (int) $current->business_version),
                'inspectionNumber' => $current->inspection_number === null ? null : (int) $current->inspection_number,
                'predecessorRef' => null,
                'state' => $current->state,
                'gradeCDecision' => $gradeC === null ? null : [
                    'ref' => $this->ref('inspection-grade', $gradeC->id, (int) $gradeC->business_version),
                    'reason' => $gradeC->reason,
                    'evidenceFileVersionIds' => $gradeCEvidence,
                ],
                'gradeABOutcome' => $gradeAB === null ? null : [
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
                ],
                'gradeDDecision' => $gradeD === null ? null : [
                    'ref' => $this->ref('inspection-grade', $gradeD->id, (int) $gradeD->business_version),
                    'reason' => $gradeD->reason,
                    'evidenceFileVersionIds' => $gradeDEvidence,
                    'linkedNcrRef' => $this->ref('ncr', $gradeDNcr->id, (int) $gradeDNcr->business_version),
                ],
            ];
            if ($gradeC === null) {
                if ($this->inspections->gradeCDecisionForCorrection($current->id) !== null && $current->predecessor_inspection_request_id === null) {
                    return null;
                }
                break;
            }
            $followUp = $this->inspections->inspection($gradeC->correction_inspection_request_id);
            if ($followUp === null || ! $this->validCorrectionLink($current, $followUp, $gradeC, $contract)) {
                return null;
            }
            $current = $followUp;
        }

        foreach ($history as $index => &$entry) {
            $entry['predecessorRef'] = $index === 0 ? null : $history[$index - 1]['ref'];
        }
        unset($entry);

        return $history;
    }

    /** True when the request is the re-inspection of a Grade D NCR raised on its predecessor, not a Grade C correction. */
    private function startsGradeDRedo(object $inspection): bool
    {
        if ($inspection->grade_d_ncr_id === null || $inspection->predecessor_inspection_request_id === null) {
            return false;
        }
        $ncr = $this->inspections->ncrForInspection($inspection->predecessor_inspection_request_id);

        return $ncr !== null && $ncr->id === $inspection->grade_d_ncr_id
            && $this->inspections->gradeCDecisionForInspection($inspection->predecessor_inspection_request_id) === null;
    }

    private function validCorrectionLink(object $predecessor, object $followUp, object $decision, object $contract): bool
    {
        return $decision->inspection_request_id === $predecessor->id
            && $decision->correction_inspection_request_id === $followUp->id
            && $followUp->predecessor_inspection_request_id === $predecessor->id
            && $predecessor->state === 'correction-required'
            && $predecessor->project_id === $followUp->project_id
            && $predecessor->contract_id === $followUp->contract_id
            && (int) $predecessor->contract_business_version === (int) $followUp->contract_business_version
            && $predecessor->contract_id === $contract->id
            && $predecessor->project_id === $contract->projectId
            && (int) $predecessor->contract_business_version === $contract->businessVersion
            && $predecessor->handover_id === $followUp->handover_id
            && $predecessor->handover_revision_id === $followUp->handover_revision_id
            && (int) $predecessor->handover_business_version === (int) $followUp->handover_business_version
            && $predecessor->contract_work_item_id === $followUp->contract_work_item_id
            && $predecessor->site_contractor_drawing_id === $followUp->site_contractor_drawing_id
            && (int) $predecessor->drawing_business_version === (int) $followUp->drawing_business_version
            && $predecessor->grade_d_ncr_id === $followUp->grade_d_ncr_id
            && $predecessor->location_grid === $followUp->location_grid
            && $predecessor->activity === $followUp->activity
            && $predecessor->discipline === $followUp->discipline
            && $predecessor->inspection_type === $followUp->inspection_type
            && $predecessor->submitted_by_customer_account_id === $followUp->submitted_by_customer_account_id
            && $decision->project_id === $predecessor->project_id
            && $decision->contract_id === $predecessor->contract_id
            && (int) $decision->contract_business_version === (int) $predecessor->contract_business_version
            && $decision->site_contractor_drawing_id === $predecessor->site_contractor_drawing_id
            && (int) $decision->drawing_business_version === (int) $predecessor->drawing_business_version
            && ($claim = $this->inspections->claimForRequest($predecessor->id)) !== null
            && $decision->inspected_by_customer_account_id === $claim->customer_account_id
            && $decision->consultant_company_id === $claim->consultant_company_id
            && $decision->execution_appointment_id === $claim->execution_appointment_id
            && (int) $decision->business_version > 0;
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

    /** @return list<string>|null */
    private function strictFileIds(mixed $refs): ?array
    {
        if (is_string($refs)) {
            try {
                $refs = json_decode($refs, true, 512, JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                return null;
            }
        }
        if (! is_array($refs) || ! array_is_list($refs) || $refs === []) {
            return null;
        }
        $ids = [];
        foreach ($refs as $ref) {
            $id = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            if (! is_string($id) || ! preg_match('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i', $id)) {
                return null;
            }
            $ids[] = $id;
        }

        return count(array_unique($ids)) === count($ids) ? $ids : null;
    }

    /** @return list<string>|null */
    private function optionalStrictFileIds(mixed $refs): ?array
    {
        if (is_string($refs)) {
            try {
                $refs = json_decode($refs, true, 512, JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                return null;
            }
        }
        if (! is_array($refs) || ! array_is_list($refs)) {
            return null;
        }
        if ($refs === []) {
            return [];
        }

        return $this->strictFileIds($refs);
    }

    /** @return array{responseHistory:list<array<string,mixed>>,decisionHistory:list<array<string,mixed>>}|null */
    private function gradeDNcrHistory(object $ncr, ?object $gradeD, SiteContractSnapshot $contract): ?array
    {
        if ($gradeD === null || $ncr->grade_d_decision_id !== $gradeD->id
            || $ncr->inspection_request_id !== $gradeD->inspection_request_id
            || $ncr->project_id !== $gradeD->project_id || $ncr->contract_id !== $contract->id
            || $ncr->project_id !== $contract->projectId || (int) $ncr->contract_business_version !== $contract->businessVersion) {
            return null;
        }

        $responses = [];
        $responsesById = [];
        $lastResponseVersion = 0;
        foreach ($this->gradeDNcrs->responsesForNcr($ncr->id) as $response) {
            $version = (int) $response->business_version;
            $evidence = $this->strictFileIds($response->evidence_refs);
            if ($response->ncr_id !== $ncr->id || ! Str::isUuid($response->id) || $version < 1 || $version <= $lastResponseVersion
                || $response->submitted_by_company_id !== $contract->awardedCompanyId
                || ! is_string($response->action_taken) || trim($response->action_taken) === '' || $evidence === null) {
                return null;
            }
            try {
                $completedAt = Carbon::parse($response->completed_at)->toISOString();
                $submittedAt = Carbon::parse($response->submitted_at)->toISOString();
            } catch (\Throwable) {
                return null;
            }
            $entry = [
                'ref' => $this->ref('ncr-response', $response->id, $version),
                'actionTaken' => $response->action_taken,
                'completedAt' => $completedAt,
                'submittedAt' => $submittedAt,
                'evidenceFileVersionIds' => $evidence,
            ];
            $responses[] = $entry;
            $responsesById[$response->id] = $entry['ref'];
            $lastResponseVersion = $version;
        }

        $decisions = [];
        $lastDecisionVersion = 0;
        foreach ($this->gradeDNcrs->decisionsForNcr($ncr->id) as $decision) {
            $version = (int) $decision->business_version;
            $evidence = $this->optionalStrictFileIds($decision->evidence_refs);
            $responseRef = $responsesById[$decision->response_id] ?? null;
            if ($decision->ncr_id !== $ncr->id || ! Str::isUuid($decision->id) || $version < 1 || $version <= $lastDecisionVersion
                || $responseRef === null || $responseRef['businessVersion'] !== (int) $decision->response_business_version
                || ! in_array($decision->decision, ['further-instructions', 'closed'], true)
                || ! is_string($decision->reason) || trim($decision->reason) === ''
                || ! (is_string($decision->further_instructions) || $decision->further_instructions === null) || $evidence === null) {
                return null;
            }
            try {
                $decidedAt = Carbon::parse($decision->decided_at)->toISOString();
            } catch (\Throwable) {
                return null;
            }
            $redoRef = null;
            if ($decision->redo_inspection_request_id !== null) {
                $redoVersion = (int) $decision->redo_inspection_business_version;
                if (! Str::isUuid($decision->redo_inspection_request_id) || $redoVersion < 1) {
                    return null;
                }
                $redoRef = $this->ref('inspection-request', $decision->redo_inspection_request_id, $redoVersion);
            }
            $decisions[] = [
                'ref' => $this->ref('ncr-decision', $decision->id, $version),
                'responseRef' => $responseRef,
                'decision' => $decision->decision,
                'reason' => $decision->reason,
                'furtherInstructions' => $decision->further_instructions,
                'decidedAt' => $decidedAt,
                'evidenceFileVersionIds' => $evidence,
                'redoInspectionRef' => $redoRef,
            ];
            $lastDecisionVersion = $version;
        }

        return ['responseHistory' => $responses, 'decisionHistory' => $decisions];
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
