<?php

namespace App\Modules\Penalties\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceDelivery;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\ListConsultantSiteSlaBreaches;

/** Streams only the exact penalty-rules FileVersion already referenced by a current scoped candidate. */
final readonly class DownloadIssuedPenaltyRulesSource
{
    public function __construct(
        private ListConsultantSiteSlaBreaches $slaCandidates,
        private SiteContractSourceReader $contracts,
        private ResolvePenaltyRulesProvenance $rulesProvenance,
        private CurrentCustomerAuthority $authority,
        private PreparePrivateEvidenceDelivery $delivery,
    ) {}

    /** @return array{status:string,delivery?:PrivateEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $fileVersionId): array
    {
        $before = $this->contracts->contractForSite($contractId);
        if ($before === null || $before->state !== 'Active' || $before->siteActivation !== 'Available'
            || $before->tenderPackageId === null) {
            return ['status' => 'inaccessible'];
        }

        // Reuse the same current contract.read authorization as the page that
        // presents this source; do not depend on which candidate page is open.
        $scope = $this->slaCandidates->execute($user, $contractId);
        if ($scope['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($contract === null || $actor === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $contract->projectId !== $before->projectId || $contract->businessVersion !== $before->businessVersion
            || $contract->tenderPackageId !== $before->tenderPackageId || $contract->tenderBusinessVersion !== $before->tenderBusinessVersion) {
            return ['status' => 'inaccessible'];
        }

        $rules = $this->rulesProvenance->resolve($contract->tenderPackageId);
        $mapping = $rules->mapping;
        if ($rules->status !== 'available' || $mapping === null
            || $mapping->projectId !== $contract->projectId
            || $mapping->packageBusinessVersion !== $contract->tenderBusinessVersion
            || $mapping->issuedFileVersionId !== $fileVersionId) {
            return ['status' => 'inaccessible'];
        }

        $delivery = $this->delivery->execute(
            $mapping->issuedFileVersionId,
            $contract->projectId,
            $mapping->tenderPackageId,
            $mapping->packageBusinessVersion,
            $user->id,
            $actor->id,
            $actor->company_id,
        );

        return $delivery === null ? ['status' => 'unavailable'] : ['status' => 'ready', 'delivery' => $delivery];
    }
}
