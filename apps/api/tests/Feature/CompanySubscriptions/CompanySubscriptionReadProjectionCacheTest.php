<?php

namespace Tests\Feature\CompanySubscriptions;

use App\Modules\CompanySubscriptions\Services\CompanySubscriptionReadProjectionCache;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

final class CompanySubscriptionReadProjectionCacheTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_invalidating_one_company_does_not_clear_another_company_projection(): void
    {
        $cache = app(CompanySubscriptionReadProjectionCache::class);
        $capabilities = ['COMPANY_BILLING_ADMINISTRATOR'];
        $companyA = ['accepted_plan' => ['id' => 'plan-a'], 'current_period' => null];
        $companyB = ['accepted_plan' => ['id' => 'plan-b'], 'current_period' => null];

        $cache->put('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities, $companyA);
        $cache->put('account-b', 'company-b', 5, 'subscription-b:1:plan-b', $capabilities, $companyB);
        $cache->invalidateCompany('company-a');

        self::assertNull($cache->get('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities));
        self::assertSame($companyB, $cache->get('account-b', 'company-b', 5, 'subscription-b:1:plan-b', $capabilities));
    }

    public function test_authority_version_and_capability_fingerprint_scope_the_cache_key(): void
    {
        $cache = app(CompanySubscriptionReadProjectionCache::class);
        $capabilities = ['COMPANY_BILLING_ADMINISTRATOR'];
        $projection = ['accepted_plan' => ['id' => 'plan-a'], 'current_period' => null];

        $cache->put('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities, $projection);

        self::assertNull($cache->get('account-a', 'company-a', 4, 'subscription-a:1:plan-a', $capabilities));
        self::assertNull($cache->get('account-a', 'company-a', 3, 'subscription-a:1:plan-a', []));
        self::assertSame($projection, $cache->get('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities));
    }

    public function test_changed_subscription_version_makes_a_late_stale_write_unreachable(): void
    {
        $cache = app(CompanySubscriptionReadProjectionCache::class);
        $capabilities = ['COMPANY_BILLING_ADMINISTRATOR'];
        $staleProjection = ['accepted_plan' => ['id' => 'plan-a'], 'current_period' => null];

        // Simulate a request that began before activation and writes its result after invalidation.
        $cache->put('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities, $staleProjection);
        $cache->invalidateCompany('company-a');
        $cache->put('account-a', 'company-a', 3, 'subscription-a:1:plan-a', $capabilities, $staleProjection);

        self::assertNull($cache->get('account-a', 'company-a', 3, 'subscription-a:2:plan-a', $capabilities));
    }
}
