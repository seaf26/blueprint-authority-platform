<?php

namespace App\Modules\Site\DTOs;

/** Site-owned mutable drawing projection used only inside the Site transaction boundary. */
final readonly class SiteContractorDrawingSnapshot
{
    public function __construct(
        public string $id,
        public string $seriesId,
        public int $seriesRevision,
        public ?string $parentReviewId,
        public string $projectId,
        public string $contractId,
        public int $contractBusinessVersion,
        public string $contractorCompanyId,
        public string $submittedByCustomerAccountId,
        public string $designDrawingId,
        public string $designRevisionId,
        public int $designRevisionBusinessVersion,
        public string $designFileVersionId,
        public string $fileVersionId,
        public string $evidenceRef,
        public string $discipline,
        public string $drawingNumber,
        public string $title,
        public string $status,
        public int $businessVersion,
        public int $recordVersion,
    ) {}
}
