<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

trait SeedsCompanyOperationalSubscription
{
    private function seedCompanyOperationalSubscription(
        string $companyId,
        string $acceptedByCustomerAccountId,
        int $periodEndOffsetDays = 30,
        string $subscriptionState = 'active',
    ): void {
        $planId = (string) Str::uuid();
        $planVersionId = (string) Str::uuid();
        $subscriptionId = (string) Str::uuid();
        $checkoutRequestId = (string) Str::uuid();

        DB::table('platform_plans')->insert([
            'id' => $planId,
            'code' => 'synthetic-operational-'.Str::lower(Str::random(12)),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => $planVersionId,
            'platform_plan_id' => $planId,
            'version' => 1,
            'amount_minor' => 100,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            'entitlements' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscriptions')->insert([
            'id' => $subscriptionId,
            'company_id' => $companyId,
            'current_plan_version_id' => $planVersionId,
            'state' => $subscriptionState,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_acceptances')->insert([
            'id' => (string) Str::uuid(),
            'company_subscription_id' => $subscriptionId,
            'platform_plan_version_id' => $planVersionId,
            'accepted_by_customer_account_id' => $acceptedByCustomerAccountId,
            'accepted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_checkout_requests')->insert([
            'id' => $checkoutRequestId,
            'company_id' => $companyId,
            'company_subscription_id' => $subscriptionId,
            'platform_plan_version_id' => $planVersionId,
            'idempotency_key' => 'synthetic-operational-'.$subscriptionId,
            'provider_key' => 'paymob',
            'provider_order_reference' => 'synthetic-order-'.$subscriptionId,
            'amount_minor' => 100,
            'currency' => 'EGP',
            'requested_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_periods')->insert([
            'id' => (string) Str::uuid(),
            'company_subscription_id' => $subscriptionId,
            'platform_plan_version_id' => $planVersionId,
            'checkout_request_id' => $checkoutRequestId,
            'starts_at' => now()->subMonth(),
            'ends_at' => now()->addDays($periodEndOffsetDays),
            'state' => 'verified',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
