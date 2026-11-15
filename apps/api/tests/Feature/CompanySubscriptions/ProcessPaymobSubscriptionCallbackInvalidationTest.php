<?php

namespace Tests\Feature\CompanySubscriptions;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionProviderCallbackRepository;
use App\Modules\CompanySubscriptions\Services\CompanySubscriptionReadProjectionCache;
use App\Modules\CompanySubscriptions\Services\PaymobTransactionHmacVerifier;
use App\Modules\CompanySubscriptions\Services\ProcessPaymobSubscriptionCallback;
use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\MockObject\MockObject;
use Tests\TestCase;
use Throwable;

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

    public function test_activation_invalidates_only_its_company_after_the_outermost_transaction_commits(): void
    {
        [$cache, $capabilities, $companyA, $companyB] = $this->seedCompanyProjections();

        DB::beginTransaction();
        try {
            self::assertSame(['status' => 'activated'], $this->service($cache)->execute($this->signedPayload()));
            self::assertSame($companyA, $cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));
            self::assertSame($companyB, $cache->get('account-b', 'company-b', 1, 'subscription-b:1:plan-version-b', $capabilities));

            DB::commit();

            self::assertNull($cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));
            self::assertSame($companyB, $cache->get('account-b', 'company-b', 1, 'subscription-b:1:plan-version-b', $capabilities));
        } catch (Throwable $exception) {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            throw $exception;
        } finally {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            $cache->invalidateCompany('company-a');
            $cache->invalidateCompany('company-b');
        }
    }

    public function test_rolled_back_activation_preserves_both_company_projections(): void
    {
        [$cache, $capabilities, $companyA, $companyB] = $this->seedCompanyProjections();

        DB::beginTransaction();
        try {
            self::assertSame(['status' => 'activated'], $this->service($cache)->execute($this->signedPayload()));
            self::assertSame($companyA, $cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));
            self::assertSame($companyB, $cache->get('account-b', 'company-b', 1, 'subscription-b:1:plan-version-b', $capabilities));

            DB::rollBack();

            self::assertSame($companyA, $cache->get('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities));
            self::assertSame($companyB, $cache->get('account-b', 'company-b', 1, 'subscription-b:1:plan-version-b', $capabilities));
        } catch (Throwable $exception) {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            throw $exception;
        } finally {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            $cache->invalidateCompany('company-a');
            $cache->invalidateCompany('company-b');
        }
    }

    /** @return array{CompanySubscriptionReadProjectionCache, list<string>, array<string, mixed>, array<string, mixed>} */
    private function seedCompanyProjections(): array
    {
        $cache = app(CompanySubscriptionReadProjectionCache::class);
        $capabilities = ['COMPANY_BILLING_ADMINISTRATOR'];
        $companyA = ['accepted_plan' => ['id' => 'plan-version-a'], 'current_period' => null];
        $companyB = ['accepted_plan' => ['id' => 'plan-version-b'], 'current_period' => null];
        $cache->put('account-a', 'company-a', 1, 'subscription-a:1:plan-version-a', $capabilities, $companyA);
        $cache->put('account-b', 'company-b', 1, 'subscription-b:1:plan-version-b', $capabilities, $companyB);

        return [$cache, $capabilities, $companyA, $companyB];
    }

    private function service(CompanySubscriptionReadProjectionCache $cache): ProcessPaymobSubscriptionCallback
    {
        return new ProcessPaymobSubscriptionCallback(
            app(PaymobTransactionHmacVerifier::class),
            $this->successfulActivationRepository(),
            $cache,
        );
    }

    /** @return array<string, mixed> */
    private function signedPayload(): array
    {
        $verifier = app(PaymobTransactionHmacVerifier::class);
        $payload = $this->successfulTransactionPayload();
        $payload['hmac'] = $verifier->sign($payload, 'synthetic-callback-secret');

        return $payload;
    }

    /** @return CompanySubscriptionProviderCallbackRepository&MockObject */
    private function successfulActivationRepository(): CompanySubscriptionProviderCallbackRepository
    {
        $repository = $this->createMock(CompanySubscriptionProviderCallbackRepository::class);
        $repository->method('transaction')->willReturnCallback(static fn (Closure $operation): mixed => DB::transaction($operation, attempts: 3));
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
