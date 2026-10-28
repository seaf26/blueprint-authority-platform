<?php

namespace App\Modules\ControlledEvidence\DTOs;

/**
 * Exact immutable source requested by a future export delivery adapter.
 *
 * This is deliberately an internal authorization input: no HTTP response or storage delivery shape
 * has been approved for exports.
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
