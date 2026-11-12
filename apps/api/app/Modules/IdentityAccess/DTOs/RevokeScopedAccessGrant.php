<?php

namespace App\Modules\IdentityAccess\DTOs;

final readonly class RevokeScopedAccessGrant
{
    public function __construct(
        public string $grantId,
        public string $actorCustomerAccountId,
        public int $expectedRecordVersion,
        public string $reason,
        public string $actorIpAddress,
        public ?int $authenticatedUserId = null,
    ) {}
}
