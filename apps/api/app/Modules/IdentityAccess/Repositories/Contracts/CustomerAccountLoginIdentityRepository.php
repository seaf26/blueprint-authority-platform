<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

interface CustomerAccountLoginIdentityRepository
{
    public function findCustomerAccountIdForUser(int $userId): ?string;
}
