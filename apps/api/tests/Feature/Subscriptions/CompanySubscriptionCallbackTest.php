<?php

namespace Tests\Feature\Subscriptions;

use App\Models\User;
use App\Modules\CompanySubscriptions\Services\CompanySubscriptionReadProjectionCache;
use App\Modules\CompanySubscriptions\Services\PaymobTransactionHmacVerifier;
use App\Modules\CompanySubscriptions\Services\ProcessPaymobSubscriptionCallback;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class CompanySubscriptionCallbackTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY = '8c000000-0000-0000-0000-000000000001';

    private const PLAN = '8c000000-0000-0000-0000-000000000002';

    private const PLAN_VERSION = '8c000000-0000-0000-0000-000000000003';

    private const SUBSCRIPTION = '8c000000-0000-0000-0000-000000000004';

    private const CHECKOUT = '8c000000-0000-0000-0000-000000000005';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-27T00:00:00+00:00');
        config(['services.paymob.hmac_secret' => 'synthetic-test-secret']);

        DB::table('companies')->insert([
            'id' => self::COMPANY,
            'label' => 'Synthetic callback company',
            'company_types' => json_encode(['Client'], JSON_THROW_ON_ERROR),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plans')->insert([
            'id' => self::PLAN,
            'code' => 'synthetic-callback-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => self::PLAN_VERSION,
            'platform_plan_id' => self::PLAN,
            'version' => 1,
            'amount_minor' => 1200,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            'entitlements' => json_encode(['projects' => 2], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscriptions')->insert([
            'id' => self::SUBSCRIPTION,
            'company_id' => self::COMPANY,
            'current_plan_version_id' => self::PLAN_VERSION,
            'state' => 'pending',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('customer_accounts')->insert([
            'id' => '8c000000-0000-0000-0000-000000000006',
            'company_id' => self::COMPANY,
            'label' => 'Synthetic subscription approver',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_acceptances')->insert([
            'id' => '8c000000-0000-0000-0000-000000000007',
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'accepted_by_customer_account_id' => '8c000000-0000-0000-0000-000000000006',
            'accepted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_checkout_requests')->insert([
            'id' => self::CHECKOUT,
            'company_id' => self::COMPANY,
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'idempotency_key' => 'synthetic-checkout-once',
            'provider_key' => 'paymob',
            'provider_order_reference' => 'order-synthetic-001',
            'amount_minor' => 1200,
            'currency' => 'EGP',
            'requested_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_verified_success_creates_one_utc_period_and_one_platform_ledger_entry(): void
    {
        $result = app(ProcessPaymobSubscriptionCallback::class)->execute($this->makeCallback());

        self::assertSame('activated', $result['status']);
        self::assertSame(1, DB::table('company_subscription_periods')->count());
        self::assertSame(1, DB::table('platform_subscription_ledger_entries')->count());
        self::assertDatabaseHas('company_subscriptions', [
            'id' => self::SUBSCRIPTION,
            'state' => 'active',
            'current_plan_version_id' => self::PLAN_VERSION,
        ]);
        $period = DB::table('company_subscription_periods')->first();
        self::assertSame('2026-10-27 00:00:00', $period->starts_at);
        self::assertSame('2026-11-27 00:00:00', $period->ends_at);
    }

    public function test_verified_success_invalidates_company_subscription_read_projection(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        DB::table('customer_accounts')->where('id', '8c000000-0000-0000-0000-000000000006')
            ->update(['company_capabilities' => json_encode(['COMPANY_BILLING_ADMINISTRATOR'], JSON_THROW_ON_ERROR)]);
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '8c000000-0000-0000-0000-000000000006',
            'user_id' => $user->id,
        ]);
        Passport::actingAs($user);

        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->getJson('/api/v1/billing/subscription')
            ->assertOk()
            ->assertJsonPath('data.state', 'pending');
        self::assertGreaterThan(0, $this->queriesForTable('company_subscriptions'));

        DB::flushQueryLog();
        $this->getJson('/api/v1/billing/subscription')
            ->assertOk()
            ->assertJsonPath('data.state', 'pending');
        self::assertGreaterThan(0, $this->queriesForTable('company_subscriptions'), 'The current subscription source version remains MySQL-authoritative.');
        self::assertSame(0, $this->queriesForTable('platform_plan_versions'), 'A cache hit should avoid the joined plan and current-period projection query.');
        self::assertSame(0, $this->queriesForTable('company_subscription_periods'));

        self::assertSame('activated', app(ProcessPaymobSubscriptionCallback::class)->execute($this->makeCallback())['status']);
        self::assertNull(app(CompanySubscriptionReadProjectionCache::class)
            ->get('8c000000-0000-0000-0000-000000000006', self::COMPANY, 1, self::SUBSCRIPTION.':1:'.self::PLAN_VERSION, ['COMPANY_BILLING_ADMINISTRATOR']));

        DB::flushQueryLog();
        $this->getJson('/api/v1/billing/subscription')
            ->assertOk()
            ->assertJsonPath('data.state', 'active')
            ->assertJsonPath('data.current_period.state', 'verified');
        self::assertGreaterThan(0, $this->queriesForTable('platform_plan_versions'), 'A verified activation must refresh the detailed read projection.');
    }

    public function test_exact_callback_retry_does_not_duplicate_the_period_or_ledger_entry(): void
    {
        $processor = app(ProcessPaymobSubscriptionCallback::class);

        self::assertSame('activated', $processor->execute($this->makeCallback())['status']);
        self::assertSame('duplicate', $processor->execute($this->makeCallback())['status']);
        self::assertSame(1, DB::table('company_subscription_periods')->count());
        self::assertSame(1, DB::table('platform_subscription_ledger_entries')->count());
    }

    public function test_later_refund_event_for_the_same_provider_transaction_is_recorded_without_creating_access(): void
    {
        $processor = app(ProcessPaymobSubscriptionCallback::class);
        self::assertSame('activated', $processor->execute($this->makeCallback())['status']);
        self::assertSame('not-activated', $processor->execute($this->makeCallback(['is_refunded' => true]))['status']);

        self::assertSame(2, DB::table('company_subscription_provider_callbacks')->count());
        self::assertSame(1, DB::table('company_subscription_periods')->count());
        self::assertDatabaseHas('company_subscription_provider_callbacks', [
            'provider_transaction_reference' => '400',
            'event_kind' => 'refunded',
            'event_refunded' => true,
        ]);
    }

    public function test_renewal_period_starts_at_the_prior_verified_period_end(): void
    {
        $processor = app(ProcessPaymobSubscriptionCallback::class);
        $processor->execute($this->makeCallback());
        DB::table('company_subscription_checkout_requests')->insert([
            'id' => '8c000000-0000-0000-0000-000000000008',
            'company_id' => self::COMPANY,
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'idempotency_key' => 'synthetic-checkout-renewal',
            'provider_key' => 'paymob',
            'provider_order_reference' => 'order-synthetic-002',
            'amount_minor' => 1200,
            'currency' => 'EGP',
            'requested_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $processor->execute($this->makeCallback(['id' => 401, 'order' => ['id' => 'order-synthetic-002']]));

        self::assertSame(2, DB::table('company_subscription_periods')->count());
        self::assertDatabaseHas('company_subscription_periods', [
            'checkout_request_id' => '8c000000-0000-0000-0000-000000000008',
            'starts_at' => '2026-11-27 00:00:00',
            'ends_at' => '2026-12-27 00:00:00',
        ]);
    }

    public function test_invalid_hmac_does_not_persist_a_callback_or_activate_access(): void
    {
        $callback = $this->makeCallback();
        $callback['hmac'] = str_repeat('0', 128);

        self::assertSame('invalid-signature', app(ProcessPaymobSubscriptionCallback::class)->execute($callback)['status']);
        self::assertSame(0, DB::table('company_subscription_provider_callbacks')->count());
        self::assertSame(0, DB::table('company_subscription_periods')->count());
        self::assertDatabaseHas('company_subscriptions', ['id' => self::SUBSCRIPTION, 'state' => 'pending']);
    }

    public function test_public_provider_route_fails_closed_when_the_secret_is_missing(): void
    {
        config(['services.paymob.hmac_secret' => null]);

        $this->postJson('/api/v1/billing/subscription/paymob/callback', $this->makeCallback())
            ->assertUnauthorized()
            ->assertJsonPath('error.code', 'INVALID_PROVIDER_SIGNATURE');
        self::assertSame(0, DB::table('company_subscription_provider_callbacks')->count());
        self::assertDatabaseHas('company_subscriptions', ['id' => self::SUBSCRIPTION, 'state' => 'pending']);
    }

    public function test_public_provider_route_accepts_a_verified_callback(): void
    {
        $this->postJson('/api/v1/billing/subscription/paymob/callback', $this->makeCallback())
            ->assertOk()
            ->assertJsonPath('data.status', 'activated');
        self::assertSame(1, DB::table('company_subscription_periods')->count());
    }

    public function test_failure_refund_and_void_callbacks_are_recorded_without_activating_access(): void
    {
        foreach ([
            ['id' => 501, 'success' => false, 'is_refunded' => false, 'is_voided' => false],
            ['id' => 502, 'success' => true, 'is_refunded' => true, 'is_voided' => false],
            ['id' => 503, 'success' => true, 'is_refunded' => false, 'is_voided' => true],
        ] as $event) {
            $callback = $this->makeCallback($event);
            self::assertSame('not-activated', app(ProcessPaymobSubscriptionCallback::class)->execute($callback)['status']);
        }

        self::assertSame(3, DB::table('company_subscription_provider_callbacks')->count());
        self::assertSame(0, DB::table('company_subscription_periods')->count());
        self::assertSame(0, DB::table('platform_subscription_ledger_entries')->count());
        self::assertDatabaseHas('company_subscriptions', ['id' => self::SUBSCRIPTION, 'state' => 'pending']);
    }

    public function test_mismatched_amount_currency_or_order_never_activates_access(): void
    {
        foreach ([
            ['id' => 601, 'amount_cents' => 1201],
            ['id' => 602, 'currency' => 'USD'],
            ['id' => 603, 'order' => ['id' => 999]],
        ] as $event) {
            $callback = $this->makeCallback($event);
            self::assertSame('unmatched', app(ProcessPaymobSubscriptionCallback::class)->execute($callback)['status']);
        }

        self::assertSame(0, DB::table('company_subscription_periods')->count());
        self::assertSame(0, DB::table('platform_subscription_ledger_entries')->count());
    }

    public function test_exact_provider_callback_payload_is_unique(): void
    {
        DB::table('company_subscription_provider_callbacks')->insert($this->persistedCallback(700));
        $this->expectException(QueryException::class);
        DB::table('company_subscription_provider_callbacks')->insert($this->persistedCallback(700, self::CHECKOUT));
    }

    /** @param array<string, mixed> $overrides @return array<string, mixed> */
    private function makeCallback(array $overrides = []): array
    {
        $callback = array_replace_recursive([
            'type' => 'TRANSACTION',
            'obj' => [
                'id' => 400,
                'amount_cents' => 1200,
                'created_at' => '2026-10-27T00:00:00+00:00',
                'currency' => 'EGP',
                'error_occured' => false,
                'has_parent_transaction' => false,
                'integration_id' => 42,
                'is_3d_secure' => true,
                'is_auth' => false,
                'is_capture' => false,
                'is_refunded' => false,
                'is_standalone_payment' => true,
                'is_voided' => false,
                'order' => ['id' => 'order-synthetic-001'],
                'owner' => 9,
                'pending' => false,
                'source_data' => ['pan' => '1234', 'sub_type' => 'Visa', 'type' => 'card'],
                'success' => true,
            ],
        ], ['obj' => $overrides]);
        $callback['hmac'] = app(PaymobTransactionHmacVerifier::class)
            ->sign($callback, 'synthetic-test-secret');

        return $callback;
    }

    /** @return array<string, mixed> */
    private function persistedCallback(int $transactionId): array
    {
        return [
            'id' => '8c000000-0000-0000-0000-'.str_pad((string) ($transactionId + 10), 12, '0', STR_PAD_LEFT),
            'checkout_request_id' => self::CHECKOUT,
            'provider_key' => 'paymob',
            'provider_transaction_reference' => (string) $transactionId,
            'event_kind' => 'success',
            'amount_minor' => 1200,
            'currency' => 'EGP',
            'event_success' => true,
            'event_pending' => false,
            'event_refunded' => false,
            'event_voided' => false,
            'payload_sha256' => hash('sha256', (string) $transactionId),
            'received_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    private function queriesForTable(string $table): int
    {
        return count(array_filter(DB::getQueryLog(), static fn (array $query): bool => str_contains(strtolower($query['query']), strtolower($table))));
    }
}
