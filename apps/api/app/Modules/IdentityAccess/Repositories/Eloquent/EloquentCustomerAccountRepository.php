<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;

final class EloquentCustomerAccountRepository implements CustomerAccountRepository
{
    public function find(string $id): ?CustomerAccount
    {
        return CustomerAccount::query()->find($id);
    }

    public function findForUpdate(string $id): ?CustomerAccount
    {
        return CustomerAccount::query()->lockForUpdate()->find($id);
    }

    public function findWithCompany(string $id): ?CustomerAccount
    {
        return CustomerAccount::query()->with('company')->find($id);
    }

    public function save(CustomerAccount $account): CustomerAccount
    {
        $account->save();

        return $account;
    }
}
