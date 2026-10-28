<?php

namespace App\Modules\Foundation\Authorization;

/**
 * Current authority resolved by the future identity/session adapter.
 */
final readonly class CurrentActor
{
    public function __construct(
        public string $actorId,
        public ?string $companyId,
        public string $principalKind,
    ) {}

    public function isCustomerUser(): bool
    {
        return $this->principalKind === 'customer-user';
    }
}
