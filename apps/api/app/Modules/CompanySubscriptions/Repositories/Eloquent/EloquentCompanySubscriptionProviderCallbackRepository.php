<?php

namespace App\Modules\CompanySubscriptions\Repositories\Eloquent;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionProviderCallbackRepository;
use Closure;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;
use stdClass;

final class EloquentCompanySubscriptionProviderCallbackRepository implements CompanySubscriptionProviderCallbackRepository
{
    /**
     * @template TCallbackReturnType
     *
     * @param  Closure(): TCallbackReturnType  $operation
     * @return TCallbackReturnType
     */
    public function transaction(Closure $operation): mixed
    {
        return DB::transaction($operation, attempts: 3);
    }

    public function hasExactCallback(string $providerKey, string $transactionReference, string $payloadDigest): bool
    {
        return DB::table('company_subscription_provider_callbacks')
            ->where('provider_key', $providerKey)
            ->where('provider_transaction_reference', $transactionReference)
            ->where('payload_sha256', $payloadDigest)
            ->exists();
    }

    public function checkoutForOrder(string $providerKey, string $orderReference): ?stdClass
    {
        return DB::table('company_subscription_checkout_requests')
            ->where('provider_key', $providerKey)
            ->where('provider_order_reference', $orderReference)
            ->lockForUpdate()
            ->first();
    }

    public function subscriptionForCheckout(string $subscriptionId, string $companyId): ?stdClass
    {
        return DB::table('company_subscriptions')
            ->where('id', $subscriptionId)
            ->where('company_id', $companyId)
            ->lockForUpdate()
            ->first();
    }

    public function hasAcceptedPlan(string $subscriptionId, string $planVersionId): bool
    {
        return DB::table('company_subscription_acceptances')
            ->where('company_subscription_id', $subscriptionId)
            ->where('platform_plan_version_id', $planVersionId)
            ->exists();
    }

    public function appendCallback(array $callback): void
    {
        DB::table('company_subscription_provider_callbacks')->insert($callback);
    }

    public function planVersion(string $planVersionId): ?stdClass
    {
        return DB::table('platform_plan_versions')->where('id', $planVersionId)->first();
    }

    public function periodForCheckout(string $checkoutId): ?stdClass
    {
        return DB::table('company_subscription_periods')->where('checkout_request_id', $checkoutId)->first();
    }

    public function latestVerifiedPeriodEnd(string $subscriptionId): ?string
    {
        $periodEnd = DB::table('company_subscription_periods')
            ->where('company_subscription_id', $subscriptionId)
            ->where('state', 'verified')
            ->max('ends_at');

        return $periodEnd === null ? null : (string) $periodEnd;
    }

    public function appendPeriod(array $period): void
    {
        DB::table('company_subscription_periods')->insert($period);
    }

    public function appendLedgerEntry(array $entry): void
    {
        DB::table('platform_subscription_ledger_entries')->insert($entry);
    }

    public function activateSubscription(string $subscriptionId, DateTimeInterface $at): void
    {
        DB::table('company_subscriptions')->where('id', $subscriptionId)->update([
            'state' => 'active',
            'business_version' => DB::raw('business_version + 1'),
            'record_version' => DB::raw('record_version + 1'),
            'updated_at' => $at,
        ]);
    }
}
