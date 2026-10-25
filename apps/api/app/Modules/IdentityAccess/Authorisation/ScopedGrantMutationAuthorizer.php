<?php

namespace App\Modules\IdentityAccess\Authorisation;

use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;

/**
 * Current authority boundary for grant mutations.
 *
 * A future adapter must compose authenticated actor, delegation, appointment,
 * entitlement, and duty facts. This interface deliberately does not select a
 * JWT profile or duplicate another module's records.
 */
interface ScopedGrantMutationAuthorizer
{
    public function canIssue(IssueScopedAccessGrant $command): bool;

    public function canRevoke(string $actorCustomerAccountId, ScopedAccessGrant $grant): bool;
}
