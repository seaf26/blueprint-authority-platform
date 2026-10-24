<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

interface ScopedAccessGrantRepository
{
    public function findForUpdate(string $id): ?ScopedAccessGrant;

    /** @return Collection<int, ScopedAccessGrant> */
    public function activeForCustomerAccountAt(string $customerAccountId, Carbon $at): Collection;

    public function save(ScopedAccessGrant $grant): ScopedAccessGrant;
}
