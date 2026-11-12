<?php

namespace App\Modules\Contracts\DTOs;

final readonly class SiteContractSnapshot
{
    public function __construct(
        public string $id,
        public string $projectId,
        public string $ownerCompanyId,
        public string $awardedCompanyId,
        public string $termsFileVersionId,
        public string $state,
        public string $siteActivation,
        public string $programmeStatus,
        public int $businessVersion,
        public ?int $paymentQuantityReviewWindowSeconds = null,
        public ?string $paymentQuantityDisputeContractorAction = null,
        public ?string $paymentQuantityDisputeReReviewAction = null,
        public ?string $paymentQuantityDisputeEscalationAction = null,
        public ?string $paymentQuantityDisputeOwnerResolutionAction = null,
        public ?string $tenderPackageId = null,
        public ?int $tenderBusinessVersion = null,
    ) {}
}
