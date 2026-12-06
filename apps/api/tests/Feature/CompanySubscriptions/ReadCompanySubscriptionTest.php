<?php

namespace Tests\Feature\CompanySubscriptions;

use App\Models\User;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionReadRepository;
use App\Modules\CompanySubscriptions\Services\CompanySubscriptionReadProjectionCache;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ReadCompanySubscriptionTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY_A = '8b000000-0000-0000-0000-000000000001';

    private const COMPANY_B = '8b000000-0000-0000-0000-000000000002';

    private const ACCOUNT_A = '8b000000-0000-0000-0000-000000000003';

    private const PLAN_ID = '8b000000-0000-0000-0000-000000000004';

    private const PLAN_VERSION_ID = '8b000000-0000-0000-0000-000000000005';

    private const SUBSCRIPTION_ID = '8b000000-0000-0000-0000-000000000006';

    private const PERIOD_ID = '8b000000-0000-0000-0000-000000000007';

    private User $billingUser;

    protected function setUp(): void
    {
        parent::setUp();

        Company::query()->create([
            'id' => self::COMPANY_A,
            'label' => 'Synthetic Billing Company A',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::COMPANY_B,
            'label' => 'Synthetic Billing Company B',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->billingUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::ACCOUNT_A,
            'company_id' => self::COMPANY_A,
            'label' => 'Synthetic Billing Administrator',
            'status' => 'active',
            'record_version' => 1,
            'company_capabilities' => ['COMPANY_BILLING_ADMINISTRATOR'],
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::ACCOUNT_A,
            'user_id' => $this->billingUser->id,
        ]);

        DB::table('platform_plans')->insert([
            'id' => self::PLAN_ID,
            'code' => 'synthetic-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => self::PLAN_VERSION_ID,
            'platform_plan_id' => self::PLAN_ID,
            'version' => 4,
            'amount_minor' => 900000,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            // Plan versions are append only, so the no-terms case is seeded rather than updated.
            'entitlements' => $this->name() === 'test_a_plan_with_no_terms_sends_an_empty_object_not_a_list'
                ? '[]'
                : json_encode(['projects' => 12], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscriptions')->insert([
            'id' => self::SUBSCRIPTION_ID,
            'company_id' => self::COMPANY_A,
            'current_plan_version_id' => self::PLAN_VERSION_ID,
            'state' => 'pending',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_acceptances')->insert([
            'id' => '8b000000-0000-0000-0000-000000000010',
            'company_subscription_id' => self::SUBSCRIPTION_ID,
            'platform_plan_version_id' => self::PLAN_VERSION_ID,
            'accepted_by_customer_account_id' => self::ACCOUNT_A,
            'accepted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_periods')->insert([
            'id' => self::PERIOD_ID,
            'company_subscription_id' => self::SUBSCRIPTION_ID,
            'platform_plan_version_id' => self::PLAN_VERSION_ID,
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addMonth(),
            'state' => 'pending',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_billing_administrator_reads_only_its_company_and_exact_accepted_pending_plan(): void
    {
        Passport::actingAs($this->billingUser);

        $this->getJson('/api/v1/billing/subscription')
            ->assertOk()
            ->assertJsonPath('data.subscription_id', self::SUBSCRIPTION_ID)
            ->assertJsonPath('data.state', 'pending')
            ->assertJsonPath('data.accepted_plan.id', self::PLAN_VERSION_ID)
            ->assertJsonPath('data.accepted_plan.version', 4)
            ->assertJsonPath('data.accepted_plan.amount_minor', 900000)
            ->assertJsonPath('data.accepted_plan.entitlements.projects', 12)
            ->assertJsonPath('data.current_period.id', self::PERIOD_ID)
            ->assertJsonPath('data.mutation_access.status', 'unentitled')
            ->assertJsonPath('data.mutation_access.allows_contract_site_mutation', false)
            ->assertJsonPath('data.mutation_access.access_until', null)
            ->assertJsonMissingPath('data.company_id')
            ->assertJsonMissingPath('data.storage_locator');
    }

    public function test_a_plan_with_no_terms_sends_an_empty_object_not_a_list(): void
    {
        // Earlier tests may have cached this company's projection with the seeded terms.
        app(CompanySubscriptionReadProjectionCache::class)->invalidateCompany(self::COMPANY_A);
        Passport::actingAs($this->billingUser);

        $response = $this->getJson('/api/v1/billing/subscription')->assertOk();

        $this->assertStringContainsString('"entitlements":{}', $response->getContent());
    }

    public function test_mutation_access_is_current_and_is_not_part_of_the_cached_subscription_projection(): void
    {
        config([
            'cache.stores.redis' => ['driver' => 'array', 'serialize' => false],
            'company-subscriptions.grace_days' => 7,
        ]);
        Cache::forgetDriver('redis');
        $observedAt = now();
        $periodEndsAt = $observedAt->copy()->addDay();
        DB::table('company_subscriptions')->where('id', self::SUBSCRIPTION_ID)->update(['state' => 'active']);
        DB::table('company_subscription_periods')->where('id', self::PERIOD_ID)->update([
            'state' => 'verified',
            'starts_at' => $observedAt->copy()->subDay(),
            'ends_at' => $periodEndsAt,
        ]);
        Passport::actingAs($this->billingUser);

        try {
            $this->getJson('/api/v1/billing/subscription')
                ->assertOk()
                ->assertJsonPath('data.current_period.id', self::PERIOD_ID)
                ->assertJsonPath('data.mutation_access.status', 'active')
                ->assertJsonPath('data.mutation_access.allows_contract_site_mutation', true)
                ->assertJsonPath('data.mutation_access.access_until', $periodEndsAt->toIso8601String());

            $cache = app(CompanySubscriptionReadProjectionCache::class);
            $sourceVersion = app(CompanySubscriptionReadRepository::class)
                ->currentAcceptedProjectionVersionForCompany(self::COMPANY_A);
            self::assertIsString($sourceVersion);
            $cachedProjection = $cache->get(self::ACCOUNT_A, self::COMPANY_A, 1, $sourceVersion, ['COMPANY_BILLING_ADMINISTRATOR']);
            self::assertIsArray($cachedProjection);
            self::assertArrayNotHasKey('mutation_access', $cachedProjection);

            Carbon::setTestNow($observedAt->copy()->addDays(2));
            $graceSourceVersion = app(CompanySubscriptionReadRepository::class)
                ->currentAcceptedProjectionVersionForCompany(self::COMPANY_A);
            self::assertIsString($graceSourceVersion);
            self::assertNotSame($sourceVersion, $graceSourceVersion);

            $this->getJson('/api/v1/billing/subscription')
                ->assertOk()
                ->assertJsonPath('data.current_period', null)
                ->assertJsonPath('data.mutation_access.status', 'grace')
                ->assertJsonPath('data.mutation_access.allows_contract_site_mutation', true)
                ->assertJsonPath('data.mutation_access.access_until', $periodEndsAt->copy()->addDays(7)->toIso8601String());

            Carbon::setTestNow($observedAt->copy()->addDays(9));

            $this->getJson('/api/v1/billing/subscription')
                ->assertOk()
                ->assertJsonPath('data.current_period', null)
                ->assertJsonPath('data.mutation_access.status', 'expired')
                ->assertJsonPath('data.mutation_access.allows_contract_site_mutation', false)
                ->assertJsonPath('data.mutation_access.access_until', null);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_projection_version_tracks_a_period_start_without_a_subscription_row_write(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        $observedAt = now();
        $periodStartsAt = $observedAt->copy()->addDay();
        DB::table('company_subscriptions')->where('id', self::SUBSCRIPTION_ID)->update(['state' => 'active']);
        DB::table('company_subscription_periods')->where('id', self::PERIOD_ID)->update([
            'state' => 'verified',
            'starts_at' => $periodStartsAt,
            'ends_at' => $periodStartsAt->copy()->addMonth(),
        ]);
        Passport::actingAs($this->billingUser);

        try {
            $beforeStartVersion = app(CompanySubscriptionReadRepository::class)
                ->currentAcceptedProjectionVersionForCompany(self::COMPANY_A);
            self::assertIsString($beforeStartVersion);
            $this->getJson('/api/v1/billing/subscription')
                ->assertOk()
                ->assertJsonPath('data.current_period', null);

            Carbon::setTestNow($periodStartsAt->copy()->addMinute());
            $afterStartVersion = app(CompanySubscriptionReadRepository::class)
                ->currentAcceptedProjectionVersionForCompany(self::COMPANY_A);
            self::assertIsString($afterStartVersion);
            self::assertNotSame($beforeStartVersion, $afterStartVersion);

            $this->getJson('/api/v1/billing/subscription')
                ->assertOk()
                ->assertJsonPath('data.current_period.id', self::PERIOD_ID);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_billing_read_falls_back_to_mysql_when_redis_is_unavailable(): void
    {
        config(['database.redis.cache.port' => 1, 'database.redis.cache.timeout' => 0.01]);
        Cache::forgetDriver('redis');
        Passport::actingAs($this->billingUser);

        $this->getJson('/api/v1/billing/subscription')
            ->assertOk()
            ->assertJsonPath('data.subscription_id', self::SUBSCRIPTION_ID)
            ->assertJsonPath('data.accepted_plan.id', self::PLAN_VERSION_ID);
    }

    public function test_current_billing_authority_is_rechecked_before_using_a_cached_projection(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Passport::actingAs($this->billingUser);

        $this->getJson('/api/v1/billing/subscription')->assertOk();
        DB::table('customer_accounts')->where('id', self::ACCOUNT_A)->update([
            'company_capabilities' => json_encode([], JSON_THROW_ON_ERROR),
            'record_version' => 2,
        ]);

        $this->getJson('/api/v1/billing/subscription')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'SUBSCRIPTION_NOT_FOUND');
    }

    public function test_billing_administrator_capability_does_not_grant_project_read(): void
    {
        Project::query()->create([
            'id' => '8b000000-0000-0000-0000-000000000008',
            'label' => 'Synthetic unrelated project',
            'owner_company_id' => self::COMPANY_A,
            'creator_customer_user_id' => $this->billingUser->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:billing-no-project-authority:v1'],
        ]);
        Passport::actingAs($this->billingUser);

        $this->getJson('/api/v1/projects/8b000000-0000-0000-0000-000000000008')->assertNotFound();
    }

    public function test_company_without_billing_capability_cannot_read_another_company_subscription(): void
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => '8b000000-0000-0000-0000-000000000009',
            'company_id' => self::COMPANY_B,
            'label' => 'Synthetic unrelated company user',
            'status' => 'active',
            'record_version' => 1,
            'company_capabilities' => [],
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '8b000000-0000-0000-0000-000000000009',
            'user_id' => $user->id,
        ]);
        Passport::actingAs($user);

        $this->getJson('/api/v1/billing/subscription')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'SUBSCRIPTION_NOT_FOUND');
    }

    public function test_a_company_has_one_subscription_even_if_it_has_multiple_consultant_capacities(): void
    {
        $this->expectException(QueryException::class);
        DB::table('company_subscriptions')->insert([
            'id' => '8b000000-0000-0000-0000-000000000011',
            'company_id' => self::COMPANY_A,
            'current_plan_version_id' => self::PLAN_VERSION_ID,
            'state' => 'pending',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_accepted_plan_version_evidence_is_append_only(): void
    {
        $this->expectException(QueryException::class);
        DB::table('company_subscription_acceptances')
            ->where('company_subscription_id', self::SUBSCRIPTION_ID)
            ->update(['accepted_at' => now()->addMinute()]);
    }
}
