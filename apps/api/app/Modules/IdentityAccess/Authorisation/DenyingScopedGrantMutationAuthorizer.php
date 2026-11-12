<?php

namespace App\Modules\IdentityAccess\Authorisation;

use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;

final class DenyingScopedGrantMutationAuthorizer implements ScopedGrantMutationAuthorizer
{
    public function authorizeIssue(IssueScopedAccessGrant $command): ?ScopedGrantMutationAuthorization
    {
        return null;
    }

    public function authorizeManageExistingGrant(string $actorCustomerAccountId, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return null;
    }

    public function authorizeNarrow(NarrowScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return null;
    }

    public function authorizeRevoke(RevokeScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return null;
    }
}
