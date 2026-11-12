<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Penalties\DTOs\PenaltyRulesProvenanceResolution;
use App\Modules\Penalties\DTOs\PenaltyRulesVersionProvenance;
use App\Modules\Penalties\Repositories\Contracts\PenaltyRulesVersionProvenanceSource;
use App\Modules\Tender\DTOs\IssuedTenderPenaltyRulesProvenance;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;

/**
 * Read-only, fail-closed provenance gate. This resolves Penalties-owned stored
 * version metadata against Tender's immutable issued FileVersion; it does not
 * create a rules version, authorize an actor, or activate any rule effect.
 */
final readonly class ResolvePenaltyRulesProvenance
{
    public function __construct(
        private PenaltyRulesVersionProvenanceSource $sources,
        private IssuedTenderDocumentsRepository $tender,
    ) {}

    public function resolve(string $tenderPackageId): PenaltyRulesProvenanceResolution
    {
        $mapping = $this->sources->findExactForTenderPackage($tenderPackageId);
        if ($mapping === null) {
            return PenaltyRulesProvenanceResolution::unavailable();
        }

        if (! $mapping->isWellFormed()) {
            return PenaltyRulesProvenanceResolution::unavailable();
        }

        $issued = $this->tender->findIssuedPenaltyRules($mapping->tenderPackageId);
        if ($issued === null || ! $issued->isExactIssuedPackageEvidence() || ! $this->matches($mapping, $issued)) {
            return PenaltyRulesProvenanceResolution::unavailable();
        }

        return PenaltyRulesProvenanceResolution::available($mapping);
    }

    private function matches(PenaltyRulesVersionProvenance $mapping, IssuedTenderPenaltyRulesProvenance $issued): bool
    {
        return $mapping->projectId === $issued->projectId
            && $mapping->tenderPackageId === $issued->tenderPackageId
            && $mapping->packageBusinessVersion === $issued->packageBusinessVersion
            && $mapping->issuedFileVersionId === $issued->fileVersionId
            && $mapping->issuedFileId === $issued->fileId
            && $mapping->issuedObjectVersionId === $issued->objectVersionId
            && $mapping->issuedChecksumSha256 === $issued->checksumSha256
            && $mapping->owningRecordType === $issued->owningRecordType
            && $mapping->owningRecordId === $issued->owningRecordId
            && $mapping->owningBusinessVersion === $issued->owningBusinessVersion;
    }
}
