<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Site\DTOs\ApprovedContractFieldDocument;
use Illuminate\Support\Facades\DB;

final readonly class EloquentApprovedContractFieldDocumentReader implements ApprovedContractFieldDocumentReader
{
    /** @return list<ApprovedContractFieldDocument> */
    public function currentForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_contractor_drawings as drawing')
            ->join('contracts as contract', 'contract.id', '=', 'drawing.contract_id')
            ->where('drawing.contract_id', $contractId)
            ->where('drawing.contract_business_version', $contractBusinessVersion)
            ->where('drawing.status', 'approved-for-field')
            ->whereColumn('drawing.project_id', 'contract.project_id')
            ->whereColumn('drawing.contract_business_version', 'contract.business_version')
            ->orderBy('drawing.discipline')
            ->orderBy('drawing.id')
            ->get([
                'drawing.discipline',
                'drawing.id',
                'drawing.business_version',
                'drawing.design_revision_id',
                'drawing.design_revision_business_version',
                'drawing.file_version_id',
            ])
            ->map(static fn (object $drawing): ApprovedContractFieldDocument => new ApprovedContractFieldDocument(
                $drawing->discipline,
                $drawing->id,
                (int) $drawing->business_version,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->file_version_id,
            ))
            ->all();
    }
}
