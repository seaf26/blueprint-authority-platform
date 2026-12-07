<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use Illuminate\Support\Carbon;

/**
 * Contract work items carry Design's discipline codes. Site reads them under its own names, using the same
 * translation as {@see SiteDisciplineApprovedDesignRevisionReader}, so a structural BOQ line meets a Structural drawing
 * and an MEP line keeps "mep" for Mechanical, Electrical and Plumbing work ({@see SiteDisciplineMap::covers()}).
 */
final readonly class SiteDisciplineContractSourceReader implements SiteContractSourceReader
{
    public function __construct(private SiteContractSourceReader $contracts) {}

    public function contractForSite(string $contractId): ?SiteContractSnapshot
    {
        return $this->contracts->contractForSite($contractId);
    }

    public function contractForSiteForUpdate(string $contractId): ?SiteContractSnapshot
    {
        return $this->contracts->contractForSiteForUpdate($contractId);
    }

    public function activeSiteContractsForProject(string $projectId): array
    {
        return $this->contracts->activeSiteContractsForProject($projectId);
    }

    public function workItemForSite(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $item = $this->contracts->workItemForSite($contractId, $workItemId, $contractBusinessVersion);

        return $item === null ? null : $this->translate($item);
    }

    public function workItemForSiteForUpdate(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $item = $this->contracts->workItemForSiteForUpdate($contractId, $workItemId, $contractBusinessVersion);

        return $item === null ? null : $this->translate($item);
    }

    public function workItemForSiteSourceLocator(string $contractId, string $sourceLocator, int $contractBusinessVersion): ?ContractWorkItemSnapshot
    {
        $item = $this->contracts->workItemForSiteSourceLocator($contractId, $sourceLocator, $contractBusinessVersion);

        return $item === null ? null : $this->translate($item);
    }

    public function workItemsForSite(string $contractId, int $contractBusinessVersion): array
    {
        return array_map(
            fn (ContractWorkItemSnapshot $item): ContractWorkItemSnapshot => $this->translate($item),
            $this->contracts->workItemsForSite($contractId, $contractBusinessVersion),
        );
    }

    public function completedCurrentHandoverForSite(string $contractId, int $contractBusinessVersion): ?CompletedSiteHandoverSnapshot
    {
        return $this->contracts->completedCurrentHandoverForSite($contractId, $contractBusinessVersion);
    }

    public function activeExecutionAppointmentId(string $companyId, string $projectId, string $contractId, Carbon $at): ?string
    {
        return $this->contracts->activeExecutionAppointmentId($companyId, $projectId, $contractId, $at);
    }

    public function activeExecutionAppointmentCompanyIdsForSite(string $projectId, string $contractId, Carbon $at): array
    {
        return $this->contracts->activeExecutionAppointmentCompanyIdsForSite($projectId, $contractId, $at);
    }

    private function translate(ContractWorkItemSnapshot $item): ContractWorkItemSnapshot
    {
        $discipline = SiteDisciplineApprovedDesignRevisionReader::siteDiscipline($item->discipline);

        return $discipline === $item->discipline ? $item : new ContractWorkItemSnapshot(
            $item->id,
            $item->contractId,
            $item->projectId,
            $item->contractBusinessVersion,
            $item->sourceFileVersionId,
            $item->sourceLocator,
            $item->itemCode,
            $item->description,
            $discipline,
            $item->unit,
            $item->contractedQuantity,
            $item->location,
            $item->inspectionClass,
        );
    }
}
