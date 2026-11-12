<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;

final readonly class VerifyIpcClaimLines
{
    public function __construct(
        private SiteContractSourceReader $contracts,
        private SiteAcceptedQuantityForPaymentReader $siteQuantities,
        private IpcClaimRepository $claims,
    ) {}

    /**
     * @param  list<array{accepted_quantity_id:string,accepted_quantity_business_version:int,claimed_quantity:string}>  $lines
     * @return array{status:string,sources?:list<array{0:object,1:string}>}
     */
    public function verify(SiteContractSnapshot $contract, array $lines): array
    {
        $sources = [];
        $workItemId = null;
        $unit = null;
        foreach ($lines as $line) {
            $source = $this->siteQuantities->findAcceptedQuantity(
                $contract->id,
                $line['accepted_quantity_id'],
                $line['accepted_quantity_business_version'],
                forUpdate: true,
            );
            if (! $this->isCurrentEligibleSource($contract, $source)) {
                return ['status' => 'source-changed'];
            }
            $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $source->contractWorkItemId, $contract->businessVersion);
            if ($workItem === null || $workItem->projectId !== $contract->projectId
                || $workItem->contractBusinessVersion !== $contract->businessVersion
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId
                || $workItem->unit !== $source->unit) {
                return ['status' => 'source-changed'];
            }
            if (($workItemId !== null && $workItemId !== $workItem->id) || ($unit !== null && $unit !== $workItem->unit)) {
                return ['status' => 'work-item-mismatch'];
            }
            $workItemId = $workItem->id;
            $unit = $workItem->unit;
            $submitted = $this->claims->submittedQuantityForSource($source->id, $source->businessVersion);
            if (! $this->claims->quantityFits($source->acceptedQuantity, $submitted, $line['claimed_quantity'])) {
                return ['status' => 'quantity-exceeded'];
            }
            $sources[] = [$source, $line['claimed_quantity']];
        }

        return ['status' => 'ready', 'sources' => $sources];
    }

    public function isCurrentEligibleSource(SiteContractSnapshot $contract, ?object $source): bool
    {
        return $source !== null
            && $source->contractId === $contract->id
            && $source->projectId === $contract->projectId
            && $source->contractBusinessVersion === $contract->businessVersion
            && in_array($source->grade, ['A', 'B'], true)
            && ($source->grade !== 'A' || $source->condition === null)
            && ($source->grade !== 'B' || ($source->condition !== null
                && ($source->condition['responsibleCompanyId'] ?? null) === $contract->awardedCompanyId
                && ($source->condition['status'] ?? null) === 'open'))
            && $source->evidenceRefs !== []
            && count(array_filter($source->evidenceRefs, static fn (mixed $ref): bool => is_array($ref) && is_string($ref['fileVersionId'] ?? null) && $ref['fileVersionId'] !== '')) === count($source->evidenceRefs);
    }
}
