<?php

namespace App\Modules\IdentityAccess\Authorisation;

use Carbon\CarbonInterface;

/** The source delegation that authorized one committed grant mutation. */
final readonly class ScopedGrantMutationAuthorization
{
    public function __construct(
        public string $delegationAuthorityId,
        public int $delegationAuthorityVersion,
        public string $ownerCompanyId,
        public string $actorRoleReference,
        public CarbonInterface $effectiveFrom,
        public CarbonInterface $effectiveUntil,
    ) {}
}
