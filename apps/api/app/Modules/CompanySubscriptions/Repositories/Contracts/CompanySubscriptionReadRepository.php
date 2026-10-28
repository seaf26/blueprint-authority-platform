<?php

namespace App\Modules\CompanySubscriptions\Repositories\Contracts;

interface CompanySubscriptionReadRepository
{
    public function currentAcceptedProjectionVersionForCompany(string $companyId): ?string;

    /** @return array<string,mixed>|null */
    public function currentAcceptedForCompany(string $companyId): ?array;
}
