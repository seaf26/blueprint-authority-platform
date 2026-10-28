<?php

namespace App\Modules\CompanySubscriptions\Repositories\Contracts;

interface CompanyMutationEntitlementRepository
{
    /** @return array{subscription_state:string,plan_version_id:string,period_state:?string,starts_at:?string,ends_at:?string}|null */
    public function currentAcceptedPeriodForCompany(string $companyId): ?array;
}
