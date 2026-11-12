<?php

namespace App\Modules\Tender\DTOs;

/** Immutable Tender publication fact for a single issued penalty-rules FileVersion. */
final readonly class IssuedTenderPenaltyRulesProvenance
{
    public function __construct(
        public string $projectId,
        public string $tenderPackageId,
        public int $packageBusinessVersion,
        public string $fileVersionId,
        public string $fileId,
        public string $objectVersionId,
        public string $checksumSha256,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $owningBusinessVersion,
        public string $lifecycle,
        public ?string $replacesFileVersionId,
    ) {}

    public function isExactIssuedPackageEvidence(): bool
    {
        return $this->projectId !== ''
            && $this->tenderPackageId !== ''
            && $this->packageBusinessVersion > 0
            && $this->fileVersionId !== ''
            && $this->fileId !== ''
            && $this->objectVersionId !== ''
            && preg_match('/^[a-f0-9]{64}$/D', $this->checksumSha256) === 1
            && $this->owningRecordType !== ''
            && $this->owningRecordId !== ''
            && $this->owningBusinessVersion > 0
            && $this->lifecycle === 'original'
            && $this->replacesFileVersionId === null;
    }
}
