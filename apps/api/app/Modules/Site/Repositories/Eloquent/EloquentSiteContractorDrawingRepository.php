<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\DTOs\SiteContractorDrawingSnapshot;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteContractorDrawingRepository implements SiteContractorDrawingRepository
{
    public function approvedForFieldForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_contractor_drawings')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('status', 'approved-for-field')
            ->orderBy('discipline')
            ->orderBy('drawing_number')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function submittedForReviewForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_contractor_drawings')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('status', 'submitted')
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function submittedForReviewForContractByIds(string $contractId, int $contractBusinessVersion, array $drawingIds): array
    {
        if ($drawingIds === []) {
            return [];
        }

        return DB::table('site_contractor_drawings')
            ->whereIn('id', $drawingIds)
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('status', 'submitted')
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function submittedDisputesForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_contractor_drawing_disputes as dispute')
            ->join('site_contractor_drawing_reviews as review', 'review.id', '=', 'dispute.review_id')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'dispute.drawing_id')
            ->where('dispute.contract_id', $contractId)
            ->where('dispute.contract_business_version', $contractBusinessVersion)
            ->where('dispute.status', 'submitted')
            ->where('review.contract_id', $contractId)
            ->where('review.contract_business_version', $contractBusinessVersion)
            ->whereColumn('review.business_version', 'dispute.review_business_version')
            ->whereColumn('review.drawing_id', 'dispute.drawing_id')
            ->whereColumn('review.project_id', 'dispute.project_id')
            ->whereColumn('drawing.id', 'dispute.drawing_id')
            ->whereColumn('drawing.project_id', 'dispute.project_id')
            ->whereColumn('drawing.contract_id', 'dispute.contract_id')
            ->whereColumn('drawing.contract_business_version', 'dispute.contract_business_version')
            ->whereColumn('drawing.contractor_company_id', 'dispute.submitted_by_company_id')
            ->whereColumn('drawing.status', 'review.decision')
            ->whereIn('review.decision', ['rejected', 'revise-and-resubmit'])
            ->orderBy('dispute.submitted_at')
            ->orderBy('dispute.id')
            ->get([
                'dispute.id as dispute_id',
                'dispute.business_version as dispute_business_version',
                'dispute.review_id',
                'dispute.review_business_version',
                'dispute.drawing_id',
                'dispute.project_id',
                'dispute.contract_id',
                'dispute.contract_business_version',
                'dispute.submitted_by_company_id',
                'dispute.reason as dispute_reason',
                'dispute.evidence_refs',
                'dispute.status as dispute_status',
                'dispute.submitted_at as dispute_submitted_at',
                'review.decision',
                'review.consultant_company_id',
                'review.business_version as current_review_business_version',
                'drawing.discipline',
                'review.series_id',
                'review.submitted_business_version',
                'drawing.business_version as current_drawing_business_version',
                'drawing.design_drawing_id',
                'drawing.design_revision_id',
                'drawing.design_revision_business_version',
                'drawing.design_file_version_id',
                'drawing.drawing_number',
                'drawing.title',
            ])
            ->all();
    }

    public function submittedDisputeEvidenceSourceForContract(string $contractId, int $contractBusinessVersion, string $disputeId, string $reviewId): ?object
    {
        return DB::table('site_contractor_drawing_disputes as dispute')
            ->join('site_contractor_drawing_reviews as review', 'review.id', '=', 'dispute.review_id')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'dispute.drawing_id')
            ->where('dispute.id', $disputeId)
            ->where('dispute.review_id', $reviewId)
            ->where('dispute.business_version', 1)
            ->where('dispute.contract_id', $contractId)
            ->where('dispute.contract_business_version', $contractBusinessVersion)
            ->where('dispute.status', 'submitted')
            ->where('review.contract_id', $contractId)
            ->where('review.contract_business_version', $contractBusinessVersion)
            ->whereColumn('review.business_version', 'dispute.review_business_version')
            ->whereColumn('review.drawing_id', 'dispute.drawing_id')
            ->whereColumn('review.project_id', 'dispute.project_id')
            ->whereColumn('drawing.project_id', 'dispute.project_id')
            ->whereColumn('drawing.contract_id', 'dispute.contract_id')
            ->whereColumn('drawing.contract_business_version', 'dispute.contract_business_version')
            ->whereColumn('drawing.contractor_company_id', 'dispute.submitted_by_company_id')
            ->whereColumn('drawing.status', 'review.decision')
            ->whereIn('review.decision', ['rejected', 'revise-and-resubmit'])
            ->first([
                'dispute.id as dispute_id',
                'dispute.business_version as dispute_business_version',
                'dispute.review_id',
                'dispute.drawing_id',
                'dispute.project_id',
                'dispute.contract_id',
                'dispute.contract_business_version',
                'dispute.submitted_by_company_id',
                'dispute.evidence_refs',
                'dispute.status as dispute_status',
                'review.business_version as review_business_version',
                'review.decision',
                'drawing.discipline',
                'review.series_id',
                'review.consultant_company_id',
                'review.submitted_business_version',
                'drawing.business_version as drawing_business_version',
                'drawing.design_drawing_id',
                'drawing.design_revision_id',
                'drawing.design_revision_business_version',
                'drawing.design_file_version_id',
            ]);
    }

    public function resubmissionOptionsForContract(string $contractId, int $contractBusinessVersion, string $contractorCompanyId): array
    {
        return DB::table('site_contractor_drawing_reviews as review')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'review.drawing_id')
            ->leftJoin('site_contractor_drawings as revision', 'revision.parent_review_id', '=', 'review.id')
            ->where('review.contract_id', $contractId)
            ->where('review.contract_business_version', $contractBusinessVersion)
            ->whereIn('review.decision', ['rejected', 'revise-and-resubmit'])
            ->where('drawing.contract_id', $contractId)
            ->where('drawing.contract_business_version', $contractBusinessVersion)
            ->where('drawing.contractor_company_id', $contractorCompanyId)
            ->whereColumn('drawing.status', 'review.decision')
            ->whereNull('revision.id')
            ->orderBy('review.series_revision')
            ->orderBy('review.decided_at')
            ->orderBy('review.id')
            ->get([
                'review.id as review_id',
                'review.business_version as review_business_version',
                'review.series_id',
                'review.decision',
                'review.reason',
                'review.series_revision',
                'drawing.discipline',
                'drawing.drawing_number',
                'drawing.title',
            ])
            ->all();
    }

    public function reviewNotificationSource(string $reviewId): ?object
    {
        return DB::table('site_contractor_drawing_reviews as review')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'review.drawing_id')
            ->where('review.id', $reviewId)
            ->first([
                'review.id as review_id', 'review.business_version as review_business_version',
                'review.project_id', 'review.contract_id', 'review.contract_business_version',
                'review.series_id', 'review.decision', 'review.consultant_company_id', 'drawing.contractor_company_id',
                'drawing.submitted_by_customer_account_id', 'drawing.discipline',
            ]);
    }

    public function negativeReviewHistoryForContract(string $contractId, int $contractBusinessVersion, string $contractorCompanyId): array
    {
        return DB::table('site_contractor_drawing_reviews as review')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'review.drawing_id')
            ->leftJoin('site_contractor_drawing_disputes as dispute', 'dispute.review_id', '=', 'review.id')
            ->where('review.contract_id', $contractId)
            ->where('review.contract_business_version', $contractBusinessVersion)
            ->whereIn('review.decision', ['rejected', 'revise-and-resubmit'])
            ->where('drawing.contract_id', $contractId)
            ->where('drawing.contract_business_version', $contractBusinessVersion)
            ->where('drawing.contractor_company_id', $contractorCompanyId)
            ->whereColumn('drawing.project_id', 'review.project_id')
            ->whereColumn('drawing.series_id', 'review.series_id')
            ->whereColumn('drawing.series_revision', 'review.series_revision')
            ->whereColumn('drawing.status', 'review.decision')
            ->orderBy('review.series_revision')
            ->orderBy('review.decided_at')
            ->orderBy('review.id')
            ->get([
                'drawing.id as drawing_id',
                'review.submitted_business_version as drawing_business_version',
                'review.id as review_id',
                'review.business_version as review_business_version',
                'review.series_id',
                'review.decision',
                'review.reason',
                'review.series_revision',
                'dispute.id as dispute_id',
                'dispute.status as dispute_status',
                'dispute.submitted_at as dispute_submitted_at',
                'drawing.file_version_id',
                'drawing.evidence_ref',
                'review.decided_at',
                'drawing.discipline',
                'drawing.drawing_number',
                'drawing.title',
            ])
            ->all();
    }

    public function negativeReviewCountForSeries(string $contractId, int $contractBusinessVersion, string $seriesId): int
    {
        return DB::table('site_contractor_drawing_reviews')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->where('series_id', $seriesId)
            ->whereIn('decision', ['rejected', 'revise-and-resubmit'])
            ->count();
    }

    public function drawingForUpdate(string $drawingId): ?SiteContractorDrawingSnapshot
    {
        $drawing = DB::table('site_contractor_drawings')->where('id', $drawingId)->lockForUpdate()->first();

        return $drawing === null ? null : new SiteContractorDrawingSnapshot(
            $drawing->id,
            $drawing->series_id,
            (int) $drawing->series_revision,
            $drawing->parent_review_id,
            $drawing->project_id,
            $drawing->contract_id,
            (int) $drawing->contract_business_version,
            $drawing->contractor_company_id,
            $drawing->submitted_by_customer_account_id,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
            $drawing->file_version_id,
            $drawing->evidence_ref,
            $drawing->discipline,
            $drawing->drawing_number,
            $drawing->title,
            $drawing->status,
            (int) $drawing->business_version,
            (int) $drawing->record_version,
        );
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_contractor_drawing_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function disputeForReviewForUpdate(string $reviewId): ?object
    {
        return DB::table('site_contractor_drawing_disputes')->where('review_id', $reviewId)->lockForUpdate()->first();
    }

    public function disputeCommandForUpdate(string $commandId): ?object
    {
        return DB::table('site_contractor_drawing_dispute_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reviewForUpdate(string $reviewId): ?object
    {
        return DB::table('site_contractor_drawing_reviews')->where('id', $reviewId)->lockForUpdate()->first();
    }

    public function revisionForParentReviewForUpdate(string $reviewId): ?object
    {
        return DB::table('site_contractor_drawings')->where('parent_review_id', $reviewId)->lockForUpdate()->first();
    }

    public function seriesDrawingForUpdate(string $contractId, string $discipline, string $drawingNumber): ?object
    {
        return DB::table('site_contractor_drawings')
            ->where('contract_id', $contractId)
            ->where('discipline', $discipline)
            ->where('drawing_number', $drawingNumber)
            ->lockForUpdate()
            ->first();
    }

    public function createDrawing(array $drawing): void
    {
        DB::table('site_contractor_drawings')->insert($drawing);
    }

    public function createCommand(array $receipt): void
    {
        DB::table('site_contractor_drawing_commands')->insert($receipt);
    }

    public function createDispute(array $dispute): void
    {
        DB::table('site_contractor_drawing_disputes')->insert($dispute);
    }

    public function createDisputeCommand(array $receipt): void
    {
        DB::table('site_contractor_drawing_dispute_commands')->insert($receipt);
    }

    public function recordReview(SiteContractorDrawingSnapshot $drawing, string $decision, string $reviewerAccountId, string $reason, Carbon $at): bool
    {
        return DB::table('site_contractor_drawings')
            ->where('id', $drawing->id)
            ->where('status', 'submitted')
            ->where('business_version', $drawing->businessVersion)
            ->where('record_version', $drawing->recordVersion)
            ->update([
                'status' => $decision,
                'reviewed_by_customer_account_id' => $reviewerAccountId,
                'review_reason' => $reason,
                'reviewed_at' => $at->toDateTimeString(),
                'business_version' => $drawing->businessVersion + 1,
                'record_version' => $drawing->recordVersion + 1,
                'updated_at' => $at->toDateTimeString(),
            ]) === 1;
    }

    public function createReview(array $review): void
    {
        DB::table('site_contractor_drawing_reviews')->insert($review);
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
