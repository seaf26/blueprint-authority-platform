<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Tender\Services\MaterializeTenderPrequalificationDecisionNotification;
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

    private const OPTIONAL_EXPIRY_TEST = 'test_submission_rejects_an_expired_date_even_when_that_category_does_not_require_one';

    private const OPTIONAL_MISSING_EXPIRY_TEST = 'test_submission_accepts_missing_dates_when_no_category_requires_expiry';

    private const OWNER_COMPANY_ID = '57000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '57000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '77000000-0000-0000-0000-000000000001';

    private const TENDER_ID = '89000000-0000-0000-0000-000000000002';

    private const WORK_FIELD_ID = '8e000000-0000-0000-0000-000000000091';

    private const REGISTRATION_ID = '8a000000-0000-0000-0000-000000000002';

    private const NOT_ALLOWED_TENDER_ID = '89000000-0000-0000-0000-000000000003';

    private const NOT_ALLOWED_REGISTRATION_ID = '8a000000-0000-0000-0000-000000000003';

    private const NOT_ALLOWED_CONFIGURATION_ID = '8b000000-0000-0000-0000-000000000003';

    private const NOT_ALLOWED_GRANT_ID = '97000000-0000-0000-0000-000000000004';

    private const NOT_ALLOWED_FILE_IDS = [
        '9a000000-0000-0000-0000-000000000011',
        '9a000000-0000-0000-0000-000000000012',
        '9a000000-0000-0000-0000-000000000013',
        '9a000000-0000-0000-0000-000000000014',
        '9a000000-0000-0000-0000-000000000015',
        '9a000000-0000-0000-0000-000000000016',
    ];

    private const RIVAL_COMPANY_ID = '57000000-0000-0000-0000-000000000003';

    private const RIVAL_ACCOUNT_ID = '67000000-0000-0000-0000-000000000003';

    private const RIVAL_REGISTRATION_ID = '8a000000-0000-0000-0000-000000000004';

    private const RIVAL_FILE_IDS = [
        '9a000000-0000-0000-0000-000000000021',
        '9a000000-0000-0000-0000-000000000022',
        '9a000000-0000-0000-0000-000000000023',
        '9a000000-0000-0000-0000-000000000024',
        '9a000000-0000-0000-0000-000000000025',
        '9a000000-0000-0000-0000-000000000026',
    ];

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
            'required_evidence_expiry' => json_encode(
                in_array($this->name(), [self::OPTIONAL_EXPIRY_TEST, self::OPTIONAL_MISSING_EXPIRY_TEST], true)
                    ? array_fill_keys(self::EVIDENCE_KINDS, false)
                    : array_replace(array_fill_keys(self::EVIDENCE_KINDS, false), ['companyRegistration' => true]),
                JSON_THROW_ON_ERROR,
            ),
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

        $response = $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.registration_id', self::REGISTRATION_ID)
            ->assertJsonPath('data.registration_state', 'registered')
            ->assertJsonPath('data.package_business_version', 1)
            ->assertJsonCount(6, 'data.required_evidence')
            ->assertJsonCount(6, 'data.evidence_versions')
            ->assertJsonCount(0, 'data.attempts')
            ->assertJsonMissingPath('data.evidence_versions.0.object_version_id')
            ->assertJsonMissingPath('data.evidence_versions.0.checksum_sha256');

        self::assertIsString($response->json('data.server_time'));
        self::assertNotFalse(strtotime($response->json('data.server_time')));
    }

    public function test_contractor_history_does_not_expose_legacy_prequalification_scores_or_criteria(): void
    {
        $attemptId = '8c000000-0000-0000-0000-000000000096';
        $this->insertPriorEvaluationAttempt($attemptId, 'Pass');
        Passport::actingAs($this->contractor);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')
            ->assertOk()
            ->assertJsonPath('data.attempts.0.id', $attemptId)
            ->assertJsonPath('data.attempts.0.decision', 'Pass')
            ->assertJsonPath('data.attempts.0.requirements_version_id', '8b000000-0000-0000-0000-000000000002')
            ->assertJsonMissingPath('data.attempts.0.score')
            ->assertJsonMissingPath('data.attempts.0.criteria_id')
            ->assertJsonMissingPath('data.attempts.0.criteria_version');
    }

    public function test_contractor_cannot_read_or_download_a_same_tender_rival_company_evidence_version(): void
    {
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => self::RIVAL_COMPANY_ID, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::RIVAL_ACCOUNT_ID, 'company_id' => self::RIVAL_COMPANY_ID, 'label' => 'Synthetic Rival Representative', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::RIVAL_ACCOUNT_ID, 'user_id' => $rivalUser->id]);
        DB::table('tender_registrations')->insert([
            'id' => self::RIVAL_REGISTRATION_ID,
            'tender_package_id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'company_id' => self::RIVAL_COMPANY_ID,
            'representative_customer_account_id' => self::RIVAL_ACCOUNT_ID,
            'state' => 'registered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'registration-rival-prequal-fixture',
            'command_fingerprint' => hash('sha256', 'registration-rival-prequal-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->insertEvidenceVersionsFor(self::TENDER_ID, self::RIVAL_REGISTRATION_ID, self::RIVAL_FILE_IDS, false, null, self::RIVAL_COMPANY_ID, self::RIVAL_ACCOUNT_ID);
        DB::table('tender_prequalification_attempts')->insert([
            'id' => '8c000000-0000-0000-0000-000000000097',
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::RIVAL_REGISTRATION_ID,
            'company_id' => self::RIVAL_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'submitted_by_customer_account_id' => self::RIVAL_ACCOUNT_ID,
            'evidence_pins' => json_encode(array_map(static fn (string $fileVersionId, int $index): array => [
                'fileVersionId' => $fileVersionId,
                'evidenceKind' => self::EVIDENCE_KINDS[$index],
            ], self::RIVAL_FILE_IDS, array_keys(self::RIVAL_FILE_IDS)), JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'rival-prequal-attempt-001',
            'command_fingerprint' => hash('sha256', 'rival-prequal-attempt-001'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($this->contractor);
        $read = $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification?registration_id='.self::RIVAL_REGISTRATION_ID)
            ->assertOk()
            ->assertJsonPath('data.registration_id', self::REGISTRATION_ID);
        self::assertStringNotContainsString(self::RIVAL_REGISTRATION_ID, $read->getContent());
        self::assertStringNotContainsString(self::RIVAL_FILE_IDS[0], $read->getContent());

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evidence/'.self::RIVAL_FILE_IDS[0].'/download')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_EVIDENCE_NOT_FOUND');
        $this->assertDatabaseCount('controlled_file_download_audits', 0);
    }

    public function test_prequalification_read_is_denied_for_a_contractor_without_the_submission_grant(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['permission_ids' => []]);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification')->assertForbidden();
    }

    public function test_contractor_dashboard_lists_current_company_registrations_with_current_registration_authority(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update([
            'permission_ids' => ['tender.register', 'tender.prequalification.submit'],
        ]);
        $response = $this->getJson('/api/v1/tenders/my-registrations')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.0.registration_id', self::REGISTRATION_ID)
            ->assertJsonPath('data.0.package_number', 'TND-20261026-002');
        self::assertArrayNotHasKey('owner_company_id', $response->json('data.0'));

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['permission_ids' => ['tender.register']]);
        $this->getJson('/api/v1/tenders/my-registrations')->assertOk()->assertJsonCount(1, 'data');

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
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([['fileVersionId' => self::FILE_IDS[0], 'evidenceKind' => self::EVIDENCE_KINDS[0]]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-evaluator-fixture',
            'command_fingerprint' => hash('sha256', 'prequal-evaluator-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Company::query()->whereKey(self::OWNER_COMPANY_ID)->update(['company_types' => ['Owner']]);
        Passport::actingAs($owner);
        $response = $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/evaluation')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonCount(1, 'data.submissions')
            ->assertJsonPath('data.submissions.0.attempt_id', $attemptId)
            ->assertJsonPath('data.submissions.0.company_id', self::CONTRACTOR_COMPANY_ID)
            ->assertJsonPath('data.submissions.0.registration_record_version', 1)
            ->assertJsonPath('data.requirements_version_id', '8b000000-0000-0000-0000-000000000002')
            ->assertJsonMissingPath('data.criteria')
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
            ->assertJsonMissingPath('data.criteria')
            ->assertJsonMissingPath('data.score')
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
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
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
        self::assertSame((string) strlen('synthetic confidential evidence'), $response->headers->get('Content-Length'));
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
        $this->get($download)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_EVIDENCE_NOT_FOUND');
        $this->assertDatabaseCount('controlled_file_download_audits', 2);
    }

    public function test_evaluator_records_pass_fail_against_the_exact_published_package_requirements_version(): void
    {
        $emptyInbox = app(ProjectNotifications::class)->list($this->contractor, self::PROJECT_ID);
        self::assertSame('ready', $emptyInbox['status']);
        self::assertSame([], $emptyInbox['items']);

        $attemptId = '8c000000-0000-0000-0000-000000000090';
        $evidenceRef = ['recordType' => 'controlled.file-version', 'recordId' => self::FILE_IDS[0], 'businessVersion' => 3];
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([[
                'fileVersionId' => self::FILE_IDS[0],
                'evidenceKind' => self::EVIDENCE_KINDS[0],
                'evidenceRef' => $evidenceRef,
            ]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-package-requirements-attempt-001',
            'command_fingerprint' => hash('sha256', 'prequal-package-requirements-attempt-001'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Company::query()->whereKey(self::OWNER_COMPANY_ID)->update(['company_types' => ['Owner']]);
        Passport::actingAs($owner);

        $evaluationPayload = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'decision' => 'Pass',
        ];
        $evaluationUrl = '/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate';
        $evaluationHeaders = ['Idempotency-Key' => 'prequal-package-requirements-evaluation-001'];
        $firstEvaluation = $this->postJson($evaluationUrl, $evaluationPayload, $evaluationHeaders)
            ->assertAccepted();
        $this->postJson($evaluationUrl, $evaluationPayload, $evaluationHeaders)
            ->assertAccepted()
            ->assertJsonPath('data.result_id', $firstEvaluation->json('data.result_id'));

        $this->assertDatabaseCount('tender_prequalification_decisions', 1);

        $this->assertDatabaseHas('tender_prequalification_decisions', [
            'attempt_id' => $attemptId,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'decision' => 'Pass',
            'evaluator_customer_account_id' => '67000000-0000-0000-0000-000000000001',
        ]);
        $decision = DB::table('tender_prequalification_decisions')->where('attempt_id', $attemptId)->first();
        self::assertNull($decision->criteria_id);
        self::assertNull($decision->criteria_version);
        self::assertNull(DB::table('tender_prequalification_decisions')->where('attempt_id', $attemptId)->value('score'));
        self::assertNotNull($decision->evaluated_at);
        self::assertEquals([[
            'fileVersionId' => self::FILE_IDS[0],
            'evidenceKind' => self::EVIDENCE_KINDS[0],
            'reference' => $evidenceRef,
        ]], json_decode((string) $decision->evidence_refs, true, 512, JSON_THROW_ON_ERROR));

        $eventId = (string) $firstEvaluation->json('data.event_id');
        self::assertDatabaseMissing('project_notifications', [
            'project_id' => self::PROJECT_ID,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'source_type' => 'tender.prequalification.decision',
            'source_record_id' => $decision->id,
            'source_business_version' => 1,
            'source_event_id' => $eventId,
        ]);

        $notificationOutbox = DB::table('outbox_messages')
            ->where('event_type', 'communications.project-notification.requested')
            ->where('aggregate_type', 'tender.qualification')
            ->where('aggregate_id', $decision->id)
            ->first();
        self::assertNotNull($notificationOutbox);
        self::assertSame([
            'project_notification' => [
                'project_id' => self::PROJECT_ID,
                'recipient_account_id' => self::CONTRACTOR_ACCOUNT_ID,
                'source_business_version' => 1,
                'source_event_id' => $eventId,
                'source_record_id' => $decision->id,
                'source_type' => 'tender.prequalification.decision',
            ],
        ], json_decode((string) $notificationOutbox->payload, true, 512, JSON_THROW_ON_ERROR));

        app(MaterializeTenderPrequalificationDecisionNotification::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: $notificationOutbox->event_id,
            eventType: $notificationOutbox->event_type,
            schemaVersion: (int) $notificationOutbox->schema_version,
            aggregateType: $notificationOutbox->aggregate_type,
            aggregateId: $notificationOutbox->aggregate_id,
            scopeCompanyId: $notificationOutbox->scope_company_id,
            scopeProjectId: $notificationOutbox->scope_project_id,
            payload: json_decode((string) $notificationOutbox->payload, true, 512, JSON_THROW_ON_ERROR),
            occurredAt: (string) $notificationOutbox->occurred_at,
            attempt: 1,
        ));

        $this->assertDatabaseHas('project_notifications', [
            'project_id' => self::PROJECT_ID,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'source_type' => 'tender.prequalification.decision',
            'source_record_id' => $decision->id,
            'source_business_version' => 1,
            'source_event_id' => $eventId,
        ]);
        $this->assertDatabaseHas('tender_prequalification_notification_delivery_attempts', [
            'event_id' => $notificationOutbox->event_id,
            'source_event_id' => $eventId,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'attempt_number' => 1,
            'outcome' => 'materialized',
            'failure_code' => null,
        ]);
        app(MaterializeTenderPrequalificationDecisionNotification::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: $notificationOutbox->event_id,
            eventType: $notificationOutbox->event_type,
            schemaVersion: (int) $notificationOutbox->schema_version,
            aggregateType: $notificationOutbox->aggregate_type,
            aggregateId: $notificationOutbox->aggregate_id,
            scopeCompanyId: $notificationOutbox->scope_company_id,
            scopeProjectId: $notificationOutbox->scope_project_id,
            payload: json_decode((string) $notificationOutbox->payload, true, 512, JSON_THROW_ON_ERROR),
            occurredAt: (string) $notificationOutbox->occurred_at,
            attempt: 2,
        ));
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $eventId)->count());
        self::assertSame(1, DB::table('tender_prequalification_notification_delivery_attempts')
            ->where('event_id', $notificationOutbox->event_id)->count());
        $inbox = app(ProjectNotifications::class)->list($this->contractor, self::PROJECT_ID);
        self::assertSame('ready', $inbox['status']);
        self::assertContains([
            'id' => DB::table('project_notifications')->where('source_event_id', $eventId)->value('id'),
            'code' => 'tender-prequalification-decision-recorded',
            'targetPath' => '/dashboard/tenders/'.self::TENDER_ID.'/prequalification',
            'readAt' => null,
            'occurredAt' => DB::table('project_notifications')->where('source_event_id', $eventId)->value('occurred_at'),
        ], $inbox['items']);
        self::assertArrayNotHasKey('reason', $inbox['items'][0]);
        self::assertFalse(app(CurrentCustomerAuthority::class)->canReadProject($this->contractor, self::PROJECT_ID));

        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $revokedDeliveryEventId = (string) Str::uuid();
        app(MaterializeTenderPrequalificationDecisionNotification::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: $revokedDeliveryEventId,
            eventType: 'communications.project-notification.requested',
            schemaVersion: 1,
            aggregateType: 'tender.qualification',
            aggregateId: $decision->id,
            scopeCompanyId: self::OWNER_COMPANY_ID,
            scopeProjectId: self::PROJECT_ID,
            payload: [
                'project_notification' => [
                    'project_id' => self::PROJECT_ID,
                    'recipient_account_id' => self::CONTRACTOR_ACCOUNT_ID,
                    'source_business_version' => 1,
                    'source_event_id' => $eventId,
                    'source_record_id' => $decision->id,
                    'source_type' => 'tender.prequalification.decision',
                ],
            ],
            occurredAt: now()->toIso8601String(),
            attempt: 1,
        ));
        $this->assertDatabaseHas('tender_prequalification_notification_delivery_attempts', [
            'event_id' => $revokedDeliveryEventId,
            'source_event_id' => $eventId,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'attempt_number' => 1,
            'outcome' => 'suppressed',
            'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->list($this->contractor, self::PROJECT_ID)['status']);
    }

    public function test_evaluation_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        $this->insertEvidenceVersions();
        Passport::actingAs($this->contractor);
        $submission = $this->postJson($this->submitUrl(), $this->submissionPayload(), [
            'Idempotency-Key' => 'prequal-evaluator-identity-loss-submit-001',
        ])->assertAccepted();
        $attemptId = $submission->json('data.result_id');
        $owner = User::query()->findOrFail(CustomerAccountLoginIdentity::query()
            ->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
        Passport::actingAs($owner);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $owner): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('user_id', $owner->id)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/commands:evaluate', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'attempt_id' => $attemptId,
            'attempt_version' => 1,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'decision' => 'Pass',
        ], ['Idempotency-Key' => 'prequal-evaluation-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during qualification evaluation.');
        $this->assertDatabaseCount('tender_prequalification_decisions', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_evaluator_rejects_legacy_score_and_criteria_fields_without_mutating_a_decision(): void
    {
        $attemptId = '8c000000-0000-0000-0000-000000000098';
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER_ID,
            'registration_id' => self::REGISTRATION_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prequal-legacy-score-attempt-001',
            'command_fingerprint' => hash('sha256', 'prequal-legacy-score-attempt-001'),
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
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'criteria_id' => '8d000000-0000-0000-0000-000000000098',
            'criteria_version' => 1,
            'decision' => 'Pass',
            'score' => 100,
        ], ['Idempotency-Key' => 'prequal-legacy-score-evaluation-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');

        $this->assertDatabaseMissing('tender_prequalification_decisions', ['attempt_id' => $attemptId]);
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

    public function test_legacy_package_without_a_resubmission_rule_keeps_fail_resubmission_behavior(): void
    {
        self::assertSame('after_fail_until_deadline', DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER_ID)
            ->value('resubmission_rule'));

        $this->insertEvidenceVersions();
        $this->insertPriorEvaluationAttempt('8c000000-0000-0000-0000-000000000096', 'Fail');
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey('97000000-0000-0000-0000-000000000002')->update(['effective_until' => now()->addDays(3)]);
        $payload = $this->submissionPayload();
        $payload['expected_concurrency_version'] = 2;
        $this->travelTo(now()->addDay());

        $this->postJson($this->submitUrl(), $payload, ['Idempotency-Key' => 'prequal-submit-legacy-rule-001'])
            ->assertAccepted()
            ->assertJsonPath('data.outcome', 'committed');
        $this->assertDatabaseHas('tender_prequalification_attempts', [
            'registration_id' => self::REGISTRATION_ID,
            'attempt_number' => 2,
            'status' => 'submitted',
        ]);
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

    public function test_resubmission_is_denied_after_a_fail_when_the_published_rule_disallows_it(): void
    {
        DB::table('tender_packages')->insert([
            'id' => self::NOT_ALLOWED_TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'work_field_id' => self::WORK_FIELD_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'TND-20261026-003',
            'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => '67000000-0000-0000-0000-000000000001',
            'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'publish-prequal-not-allowed-fixture',
            'command_fingerprint' => hash('sha256', 'publish-prequal-not-allowed-fixture'),
            'issued_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => self::NOT_ALLOWED_CONFIGURATION_ID,
            'tender_package_id' => self::NOT_ALLOWED_TENDER_ID,
            'initial_deadline' => now()->addDay(),
            'resubmission_deadline' => now()->addDays(2),
            'resubmission_rule' => 'not_allowed',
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
            'id' => self::NOT_ALLOWED_REGISTRATION_ID,
            'tender_package_id' => self::NOT_ALLOWED_TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'state' => 'registered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'registration-prequal-not-allowed-fixture',
            'command_fingerprint' => hash('sha256', 'registration-prequal-not-allowed-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => self::NOT_ALLOWED_GRANT_ID,
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-contracts-manager',
            'permission_ids' => ['tender.prequalification.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => self::NOT_ALLOWED_TENDER_ID,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addDays(3),
            'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->insertEvidenceVersionsFor(self::NOT_ALLOWED_TENDER_ID, self::NOT_ALLOWED_REGISTRATION_ID, self::NOT_ALLOWED_FILE_IDS);
        $this->insertPriorEvaluationAttemptFor(self::NOT_ALLOWED_TENDER_ID, self::NOT_ALLOWED_REGISTRATION_ID, self::NOT_ALLOWED_CONFIGURATION_ID, '8c000000-0000-0000-0000-000000000095', 'Fail');
        Passport::actingAs($this->contractor);

        $payload = $this->submissionPayload(self::NOT_ALLOWED_FILE_IDS);
        $payload['expected_concurrency_version'] = 2;
        $this->travelTo(now()->addDay());
        $this->postJson($this->submitUrl(self::NOT_ALLOWED_TENDER_ID), $payload, ['Idempotency-Key' => 'prequal-submit-not-allowed-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_ATTEMPT_NOT_PERMITTED');

        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
    }

    private function insertPriorEvaluationAttempt(string $attemptId, ?string $decision): void
    {
        $this->insertPriorEvaluationAttemptFor(self::TENDER_ID, self::REGISTRATION_ID, '8b000000-0000-0000-0000-000000000002', $attemptId, $decision);
    }

    private function insertPriorEvaluationAttemptFor(string $tenderId, string $registrationId, string $requirementsVersionId, string $attemptId, ?string $decision): void
    {
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => $tenderId,
            'registration_id' => $registrationId,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'requirements_version_id' => $requirementsVersionId,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'prior-attempt-'.$attemptId,
            'command_fingerprint' => hash('sha256', 'prior-attempt-'.$attemptId),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_registrations')->where('id', $registrationId)->update(['record_version' => 2, 'updated_at' => now()]);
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
            ->assertJsonPath('data.0.project_id', self::PROJECT_ID)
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
            'requirements_version_id' => '8b000000-0000-0000-0000-000000000002',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
        ]);
        self::assertNotNull(DB::table('tender_prequalification_attempts')->where('id', $attemptId)->value('submitted_at'));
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

    public function test_submission_denies_if_contractor_login_identity_disappears_inside_transaction(): void
    {
        $this->insertEvidenceVersions();
        Passport::actingAs($this->contractor);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')
                ->where('customer_account_id', self::CONTRACTOR_ACCOUNT_ID)
                ->delete();
        });

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-identity-loss-001'])
            ->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during qualification submission.');
        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
        $this->assertDatabaseCount('tender_prequalification_attempt_evidence', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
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
        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-late-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_SUBMISSION_LATE');

        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
        $this->assertDatabaseCount('tender_prequalification_late_attempts', 1);
        $this->assertDatabaseHas('tender_prequalification_late_attempts', ['command_id' => 'prequal-submit-late-001', 'registration_id' => self::REGISTRATION_ID]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.prequalification.submit-late', 'tender_package_id' => self::TENDER_ID]);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_submission_rejects_missing_required_expiry_before_creating_an_attempt(): void
    {
        $this->insertEvidenceVersions(missingFirstExpiry: true);
        Passport::actingAs($this->contractor);

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-expiry-required-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_EVIDENCE_EXPIRY_REQUIRED');
        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
    }

    public function test_submission_rejects_an_expired_date_even_when_that_category_does_not_require_one(): void
    {
        $this->insertEvidenceVersions(expiredFirst: true);
        Passport::actingAs($this->contractor);

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-optional-expiry-past'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'PREQUALIFICATION_EVIDENCE_EXPIRED');
        $this->assertDatabaseCount('tender_prequalification_attempts', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_submission_accepts_missing_dates_when_no_category_requires_expiry(): void
    {
        $this->insertEvidenceVersions(missingFirstExpiry: true);
        Passport::actingAs($this->contractor);

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-expiry-all-optional'])
            ->assertAccepted()
            ->assertJsonPath('data.decision', 'Pending');

        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
        $this->assertDatabaseHas('tender_prequalification_attempt_evidence', [
            'attempt_id' => DB::table('tender_prequalification_attempts')->value('id'),
            'expires_at' => null,
        ]);
    }

    public function test_expiry_date_remains_valid_through_its_calendar_day(): void
    {
        $this->insertEvidenceVersions(firstExpiryOverride: now('UTC')->toDateString());
        Passport::actingAs($this->contractor);

        $this->postJson($this->submitUrl(), $this->submissionPayload(), ['Idempotency-Key' => 'prequal-submit-expiry-today-001'])
            ->assertAccepted()
            ->assertJsonPath('data.decision', 'Pending');

        $this->assertDatabaseCount('tender_prequalification_attempts', 1);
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

    public function test_prequal_summary_is_off_by_default_and_only_for_the_technical_evaluator(): void
    {
        $this->seedPrequalAnswers();
        $this->fakePrequalSummaryModel(false);
        $owner = $this->ownerEvaluator();
        $url = '/api/v1/tenders/'.self::TENDER_ID.'/prequalification/summary';

        Passport::actingAs($owner);
        $this->getJson($url)->assertOk()->assertExactJson(['data' => ['available' => false, 'remainingThisMonth' => 0]]);
        $this->postJson($url, ['registrationId' => self::REGISTRATION_ID])->assertNotFound()->assertJsonPath('error.code', 'ASSISTANT_DISABLED');

        $fake = $this->fakePrequalSummaryModel(true);
        $this->getJson($url)->assertOk()->assertJsonPath('data.available', true);
        $this->postJson($url, ['registrationId' => '8a000000-0000-0000-0000-000000000099'])->assertNotFound()->assertJsonPath('error.code', 'PREQUAL_SUMMARY_NOT_FOUND');
        $this->postJson($url, ['registrationId' => self::REGISTRATION_ID, 'score' => 5])->assertStatus(422);

        Passport::actingAs($this->contractor);
        $this->getJson($url)->assertNotFound()->assertJsonPath('error.code', 'PREQUAL_SUMMARY_NOT_FOUND');
        $this->postJson($url, ['registrationId' => self::REGISTRATION_ID])->assertNotFound();
        $this->assertSame([], $fake->calls);
        $this->assertSame(0, DB::table('site_assistant_uses')->count());
    }

    public function test_prequal_summary_describes_one_contractor_and_drops_judgements_and_invented_figures(): void
    {
        $this->seedPrequalAnswers();
        $fake = $this->fakePrequalSummaryModel(true, [
            'overview' => 'Synthetic Contractor has 12 years in contracting. It is strong enough to pass.',
            'facts' => [
                'Annual turnover EGP 85,000,000',
                'Work in hand EGP 30,000,000',
                'One similar project: Villa compound, Sheikh Zayed, EGP 45,000,000',
                'Recommended for prequalification',
            ],
            'gaps' => ['The similar project has no completion year.'],
        ]);
        Passport::actingAs($this->ownerEvaluator());

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/prequalification/summary', ['registrationId' => self::REGISTRATION_ID, 'locale' => 'en'])
            ->assertOk()
            ->assertJsonPath('data.overview', 'Synthetic Contractor has 12 years in contracting.')
            ->assertJsonPath('data.facts', ['Annual turnover EGP 85,000,000', 'One similar project: Villa compound, Sheikh Zayed, EGP 45,000,000'])
            ->assertJsonPath('data.gaps', ['Required answer missing: Commercial register number', 'The similar project has no completion year.']);

        $this->assertCount(1, $fake->calls);
        [$system, $messages] = $fake->calls[0];
        $this->assertStringContainsString('Describe; never judge', $system);
        $sent = $messages[0]['content'];
        $this->assertStringContainsString('Villa compound, Sheikh Zayed', $sent);
        $this->assertStringContainsString('85,000,000', $sent);
        $this->assertStringNotContainsString('Rival tower', $sent);
        $use = DB::table('site_assistant_uses')->sole();
        $this->assertSame('prequal-summary', $use->purpose);
        $this->assertNull($use->contract_id);
        $this->assertSame(self::PROJECT_ID, $use->project_id);
    }

    private function ownerEvaluator(): User
    {
        return User::query()->findOrFail(CustomerAccountLoginIdentity::query()->where('customer_account_id', '67000000-0000-0000-0000-000000000001')->value('user_id'));
    }

    private function seedPrequalAnswers(): void
    {
        config(['services.site_assistant.monthly_drafts_per_company' => 300]);
        DB::table('tender_prequalification_questionnaires')->insert([
            'tender_package_id' => self::TENDER_ID, 'project_id' => self::PROJECT_ID, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            'questions' => json_encode([
                ['key' => 'q1', 'en' => 'Years in contracting business', 'ar' => 'عدد سنوات العمل في المقاولات', 'type' => 'number', 'required' => true],
                ['key' => 'q2', 'en' => 'Annual turnover last financial year (EGP)', 'ar' => 'حجم الأعمال السنوي', 'type' => 'number', 'required' => true],
                ['key' => 'q3', 'en' => 'Similar projects', 'ar' => 'مشروعات مماثلة', 'type' => 'table', 'required' => true,
                    'columns' => [['key' => 'c1', 'en' => 'Project', 'ar' => 'المشروع'], ['key' => 'c2', 'en' => 'Value (EGP)', 'ar' => 'القيمة']]],
                ['key' => 'q4', 'en' => 'Commercial register number', 'ar' => 'رقم السجل التجاري', 'type' => 'text', 'required' => true],
            ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ]);
        DB::table('tender_prequalification_answers')->insert([
            'registration_id' => self::REGISTRATION_ID, 'tender_package_id' => self::TENDER_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID,
            'record_version' => 1, 'updated_by_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'created_at' => now(), 'updated_at' => now(),
            'answers' => json_encode(['q1' => 12, 'q2' => 85000000, 'q3' => [['c1' => 'Villa compound, Sheikh Zayed', 'c2' => '45,000,000']]], JSON_THROW_ON_ERROR),
        ]);
        Company::query()->create(['id' => self::RIVAL_COMPANY_ID, 'label' => 'Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        DB::table('tender_registrations')->insert([
            'id' => self::RIVAL_REGISTRATION_ID, 'tender_package_id' => self::TENDER_ID, 'project_id' => self::PROJECT_ID, 'company_id' => self::RIVAL_COMPANY_ID,
            'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'registration-rival-summary-fixture', 'command_fingerprint' => hash('sha256', 'registration-rival-summary-fixture'),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_answers')->insert([
            'registration_id' => self::RIVAL_REGISTRATION_ID, 'tender_package_id' => self::TENDER_ID, 'company_id' => self::RIVAL_COMPANY_ID,
            'record_version' => 1, 'updated_by_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'created_at' => now(), 'updated_at' => now(),
            'answers' => json_encode(['q1' => 3, 'q3' => [['c1' => 'Rival tower', 'c2' => '9,000,000']]], JSON_THROW_ON_ERROR),
        ]);
    }

    /** @param array<string,mixed>|null $output */
    private function fakePrequalSummaryModel(bool $configured, ?array $output = null): object
    {
        $fake = new class($configured, $output) implements SiteAssistantModel
        {
            /** @var list<array{string,array<int,mixed>}> */
            public array $calls = [];

            /** @param array<string,mixed>|null $output */
            public function __construct(public bool $configured, public ?array $output) {}

            public function isConfigured(): bool
            {
                return $this->configured;
            }

            public function modelName(): string
            {
                return 'fake-model';
            }

            public function complete(string $system, array $messages, array $schema): array
            {
                $this->calls[] = [$system, $messages];

                return ['outcome' => 'answered', 'output' => $this->output ?? ['overview' => 'A contractor.', 'facts' => [], 'gaps' => []],
                    'inputTokens' => 900, 'outputTokens' => 150, 'cacheReadTokens' => 0];
            }
        };
        $this->app->instance(SiteAssistantModel::class, $fake);

        return $fake;
    }

    private function submitUrl(?string $tenderId = null): string
    {
        return '/api/v1/tenders/'.($tenderId ?? self::TENDER_ID).'/prequalification/commands:submit';
    }

    /** @param list<string>|null $fileVersionIds
     * @return array{expected_concurrency_version:int,business_version:int,evidence_file_version_ids:list<string>}
     */
    private function submissionPayload(?array $fileVersionIds = null): array
    {
        return ['expected_concurrency_version' => 1, 'business_version' => 1, 'evidence_file_version_ids' => $fileVersionIds ?? self::FILE_IDS];
    }

    private function insertEvidenceVersions(bool $expiredFirst = false, ?string $firstEvidenceContents = null, bool $missingFirstExpiry = false, ?string $firstExpiryOverride = null): void
    {
        $this->insertEvidenceVersionsFor(self::TENDER_ID, self::REGISTRATION_ID, self::FILE_IDS, $expiredFirst, $firstEvidenceContents, null, null, $missingFirstExpiry, $firstExpiryOverride);
    }

    /** @param list<string> $fileVersionIds */
    private function insertEvidenceVersionsFor(string $tenderId, string $registrationId, array $fileVersionIds, bool $expiredFirst = false, ?string $firstEvidenceContents = null, ?string $companyId = null, ?string $uploaderActorId = null, bool $missingFirstExpiry = false, ?string $firstExpiryOverride = null): void
    {
        $companyId ??= self::CONTRACTOR_COMPANY_ID;
        $uploaderActorId ??= self::CONTRACTOR_ACCOUNT_ID;
        foreach ($fileVersionIds as $index => $fileVersionId) {
            DB::table('controlled_file_versions')->insert([
                'id' => 'prequal-evidence:'.$fileVersionId,
                'file_version_id' => $fileVersionId,
                'file_id' => (string) Str::uuid(),
                'filename' => self::EVIDENCE_KINDS[$index].'.pdf',
                'media_type' => 'application/pdf',
                'uploader_actor_id' => $uploaderActorId,
                'uploader_company_id' => $companyId,
                'server_recorded_at' => now(),
                'object_version_id' => 'object:'.$fileVersionId,
                'checksum_sha256' => hash('sha256', $index === 0 && $firstEvidenceContents !== null ? $firstEvidenceContents : $fileVersionId),
                'project_id' => self::PROJECT_ID,
                'scope_company_id' => $companyId,
                'scope_contract_id' => null,
                'scope_tender_id' => $tenderId,
                'owning_record_type' => 'tender.prequalification-evidence',
                'owning_record_id' => $registrationId,
                'owning_business_version' => 1,
                'lifecycle' => 'original',
                'replaces_file_version_id' => null,
                'source_design_evidence_ref' => null,
                'correction' => null,
                'evidence_kind' => self::EVIDENCE_KINDS[$index],
                'expires_at' => $index !== 0 || $missingFirstExpiry ? null : ($firstExpiryOverride ?? ($expiredFirst ? now()->subDay()->toDateString() : now()->addYear()->toDateString())),
                'created_at' => now(),
            ]);
        }
    }
}
