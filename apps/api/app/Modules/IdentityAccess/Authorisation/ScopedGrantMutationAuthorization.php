<?php

namespace App\Modules\IdentityAccess\Authorisation;

use Carbon\CarbonInterface;

final readonly class ScopedGrantMutationAuthorization
{
    /** @param  list<string>  $permissionIds The exact issue allowlist in the source delegation. */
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
