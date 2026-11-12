<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\Site\DTOs\ApprovedContractFieldDocument;
use App\Modules\Site\DTOs\NotForSiteUseContractFieldDocument;
use Illuminate\Support\Facades\DB;

final readonly class EloquentApprovedContractFieldDocumentReader implements ApprovedContractFieldDocumentReader
{
    public function __construct(private ApprovedDesignRevisionReader $designs) {}

    /** @return list<ApprovedContractFieldDocument> */
    public function currentForContract(string $contractId, int $contractBusinessVersion): array
    {
        $documents = [];
        foreach ($this->drawingsForContract($contractId, $contractBusinessVersion, true) as $drawing) {
            if (! $this->isCurrentDesignSource($drawing)) {
                continue;
            }
            $documents[] = new ApprovedContractFieldDocument(
                $drawing->discipline,
                $drawing->id,
                (int) $drawing->business_version,
                $drawing->design_drawing_id,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->file_version_id,
            );
        }

        return $documents;
    }

    /** @return list<NotForSiteUseContractFieldDocument> */
    public function notForSiteUseHistoryForContract(string $contractId, int $contractBusinessVersion): array
    {
        $history = [];
        foreach ($this->drawingsForContract($contractId, $contractBusinessVersion, false) as $drawing) {
            $reason = $drawing->status === 'approved-for-field'
                ? ($this->isCurrentDesignSource($drawing) ? null : 'design-source-not-current')
                : $drawing->status;
            if ($reason === null) {
                continue;
            }
            $history[] = new NotForSiteUseContractFieldDocument(
                $drawing->discipline,
                $drawing->id,
                (int) $drawing->business_version,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->file_version_id,
                $reason,
            );
        }

        return $history;
    }

    /** @return iterable<object> */
    private function drawingsForContract(string $contractId, int $contractBusinessVersion, bool $approvedOnly): iterable
    {
        $query = DB::table('site_contractor_drawings as drawing')
            ->join('contracts as contract', 'contract.id', '=', 'drawing.contract_id')
            ->where('drawing.contract_id', $contractId)
            ->where('drawing.contract_business_version', $contractBusinessVersion)
            ->whereColumn('drawing.project_id', 'contract.project_id')
            ->whereColumn('drawing.contract_business_version', 'contract.business_version')
            ->orderBy('drawing.discipline')
            ->orderBy('drawing.submitted_at')
            ->orderBy('drawing.id');
        if ($approvedOnly) {
            $query->where('drawing.status', 'approved-for-field');
        }

        return $query->get([
            'drawing.project_id',
            'drawing.discipline',
            'drawing.id',
            'drawing.business_version',
            'drawing.design_drawing_id',
            'drawing.design_revision_id',
            'drawing.design_revision_business_version',
            'drawing.design_file_version_id',
            'drawing.file_version_id',
            'drawing.status',
            'drawing.series_id',
            'drawing.series_revision',
        ]);
    }

    private function isCurrentDesignSource(object $drawing): bool
    {
        return $this->designs->findCurrentApproved(
            $drawing->project_id,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
        ) !== null;
    }
}
