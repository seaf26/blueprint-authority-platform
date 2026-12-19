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

    private const PROJECT_ID = '75000000-0000-4000-8000-000000000001';

    private const TENDER_ID = '87000000-0000-4000-8000-000000000001';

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

    public function test_the_bid_team_lists_the_registered_tender_marked_as_bid_side_only(): void
    {
        Passport::actingAs($this->contractor);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/commands:register',
            ['expected_concurrency_version' => 1, 'business_version' => 1], ['Idempotency-Key' => 'register-bid-team-001'])
            ->assertAccepted();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['role_id' => 'contractor-estimator', 'permission_ids' => ['tender.documents.read']]);

        $this->getJson('/api/v1/tenders/my-registrations')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.bid_team_only', true);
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

        $this->getJson('/api/v1/tenders/my-registrations')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.0.registration_id', $registrationId)
            ->assertJsonPath('data.0.initial_deadline', null);

        $this->seedOpportunityQualificationRequirements();
        $this->getJson('/api/v1/tenders/opportunities')
            ->assertOk()
            ->assertJsonPath('data.0.registered', true)
            ->assertJsonPath('data.0.can_register', false);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->delete();
        $this->getJson('/api/v1/tenders/my-registrations')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_registration_retry_rejects_a_receipt_detached_from_its_registration_row(): void
    {
        Passport::actingAs($this->contractor);
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';
        $payload = ['expected_concurrency_version' => 1, 'business_version' => 1];
        $headers = ['Idempotency-Key' => 'register-binding-row-001'];
        $this->postJson($url, $payload, $headers)->assertAccepted();

        DB::table('tender_registrations')
            ->where('tender_package_id', self::TENDER_ID)
            ->update(['command_id' => 'different-original-command']);

        $this->postJson($url, $payload, $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');
        $this->assertDatabaseCount('tender_registrations', 1);
        $this->assertDatabaseCount('tender_registration_commands', 1);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_registration_retry_rejects_an_outbox_event_with_changed_scope(): void
    {
        Passport::actingAs($this->contractor);
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';
        $payload = ['expected_concurrency_version' => 1, 'business_version' => 1];
        $headers = ['Idempotency-Key' => 'register-binding-event-001'];
        $this->postJson($url, $payload, $headers)->assertAccepted();

        DB::table('outbox_messages')->update(['scope_company_id' => self::OWNER_COMPANY_ID]);

        $this->postJson($url, $payload, $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');
        $this->assertDatabaseCount('tender_registrations', 1);
        $this->assertDatabaseCount('tender_registration_commands', 1);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_registration_denies_if_contractor_login_identity_disappears_inside_the_transaction(): void
    {
        Passport::actingAs($this->contractor);
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities') || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/commands:register', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
        ], ['Idempotency-Key' => 'register-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The transaction must re-resolve the Contractor login identity.');
        $this->assertDatabaseCount('tender_registrations', 0);
        $this->assertDatabaseCount('tender_registration_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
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

    public function test_contractor_director_registers_without_a_tender_role_and_gets_contracts_manager(): void
    {
        Passport::actingAs($this->contractor);
        $this->seedOpportunityQualificationRequirements();
        $until = now()->addMonths(6)->startOfSecond();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'contractor-director',
            'permission_ids' => ['contract.read'],
            'scope_kind' => 'contract',
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => '88000000-0000-0000-0000-000000000001',
            'effective_until' => $until,
        ]);

        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonPath('data.0.can_register', true);
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/commands:register';
        $payload = ['expected_concurrency_version' => 1, 'business_version' => 1];
        $this->postJson($url, $payload, ['Idempotency-Key' => 'register-director-001'])->assertAccepted();

        $this->assertDatabaseCount('tender_registrations', 1);
        $granted = ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT_ID)
            ->where('role_id', 'contractor-contracts-manager')->where('scope_tender_id', self::TENDER_ID)->get();
        $this->assertCount(1, $granted);
        $this->assertContains('tender.prequalification.submit', $granted->first()->permission_ids);
        $this->assertSame($until->getTimestamp(), $granted->first()->effective_until->getTimestamp());
    }

    public function test_company_administrator_registers_without_a_tender_role(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->delete();
        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT_ID)->update(['company_capabilities' => json_encode(['COMPANY_ADMINISTRATOR'])]);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/commands:register', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
        ], ['Idempotency-Key' => 'register-admin-001'])->assertAccepted();

        $this->assertDatabaseCount('tender_registrations', 1);
        $this->assertDatabaseHas('scoped_access_grants', [
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'role_id' => 'contractor-contracts-manager',
            'scope_tender_id' => self::TENDER_ID,
        ]);
    }

    public function test_contractor_can_discover_only_published_opportunities_without_bid_or_price_data(): void
    {
        Passport::actingAs($this->contractor);
        $this->seedOpportunityQualificationRequirements();

        $this->getJson('/api/v1/tenders/opportunities')
            ->assertOk()
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.package_number', 'TND-20261026-001')
            ->assertJsonPath('data.0.can_register', true)
            ->assertJsonPath('data.0.accepted_evidence_formats.companyRegistration.0', 'application/pdf')
            ->assertJsonPath('data.0.required_evidence_expiry.companyRegistration', true)
            ->assertJsonPath('data.0.required_evidence_expiry.projectHistory', false)
            ->assertJsonMissingPath('data.0.technical_file_version_id')
            ->assertJsonMissingPath('data.0.financial_envelope_id')
            ->assertJsonMissingPath('data.0.total_price')
            ->assertJsonMissingPath('data.0.bids');
    }

    public function test_opportunity_discovery_is_not_available_to_non_contractors(): void
    {
        Passport::actingAs(User::factory()->create());

        $this->getJson('/api/v1/tenders/opportunities')->assertForbidden();
    }

    private function seedOpportunityQualificationRequirements(): void
    {
        $kinds = ['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'];
        DB::table('tender_prequalification_configurations')->insert([
            'id' => '97000000-0000-0000-0000-000000000001',
            'tender_package_id' => self::TENDER_ID,
            'initial_deadline' => now()->addDay(),
            'resubmission_deadline' => now()->addDays(2),
            'bid_deadline' => now()->addDays(3),
            'opening_at' => now()->addDays(4),
            'bid_bond_required' => false,
            'bid_bond_requirement_text' => null,
            'required_evidence_kinds' => json_encode($kinds, JSON_THROW_ON_ERROR),
            'required_evidence_formats' => json_encode(array_fill_keys($kinds, ['application/pdf']), JSON_THROW_ON_ERROR),
            'required_evidence_expiry' => json_encode([
                'companyRegistration' => true,
                'projectHistory' => false,
                'employeeCount' => false,
                'equipment' => false,
                'financialStatements' => false,
                'solvencyLetter' => false,
            ], JSON_THROW_ON_ERROR),
            'configured_by_customer_account_id' => '65000000-0000-0000-0000-000000000001',
            'created_at' => now(),
        ]);
    }
}
