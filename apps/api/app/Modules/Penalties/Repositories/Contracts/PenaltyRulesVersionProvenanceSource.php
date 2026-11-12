<?php

namespace App\Modules\Penalties\Repositories\Contracts;

use App\Modules\Penalties\DTOs\PenaltyRulesVersionProvenance;

/** Penalties-owned read-only source for one exact immutable rules-version provenance record. */
interface PenaltyRulesVersionProvenanceSource
{
    public function findExactForTenderPackage(string $tenderPackageId): ?PenaltyRulesVersionProvenance;
}
