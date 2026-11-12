<?php

namespace App\Modules\IdentityAccess\Authorisation;

use Carbon\CarbonInterface;

/** @param list<string> $permissionIds The exact issue allowlist in the source delegation. */
final readonly class ScopedGrantMutationAuthorization
{
    public function __construct(
        public string $delegationAuthorityId,
        public int $delegationAuthorityVersion,
        public string $ownerCompanyId,
        public string $actorRoleReference,
        public CarbonInterface $effectiveFrom,
        public CarbonInterface $effectiveUntil,
        public array $permissionIds = [],
    ) {}
}
