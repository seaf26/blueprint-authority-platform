<?php

namespace App\Modules\IdentityAccess\Authorisation;

use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;

final class DenyingScopedGrantMutationAuthorizer implements ScopedGrantMutationAuthorizer
{
    public function canIssue(IssueScopedAccessGrant $command): bool
    {
        return false;
    }

    public function canRevoke(string $actorCustomerAccountId, ScopedAccessGrant $grant): bool
    {
        return false;
    }
}
