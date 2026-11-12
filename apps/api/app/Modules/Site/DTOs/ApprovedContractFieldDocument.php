<?php

namespace App\Modules\Site\DTOs;

/** Read-only Site-owned handoff for a current approved Contractor drawing. */
final readonly class ApprovedContractFieldDocument
{
    public function __construct(
        public string $discipline,
        public string $shopDrawingId,
        public int $shopDrawingBusinessVersion,
        public string $designDrawingId,
        public string $designRevisionId,
        public int $designRevisionBusinessVersion,
        public string $fileVersionId,
    ) {}
}
