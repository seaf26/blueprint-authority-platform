<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Site\DTOs\SiteAcceptedQuantityForPayment;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteAcceptedQuantityForPaymentReader implements SiteAcceptedQuantityForPaymentReader
{
    public function listAcceptedQuantities(string $contractId, int $contractBusinessVersion): array
    {
        $rows = DB::table('site_accepted_quantities')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->orderBy('accepted_at')
            ->orderBy('id')
            ->get(['id', 'business_version']);

        $sources = [];
        foreach ($rows as $row) {
            $source = $this->findAcceptedQuantity($contractId, (string) $row->id, (int) $row->business_version);
            if ($source !== null) {
                $sources[] = $source;
            }
        }

        return $sources;
    }

    public function findAcceptedQuantity(string $contractId, string $acceptedQuantityId, int $businessVersion, bool $forUpdate = false): ?SiteAcceptedQuantityForPayment
    {
        $query = DB::table('site_accepted_quantities as quantity')
            ->join('site_inspection_grade_ab_decisions as decision', 'decision.id', '=', 'quantity.grade_ab_decision_id')
            ->join('site_inspection_requests as inspection', 'inspection.id', '=', 'quantity.inspection_request_id')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'decision.site_contractor_drawing_id')
            ->where('quantity.id', $acceptedQuantityId)
            ->where('quantity.business_version', $businessVersion)
            ->where('quantity.contract_id', $contractId)
            ->whereColumn('decision.contract_id', 'quantity.contract_id')
            ->whereColumn('decision.contract_business_version', 'quantity.contract_business_version')
            ->whereColumn('decision.contract_work_item_id', 'quantity.contract_work_item_id')
            ->whereColumn('decision.inspection_request_id', 'quantity.inspection_request_id')
            ->whereColumn('inspection.contract_id', 'quantity.contract_id')
            ->whereColumn('inspection.project_id', 'quantity.project_id')
            ->whereColumn('inspection.contract_work_item_id', 'quantity.contract_work_item_id')
            ->whereColumn('drawing.contract_id', 'quantity.contract_id')
            ->whereColumn('drawing.project_id', 'quantity.project_id')
            ->whereColumn('drawing.contract_business_version', 'quantity.contract_business_version')
            ->whereIn('decision.grade', ['A', 'B'])
            ->where('inspection.state', 'accepted');

        if ($forUpdate) {
            $query->lockForUpdate();
        }

        $row = $query->first([
            'quantity.id as quantity_id', 'quantity.business_version as quantity_business_version', 'quantity.project_id', 'quantity.contract_id',
            'quantity.contract_business_version', 'quantity.inspection_request_id', 'inspection.business_version as inspection_business_version',
            'decision.id as decision_id', 'decision.business_version as decision_business_version', 'decision.grade', 'decision.condition_description',
            'decision.condition_responsible_company_id', 'decision.condition_status', 'decision.inspection_photo_evidence_refs',
            'quantity.contract_work_item_id', 'quantity.verified_quantity', 'quantity.unit', 'drawing.evidence_ref as drawing_evidence_ref',
        ]);

        if ($row === null) {
            return null;
        }

        $photos = json_decode((string) $row->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        $drawingEvidence = json_decode((string) $row->drawing_evidence_ref, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($photos) || ! array_is_list($photos) || ! is_array($drawingEvidence) || ! isset($drawingEvidence['fileVersionId'])) {
            return null;
        }

        $condition = $row->grade === 'B' ? [
            'description' => $row->condition_description,
            'responsibleCompanyId' => $row->condition_responsible_company_id,
            'status' => $row->condition_status,
        ] : null;
        if ($row->grade === 'B' && ($condition['description'] === null || $condition['responsibleCompanyId'] === null || $condition['status'] !== 'open')) {
            return null;
        }

        return new SiteAcceptedQuantityForPayment(
            (string) $row->quantity_id,
            (int) $row->quantity_business_version,
            (string) $row->project_id,
            (string) $row->contract_id,
            (int) $row->contract_business_version,
            (string) $row->inspection_request_id,
            (int) $row->inspection_business_version,
            (string) $row->decision_id,
            (int) $row->decision_business_version,
            (string) $row->grade,
            (string) $row->contract_work_item_id,
            (string) $row->verified_quantity,
            (string) $row->unit,
            $condition,
            array_merge([$drawingEvidence], $photos),
        );
    }
}
