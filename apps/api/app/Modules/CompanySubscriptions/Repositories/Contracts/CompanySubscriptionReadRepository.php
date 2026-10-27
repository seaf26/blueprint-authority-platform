<?php

namespace App\Modules\CompanySubscriptions\Repositories\Contracts;

interface CompanySubscriptionReadRepository
{
    /** @return array<string,mixed>|null */
    public function currentAcceptedForCompany(string $companyId): ?array;
}
