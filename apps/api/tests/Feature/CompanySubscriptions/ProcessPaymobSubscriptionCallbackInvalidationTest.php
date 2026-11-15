<?php

namespace Tests\Feature\CompanySubscriptions;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionProviderCallbackRepository;
use App\Modules\CompanySubscriptions\Services\CompanySubscriptionReadProjectionCache;
use App\Modules\CompanySubscriptions\Services\PaymobTransactionHmacVerifier;
use App\Modules\CompanySubscriptions\Services\ProcessPaymobSubscriptionCallback;
use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Mockery;
use PHPUnit\Framework\MockObject\MockObject;
use Tests\TestCase;

final class ProcessPaymobSubscriptionCallbackInvalidationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config([
            'cache.stores.redis' => ['driver' => 'array', 'serialize' => false],
            'services.paymob.hmac_secret' => 'synthetic-callback-secret',
        ]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_activation_invalidates_the_company_projection_only_after_commit(): void
    {
        $cache = app(CompanySubscriptionReadProjectionCache::class);
        $capabilities = ['COMPANY_BILLING_ADMINISTRATOR'];
        $projection = ['accepted_plan' => ['id' => 'plan-version-a'], 'current_period' => null];
        $cache->put('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities, $projection);

        $repository = $this->successfulActivationRepository();
        $verifier = app(PaymobTransactionHmacVerifier::class);
        $payload = $this->successfulTransactionPayload();
        $payload['hmac'] = $verifier->sign($payload, 'synthetic-callback-secret');
        $callback = null;
        DB::shouldReceive('afterCommit')
            ->once()
            ->with(Mockery::type(Closure::class))
            ->andReturnUsing(static function (Closure $afterCommit) use (&$callback): void {
                $callback = $afterCommit;
            });

        $service = new ProcessPaymobSubscriptionCallback($verifier, $repository, $cache);

        self::assertSame(['status' => 'activated'], $service->execute($payload));
        self::assertNotNull($callback);
        self::assertSame($projection, $cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));

        $callback();

        self::assertNull($cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));
    }

    /** @return CompanySubscriptionProviderCallbackRepository&MockObject */
    private function successfulActivationRepository(): CompanySubscriptionProviderCallbackRepository
    {
        $repository = $this->createMock(CompanySubscriptionProviderCallbackRepository::class);
        $repository->method('transaction')->willReturnCallback(static fn (Closure $operation): mixed => $operation());
        $repository->method('hasExactCallback')->willReturn(false);
        $repository->method('checkoutForOrder')->willReturn((object) [
            'id' => 'checkout-a',
            'company_id' => 'company-a',
            'company_subscription_id' => 'subscription-a',
            'platform_plan_version_id' => 'plan-version-a',
            'amount_minor' => 900000,
            'currency' => 'EGP',
        ]);
        $repository->method('subscriptionForCheckout')->willReturn((object) [
            'id' => 'subscription-a',
            'current_plan_version_id' => 'plan-version-a',
        ]);
        $repository->method('hasAcceptedPlan')->willReturn(true);
        $repository->expects(self::once())->method('appendCallback');
        $repository->method('planVersion')->willReturn((object) ['interval_count' => 1, 'interval_unit' => 'month']);
        $repository->method('periodForCheckout')->willReturn(null);
        $repository->method('latestVerifiedPeriodEnd')->willReturn(null);
        $repository->expects(self::once())->method('appendPeriod');
        $repository->expects(self::once())->method('appendLedgerEntry');
        $repository->expects(self::once())->method('activateSubscription');

        return $repository;
    }

    /** @return array<string, mixed> */
    private function successfulTransactionPayload(): array
    {
        return [
            'type' => 'TRANSACTION',
            'obj' => [
                'amount_cents' => 900000,
                'created_at' => '2026-11-16T12:00:00Z',
                'currency' => 'EGP',
                'error_occured' => false,
                'has_parent_transaction' => false,
                'id' => 3001,
                'integration_id' => 2,
                'is_3d_secure' => true,
                'is_auth' => false,
                'is_capture' => true,
                'is_refunded' => false,
                'is_standalone_payment' => true,
                'is_voided' => false,
                'order' => ['id' => 7001],
                'owner' => 123,
                'pending' => false,
                'source_data' => ['pan' => '1234', 'sub_type' => 'Visa', 'type' => 'card'],
                'success' => true,
            ],
        ];
    }
}
