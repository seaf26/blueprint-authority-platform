<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Support\RequestLookupMemo;

final class EloquentCustomerAccountRepository implements CustomerAccountRepository
{
    public function __construct(private readonly RequestLookupMemo $memo) {}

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
        // Read-only access checks call this many times per request; see RequestLookupMemo.
        return $this->memo->remember('customer-account-with-company:'.$id, static fn (): ?CustomerAccount => CustomerAccount::query()->with('company')->find($id));
    }

    public function save(CustomerAccount $account): CustomerAccount
    {
        $account->save();

        return $account;
    }
}
