<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Support\RequestLookupMemo;

final class EloquentCustomerAccountLoginIdentityRepository implements CustomerAccountLoginIdentityRepository
{
    public function __construct(private readonly RequestLookupMemo $memo) {}

    public function findCustomerAccountIdForUser(int $userId): ?string
    {
        // Read-only access checks call this many times per request; see RequestLookupMemo.
        return $this->memo->remember('login-identity-account:'.$userId, static function () use ($userId): ?string {
            /** @var string|null $customerAccountId */
            $customerAccountId = CustomerAccountLoginIdentity::query()
                ->where('user_id', $userId)
                ->value('customer_account_id');

            return $customerAccountId;
        });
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
