<?php

namespace App\Modules\Contracts\Repositories\Contracts;

use App\Modules\Contracts\DTOs\ContractSiteInspectionSlaSnapshot;

/** Published read-only Contracts source for versioned Site inspection SLA terms. */
interface SiteContractInspectionSlaReader
{
    public function siteInspectionSlaTermsForSite(string $contractId, int $contractBusinessVersion): ?ContractSiteInspectionSlaSnapshot;
}
