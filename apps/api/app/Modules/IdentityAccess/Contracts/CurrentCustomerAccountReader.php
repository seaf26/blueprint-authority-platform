<?php

namespace App\Modules\IdentityAccess\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;

interface CurrentCustomerAccountReader
{
    public function customerAccountFor(User $user): ?CustomerAccount;
}
