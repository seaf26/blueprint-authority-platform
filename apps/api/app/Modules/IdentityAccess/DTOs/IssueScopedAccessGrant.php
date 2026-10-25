<?php

namespace App\Modules\IdentityAccess\DTOs;

use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Carbon;

final readonly class IssueScopedAccessGrant
{
    /** @param list<string> $permissionIds */
    public function __construct(
        public string $id,
        public string $customerAccountId,
        public string $roleId,
        public array $permissionIds,
        public ScopedGrantScope $scope,
        public Carbon $effectiveFrom,
        public Carbon $effectiveUntil,
        public string $actorCustomerAccountId,
    ) {}
}
