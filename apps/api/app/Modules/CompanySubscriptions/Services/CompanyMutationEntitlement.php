<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Modules\CompanySubscriptions\DTOs\CompanyMutationEntitlementResult;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanyMutationEntitlementRepository;
use Carbon\CarbonImmutable;

final readonly class CompanyMutationEntitlement
{
    private const GRACE_DAYS = 7;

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
            return new CompanyMutationEntitlementResult('not-started', false, $subscription['plan_version_id'], $endsAt);
        }

        if ($now->lt($endsAt)) {
            return new CompanyMutationEntitlementResult('active', true, $subscription['plan_version_id'], $endsAt);
        }

        if ($now->lt($endsAt->addDays(self::GRACE_DAYS))) {
            return new CompanyMutationEntitlementResult('grace', true, $subscription['plan_version_id'], $endsAt);
        }

        return new CompanyMutationEntitlementResult('expired', false, $subscription['plan_version_id'], $endsAt);
    }
}
