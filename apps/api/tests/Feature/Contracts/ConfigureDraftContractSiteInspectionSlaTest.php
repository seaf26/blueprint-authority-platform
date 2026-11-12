<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ConfigureDraftContractSiteInspectionSlaTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = 'ce100000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY = 'ce100000-0000-0000-0000-000000000002';

    private const PROJECT = 'ce200000-0000-0000-0000-000000000001';

    private const CONTRACT = 'ce300000-0000-0000-0000-000000000001';

    private const OWNER_ACCOUNT = 'ce400000-0000-0000-0000-000000000001';

    private const CONTRACTOR_ACCOUNT = 'ce400000-0000-0000-0000-000000000002';

    private const STANDARD_ITEM = 'ce500000-0000-0000-0000-000000000001';

    private const COMPLEX_ITEM = 'ce500000-0000-0000-0000-000000000002';

    /** @var array<string, User> */
    private array $users = [];

    public function test_owner_administrator_publishes_complete_draft_sla_snapshot(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);

        $response = $this->withHeader('Idempotency-Key', 'draft-sla-snapshot-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', [
                'expected_contract_business_version' => 1,
                'expected_contract_record_version' => 1,
                'standard_hours' => '4.000',
                'complex_hours' => '12.500',
                'work_items' => [
                    ['work_item_id' => self::STANDARD_ITEM, 'inspection_class' => 'standard'],
                    ['work_item_id' => self::COMPLEX_ITEM, 'inspection_class' => 'complex'],
                ],
            ]);

        $response->assertCreated()
            ->assertJsonPath('data.contract_business_version', 2)
            ->assertJsonPath('data.contract_record_version', 2)
            ->assertJsonPath('data.standard_hours', '4.000')
            ->assertJsonPath('data.complex_hours', '12.500')
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.terms_reference.record_type', 'contract-site-inspection-sla-terms')
            ->assertJsonPath('data.terms_reference.contract_business_version', 2)
            ->assertJsonPath('data.terms_reference.terms_version', 1)
            ->assertJsonStructure(['data' => ['event_id', 'terms_reference' => ['record_id']], 'meta' => ['data_as_of']]);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 2, 'record_version' => 2, 'state' => 'Draft', 'site_activation' => 'Locked']);
        $this->assertDatabaseHas('contract_site_inspection_sla_terms', ['contract_id' => self::CONTRACT, 'contract_business_version' => 2, 'standard_hours' => '4.000', 'complex_hours' => '12.500']);
        $this->assertDatabaseHas('contract_work_items', ['contract_id' => self::CONTRACT, 'contract_business_version' => 2, 'item_code' => 'A-100', 'inspection_class' => 'standard']);
        $this->assertDatabaseHas('contract_work_items', ['contract_id' => self::CONTRACT, 'contract_business_version' => 2, 'item_code' => 'S-200', 'inspection_class' => 'complex']);
    }

    public function test_contractor_cannot_configure_draft_site_inspection_sla_even_with_the_permission(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::CONTRACTOR_ACCOUNT]);

        $this->withHeader('Idempotency-Key', 'draft-sla-contractor-denied-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseMissing('contract_site_inspection_sla_terms', ['contract_id' => self::CONTRACT]);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 1, 'record_version' => 1]);
    }

    public function test_owner_administrator_from_another_company_is_denied_without_writes(): void
    {
        $this->seedDraftContract();
        $foreignCompany = 'ce100000-0000-0000-0000-000000000003';
        $foreignAccount = 'ce400000-0000-0000-0000-000000000003';
        Company::query()->create(['id' => $foreignCompany, 'label' => 'Synthetic Foreign Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $this->createAuthority($foreignAccount, $foreignCompany, 'owner-administrator', ['contract.site-inspection-sla.configure']);
        $this->seedCompanyOperationalSubscription($foreignCompany, $foreignAccount);
        Passport::actingAs($this->users[$foreignAccount]);

        $this->withHeader('Idempotency-Key', 'draft-sla-foreign-owner-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 1, 'record_version' => 1, 'state' => 'Draft']);
        $this->assertDatabaseCount('contract_work_items', 2);
        $this->assertDatabaseCount('contract_site_inspection_sla_terms', 0);
        $this->assertDatabaseCount('contract_site_inspection_sla_commands', 0);
        $this->assertDatabaseCount('contract_site_inspection_sla_audits', 0);
        $this->assertDatabaseMissing('outbox_messages', ['event_type' => 'contracts.site-inspection-sla.configured']);
    }

    public function test_snapshot_rejects_missing_work_item_classification_without_creating_a_version(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);
        $request = $this->validRequest();
        $request['work_items'] = [['work_item_id' => self::STANDARD_ITEM, 'inspection_class' => 'standard']];

        $this->withHeader('Idempotency-Key', 'draft-sla-incomplete-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $request)
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'INVALID_REQUEST');

        $this->assertDatabaseMissing('contract_site_inspection_sla_terms', ['contract_id' => self::CONTRACT]);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 1, 'record_version' => 1]);
    }

    public function test_owner_administrator_reads_only_the_draft_sla_configuration_projection(): void
    {
        $this->seedDraftContract();
        DB::table('contract_site_inspection_sla_terms')->insert([
            'id' => 'ce800000-0000-0000-0000-000000000001',
            'contract_id' => self::CONTRACT,
            'contract_business_version' => 1,
            'terms_version' => 1,
            'standard_hours' => '6.000',
            'complex_hours' => '18.000',
            'created_at' => now(),
        ]);
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/draft-site-inspection-sla-configuration')
            ->assertOk()
            ->assertJsonPath('data.contract_id', self::CONTRACT)
            ->assertJsonPath('data.state', 'Draft')
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.business_version', 1)
            ->assertJsonPath('data.record_version', 1)
            ->assertJsonPath('data.sla_terms.standard_hours', '6.000')
            ->assertJsonPath('data.sla_terms.complex_hours', '18.000')
            ->assertJsonPath('data.sla_terms.terms_reference.record_id', 'ce800000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.work_items.0.work_item_id', self::STANDARD_ITEM)
            ->assertJsonPath('data.work_items.0.item_code', 'A-100')
            ->assertJsonPath('data.work_items.0.display_label', 'Synthetic A-100')
            ->assertJsonStructure(['data' => ['work_items', 'sla_terms'], 'meta' => ['data_as_of']]);
    }

    public function test_contractor_cannot_read_the_owner_draft_sla_configuration_even_with_the_configure_permission(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::CONTRACTOR_ACCOUNT]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/draft-site-inspection-sla-configuration')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND')
            ->assertJsonStructure(['meta' => ['data_as_of']]);
    }

    public function test_active_contract_configuration_is_denied_without_any_mutation(): void
    {
        $this->seedDraftContract();
        DB::table('contracts')->where('id', self::CONTRACT)->update(['state' => 'Active']);
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);

        $this->withHeader('Idempotency-Key', 'draft-sla-active-denied-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 1, 'record_version' => 1, 'state' => 'Active']);
        $this->assertDatabaseCount('contract_site_inspection_sla_terms', 0);
        $this->assertDatabaseCount('contract_site_inspection_sla_commands', 0);
        $this->assertDatabaseCount('contract_site_inspection_sla_audits', 0);
        $this->assertDatabaseMissing('outbox_messages', ['event_type' => 'contracts.site-inspection-sla.configured']);
    }

    public function test_identical_idempotency_replay_returns_the_original_auditable_result_without_a_second_mutation(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);

        $first = $this->withHeader('Idempotency-Key', 'draft-sla-replay-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertCreated()
            ->assertJsonStructure(['data' => ['event_id', 'terms_reference' => ['record_id']], 'meta' => ['data_as_of']]);
        $eventId = $first->json('data.event_id');
        $termsId = $first->json('data.terms_reference.record_id');

        $this->withHeader('Idempotency-Key', 'draft-sla-replay-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertOk()
            ->assertJsonPath('data.event_id', $eventId)
            ->assertJsonPath('data.terms_reference.record_id', $termsId)
            ->assertJsonStructure(['meta' => ['data_as_of']]);

        $this->assertDatabaseCount('contract_site_inspection_sla_terms', 1);
        $this->assertDatabaseCount('contract_site_inspection_sla_commands', 1);
        $this->assertDatabaseCount('contract_site_inspection_sla_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_changed_request_with_same_idempotency_key_conflicts_without_a_second_mutation(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);
        $request = $this->validRequest();
        $this->withHeader('Idempotency-Key', 'draft-sla-changed-replay-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $request)
            ->assertCreated();

        $changed = $request;
        $changed['standard_hours'] = '5.000';
        $this->withHeader('Idempotency-Key', 'draft-sla-changed-replay-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $changed)
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 2, 'record_version' => 2]);
        $this->assertDatabaseCount('contract_work_items', 4);
        $this->assertDatabaseCount('contract_site_inspection_sla_terms', 1);
        $this->assertDatabaseCount('contract_site_inspection_sla_commands', 1);
        $this->assertDatabaseCount('contract_site_inspection_sla_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_outbox_insert_failure_rolls_back_contract_terms_command_and_audit(): void
    {
        $trigger = 'contract_sla_test_outbox_failure';
        DB::unprepared("CREATE TRIGGER {$trigger} BEFORE INSERT ON outbox_messages FOR EACH ROW BEGIN IF NEW.event_type = 'contracts.site-inspection-sla.configured' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic outbox persistence failure'; END IF; END");
        try {
            // MySQL trigger DDL implicitly commits RefreshDatabase's outer transaction.
            // End Laravel's now-stale transaction level, then run the fixture and command
            // inside a fresh transaction whose rollback can be verified safely.
            DB::rollBack();
            DB::beginTransaction();
            $this->seedDraftContract();
            Passport::actingAs($this->users[self::OWNER_ACCOUNT]);
            $this->withHeader('Idempotency-Key', 'draft-sla-outbox-rollback-001')
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
                ->assertStatus(500);

            $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'business_version' => 1, 'record_version' => 1, 'state' => 'Draft']);
            $this->assertDatabaseCount('contract_work_items', 2);
            $this->assertDatabaseCount('contract_site_inspection_sla_terms', 0);
            $this->assertDatabaseCount('contract_site_inspection_sla_commands', 0);
            $this->assertDatabaseCount('contract_site_inspection_sla_audits', 0);
            $this->assertDatabaseMissing('outbox_messages', ['event_type' => 'contracts.site-inspection-sla.configured']);
        } finally {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }
            DB::unprepared("DROP TRIGGER IF EXISTS {$trigger}");
        }
    }

    public function test_command_and_audit_history_are_database_immutable(): void
    {
        $this->seedDraftContract();
        Passport::actingAs($this->users[self::OWNER_ACCOUNT]);

        $this->withHeader('Idempotency-Key', 'draft-sla-history-immutable-001')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/commands:configure-site-inspection-sla', $this->validRequest())
            ->assertCreated();

        try {
            DB::table('contract_site_inspection_sla_commands')
                ->where('command_id', 'draft-sla-history-immutable-001')
                ->update(['command_fingerprint' => str_repeat('0', 64)]);
            self::fail('The database allowed an SLA command history update.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }

        try {
            DB::table('contract_site_inspection_sla_audits')->delete();
            self::fail('The database allowed an SLA audit history deletion.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
    }

    /** @return array<string,mixed> */
    private function validRequest(): array
    {
        return [
            'expected_contract_business_version' => 1,
            'expected_contract_record_version' => 1,
            'standard_hours' => '4.000',
            'complex_hours' => '12.500',
            'work_items' => [
                ['work_item_id' => self::STANDARD_ITEM, 'inspection_class' => 'standard'],
                ['work_item_id' => self::COMPLEX_ITEM, 'inspection_class' => 'complex'],
            ],
        ];
    }

    private function seedDraftContract(): void
    {
        Company::query()->create(['id' => self::OWNER_COMPANY, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR_COMPANY, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic SLA project', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => User::factory()->create()->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:draft-sla-project:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY, 'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => 'ce600000-0000-0000-0000-000000000001', 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'ce600000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'ce700000-0000-0000-0000-000000000001', 'state' => 'Draft', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([[self::STANDARD_ITEM, 'A-100', 'architectural'], [self::COMPLEX_ITEM, 'S-200', 'structural']] as [$id, $code, $discipline]) {
            DB::table('contract_work_items')->insert([
                'id' => $id, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
                'source_file_version_id' => 'ce700000-0000-0000-0000-000000000001', 'source_locator' => 'schedule:'.$code,
                'item_code' => $code, 'description' => 'Synthetic '.$code, 'discipline' => $discipline, 'unit' => 'm2', 'contracted_quantity' => '10.000000000',
                'location' => 'Grid A', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->createAuthority(self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'owner-administrator', ['contract.site-inspection-sla.configure']);
        $this->createAuthority(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY, 'contractor-site-manager', ['contract.site-inspection-sla.configure']);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::OWNER_ACCOUNT);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::CONTRACTOR_ACCOUNT);
    }

    /** @param list<string> $permissions */
    private function createAuthority(string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        $user = User::factory()->create();
        $this->users[$accountId] = $user;
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $roleId, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $roleId,
            'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Draft']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }
}
