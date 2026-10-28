<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;

final class EloquentCompanyRepository implements CompanyRepository
{
    public function find(string $id): ?Company
    {
        return Company::query()->find($id);
    }

    public function findForUpdate(string $id): ?Company
    {
        return Company::query()->lockForUpdate()->find($id);
    }

    public function save(Company $company): Company
    {
        $company->save();

        return $company;
    }
}
