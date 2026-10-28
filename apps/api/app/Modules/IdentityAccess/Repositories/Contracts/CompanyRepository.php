<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\Company;

interface CompanyRepository
{
    public function find(string $id): ?Company;

    public function findForUpdate(string $id): ?Company;

    public function save(Company $company): Company;
}
