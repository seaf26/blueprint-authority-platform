<?php

namespace App\Modules\IdentityAccess\DTOs;

use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Carbon;

final readonly class IssueScopedAccessGrant
{
    /**
     * @param  array<mixed>  $permissionIds
     * @param  array<string,mixed>  $context
     * @param  array<string,list<string>>  $restrictions
     */
    public function __construct(
        public string $id,
        public string $customerAccountId,
        public string $roleId,
        public array $permissionIds,
        public ScopedGrantScope $scope,
        public Carbon $effectiveFrom,
        public Carbon $effectiveUntil,
        public string $actorCustomerAccountId,
        public array $context,
        public array $restrictions,
        public string $reason,
        public string $actorIpAddress,
        public ?int $authenticatedUserId = null,
    ) {}
}
