<?php

namespace App\Modules\Site\DTOs;

/** Read-only Site-owned historical drawing reference that must not be used as a field instruction. */
final readonly class NotForSiteUseContractFieldDocument
{
    public function __construct(
        public string $discipline,
        public string $shopDrawingId,
        public int $shopDrawingBusinessVersion,
        public string $designRevisionId,
        public int $designRevisionBusinessVersion,
        public string $fileVersionId,
        public string $reason,
    ) {}
}
