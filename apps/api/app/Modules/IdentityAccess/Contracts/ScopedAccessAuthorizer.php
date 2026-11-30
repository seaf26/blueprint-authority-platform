<?php

namespace App\Modules\IdentityAccess\Contracts;

use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;

interface ScopedAccessAuthorizer
{
    public function allows(ScopedAccessRequest $request): bool;
}
