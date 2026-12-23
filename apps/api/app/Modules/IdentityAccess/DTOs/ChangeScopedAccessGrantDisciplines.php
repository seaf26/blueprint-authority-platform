<?php

namespace App\Modules\IdentityAccess\DTOs;

final readonly class ChangeScopedAccessGrantDisciplines
{
    /** @param list<string> $disciplines */
    public function __construct(
        public string $grantId,
        public string $actorCustomerAccountId,
        public int $expectedRecordVersion,
        public array $disciplines,
        public string $reason,
        public string $actorIpAddress,
        public ?int $authenticatedUserId = null,
    ) {}
}
