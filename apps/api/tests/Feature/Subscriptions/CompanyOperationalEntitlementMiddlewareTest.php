<?php

namespace Tests\Feature\Subscriptions;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class CompanyOperationalEntitlementMiddlewareTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY = '8e000000-0000-0000-0000-000000000001';

    private const ACCOUNT = '8e000000-0000-0000-0000-000000000002';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        config(['company-subscriptions.grace_days' => null]);
        Company::query()->create([
            'id' => self::COMPANY,
            'label' => 'Synthetic unpaid company',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::ACCOUNT,
            'company_id' => self::COMPANY,
            'label' => 'Synthetic site engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->user = User::factory()->create([
            'name' => 'Synthetic Site Engineer',
            'email' => 'entitlement-site@example.invalid',
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::ACCOUNT,
            'user_id' => $this->user->id,
        ]);
        Passport::actingAs($this->user);
    }

    public function test_unentitled_site_write_is_denied_with_a_billing_recovery_path_before_command_validation(): void
    {
        $this->postJson('/api/v1/site/inspection-requests', [])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'COMPANY_SUBSCRIPTION_REQUIRED')
            ->assertJsonPath('error.recovery_path', '/dashboard/billing');
    }

    public function test_unentitled_ipc_write_is_denied_before_payment_command_validation(): void
    {
        $this->postJson('/api/v1/contracts/8e000000-0000-0000-0000-000000000099/payment-ipc-claims', [])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'COMPANY_SUBSCRIPTION_REQUIRED')
            ->assertJsonPath('error.recovery_path', '/dashboard/billing');
    }

    public function test_active_entitlement_passes_through_to_the_ordinary_command_validation(): void
    {
        $this->seedActiveSubscription();

        $this->postJson('/api/v1/site/inspection-requests', [])
            ->assertStatus(400)
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');
    }

    public function test_pending_company_subscription_is_denied_before_command_validation(): void
    {
        $this->seedActiveSubscription(1, 'pending');

        $this->postJson('/api/v1/site/inspection-requests', [])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'COMPANY_SUBSCRIPTION_REQUIRED')
            ->assertJsonPath('error.recovery_path', '/dashboard/billing');
    }

    public function test_expired_company_subscription_is_denied_before_command_validation(): void
    {
        $this->seedActiveSubscription(-8, 'expired');

        $this->postJson('/api/v1/site/inspection-requests', [])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'COMPANY_SUBSCRIPTION_REQUIRED');
    }

    public function test_grace_period_entitlement_passes_through_to_ordinary_route_authorization(): void
    {
        config(['company-subscriptions.grace_days' => 7]);
        $this->seedActiveSubscription(-3, 'expired');

        $this->postJson('/api/v1/site/inspection-requests', [])
            ->assertStatus(400)
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');
    }

    public function test_site_writes_and_contract_handover_writes_are_gated_but_reads_and_free_bidding_are_not(): void
    {
        $gatedCount = 0;
        $gatedPaymentCount = 0;
        $gatedContractCount = 0;
        foreach (Route::getRoutes() as $route) {
            $name = $route->getName();
            if ($name === null) {
                continue;
            }

            $methods = $route->methods();
            $isSiteWrite = str_starts_with($name, 'site.')
                && (in_array('POST', $methods, true) || in_array('PUT', $methods, true) || in_array('PATCH', $methods, true));
            $isHandoverWrite = str_starts_with($name, 'contracts.site-handovers.')
                && in_array('POST', $methods, true);
            $isPaymentWrite = str_starts_with($name, 'payments.')
                && (in_array('POST', $methods, true) || in_array('PUT', $methods, true) || in_array('PATCH', $methods, true));
            $isContractWrite = str_starts_with($name, 'contracts.')
                && (in_array('POST', $methods, true) || in_array('PUT', $methods, true) || in_array('PATCH', $methods, true));
            if ($isSiteWrite || $isHandoverWrite || $isPaymentWrite || $isContractWrite) {
                self::assertContains(
                    'App\\Modules\\CompanySubscriptions\\Http\\Middleware\\RequireCompanyMutationEntitlement',
                    $route->gatherMiddleware(),
                    "Route {$name} must enforce the current company entitlement.",
                );
                $gatedCount++;
                if ($isPaymentWrite) {
                    $gatedPaymentCount++;
                }
                if ($isContractWrite) {
                    $gatedContractCount++;
                }
            }
        }
        self::assertGreaterThan(20, $gatedCount, 'The source route inventory should include all current Contract, Payment, Site, and handover writes.');
        self::assertGreaterThan(5, $gatedPaymentCount, 'All IPC claim and quantity-dispute writes must require an active or grace company entitlement.');
        self::assertGreaterThan(5, $gatedContractCount, 'All state-changing Contract routes must require an active or grace company entitlement.');

        foreach (Route::getRoutes() as $route) {
            $name = $route->getName();
            if ($name !== null && str_starts_with($name, 'tender.')) {
                self::assertNotContains(
                    'App\\Modules\\CompanySubscriptions\\Http\\Middleware\\RequireCompanyMutationEntitlement',
                    $route->gatherMiddleware(),
                    "Tender route {$name} must remain outside the company operational entitlement gate.",
                );
            }
        }

        foreach ([
            'tender.registration.store',
            'tender.prequalification-evidence.upload',
            'tender.prequalification.submit',
            'tender.addenda.acknowledge',
            'tender.bids.submit',
            'tender.bids.revise',
            'tender.bidder-clarifications.responses.store',
        ] as $name) {
            $route = Route::getRoutes()->getByName($name);
            self::assertNotNull($route, "Expected invited-bidder route {$name} to exist.");
            self::assertNotContains(
                'App\\Modules\\CompanySubscriptions\\Http\\Middleware\\RequireCompanyMutationEntitlement',
                $route->gatherMiddleware(),
                "Invited bidder route {$name} must remain available without a company subscription.",
            );
        }

        foreach ([
            'site.inspections.show',
            'site.rfis.history',
            'site.rfis.attachments.download',
            'design.revisions.signoff',
            'payments.ipc-claims.options',
            'payments.ipc-claims.contractor-history',
            'payments.ipc-claims.qs-queue',
            'payments.ipc-quantity-disputes.owner-queue',
        ] as $name) {
            $route = Route::getRoutes()->getByName($name);
            self::assertNotNull($route, "Expected route {$name} to exist.");
            self::assertNotContains(
                'App\\Modules\\CompanySubscriptions\\Http\\Middleware\\RequireCompanyMutationEntitlement',
                $route->gatherMiddleware(),
                "Route {$name} must remain outside the company operational entitlement gate.",
            );
        }
    }

    private function seedActiveSubscription(int $periodEndOffsetDays = 1, string $subscriptionState = 'active'): void
    {
        DB::table('platform_plans')->insert([
            'id' => '8e000000-0000-0000-0000-000000000010',
            'code' => 'synthetic-operational-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => '8e000000-0000-0000-0000-000000000011',
            'platform_plan_id' => '8e000000-0000-0000-0000-000000000010',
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
            'id' => '8e000000-0000-0000-0000-000000000012',
            'company_id' => self::COMPANY,
            'current_plan_version_id' => '8e000000-0000-0000-0000-000000000011',
            'state' => $subscriptionState,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_acceptances')->insert([
            'id' => '8e000000-0000-0000-0000-000000000013',
            'company_subscription_id' => '8e000000-0000-0000-0000-000000000012',
            'platform_plan_version_id' => '8e000000-0000-0000-0000-000000000011',
            'accepted_by_customer_account_id' => self::ACCOUNT,
            'accepted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_checkout_requests')->insert([
            'id' => '8e000000-0000-0000-0000-000000000014',
            'company_id' => self::COMPANY,
            'company_subscription_id' => '8e000000-0000-0000-0000-000000000012',
            'platform_plan_version_id' => '8e000000-0000-0000-0000-000000000011',
            'idempotency_key' => 'synthetic-operational-checkout',
            'provider_key' => 'paymob',
            'provider_order_reference' => 'operational-order-001',
            'amount_minor' => 100,
            'currency' => 'EGP',
            'requested_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('company_subscription_periods')->insert([
            'id' => '8e000000-0000-0000-0000-000000000015',
            'company_subscription_id' => '8e000000-0000-0000-0000-000000000012',
            'platform_plan_version_id' => '8e000000-0000-0000-0000-000000000011',
            'checkout_request_id' => '8e000000-0000-0000-0000-000000000014',
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addDays($periodEndOffsetDays),
            'state' => 'verified',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
