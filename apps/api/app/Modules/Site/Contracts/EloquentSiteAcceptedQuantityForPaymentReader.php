<?php

namespace App\Modules\Site\Contracts;

use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Site\DTOs\SiteAcceptedQuantityForPayment;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class EloquentSiteAcceptedQuantityForPaymentReader implements SiteAcceptedQuantityForPaymentReader
{
    public function __construct(private FileVersionRepository $fileVersions) {}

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
            // Approving a drawing advances its version; its file stays pinned to the version that was submitted.
            ->leftJoin('site_contractor_drawing_reviews as review', 'review.drawing_id', '=', 'drawing.id')
            ->where('quantity.id', $acceptedQuantityId)
            ->where('quantity.business_version', $businessVersion)
            ->where('quantity.contract_id', $contractId)
            ->whereColumn('decision.contract_id', 'quantity.contract_id')
            ->whereColumn('decision.contract_business_version', 'quantity.contract_business_version')
            ->whereColumn('decision.contract_work_item_id', 'quantity.contract_work_item_id')
            ->whereColumn('decision.inspection_request_id', 'quantity.inspection_request_id')
            ->whereColumn('decision.site_contractor_drawing_id', 'inspection.site_contractor_drawing_id')
            ->whereColumn('decision.drawing_business_version', 'inspection.drawing_business_version')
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
            'decision.condition_responsible_company_id', 'decision.condition_status', 'decision.consultant_company_id', 'decision.inspection_photo_evidence_refs',
            'quantity.contract_work_item_id', 'quantity.verified_quantity', 'quantity.unit', 'drawing.id as drawing_id', 'drawing.business_version as drawing_business_version',
            'drawing.contractor_company_id', 'drawing.file_version_id as drawing_file_version_id', 'drawing.evidence_ref as drawing_evidence_ref',
            'review.submitted_business_version as drawing_submitted_business_version',
        ]);

        if ($row === null) {
            return null;
        }

        try {
            $photos = json_decode((string) $row->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
            $drawingEvidence = json_decode((string) $row->drawing_evidence_ref, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        if (! is_array($photos) || ! array_is_list($photos)
            || ! $this->isExactEvidencePin(
                $drawingEvidence,
                (string) $row->drawing_file_version_id,
                (string) $row->project_id,
                (string) $row->contract_id,
                (string) $row->contractor_company_id,
                'shop-drawing',
                (string) $row->drawing_id,
                $row->drawing_submitted_business_version !== null ? (int) $row->drawing_submitted_business_version : (int) $row->drawing_business_version,
            )) {
            return null;
        }

        $photoFileVersionIds = [];
        $drawingFileVersionId = (string) $drawingEvidence['fileVersionId'];
        $photoFileVersionIds[$drawingFileVersionId] = true;
        $photoEvidenceRefs = [];
        foreach ($photos as $photo) {
            $photoOwner = is_array($photo) ? ($photo['owningBusinessVersion'] ?? null) : null;
            $photoBusinessVersion = is_array($photoOwner) && is_int($photoOwner['businessVersion'] ?? null)
                ? $photoOwner['businessVersion']
                : 0;
            if (! $this->isExactEvidencePin(
                $photo,
                null,
                (string) $row->project_id,
                (string) $row->contract_id,
                (string) $row->consultant_company_id,
                'inspection-evidence',
                (string) $row->inspection_request_id,
                $photoBusinessVersion,
            )) {
                return null;
            }

            $photoFileVersionId = (string) $photo['fileVersionId'];
            if (isset($photoFileVersionIds[$photoFileVersionId])) {
                return null;
            }
            $photoFileVersionIds[$photoFileVersionId] = true;
            $photoEvidenceRefs[] = $photo;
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
            array_merge([$drawingEvidence], $photoEvidenceRefs),
        );
    }

    private function isExactEvidencePin(
        mixed $evidence,
        ?string $expectedFileVersionId,
        string $projectId,
        string $contractId,
        string $companyId,
        string $ownerRecordType,
        string $ownerRecordId,
        int $ownerBusinessVersion,
    ): bool {
        if ($ownerBusinessVersion < 1
            || ! is_array($evidence)
            || ! is_string($evidence['fileVersionId'] ?? null)
            || $evidence['fileVersionId'] === ''
            || ($expectedFileVersionId !== null && $evidence['fileVersionId'] !== $expectedFileVersionId)
            || ! is_string($evidence['fileId'] ?? null)
            || $evidence['fileId'] === ''
            || ! is_string($evidence['objectVersionId'] ?? null)
            || $evidence['objectVersionId'] === ''
            || ! is_string($evidence['checksumSha256'] ?? null)
            || preg_match('/^[a-f0-9]{64}$/i', $evidence['checksumSha256']) !== 1) {
            return false;
        }

        $scope = $evidence['scope'] ?? null;
        $owner = $evidence['owningBusinessVersion'] ?? null;

        if (! is_array($scope) || ! is_array($owner)) {
            return false;
        }

        if (($scope['projectId'] ?? null) !== $projectId
            || ($scope['contractId'] ?? null) !== $contractId
            || ($scope['companyId'] ?? null) !== $companyId
            || ($owner['recordType'] ?? null) !== $ownerRecordType
            || ($owner['recordId'] ?? null) !== $ownerRecordId
            || ($owner['businessVersion'] ?? null) !== $ownerBusinessVersion) {
            return false;
        }

        $version = $this->fileVersions->findOriginalVersionForOwner(
            $evidence['fileVersionId'],
            $projectId,
            $companyId,
            $ownerRecordType,
            $ownerRecordId,
            $ownerBusinessVersion,
            $contractId,
        );

        return $version !== null
            && $version->lifecycle === 'original'
            && $version->replacesFileVersionId === null
            && $version->uploaderCompanyId === $companyId
            && $this->sameEvidence($evidence, $version->evidenceRef);
    }

    /** @param array<mixed> $evidence
     * @param  array<mixed>  $resolved
     */
    private function sameEvidence(array $evidence, array $resolved): bool
    {
        return $this->sortKeys($evidence) === $this->sortKeys($resolved);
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
        ksort($value);

        return $value;
    }
}
