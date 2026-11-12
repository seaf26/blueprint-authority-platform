<?php

namespace App\Modules\Contracts\Repositories\Contracts;

use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use Illuminate\Support\Carbon;

/** Published, read-only Site integration. Contracts remains authoritative for all returned facts. */
interface SiteContractSourceReader
{
    public function contractForSite(string $contractId): ?SiteContractSnapshot;

    public function contractForSiteForUpdate(string $contractId): ?SiteContractSnapshot;

    /** @return list<SiteContractSnapshot> Current Site-active Contracts in one exact Project. */
    public function activeSiteContractsForProject(string $projectId): array;

    public function workItemForSite(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot;

    public function workItemForSiteForUpdate(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot;

    /** Resolve a public item selector only within the current exact Contract version. */
    public function workItemForSiteSourceLocator(string $contractId, string $sourceLocator, int $contractBusinessVersion): ?ContractWorkItemSnapshot;

    /** @return list<ContractWorkItemSnapshot> Current itemized terms for an exact signed Contract version. */
    public function workItemsForSite(string $contractId, int $contractBusinessVersion): array;

    public function completedCurrentHandoverForSite(string $contractId, int $contractBusinessVersion): ?CompletedSiteHandoverSnapshot;

    public function activeExecutionAppointmentId(string $companyId, string $projectId, string $contractId, Carbon $at): ?string;

    /** @return list<string> Companies with a current Execution appointment for this Site Contract. */
    public function activeExecutionAppointmentCompanyIdsForSite(string $projectId, string $contractId, Carbon $at): array;
}
