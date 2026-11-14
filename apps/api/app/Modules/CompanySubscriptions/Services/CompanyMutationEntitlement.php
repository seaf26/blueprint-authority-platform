<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Modules\CompanySubscriptions\DTOs\CompanyMutationEntitlementResult;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanyMutationEntitlementRepository;
use Carbon\CarbonImmutable;

final readonly class CompanyMutationEntitlement
{
    public function __construct(private CompanyMutationEntitlementRepository $subscriptions) {}

    public function forCompany(string $companyId, ?CarbonImmutable $at = null): CompanyMutationEntitlementResult
    {
        $subscription = $this->subscriptions->currentAcceptedPeriodForCompany($companyId);
        if ($subscription === null || ! in_array($subscription['subscription_state'], ['active', 'expired'], true)
            || $subscription['period_state'] !== 'verified' || $subscription['starts_at'] === null || $subscription['ends_at'] === null) {
            return new CompanyMutationEntitlementResult('unentitled', false, $subscription['plan_version_id'] ?? null, null);
        }

        $now = ($at ?? CarbonImmutable::now('UTC'))->utc();
        $startsAt = CarbonImmutable::parse($subscription['starts_at'], 'UTC')->utc();
        $endsAt = CarbonImmutable::parse($subscription['ends_at'], 'UTC')->utc();

        if ($now->lt($startsAt)) {
            return new CompanyMutationEntitlementResult('not-started', false, $subscription['plan_version_id'], null);
        }

        if ($now->lt($endsAt)) {
            return new CompanyMutationEntitlementResult('active', true, $subscription['plan_version_id'], $endsAt);
        }

        $graceDays = filter_var(config('company-subscriptions.grace_days'), FILTER_VALIDATE_INT);
        if (is_int($graceDays) && $graceDays > 0 && $now->lt($endsAt->addDays($graceDays))) {
            return new CompanyMutationEntitlementResult('grace', true, $subscription['plan_version_id'], $endsAt->addDays($graceDays));
        }

        return new CompanyMutationEntitlementResult('expired', false, $subscription['plan_version_id'], null);
    }
}
