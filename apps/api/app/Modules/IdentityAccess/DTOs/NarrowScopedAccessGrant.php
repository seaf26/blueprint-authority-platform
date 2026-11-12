<?php

namespace App\Modules\IdentityAccess\DTOs;

use Carbon\CarbonInterface;

final readonly class NarrowScopedAccessGrant
{
    /** @param array<mixed> $permissionIds */
    public function __construct(
        public string $grantId,
        public string $actorCustomerAccountId,
        public int $expectedRecordVersion,
        public array $permissionIds,
        public CarbonInterface $effectiveFrom,
        public CarbonInterface $effectiveUntil,
        public string $reason,
        public string $actorIpAddress,
        public ?int $authenticatedUserId = null,
    ) {}
}
