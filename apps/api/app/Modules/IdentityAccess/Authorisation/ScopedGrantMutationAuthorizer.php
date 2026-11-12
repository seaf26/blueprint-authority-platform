<?php

namespace App\Modules\IdentityAccess\Authorisation;

use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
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
    public function authorizeIssue(IssueScopedAccessGrant $command): ?ScopedGrantMutationAuthorization;

    public function authorizeManageExistingGrant(string $actorCustomerAccountId, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization;

    public function authorizeNarrow(NarrowScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization;

    public function authorizeRevoke(RevokeScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization;
}
