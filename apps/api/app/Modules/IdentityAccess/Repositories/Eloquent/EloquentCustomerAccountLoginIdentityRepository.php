<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;

final class EloquentCustomerAccountLoginIdentityRepository implements CustomerAccountLoginIdentityRepository
{
    public function findCustomerAccountIdForUser(int $userId): ?string
    {
        /** @var string|null $customerAccountId */
        $customerAccountId = CustomerAccountLoginIdentity::query()
            ->where('user_id', $userId)
            ->value('customer_account_id');

        return $customerAccountId;
    }

    public function findCustomerAccountIdForUserForUpdate(int $userId): ?string
    {
        /** @var string|null $customerAccountId */
        $customerAccountId = CustomerAccountLoginIdentity::query()
            ->where('user_id', $userId)
            ->lockForUpdate()
            ->value('customer_account_id');

        return $customerAccountId;
    }
}
