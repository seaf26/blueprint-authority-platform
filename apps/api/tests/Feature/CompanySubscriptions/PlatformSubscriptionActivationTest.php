<?php

namespace Tests\Feature\CompanySubscriptions;

use App\Models\User;
use App\Modules\CompanySubscriptions\Services\CompanyMutationEntitlement;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class PlatformSubscriptionActivationTest extends TestCase
{
    use RefreshDatabase;

    private User $platformUser;

    private Company $customer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->platformUser = $this->makeUser('Platform', ['PLATFORM_ADMINISTRATOR'], 'platform@example.test')[0];
        [, , $this->customer] = $this->makeUser('Owner', ['COMPANY_ADMINISTRATOR'], 'admin@owner.example.test');
    }

    public function test_activation_grants_operational_entitlement_and_is_visible_in_the_company_list(): void
    {
        $entitlement = app(CompanyMutationEntitlement::class);
        self::assertFalse($entitlement->forCompany($this->customer->id)->allowsContractSiteMutation);

        Passport::actingAs($this->platformUser);
        $until = CarbonImmutable::now()->addMonths(6)->startOfSecond();
        $this->postJson($this->url(), ['valid_until' => $until->toAtomString()])
            ->assertOk()->assertJsonPath('data.outcome', 'activated')->assertJsonPath('data.subscription_state', 'active');

        $result = $entitlement->forCompany($this->customer->id);
        self::assertSame('active', $result->status);
        self::assertTrue($result->allowsContractSiteMutation);
        $this->assertDatabaseHas('company_subscriptions', ['company_id' => $this->customer->id, 'state' => 'active']);
        $this->assertDatabaseHas('platform_subscription_ledger_entries', ['company_id' => $this->customer->id, 'provider_key' => 'manual', 'amount_minor' => 0]);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'subscription.activated', 'company_id' => $this->customer->id]);

        $row = collect($this->getJson('/api/v1/platform/companies')->assertOk()->json('data.items'))->firstWhere('company_id', $this->customer->id);
        self::assertSame('active', $row['subscription_status']);
        self::assertSame($until->toAtomString(), CarbonImmutable::parse($row['subscription_valid_until'])->utc()->toAtomString());
    }

    public function test_replay_changes_nothing_and_extension_adds_a_period_but_shortening_is_refused(): void
    {
        Passport::actingAs($this->platformUser);
        $first = CarbonImmutable::now()->addMonths(2)->startOfSecond();
        $this->postJson($this->url(), ['valid_until' => $first->toAtomString()])->assertOk();
        $this->postJson($this->url(), ['valid_until' => $first->toAtomString()])->assertOk()->assertJsonPath('data.outcome', 'unchanged');
        self::assertSame(1, DB::table('company_subscription_periods')->count());

        $this->travel(5)->seconds();
        $later = $first->addMonths(10);
        $this->postJson($this->url(), ['valid_until' => $later->toAtomString()])->assertOk()->assertJsonPath('data.outcome', 'activated');
        self::assertSame(2, DB::table('company_subscription_periods')->count());
        self::assertSame(1, DB::table('company_subscriptions')->where('company_id', $this->customer->id)->count());
        self::assertSame(1, DB::table('company_subscription_acceptances')->count());
        self::assertSame($later->toAtomString(), app(CompanyMutationEntitlement::class)->forCompany($this->customer->id)->accessUntil?->toAtomString());

        $this->postJson($this->url(), ['valid_until' => $first->toAtomString()])->assertStatus(409);
        self::assertSame(2, DB::table('company_subscription_periods')->count());
    }

    public function test_invalid_periods_unknown_fields_other_actors_and_other_targets_are_refused(): void
    {
        Passport::actingAs($this->platformUser);
        $this->postJson($this->url(), ['valid_until' => CarbonImmutable::now()->subDay()->toAtomString()])->assertUnprocessable();
        $this->postJson($this->url(), ['valid_until' => CarbonImmutable::now()->addYears(9)->toAtomString()])->assertUnprocessable();
        $this->postJson($this->url(), ['valid_until' => 'garbage'])->assertUnprocessable();
        $this->postJson($this->url(), ['valid_until' => CarbonImmutable::now()->addDay()->toAtomString(), 'plan' => 'x'])->assertUnprocessable();
        $this->postJson('/api/v1/platform/companies/'.Str::uuid().'/subscription:activate', ['valid_until' => CarbonImmutable::now()->addDay()->toAtomString()])->assertNotFound();
        $platformCompanyId = Company::query()->where('company_types', 'like', '%Platform%')->value('id');
        $this->postJson('/api/v1/platform/companies/'.$platformCompanyId.'/subscription:activate', ['valid_until' => CarbonImmutable::now()->addDay()->toAtomString()])->assertNotFound();

        $companyAdmin = User::query()->where('email', 'admin@owner.example.test')->firstOrFail();
        Passport::actingAs($companyAdmin);
        $this->postJson($this->url(), ['valid_until' => CarbonImmutable::now()->addDay()->toAtomString()])->assertForbidden();
        self::assertSame(0, DB::table('company_subscriptions')->count());
    }

    private function url(): string
    {
        return '/api/v1/platform/companies/'.$this->customer->id.'/subscription:activate';
    }

    /**
     * @param  list<string>  $capabilities
     * @return array{0:User,1:CustomerAccount,2:Company}
     */
    private function makeUser(string $companyType, array $capabilities, string $email): array
    {
        $company = Company::query()->create([
            'id' => (string) Str::uuid(), 'label' => $companyType.' '.Str::random(6), 'company_types' => [$companyType], 'status' => 'active', 'record_version' => 1,
        ]);
        $user = User::factory()->create(['email' => $email]);
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $company->id, 'label' => $email, 'status' => 'active', 'record_version' => 1,
            'company_capabilities' => $capabilities,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

        return [$user, $account, $company];
    }
}
