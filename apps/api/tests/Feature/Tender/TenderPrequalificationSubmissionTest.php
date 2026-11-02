<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderPrequalificationSubmissionTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '57000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '57000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '77000000-0000-0000-0000-000000000001';

    private const TENDER_ID = '89000000-0000-0000-0000-000000000002';

    private const WORK_FIELD_ID = '8e000000-0000-0000-0000-000000000091';

    private const REGISTRATION_ID = '8a000000-0000-0000-0000-000000000002';

    private const CONTRACTOR_ACCOUNT_ID = '67000000-0000-0000-0000-000000000002';

    private const FILE_IDS = [
        '9a000000-0000-0000-0000-000000000001',
        '9a000000-0000-0000-0000-000000000002',
        '9a000000-0000-0000-0000-000000000003',
        '9a000000-0000-0000-0000-000000000004',
        '9a000000-0000-0000-0000-000000000005',
        '9a000000-0000-0000-0000-000000000006',
    ];

    private const EVIDENCE_KINDS = [
        'companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter',
    ];

    private User $contractor;

    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $ownerUser = User::factory()->create();
        $this->contractor = User::factory()->create();
        CustomerAccount::query()->create(['id' => '67000000-0000-0000-0000-000000000001', 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '67000000-0000-0000-0000-000000000001', 'user_id' => $ownerUser->id]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Representative', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'user_id' => $this->contractor->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Tender Qualification Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $ownerUser->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-prequalification-submission:v1'],
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '97000000-0000-0000-0000-000000000002',
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-contracts-manager',
            'permission_ids' => ['tender.prequalification.submit'],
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
        ScopedAccessGrant::query()->create([
            'id' => '97000000-0000-0000-0000-000000000003',
            'customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-technical-evaluator',
            'permission_ids' => ['tender.prequalification.evaluate'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => self::TENDER_ID,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DB::table('tender_work_fields')->insert([
            'id' => self::WORK_FIELD_ID,
            'code' => 'synthetic-default-field',
            'label' => 'Synthetic default field',
            'active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'work_field_id' => self::WORK_FIELD_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'TND-20261026-002',
            'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'publish-prequal-submission-fixture',
            'command_fingerprint' => hash('sha256', 'publish-prequal-submission-fixture'),
            'issued_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => '8b000000-0000-0000-0000-000000000002',
            'tender_package_id' => self::TENDER_ID,
            'initial_deadline' => now()->addDay(),
            'resubmission_deadline' => now()->addDays(2),
            'bid_deadline' => now()->addDays(4),
            'opening_at' => now()->addDays(5),
            'bid_bond_required' => false,
            'bid_bond_requirement_text' => null,
            'required_evidence_kinds' => json_encode(self::EVIDENCE_KINDS, JSON_THROW_ON_ERROR),
            'required_evidence_formats' => json_encode(array_fill_keys(self::EVIDENCE_KINDS, ['application/pdf']), JSON_THROW_ON_ERROR),
            'configured_by_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'created_at' => now(),
        ]);
        DB::table('tender_registrations')->insert([
            'id' => self::REGISTRATION_ID,
            'tender_package_id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'state' => 'registered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'registration-prequal-submission-fixture',
            'command_fingerprint' => hash('sha256', 'registration-prequal-submission-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_registered_contractor_can_read_its_own_prequalification_requirements_and_exact_evidence_versions(): void
    {
        $this->insertEvidenceVersions();
        Passport::actingAs($this->contractor);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.registration_id', self::REGISTRATION_ID)
            ->assertJsonPath('data.registration_state', 'registered')
            ->assertJsonPath('data.package_business_version', 1)
            ->assertJsonCount(6, 'data.required_evidence')
            ->assertJsonCount(6, 'data.evidence_versions')
            ->assertJsonCount(0, 'data.attempts')
            ->assertJsonMissingPath('data.evidence_versions.0.object_version_id')
            ->assertJsonMissingPath('data.evidence_versions.0.checksum_sha256');
    }

    public function test_prequalification_read_is_denied_for_a_contractor_without_the_submission_grant(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['permission_ids' => []]);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')->assertForbidden();
    }

    public function test_contractor_dashboard_lists_only_current_company_tenders_with_current_prequalification_authority(): void
    {
        Passport::actingAs($this->contractor);
        $response = $this->getJson('/api/v1/tenders/my-registrations')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.registration_id', self::REGISTRATION_ID)
            ->assertJsonPath('data.0.package_number', 'TND-20261026-002');
        self::assertArrayNotHasKey('owner_company_id', $response->json('data.0'));

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/my-registrations')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_owner_evaluator_reads_only_submitted_attempts_for_their_exact_tender_without_private_storage_metadata(): void
    {
        $this->insertEvidenceVersions();
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        $attemptId = '8c000000-0000-0000-0000-000000000001';
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([['fileVersionId' => self::FILE_IDS[0], 'evidenceKind' => self::EVIDENCE_KINDS[0]]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluator-fixture',
            'command_fingerprint' => hash('sha256', 'prequal-evaluator-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($owner);
        $response = $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER_ID)
            ->assertJsonCount(1, 'data.submissions')
            ->assertJsonPath('data.submissions.0.attempt_id', $attemptId)
            ->assertJsonPath('data.submissions.0.company_id', self::CONTRACTOR_COMPANY_ID)
            ->assertJsonPath('data.submissions.0.registration_record_version', 1)
            ->assertJsonPath('data.criteria', null)
            ->assertJsonPath('data.submissions.0.evidence.0.file_version_id', self::FILE_IDS[0]);
        self::assertArrayNotHasKey('object_version_id', $response->json('data.submissions.0.evidence.0'));
        self::assertArrayNotHasKey('checksum_sha256', $response->json('data.submissions.0.evidence.0'));

        $criteriaDocument = ['source' => 'synthetic-owner-approved-criteria', 'items' => [['id' => 'experience', 'label' => 'Relevant experience']]];
        DB::table('tender_qualification_criteria_standards')->insert([
            'id' => '8d000000-0000-0000-0000-000000000099',
            'version' => 7,
            'standard_document' => json_encode($criteriaDocument, JSON_THROW_ON_ERROR),
            'active' => true,
            'created_at' => now(),
        ]);
        DB::table('tender_project_field_criteria')->insert([
            'project_id' => self::PROJECT_ID,
            'work_field_id' => self::WORK_FIELD_ID,
            'criteria_id' => '8d000000-0000-0000-0000-000000000099',
            'criteria_version' => 7,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonPath('data.criteria.id', '8d000000-0000-0000-0000-000000000099')
            ->assertJsonPath('data.criteria.version', 7)
            ->assertJsonPath('data.criteria.document.source', 'synthetic-owner-approved-criteria')
            ->assertJsonPath('data.criteria.document.items.0.id', 'experience')
            ->assertJsonPath('data.submissions.0.registration_record_version', 1);

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000003')->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')->assertForbidden();
    }

    public function test_owner_evaluator_can_download_only_an_exact_file_version_pinned_to_a_submitted_attempt(): void
    {
        Storage::fake('local');
        $this->insertEvidenceVersions(firstEvidenceContents: 'synthetic confidential evidence');
        Storage::disk('local')->put('controlled-evidence/originals/object:'.self::FILE_IDS[0], 'synthetic confidential evidence');
        DB::table('tender_prequalification_attempts')->insert([
            'id' => '8c000000-0000-0000-0000-000000000010',
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([['fileVersionId' => self::FILE_IDS[0], 'evidenceKind' => self::EVIDENCE_KINDS[0]]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluator-download-fixture',
            'command_fingerprint' => hash('sha256', 'prequal-evaluator-download-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);

        $download = '/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evidence/'.self::FILE_IDS[0].'/download';
        $response = $this->get($download)->assertOk();
        self::assertSame('synthetic confidential evidence', $response->streamedContent());
        self::assertStringContainsString('private', $response->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        self::assertSame('nosniff', $response->headers->get('X-Content-Type-Options'));
        $this->assertDatabaseHas('controlled_file_download_audits', [
            'file_version_id' => self::FILE_IDS[0],
            'tender_package_id' => self::TENDER_ID,
            'actor_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'event_type' => 'completed',
        ]);

        $this->get('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evidence/'.self::FILE_IDS[1].'/download')
            ->assertNotFound();
        $this->assertDatabaseCount('controlled_file_download_audits', 2);

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000003')->update(['permission_ids' => []]);
        $this->get($download)->assertForbidden();
        $this->assertDatabaseCount('controlled_file_download_audits', 2);
    }

    public function test_evaluator_can_record_a_decision_against_an_exact_active_central_criteria_version(): void
    {
        $this->insertEvidenceVersions();
        $attemptId = '8c000000-0000-0000-0000-000000000091';
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([[
                'fileVersionId' => self::FILE_IDS[0],
                'evidenceKind' => self::EVIDENCE_KINDS[0],
                'evidenceRef' => ['recordType' => 'controlled.file-version', 'recordId' => self::FILE_IDS[0], 'businessVersion' => 3],
            ]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluate-attempt-001',
            'command_fingerprint' => hash('sha256', 'prequal-evaluate-attempt-001'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_qualification_criteria_standards')->insert([
            'id' => '8d000000-0000-0000-0000-000000000091',
            'version' => 4,
            'standard_document' => json_encode(['source' => 'owner-approved-central-standard'], JSON_THROW_ON_ERROR),
            'active' => true,
            'created_at' => now(),
        ]);
        DB::table('tender_project_field_criteria')->insert([
            'project_id' => self::PROJECT_ID,
            'work_field_id' => self::WORK_FIELD_ID,
            'criteria_id' => '8d000000-0000-0000-0000-000000000091',
            'criteria_version' => 4,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonCount(1, 'data.submissions');

        $payload = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'criteria_id' => '8d000000-0000-0000-0000-000000000091',
            'criteria_version' => 4,
            'decision' => 'Fail',
            'score' => 42,
            'reason' => 'The submitted experience does not satisfy the active standard.',
        ];
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate';
        $response = $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-evaluate-command-001'])
            ->assertAccepted()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.result_id', fn ($id) => is_string($id));
        $decisionId = $response->json('data.result_id');
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonCount(0, 'data.submissions');

        $this->assertDatabaseHas('tender_prequalification_decisions', [
            'id' => $decisionId,
            'attempt_id' => $attemptId,
            'criteria_id' => '8d000000-0000-0000-0000-000000000091',
            'criteria_version' => 4,
            'decision' => 'Fail',
            'score' => 42,
            'reason' => 'The submitted experience does not satisfy the active standard.',
        ]);
        $recordedEvidenceRefs = json_decode((string) DB::table('tender_prequalification_decisions')->where('id', $decisionId)->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(self::FILE_IDS[0], $recordedEvidenceRefs[0]['fileVersionId']);
        self::assertSame(self::EVIDENCE_KINDS[0], $recordedEvidenceRefs[0]['evidenceKind']);
        self::assertSame('controlled.file-version', $recordedEvidenceRefs[0]['reference']['recordType']);
        self::assertSame(self::FILE_IDS[0], $recordedEvidenceRefs[0]['reference']['recordId']);
        $this->assertDatabaseHas('tender_package_audits', [
            'action' => 'tender.prequalification.evaluate',
            'tender_package_id' => self::TENDER_ID,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'aggregate_type' => 'tender.qualification',
            'aggregate_id' => $decisionId,
        ]);
        $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-evaluate-command-001'])
            ->assertAccepted()->assertJsonPath('data.result_id', $decisionId);
        $this->assertDatabaseCount('tender_prequalification_decisions', 1);
        $this->assertDatabaseCount('outbox_messages', 1);

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')
            ->assertOk()
            ->assertJsonPath('data.attempts.0.decision', 'Fail')
            ->assertJsonPath('data.attempts.0.score', 42)
            ->assertJsonPath('data.attempts.0.criteria_id', '8d000000-0000-0000-0000-000000000091')
            ->assertJsonPath('data.attempts.0.criteria_version', 4)
            ->assertJsonPath('data.attempts.0.reason', 'The submitted experience does not satisfy the active standard.');
    }

    public function test_evaluator_cannot_use_inactive_or_wrong_version_central_criteria(): void
    {
        $attemptId = '8c000000-0000-0000-0000-000000000092';
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluate-attempt-002',
            'command_fingerprint' => hash('sha256', 'prequal-evaluate-attempt-002'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_qualification_criteria_standards')->insert([
            'id' => '8d000000-0000-0000-0000-000000000092',
            'version' => 4,
            'standard_document' => json_encode(['source' => 'owner-approved-central-standard'], JSON_THROW_ON_ERROR),
            'active' => false,
            'created_at' => now(),
        ]);
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'criteria_id' => '8d000000-0000-0000-0000-000000000092',
            'criteria_version' => 4,
            'decision' => 'Pass',
            'score' => 100,
        ], ['Idempotency-Key' => 'prequal-evaluate-inactive-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_CRITERIA_VERSION_UNAVAILABLE');
        $this->assertDatabaseCount('tender_prequalification_decisions', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_evaluator_cannot_apply_criteria_assigned_to_another_work_field(): void
    {
        $attemptId = '8c000000-0000-0000-0000-000000000094';
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluate-field-attempt',
            'command_fingerprint' => hash('sha256', 'prequal-evaluate-field-attempt'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $otherFieldId = '8e000000-0000-0000-0000-000000000095';
        DB::table('tender_work_fields')->insert([
            ['id' => $otherFieldId, 'code' => 'synthetic-field-other', 'label' => 'Other synthetic field', 'active' => true, 'created_at' => now(), 'updated_at' => now()],
        ]);
        DB::table('tender_qualification_criteria_standards')->insert([
            'id' => '8d000000-0000-0000-0000-000000000094',
            'version' => 2,
            'standard_document' => json_encode(['criteria' => 'synthetic'], JSON_THROW_ON_ERROR),
            'active' => true,
            'created_at' => now(),
        ]);
        DB::table('tender_project_field_criteria')->insert([
            'project_id' => self::PROJECT_ID,
            'work_field_id' => $otherFieldId,
            'criteria_id' => '8d000000-0000-0000-0000-000000000094',
            'criteria_version' => 2,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'criteria_id' => '8d000000-0000-0000-0000-000000000094',
            'criteria_version' => 2,
            'decision' => 'Pass',
            'score' => 100,
        ], ['Idempotency-Key' => 'prequal-evaluate-other-field-criteria'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_CRITERIA_VERSION_UNAVAILABLE');

        $otherProjectId = '77000000-0000-0000-0000-000000000094';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'Synthetic other criteria project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $owner->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:other-criteria-project:v1'],
        ]);
        DB::table('tender_project_field_criteria')->insert([
            'project_id' => $otherProjectId,
            'work_field_id' => self::WORK_FIELD_ID,
            'criteria_id' => '8d000000-0000-0000-0000-000000000094',
            'criteria_version' => 2,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'criteria_id' => '8d000000-0000-0000-0000-000000000094',
            'criteria_version' => 2,
            'decision' => 'Pass',
            'score' => 100,
        ], ['Idempotency-Key' => 'prequal-evaluate-other-project-criteria'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_CRITERIA_VERSION_UNAVAILABLE');
        $this->assertDatabaseCount('tender_prequalification_decisions', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_only_one_resubmission_is_allowed_after_fail_and_uses_the_configured_resubmission_deadline(): void
    {
        $this->insertEvidenceVersions();
        $this->insertPriorEvaluationAttempt('8c000000-0000-0000-0000-000000000093', 'Fail');
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['effective_until' => now()->addDays(3)]);

        $second = $this->submissionPayload();
        $second['expected_concurrency_version'] = 2;
        $this->travelTo(now()->addDay());
        $this->postJson($this->submitUrl(), $second, ['Idempotency-Key' => 'prequal-submit-resubmission-001'])
            ->assertAccepted()
            ->assertJsonPath('data.outcome', 'committed');
        $this->assertDatabaseHas('tender_prequalification_attempts', [
            'registration_id' => self::REGISTRATION_ID,
            'attempt_number' => 2,
            'status' => 'submitted',
        ]);

        $third = $second;
        $third['expected_concurrency_version'] = 3;
        $this->postJson($this->submitUrl(), $third, ['Idempotency-Key' => 'prequal-submit-third-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_ATTEMPT_NOT_PERMITTED');
        $this->assertDatabaseCount('tender_prequalification_attempts', 2);
    }

    public function test_resubmission_is_denied_without_a_fail_decision(): void
    {
        $this->insertEvidenceVersions();
        $this->insertPriorEvaluationAttempt('8c000000-0000-0000-0000-000000000094', null);
        Passport::actingAs($this->contractor);
        $payload = $this->submissionPayload();
        $payload['expected_concurrency_version'] = 2;

        $this->postJson($this->submitUrl(), $payload, ['Idempotency-Key' => 'prequal-submit-without-fail-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_ATTEMPT_NOT_PERMITTED');
        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
    }

    private function insertPriorEvaluationAttempt(string $attemptId, ?string $decision): void
    {
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prior-attempt-'.$attemptId,
            'command_fingerprint' => hash('sha256', 'prior-attempt-'.$attemptId),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_registrations')->where('id', self::REGISTRATION_ID)->update(['record_version' => 2, 'updated_at' => now()]);
        if ($decision === null) {
            return;
        }
        DB::table('tender_prequalification_decisions')->insert([
            'id' => (string) Str::uuid(),
            'attempt_id' => $attemptId,
            'criteria_id' => (string) Str::uuid(),
            'criteria_version' => 1,
            'decision' => $decision,
            'score' => 0,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'reason' => 'Did not meet the criteria.',
            'evaluator_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'evaluated_at' => now(),
            'command_id' => 'prior-decision-'.$attemptId,
            'command_fingerprint' => hash('sha256', 'prior-decision-'.$attemptId),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_evaluator_tender_list_contains_only_published_owner_tenders_with_a_current_exact_grant(): void
    {
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/my-evaluation-tenders')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.package_number', 'TND-20261026-002');

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000003')->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/my-evaluation-tenders')->assertOk()->assertJsonCount(0, 'data');

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/tenders/my-evaluation-tenders')->assertForbidden();
    }

    public function test_registered_contractor_submits_all_required_current_exact_versions_once(): void
    {
        $this->insertEvidenceVersions();
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonCount(0, 'data.submissions');

        Passport::actingAs($this->contractor);
        $first = $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-first-001'])
            ->assertAccepted()
            ->assertJsonPath('data.outcome', 'committed');
        $attemptId = $first->json('data.result_id');
        self::assertIsString($attemptId);
        $this->assertDatabaseHas('tender_prequalification_attempts', [
            'id' => $attemptId,
            'registration_id' => self::REGISTRATION_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
        ]);
        $pins = json_decode((string) DB::table('tender_prequalification_attempts')->where('id', $attemptId)->value('evidence_pins'), true, 512, JSON_THROW_ON_ERROR);
        self::assertCount(6, $pins);
        $submittedFileIds = array_column($pins, 'fileVersionId');
        sort($submittedFileIds, SORT_STRING);
        $expectedFileIds = self::FILE_IDS;
        sort($expectedFileIds, SORT_STRING);
        self::assertSame($expectedFileIds, $submittedFileIds);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.prequalification.submit', 'tender_package_id' => self::TENDER_ID]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.qualification-attempt', 'aggregate_id' => $attemptId]);

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-first-001'])
            ->assertAccepted()
            ->assertJsonPath('data.result_id', $attemptId);
        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
        $this->assertDatabaseCount('tender_prequalification_attempt_evidence', 6);
        $this->assertDatabaseCount('outbox_messages', 1);

        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonCount(1, 'data.submissions')
            ->assertJsonPath('data.submissions.0.attempt_id', $attemptId);
    }

    public function test_submission_rejects_expired_missing_duplicate_or_foreign_exact_versions_without_partial_state(): void
    {
        $this->insertEvidenceVersions(expiredFirst: true);
        Passport::actingAs($this->contractor);
        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-expired-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_EVIDENCE_EXPIRED');

        $payload = $this->submissionPayload();
        $payload['evidence_file_version_ids'][1] = '9a000000-0000-0000-0000-000000000099';
        $this->postJson($this->submitUrl(), $payload, ['Idempotency-Key' => 'prequal-submit-foreign-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_EVIDENCE_INCOMPLETE');

        $payload = $this->submissionPayload();
        $payload['evidence_file_version_ids'][1] = $payload['evidence_file_version_ids'][0];
        $this->postJson($this->submitUrl(), $payload, ['Idempotency-Key' => 'prequal-submit-duplicate-001'])
            ->assertUnprocessable();

        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_submission_after_deadline_records_late_attempt_without_creating_a_submission(): void
    {
        $this->insertEvidenceVersions();
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['effective_until' => now()->addDays(3)]);
        $this->travel(2)->days();

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-late-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_SUBMISSION_LATE');

        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
        $this->assertDatabaseHas('tender_prequalification_late_attempts', ['command_id' => 'prequal-submit-late-001', 'registration_id' => self::REGISTRATION_ID]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.prequalification.submit-late', 'tender_package_id' => self::TENDER_ID]);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_wrong_role_and_stale_or_conflicting_retries_cannot_change_the_attempt(): void
    {
        $this->insertEvidenceVersions();
        Passport::actingAs($this->contractor);
        $url = $this->submitUrl();
        $payload = $this->submissionPayload();

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['role_id' => 'contractor-estimator']);
        $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-submit-wrong-role'])
            ->assertForbidden();
        $this->assertDatabaseCount('tender_prequalification_attempts', 0);

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['role_id' => 'contractor-contracts-manager']);
        $first = $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-submit-retry-001'])->assertAccepted();
        $attemptId = $first->json('data.result_id');

        $differentPayload = $payload;
        $differentPayload['evidence_file_version_ids'][0] = '9a000000-0000-0000-0000-000000000099';
        $this->postJson($url, $differentPayload, ['Idempotency-Key' => 'prequal-submit-retry-001'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-submit-stale-version'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->postJson($url, $payload, ['Idempotency-Key' => 'prequal-submit-retry-001'])
            ->assertAccepted()
            ->assertJsonPath('data.result_id', $attemptId);
        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
        $this->assertDatabaseCount('tender_prequalification_attempt_evidence', 6);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    private function submitUrl(?string $tenderId = null): string
    {
        return '/api/v1/tenders/'.($tenderId ?? self::TENDER_ID).'/prequalification/commands:submit';
    }

    /** @return array{expected_concurrency_version:int,business_version:int,evidence_file_version_ids:list<string>} */
    private function submissionPayload(): array
    {
        return ['expected_concurrency_version' => 1, 'business_version' => 1, 'evidence_file_version_ids' => self::FILE_IDS];
    }

    private function insertEvidenceVersions(bool $expiredFirst = false, ?string $firstEvidenceContents = null): void
    {
        foreach (self::FILE_IDS as $index => $fileVersionId) {
            DB::table('controlled_file_versions')->insert([
                'id' => 'prequal-evidence:'.$fileVersionId,
                'file_version_id' => $fileVersionId,
                'file_id' => (string) Str::uuid(),
                'filename' => self::EVIDENCE_KINDS[$index].'.pdf',
                'media_type' => 'application/pdf',
                'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID,
                'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
                'server_recorded_at' => now(),
                'object_version_id' => 'object:'.$fileVersionId,
                'checksum_sha256' => hash('sha256', $index === 0 && $firstEvidenceContents !== null ? $firstEvidenceContents : $fileVersionId),
                'project_id' => self::PROJECT_ID,
                'scope_company_id' => self::CONTRACTOR_COMPANY_ID,
                'scope_contract_id' => null,
                'scope_tender_id' => self::TENDER_ID,
                'owning_record_type' => 'tender.prequalification-evidence',
                'owning_record_id' => self::REGISTRATION_ID,
                'owning_business_version' => 1,
                'lifecycle' => 'original',
                'replaces_file_version_id' => null,
                'source_design_evidence_ref' => null,
                'correction' => null,
                'evidence_kind' => self::EVIDENCE_KINDS[$index],
                'expires_at' => $expiredFirst && $index === 0 ? now()->subDay()->toDateString() : null,
                'created_at' => now(),
            ]);
        }
    }
}
