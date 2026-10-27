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

    public function drawingForUpdate(string $drawingId): ?SiteContractorDrawingSnapshot
    {
        $drawing = DB::table('site_contractor_drawings')->where('id', $drawingId)->lockForUpdate()->first();

        return $drawing === null ? null : new SiteContractorDrawingSnapshot(
            $drawing->id,
            $drawing->project_id,
            $drawing->contract_id,
            (int) $drawing->contract_business_version,
            $drawing->contractor_company_id,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
            $drawing->file_version_id,
            $drawing->evidence_ref,
            $drawing->discipline,
            $drawing->status,
            (int) $drawing->business_version,
            (int) $drawing->record_version,
        );
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_contractor_drawing_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function createDrawing(array $drawing): void
    {
        DB::table('site_contractor_drawings')->insert($drawing);
    }

    public function createCommand(array $receipt): void
    {
        DB::table('site_contractor_drawing_commands')->insert($receipt);
    }

    public function approveForField(SiteContractorDrawingSnapshot $drawing, string $reviewerAccountId, string $reason, Carbon $at): bool
    {
        return DB::table('site_contractor_drawings')
            ->where('id', $drawing->id)
            ->where('status', 'submitted')
            ->where('business_version', $drawing->businessVersion)
            ->where('record_version', $drawing->recordVersion)
            ->update([
                'status' => 'approved-for-field',
                'reviewed_by_customer_account_id' => $reviewerAccountId,
                'review_reason' => $reason,
                'reviewed_at' => $at->toDateTimeString(),
                'business_version' => $drawing->businessVersion + 1,
                'record_version' => $drawing->recordVersion + 1,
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
