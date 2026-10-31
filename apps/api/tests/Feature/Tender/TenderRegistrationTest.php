<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderRegistrationTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '55000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '55000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '75000000-0000-0000-0000-000000000001';

    private const TENDER_ID = '87000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_ACCOUNT_ID = '65000000-0000-0000-0000-000000000002';

    private User $contractor;

    protected function setUp(): void
    {
        parent::setUp();

        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $ownerUser = User::factory()->create();
        $this->contractor = User::factory()->create();
        CustomerAccount::query()->create(['id' => '65000000-0000-0000-0000-000000000001', 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Representative', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'user_id' => $this->contractor->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Tender Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $ownerUser->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-registration-project:v1'],
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-contracts-manager',
            'permission_ids' => ['tender.register'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => self::TENDER_ID,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'TND-20261026-001',
            'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => '65000000-0000-0000-0000-000000000001',
            'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'publish-registration-fixture',
            'command_fingerprint' => hash('sha256', 'publish-registration-fixture'),
            'issued_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_current_contractor_registers_once_and_retry_returns_the_original_result(): void
    {
        Passport::actingAs($this->contractor);
        $payload = ['expected_concurrency_version' => 1, 'business_version' => 1];
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';

        $first = $this->postJson($url, $payload, ['Idempotency-Key' => 'register-contractor-001'])
            ->assertAccepted()
            ->assertJsonPath('data.outcome', 'committed');
        $registrationId = DB::table('tender_registrations')
            ->where('tender_package_id', self::TENDER_ID)
            ->where('company_id', self::CONTRACTOR_COMPANY_ID)
            ->value('id');
        self::assertIsString($registrationId);
        $this->assertDatabaseHas('tender_registrations', [
            'id' => $registrationId,
            'tender_package_id' => self::TENDER_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'state' => 'registered',
        ]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.register', 'tender_package_id' => self::TENDER_ID]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.registration', 'aggregate_id' => $registrationId]);

        $this->postJson($url, $payload, ['Idempotency-Key' => 'register-contractor-001'])
            ->assertAccepted()
            ->assertJsonPath('data.result_id', $first->json('data.result_id'));
        $this->assertDatabaseCount('tender_registrations', 1);
        $this->assertDatabaseCount('outbox_messages', 1);

        $this->getJson('/api/v1/tenders/opportunities')
            ->assertOk()
            ->assertJsonPath('data.0.registered', true)
            ->assertJsonPath('data.0.can_register', false);
    }

    public function test_conflicting_retry_or_a_second_registration_key_cannot_change_the_result(): void
    {
        Passport::actingAs($this->contractor);
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';
        $this->postJson($url, ['expected_concurrency_version' => 1, 'business_version' => 1], ['Idempotency-Key' => 'register-contractor-002'])->assertAccepted();
        $this->postJson($url, ['expected_concurrency_version' => 1, 'business_version' => 2], ['Idempotency-Key' => 'register-contractor-002'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');
        $this->postJson($url, ['expected_concurrency_version' => 1, 'business_version' => 1], ['Idempotency-Key' => 'register-contractor-003'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED');
        $this->assertDatabaseCount('tender_registrations', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_registration_denies_an_unqualified_company_or_wrong_tender_scope(): void
    {
        Passport::actingAs($this->contractor);
        $company = Company::query()->findOrFail(self::CONTRACTOR_COMPANY_ID);
        $company->company_types = ['Consultant'];
        $company->save();
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';
        $payload = ['expected_concurrency_version' => 1, 'business_version' => 1];
        $this->postJson($url, $payload, ['Idempotency-Key' => 'register-wrong-company'])->assertForbidden();

        $company->company_types = ['Contractor'];
        $company->save();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['scope_tender_id' => '87000000-0000-0000-0000-000000000099']);
        $this->postJson($url, $payload, ['Idempotency-Key' => 'register-wrong-tender'])->assertForbidden();
        $this->assertDatabaseCount('tender_registrations', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_registration_requires_the_contractor_contracts_manager_role(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['role_id' => 'contractor-estimator']);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/commands:register', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
        ], ['Idempotency-Key' => 'register-wrong-role'])
            ->assertForbidden();

        $this->assertDatabaseCount('tender_registrations', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_contractor_can_discover_only_published_opportunities_without_bid_or_price_data(): void
    {
        Passport::actingAs($this->contractor);

        $this->getJson('/api/v1/tenders/opportunities')
            ->assertOk()
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.package_number', 'TND-20261026-001')
            ->assertJsonPath('data.0.can_register', true)
            ->assertJsonMissingPath('data.0.financial_envelope_id')
            ->assertJsonMissingPath('data.0.total_price')
            ->assertJsonMissingPath('data.0.bids');
    }

    public function test_opportunity_discovery_is_not_available_to_non_contractors(): void
    {
        Passport::actingAs(User::factory()->create());

        $this->getJson('/api/v1/tenders/opportunities')->assertForbidden();
    }
}
