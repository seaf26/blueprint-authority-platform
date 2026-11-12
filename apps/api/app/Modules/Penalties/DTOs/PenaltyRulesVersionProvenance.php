<?php

namespace App\Modules\Penalties\DTOs;

/**
 * A provenance-only record read from Penalties' immutable version source.
 * It deliberately carries no formula, rate, threshold, amount, approval, or payment state.
 */
final readonly class PenaltyRulesVersionProvenance
{
    public function __construct(
        public string $projectId,
        public string $tenderPackageId,
        public int $packageBusinessVersion,
        public string $rulesRecordType,
        public string $rulesRecordId,
        public int $rulesBusinessVersion,
        public string $issuedFileVersionId,
        public string $issuedFileId,
        public string $issuedObjectVersionId,
        public string $issuedChecksumSha256,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $owningBusinessVersion,
    ) {}

    public function isWellFormed(): bool
    {
        return $this->projectId !== ''
            && $this->tenderPackageId !== ''
            && $this->packageBusinessVersion > 0
            && $this->rulesRecordType === 'penalty-rules'
            && $this->rulesRecordId !== ''
            && $this->rulesBusinessVersion > 0
            && $this->issuedFileVersionId !== ''
            && $this->issuedFileId !== ''
            && $this->issuedObjectVersionId !== ''
            && preg_match('/^[a-f0-9]{64}$/D', $this->issuedChecksumSha256) === 1
            && $this->owningRecordType !== ''
            && $this->owningRecordId !== ''
            && $this->owningBusinessVersion > 0;
    }
}
