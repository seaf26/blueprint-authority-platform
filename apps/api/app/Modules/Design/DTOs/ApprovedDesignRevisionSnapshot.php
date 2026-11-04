<?php

namespace App\Modules\Design\DTOs;

final readonly class ApprovedDesignRevisionSnapshot
{
    /** @param array<string,mixed> $evidenceRef */
    public function __construct(
        public string $projectId,
        public string $drawingId,
        public string $revisionId,
        public int $businessVersion,
        public string $discipline,
        public string $fileVersionId,
        public array $evidenceRef,
        public ?string $designSignerCustomerAccountId,
        public string $ceoDecisionCustomerAccountId,
    ) {}
}
