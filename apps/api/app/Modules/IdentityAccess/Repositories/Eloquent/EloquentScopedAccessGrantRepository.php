<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final class EloquentScopedAccessGrantRepository implements ScopedAccessGrantRepository
{
    public function findForUpdate(string $id): ?ScopedAccessGrant
    {
        return ScopedAccessGrant::query()->lockForUpdate()->find($id);
    }

    /** @return Collection<int, ScopedAccessGrant> */
    public function activeForCustomerAccountAt(string $customerAccountId, Carbon $at): Collection
    {
        return ScopedAccessGrant::query()
            ->where('customer_account_id', $customerAccountId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>=', $at)
            ->get();
    }

    public function save(ScopedAccessGrant $grant): ScopedAccessGrant
    {
        $grant->save();

        return $grant;
    }
}
