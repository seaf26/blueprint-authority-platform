<?php

namespace Tests\Feature\Subscriptions;

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class CompanySubscriptionFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_versioned_company_plan_and_subscription_ledger_tables_exist_without_default_prices_or_limits(): void
    {
        self::assertTrue(DB::getSchemaBuilder()->hasTable('platform_plans'));
        self::assertTrue(DB::getSchemaBuilder()->hasTable('platform_plan_versions'));
        self::assertTrue(DB::getSchemaBuilder()->hasTable('company_subscriptions'));
        self::assertTrue(DB::getSchemaBuilder()->hasTable('company_subscription_periods'));
        self::assertTrue(DB::getSchemaBuilder()->hasTable('platform_subscription_ledger_entries'));
        self::assertFalse(DB::table('platform_plans')->exists(), 'No unapproved prices, limits, or plan defaults may be seeded.');
    }

    public function test_a_plan_version_requires_explicit_pricing_interval_and_entitlements_and_is_append_only(): void
    {
        DB::table('platform_plans')->insert([
            'id' => '8a000000-0000-0000-0000-000000000001',
            'code' => 'configured-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $version = [
            'id' => '8a000000-0000-0000-0000-000000000002',
            'platform_plan_id' => '8a000000-0000-0000-0000-000000000001',
            'version' => 1,
            'amount_minor' => 125000,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            'entitlements' => json_encode(['projects' => 3], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ];
        DB::table('platform_plan_versions')->insert($version);

        self::assertDatabaseHas('platform_plan_versions', [
            'platform_plan_id' => '8a000000-0000-0000-0000-000000000001',
            'version' => 1,
            'amount_minor' => 125000,
            'currency' => 'EGP',
        ]);
        $this->expectException(QueryException::class);
        DB::table('platform_plan_versions')->where('id', $version['id'])->update(['amount_minor' => 1]);
    }

    public function test_platform_subscription_entries_are_bound_to_the_company_subscription_period(): void
    {
        DB::table('companies')->insert([
            'id' => '8a000000-0000-0000-0000-000000000010',
            'label' => 'Synthetic subscription company',
            'company_types' => json_encode(['Client'], JSON_THROW_ON_ERROR),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plans')->insert([
            'id' => '8a000000-0000-0000-0000-000000000011',
            'code' => 'explicit-configured-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => '8a000000-0000-0000-0000-000000000012',
            'platform_plan_id' => '8a000000-0000-0000-0000-000000000011',
            'version' => 1,
            'amount_minor' => 125000,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            'entitlements' => json_encode(['projects' => 3], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscriptions')->insert([
            'id' => '8a000000-0000-0000-0000-000000000013',
            'company_id' => '8a000000-0000-0000-0000-000000000010',
            'current_plan_version_id' => '8a000000-0000-0000-0000-000000000012',
            'state' => 'pending',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_periods')->insert([
            'id' => '8a000000-0000-0000-0000-000000000014',
            'company_subscription_id' => '8a000000-0000-0000-0000-000000000013',
            'platform_plan_version_id' => '8a000000-0000-0000-0000-000000000012',
            'starts_at' => '2026-10-26 00:00:00',
            'ends_at' => '2026-11-26 00:00:00',
            'state' => 'pending',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_subscription_ledger_entries')->insert([
            'id' => '8a000000-0000-0000-0000-000000000015',
            'company_id' => '8a000000-0000-0000-0000-000000000010',
            'company_subscription_id' => '8a000000-0000-0000-0000-000000000013',
            'subscription_period_id' => '8a000000-0000-0000-0000-000000000014',
            'amount_minor' => 125000,
            'currency' => 'EGP',
            'state' => 'pending',
            'idempotency_key' => 'subscription-charge-001',
            'provider_key' => null,
            'provider_reference' => null,
            'occurred_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        self::assertDatabaseHas('platform_subscription_ledger_entries', [
            'company_id' => '8a000000-0000-0000-0000-000000000010',
            'company_subscription_id' => '8a000000-0000-0000-0000-000000000013',
            'subscription_period_id' => '8a000000-0000-0000-0000-000000000014',
            'state' => 'pending',
        ]);
        self::assertSame(1, DB::table('platform_subscription_ledger_entries')->count());
    }
}
