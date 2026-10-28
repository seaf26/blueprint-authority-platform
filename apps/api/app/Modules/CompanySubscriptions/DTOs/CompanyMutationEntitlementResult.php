<?php

namespace App\Modules\CompanySubscriptions\DTOs;

use Carbon\CarbonImmutable;

final readonly class CompanyMutationEntitlementResult
{
    public function __construct(
        public string $status,
        public bool $allowsContractSiteMutation,
        public ?string $planVersionId,
        public ?CarbonImmutable $periodEndsAt,
    ) {}
}
