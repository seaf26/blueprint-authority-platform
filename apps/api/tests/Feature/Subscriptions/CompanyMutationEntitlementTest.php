<?php

namespace Tests\Feature\Subscriptions;

use App\Modules\CompanySubscriptions\Services\CompanyMutationEntitlement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class CompanyMutationEntitlementTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY = '8d000000-0000-0000-0000-000000000001';

    private const PLAN = '8d000000-0000-0000-0000-000000000002';

    private const PLAN_VERSION = '8d000000-0000-0000-0000-000000000003';

    private const SUBSCRIPTION = '8d000000-0000-0000-0000-000000000004';

    private const PERIOD = '8d000000-0000-0000-0000-000000000005';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-28T00:00:00+00:00');
        config(['company-subscriptions.grace_days' => null]);

        $this->seedSubscription();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_grace_begins_at_the_exact_verified_period_end(): void
    {
        config(['company-subscriptions.grace_days' => 7]);
        $this->seedVerifiedPeriod('2026-10-27T00:00:00Z', '2026-10-28T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('grace', $result->status);
        self::assertTrue($result->allowsContractSiteMutation);
        self::assertSame('2026-11-04T00:00:00+00:00', $result->accessUntil?->toIso8601String());
    }

    public function test_current_verified_period_allows_mutation(): void
    {
        $this->seedVerifiedPeriod('2026-10-27T00:00:00Z', '2026-10-29T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('active', $result->status);
        self::assertTrue($result->allowsContractSiteMutation);
        self::assertSame(self::PLAN_VERSION, $result->planVersionId);
        self::assertSame('2026-10-29T00:00:00+00:00', $result->accessUntil?->toIso8601String());
    }

    public function test_verified_period_does_not_allow_mutation_before_its_start(): void
    {
        Carbon::setTestNow('2026-10-26T23:59:59+00:00');
        $this->seedVerifiedPeriod('2026-10-27T00:00:00Z', '2026-10-29T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('not-started', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    public function test_grace_allows_mutations_for_seven_calendar_days_after_verified_expiry(): void
    {
        config(['company-subscriptions.grace_days' => 7]);
        Carbon::setTestNow('2026-11-03T23:59:59+00:00');
        $this->seedVerifiedPeriod('2026-10-01T00:00:00Z', '2026-10-28T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('grace', $result->status);
        self::assertTrue($result->allowsContractSiteMutation);
        self::assertSame('2026-11-04T00:00:00+00:00', $result->accessUntil?->toIso8601String());
    }

    public function test_grace_excludes_its_exact_end_boundary(): void
    {
        config(['company-subscriptions.grace_days' => 7]);
        Carbon::setTestNow('2026-11-04T00:00:00+00:00');
        $this->seedVerifiedPeriod('2026-10-01T00:00:00Z', '2026-10-28T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('expired', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    public function test_unconfigured_grace_expires_at_the_verified_period_end(): void
    {
        $this->seedVerifiedPeriod('2026-10-27T00:00:00Z', '2026-10-28T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('expired', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    public function test_invalid_grace_configuration_fails_closed(): void
    {
        config(['company-subscriptions.grace_days' => '7 days']);
        $this->seedVerifiedPeriod('2026-10-01T00:00:00Z', '2026-10-28T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('expired', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    public function test_pending_period_and_pending_subscription_do_not_grant_mutation(): void
    {
        DB::table('company_subscriptions')->where('id', self::SUBSCRIPTION)->update(['state' => 'pending']);
        DB::table('company_subscription_periods')->insert($this->period('pending', '2026-10-27T00:00:00Z', '2026-10-29T00:00:00Z'));

        $result = app(CompanyMutationEntitlement::class)->forCompany(self::COMPANY);

        self::assertSame('unentitled', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    public function test_missing_subscription_fails_closed(): void
    {
        $result = app(CompanyMutationEntitlement::class)->forCompany('8d000000-0000-0000-0000-000000000099');

        self::assertSame('unentitled', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->planVersionId);
        self::assertNull($result->accessUntil);
    }

    public function test_company_cannot_use_another_company_verified_period(): void
    {
        $this->seedVerifiedPeriod('2026-10-27T00:00:00Z', '2026-10-29T00:00:00Z');

        $result = app(CompanyMutationEntitlement::class)->forCompany('8d000000-0000-0000-0000-000000000099');

        self::assertSame('unentitled', $result->status);
        self::assertFalse($result->allowsContractSiteMutation);
        self::assertNull($result->accessUntil);
    }

    private function seedSubscription(): void
    {
        DB::table('companies')->insert([
            'id' => self::COMPANY,
            'label' => 'Synthetic entitlement company',
            'company_types' => json_encode(['Contractor'], JSON_THROW_ON_ERROR),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plans')->insert([
            'id' => self::PLAN,
            'code' => 'synthetic-entitlement-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => self::PLAN_VERSION,
            'platform_plan_id' => self::PLAN,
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
            'id' => self::SUBSCRIPTION,
            'company_id' => self::COMPANY,
            'current_plan_version_id' => self::PLAN_VERSION,
            'state' => 'active',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('customer_accounts')->insert([
            'id' => '8d000000-0000-0000-0000-000000000006',
            'company_id' => self::COMPANY,
            'label' => 'Synthetic billing account',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_acceptances')->insert([
            'id' => '8d000000-0000-0000-0000-000000000007',
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'accepted_by_customer_account_id' => '8d000000-0000-0000-0000-000000000006',
            'accepted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_checkout_requests')->insert([
            'id' => '8d000000-0000-0000-0000-000000000008',
            'company_id' => self::COMPANY,
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'idempotency_key' => 'synthetic-entitlement-checkout',
            'provider_key' => 'paymob',
            'provider_order_reference' => 'entitlement-order-001',
            'amount_minor' => 100,
            'currency' => 'EGP',
            'requested_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function seedVerifiedPeriod(string $startsAt, string $endsAt): void
    {
        DB::table('company_subscription_periods')->insert($this->period('verified', $startsAt, $endsAt));
    }

    /** @return array<string,mixed> */
    private function period(string $state, string $startsAt, string $endsAt): array
    {
        return [
            'id' => self::PERIOD,
            'company_subscription_id' => self::SUBSCRIPTION,
            'platform_plan_version_id' => self::PLAN_VERSION,
            'checkout_request_id' => '8d000000-0000-0000-0000-000000000008',
            'starts_at' => Carbon::parse($startsAt)->utc()->format('Y-m-d H:i:s'),
            'ends_at' => Carbon::parse($endsAt)->utc()->format('Y-m-d H:i:s'),
            'state' => $state,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }
}
