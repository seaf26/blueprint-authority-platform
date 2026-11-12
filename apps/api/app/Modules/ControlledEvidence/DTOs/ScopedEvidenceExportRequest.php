<?php

namespace App\Modules\ControlledEvidence\DTOs;

/**
 * Exact immutable source requested by the single-file scoped stream.
 *
 * This internal input never exposes object-storage identifiers or locations.
 */
final readonly class ScopedEvidenceExportRequest
{
    public function __construct(
        public string $projectId,
        public string $fileVersionId,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $businessVersion,
        public ?string $contractId = null,
    ) {}
}
