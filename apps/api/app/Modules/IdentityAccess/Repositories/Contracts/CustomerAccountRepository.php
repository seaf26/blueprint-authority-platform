<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\CustomerAccount;

interface CustomerAccountRepository
{
    public function find(string $id): ?CustomerAccount;

    public function findForUpdate(string $id): ?CustomerAccount;

    public function findWithCompany(string $id): ?CustomerAccount;

    public function save(CustomerAccount $account): CustomerAccount;
}
