<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteInspectionRepository implements SiteInspectionRepository
{
    public function openForContract(string $projectId, string $contractId): array
    {
        return DB::table('site_inspection_requests as inspection')
            ->leftJoin('site_inspection_claims as claim', 'claim.inspection_request_id', '=', 'inspection.id')
            ->where('inspection.project_id', $projectId)
            ->where('inspection.contract_id', $contractId)
            ->whereIn('inspection.state', ['submitted', 'claimed'])
            ->where(fn ($query) => $query->where(fn ($submitted) => $submitted->where('inspection.state', 'submitted')->whereNull('claim.id'))
                ->orWhere(fn ($claimed) => $claimed->where('inspection.state', 'claimed')->whereNotNull('claim.id')))
            ->orderBy('inspection.submitted_at')
            ->orderBy('inspection.id')
            ->get(['inspection.*', 'claim.id as current_claim_id', 'claim.customer_account_id as current_assignee_account_id',
                'claim.consultant_company_id as current_assignee_company_id', 'claim.execution_appointment_id as current_appointment_id'])
            ->all();
    }

    public function openForProject(string $projectId): array
    {
        return DB::table('site_inspection_requests as inspection')
            ->leftJoin('site_inspection_claims as claim', 'claim.inspection_request_id', '=', 'inspection.id')
            ->where('inspection.project_id', $projectId)
            ->whereIn('inspection.state', ['submitted', 'claimed'])
            ->where(fn ($query) => $query->where(fn ($submitted) => $submitted->where('inspection.state', 'submitted')->whereNull('claim.id'))
                ->orWhere(fn ($claimed) => $claimed->where('inspection.state', 'claimed')->whereNotNull('claim.id')))
            ->orderBy('inspection.location_grid')
            ->orderBy('inspection.inspection_window_start_date')
            ->orderBy('inspection.id')
            ->get(['inspection.*'])
            ->all();
    }

    public function submittedByAccountForContract(string $projectId, string $contractId, string $customerAccountId): array
    {
        return DB::table('site_inspection_requests')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('submitted_by_customer_account_id', $customerAccountId)
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->get()
            ->all();
    }

    public function coordinationDecisionForCommand(string $commandId): ?object
    {
        return DB::table('site_ir_coordination_decisions')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function coordinationDecisionsForProject(string $projectId): array
    {
        return DB::table('site_ir_coordination_decisions')
            ->where('project_id', $projectId)
            ->orderBy('recorded_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function createCoordinationDecision(array $decision): void
    {
        DB::table('site_ir_coordination_decisions')->insert($decision);
    }

    public function claimForCommand(string $commandId): ?object
    {
        return DB::table('site_inspection_claims')->where('command_id', $commandId)->first();
    }

    public function claimForRequest(string $inspectionRequestId): ?object
    {
        return DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionRequestId)->first();
    }

    public function reassignmentForCommand(string $commandId): ?object
    {
        return DB::table('site_inspection_reassignments')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reassignmentEventForCommandForUpdate(string $commandId, string $inspectionId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'site.inspection-request')
            ->where('aggregate_id', $inspectionId)
            ->where('payload->causationId', $commandId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function inspectionForUpdate(string $inspectionId): ?object
    {
        return DB::table('site_inspection_requests')->where('id', $inspectionId)->lockForUpdate()->first();
    }

    public function inspection(string $inspectionId): ?object
    {
        return DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
    }

    public function gradeCDecisionForInspection(string $inspectionId): ?object
    {
        return DB::table('site_inspection_grade_c_decisions')->where('inspection_request_id', $inspectionId)->first();
    }

    public function gradeCDecision(string $decisionId): ?object
    {
        return DB::table('site_inspection_grade_c_decisions')->where('id', $decisionId)->first();
    }

    public function gradeDDecisionForInspection(string $inspectionId): ?object
    {
        return DB::table('site_inspection_grade_d_decisions')->where('inspection_request_id', $inspectionId)->first();
    }

    public function gradeABDecisionForInspection(string $inspectionId): ?object
    {
        return DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', $inspectionId)->first();
    }

    public function gradeABDecision(string $decisionId): ?object
    {
        return DB::table('site_inspection_grade_ab_decisions')->where('id', $decisionId)->first();
    }

    public function gradeDecisionOutboxMessage(string $decisionId): ?object
    {
        return DB::table('outbox_messages')
            ->where('aggregate_type', 'site.inspection-grade')
            ->where('aggregate_id', $decisionId)
            ->first();
    }

    public function acceptedQuantityForInspection(string $inspectionId): ?object
    {
        return DB::table('site_accepted_quantities')->where('inspection_request_id', $inspectionId)->first();
    }

    public function ncrForInspection(string $inspectionId): ?object
    {
        return DB::table('site_ncrs')->where('inspection_request_id', $inspectionId)->first();
    }

    public function activeGradeDRedoExistsForNcr(string $ncrId): bool
    {
        return DB::table('site_inspection_requests')
            ->where('grade_d_ncr_id', $ncrId)
            ->whereIn('state', ['submitted', 'claimed', 'correction-required'])
            ->exists();
    }

    public function correctionEvidenceForInspection(string $inspectionId, int $businessVersion): array
    {
        return DB::table('site_inspection_correction_evidence')
            ->where('inspection_request_id', $inspectionId)
            ->where('business_version', $businessVersion)
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function contractorDrawing(string $drawingId): ?object
    {
        return DB::table('site_contractor_drawings')->where('id', $drawingId)->first();
    }

    public function submissionCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_inspection_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function verifiedOutageCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_verified_outage_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function verifiedOutageForUpdate(string $outageId): ?object
    {
        return DB::table('site_verified_outages')->where('id', $outageId)->lockForUpdate()->first();
    }

    public function verifiedOutagesForContract(string $projectId, string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_verified_outages')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->orderBy('started_at')
            ->orderBy('ended_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function gradeCCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_inspection_grade_c_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function gradeDCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_inspection_grade_d_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function gradeABCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_inspection_grade_ab_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function gradeDisputeCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_grade_dispute_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function gradeDisputesForInspection(string $projectId, string $contractId, string $inspectionId, string $companyId): array
    {
        return DB::table('site_grade_disputes')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('inspection_request_id', $inspectionId)
            ->where('submitted_by_company_id', $companyId)
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(50)
            ->get()
            ->all();
    }

    public function correctionResubmissionCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_inspection_correction_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function gradeCDecisionForCorrection(string $inspectionRequestId): ?object
    {
        return DB::table('site_inspection_grade_c_decisions')
            ->where('correction_inspection_request_id', $inspectionRequestId)
            ->first();
    }

    public function inspectionExists(string $inspectionId): bool
    {
        return DB::table('site_inspection_requests')->where('id', $inspectionId)->exists();
    }

    public function nextInspectionNumberForContract(string $contractId): int
    {
        return ((int) DB::table('site_inspection_requests')->where('contract_id', $contractId)->max('inspection_number')) + 1;
    }

    public function createInspection(array $inspection): void
    {
        DB::table('site_inspection_requests')->insert($inspection);
    }

    public function createSubmissionCommand(array $receipt): void
    {
        DB::table('site_inspection_commands')->insert($receipt);
    }

    public function createVerifiedOutage(array $outage): void
    {
        DB::table('site_verified_outages')->insert($outage);
    }

    public function createVerifiedOutageCommand(array $receipt): void
    {
        DB::table('site_verified_outage_commands')->insert($receipt);
    }

    public function createGradeCDecision(array $decision): void
    {
        DB::table('site_inspection_grade_c_decisions')->insert($decision);
    }

    public function createGradeCCommand(array $receipt): void
    {
        DB::table('site_inspection_grade_c_commands')->insert($receipt);
    }

    public function createGradeDDecision(array $decision): void
    {
        DB::table('site_inspection_grade_d_decisions')->insert($decision);
    }

    public function createGradeABDecision(array $decision): void
    {
        DB::table('site_inspection_grade_ab_decisions')->insert($decision);
    }

    public function createAcceptedQuantity(array $quantity): void
    {
        DB::table('site_accepted_quantities')->insert($quantity);
    }

    public function createNcr(array $ncr): void
    {
        DB::table('site_ncrs')->insert($ncr);
    }

    public function createGradeDCommand(array $receipt): void
    {
        DB::table('site_inspection_grade_d_commands')->insert($receipt);
    }

    public function createGradeABCommand(array $receipt): void
    {
        DB::table('site_inspection_grade_ab_commands')->insert($receipt);
    }

    public function createGradeDispute(array $dispute): void
    {
        DB::table('site_grade_disputes')->insert($dispute);
    }

    public function createGradeDisputeCommand(array $receipt): void
    {
        DB::table('site_grade_dispute_commands')->insert($receipt);
    }

    public function acceptedQuantityTotalForWorkItem(string $contractId, int $contractBusinessVersion, string $workItemId): string
    {
        return (string) (DB::table('site_accepted_quantities')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('contract_work_item_id', $workItemId)
            ->sum('verified_quantity'));
    }

    public function remainingAcceptedQuantityForWorkItem(string $contractId, int $contractBusinessVersion, string $workItemId, string $contractedQuantity): string
    {
        $row = DB::table('site_accepted_quantities')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('contract_work_item_id', $workItemId)
            ->selectRaw('CAST(? AS DECIMAL(30, 9)) - COALESCE(SUM(verified_quantity), 0) AS remaining_quantity', [$contractedQuantity])
            ->first();

        return (string) ($row->remaining_quantity ?? $contractedQuantity);
    }

    public function quantityFitsContractTotal(string $contractId, int $contractBusinessVersion, string $workItemId, string $contractedQuantity, string $requestedQuantity): bool
    {
        $row = DB::table('site_accepted_quantities')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('contract_work_item_id', $workItemId)
            ->selectRaw('CAST(? AS DECIMAL(30, 9)) + COALESCE(SUM(verified_quantity), 0) <= CAST(? AS DECIMAL(30, 9)) AS quantity_fits', [$requestedQuantity, $contractedQuantity])
            ->first();

        return (bool) ($row->quantity_fits ?? false);
    }

    public function createCorrectionEvidence(array $evidence): void
    {
        DB::table('site_inspection_correction_evidence')->insert($evidence);
    }

    public function createCorrectionResubmissionCommand(array $receipt): void
    {
        DB::table('site_inspection_correction_commands')->insert($receipt);
    }

    public function createClaim(array $claim): void
    {
        DB::table('site_inspection_claims')->insert($claim);
    }

    public function createReassignment(array $reassignment): void
    {
        DB::table('site_inspection_reassignments')->insert($reassignment);
    }

    public function updateClaimAssignee(object $claim, string $accountId, string $companyId, string $appointmentId, int $nextVersion, Carbon $at): bool
    {
        return DB::table('site_inspection_claims')->where('id', $claim->id)->where('record_version', $claim->record_version)
            ->update(['customer_account_id' => $accountId, 'consultant_company_id' => $companyId,
                'execution_appointment_id' => $appointmentId, 'record_version' => $nextVersion,
                'updated_at' => $at->toDateTimeString()]) === 1;
    }

    public function updateInspectionAssignment(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')->where('id', $inspection->id)
            ->whereIn('state', ['submitted', 'claimed'])->where('record_version', $inspection->record_version)
            ->update(['state' => 'claimed', 'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1, 'updated_at' => $at->toDateTimeString()]) === 1;
    }

    public function markClaimed(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')
            ->where('id', $inspection->id)
            ->where('state', 'submitted')
            ->where('record_version', $inspection->record_version)
            ->update([
                'state' => 'claimed',
                'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function markCorrectionRequired(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')
            ->where('id', $inspection->id)
            ->where('state', 'claimed')
            ->where('record_version', $inspection->record_version)
            ->update([
                'state' => 'correction-required',
                'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function markRejected(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')
            ->where('id', $inspection->id)
            ->where('state', 'claimed')
            ->where('record_version', $inspection->record_version)
            ->update([
                'state' => 'rejected',
                'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function markAccepted(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')
            ->where('id', $inspection->id)
            ->where('state', 'claimed')
            ->where('record_version', $inspection->record_version)
            ->update([
                'state' => 'accepted',
                'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function markCorrectionResubmitted(object $inspection, Carbon $at): bool
    {
        return DB::table('site_inspection_requests')
            ->where('id', $inspection->id)
            ->where('state', 'correction-required')
            ->where('record_version', $inspection->record_version)
            ->update([
                'state' => 'submitted',
                'submitted_at' => $at->toDateTimeString(),
                'business_version' => ((int) $inspection->business_version) + 1,
                'record_version' => ((int) $inspection->record_version) + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function appendAudit(array $audit): void
    {
        DB::table('site_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }
}
