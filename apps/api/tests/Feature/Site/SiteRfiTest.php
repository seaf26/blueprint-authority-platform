<?php

namespace Tests\Feature\Site;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class SiteRfiTest extends TestCase
{
    use DatabaseMigrations;
    use SeedsCompanyOperationalSubscription;

    private const PROJECT_ID = '71000000-0000-0000-0000-000000000001';

    private const CONTRACT_ID = '72000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '73000000-0000-0000-0000-000000000001';

    private const OWNER_COMPANY_ID = '73000000-0000-0000-0000-000000000002';

    private const CONTRACTOR_ACCOUNT_ID = '74000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '73000000-0000-0000-0000-000000000003';

    private const DOCUMENT_CONTROLLER_ACCOUNT_ID = '74000000-0000-0000-0000-000000000002';

    private const EXECUTION_ENGINEER_ACCOUNT_ID = '74000000-0000-0000-0000-000000000003';

    private const DESIGN_ACCOUNT_ID = '74000000-0000-0000-0000-000000000004';

    private User $documentControllerUser;

    private User $executionEngineerUser;

    private User $designUser;

    protected function setUp(): void
    {
        parent::setUp();

        Company::query()->create(['id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'user_id' => $user->id]);
        $this->documentControllerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Document Controller', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'user_id' => $this->documentControllerUser->id]);
        $this->executionEngineerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Execution Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'user_id' => $this->executionEngineerUser->id]);
        $this->designUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::DESIGN_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Design Consultant', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DESIGN_ACCOUNT_ID, 'user_id' => $this->designUser->id]);
        Project::query()->create(['id' => self::PROJECT_ID, 'label' => 'Synthetic RFI Project', 'owner_company_id' => self::OWNER_COMPANY_ID, 'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:site-rfi:v1']]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID, 'owner_company_id' => self::OWNER_COMPANY_ID, 'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => '75000000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '75000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '76000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->seedCompletedSiteHandover();
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY_ID, self::CONTRACTOR_ACCOUNT_ID);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY_ID, '74000000-0000-0000-0000-000000000005');
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY_ID, self::DOCUMENT_CONTROLLER_ACCOUNT_ID);
        DB::table('site_contractor_drawings')->insert([
            'id' => '77000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'contractor_company_id' => self::CONTRACTOR_COMPANY_ID,
            'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'file_version_id' => '79000000-0000-0000-0000-000000000002',
            'evidence_ref' => json_encode(['fileVersionId' => '79000000-0000-0000-0000-000000000002', 'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'discipline' => 'Structural', 'drawing_number' => 'S-100', 'title' => 'Column details', 'status' => 'approved-for-field',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'reviewed_by_customer_account_id' => null, 'review_reason' => null, 'submitted_at' => now(), 'reviewed_at' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => '79000000-0000-0000-0000-000000000002', 'file_version_id' => '79000000-0000-0000-0000-000000000002', 'file_id' => '79000000-0000-0000-0000-000000000003',
            'filename' => 'contractor-site.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => 'contractor-site-v1', 'checksum_sha256' => str_repeat('e', 64), 'project_id' => self::PROJECT_ID,
            'owning_record_type' => 'shop-drawing', 'owning_record_id' => '77000000-0000-0000-0000-000000000001', 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now(),
        ]);
        DB::table('execution_appointments')->insert(['id' => '82000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001', 'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-engineer', 'permission_ids' => ['site.rfi.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        foreach ([[self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant-document-controller', ['site.rfi.assign'], '80000000-0000-0000-0000-000000000002'], [self::EXECUTION_ENGINEER_ACCOUNT_ID, 'execution-site-engineer', ['site.rfi.receive'], '80000000-0000-0000-0000-000000000003']] as [$accountId, $roleId, $permissions, $grantId]) {
            ScopedAccessGrant::query()->create(['id' => $grantId, 'customer_account_id' => $accountId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        }
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000004', 'customer_account_id' => self::DESIGN_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'consultant-discipline-engineer', 'permission_ids' => ['site.rfi.respond'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['routed']], 'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('design_appointments')->insert(['id' => '83000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID, 'source_agreement_ref' => 'fixture:agreement', 'source_ref' => 'fixture:appointment', 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'authorised_role_ids' => json_encode(['consultant-discipline-engineer'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_drawings')->insert(['id' => '84000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'discipline' => 'Structural', 'drawing_number' => 'S-100', 'drawing_number_normalized' => 'S-100', 'title' => 'Column detail', 'drawing_type' => 'Construction', 'scale' => null, 'status' => 'approved', 'command_id' => '84000000-0000-0000-0000-000000000002', 'command_fingerprint' => str_repeat('a', 64), 'registered_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'record_version' => 1, 'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_drawing_revisions')->insert(['id' => '84000000-0000-0000-0000-000000000003', 'project_id' => self::PROJECT_ID, 'drawing_id' => '84000000-0000-0000-0000-000000000001', 'discipline' => 'Structural', 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => '85000000-0000-0000-0000-000000000001', 'evidence_ref' => json_encode(['fileVersionId' => '85000000-0000-0000-0000-000000000001'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'evidence_uploaded_at' => now(), 'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => '84000000-0000-0000-0000-000000000004', 'command_fingerprint' => str_repeat('b', 64), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => 'design-rfi-evidence', 'file_version_id' => '85000000-0000-0000-0000-000000000001', 'file_id' => '85000000-0000-0000-0000-000000000002', 'filename' => 'design.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'design-rfi-v1', 'checksum_sha256' => str_repeat('c', 64), 'project_id' => self::PROJECT_ID, 'owning_record_type' => 'design-drawing-revision', 'owning_record_id' => '84000000-0000-0000-0000-000000000003', 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        DB::table('design_revision_ceo_decisions')->insert(['id' => '84000000-0000-0000-0000-000000000005', 'project_id' => self::PROJECT_ID, 'drawing_id' => '84000000-0000-0000-0000-000000000001', 'revision_id' => '84000000-0000-0000-0000-000000000003', 'owner_company_id' => self::OWNER_COMPANY_ID, 'technical_signer_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'decided_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'decision' => 'approved', 'reason' => null, 'source_business_version' => 1, 'result_record_version' => 1, 'command_id' => '84000000-0000-0000-0000-000000000006', 'command_fingerprint' => str_repeat('d', 64), 'result' => '[]', 'decided_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($user);
    }

    public function test_site_rfi_storage_is_available_for_immutable_question_routing_answer_and_command_history(): void
    {
        self::assertTrue(Schema::hasTable('site_rfis'));
        self::assertTrue(Schema::hasTable('site_rfi_routes'));
        self::assertTrue(Schema::hasTable('site_rfi_answers'));
        self::assertTrue(Schema::hasColumn('site_rfi_answers', 'requires_reinspection'));
        self::assertTrue(Schema::hasTable('site_rfi_commands'));
    }

    public function test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000010';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000010', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $manualEvidence = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/ncr/81000000-0000-0000-0000-000000000010?discipline=Structural', ['file' => UploadedFile::fake()->create('ncr-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-evidence-001'])->assertCreated()->json('data.file_version_id');
        $deadlineAt = now()->addMinute()->format('Y-m-d\TH:i:sP');
        $body = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid B-4, Level 2', 'description' => 'Observed concrete honeycombing.', 'severity' => 'major', 'correctiveAction' => 'Submit a repair method and complete the patch repair.', 'deadlineAt' => $deadlineAt, 'evidenceFileVersionIds' => [$manualEvidence]];

        $response = $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-raise-001']);
        $response->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.origin', 'manual')->assertJsonPath('data.recordRef.recordType', 'ncr');
        self::assertSame(1, DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->count());
        self::assertSame(Carbon::parse($deadlineAt)->toISOString(), Carbon::parse((string) DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('deadline_at'))->toISOString());
        self::assertSame(0, DB::table('site_ncrs')->count(), 'A manual NCR must not be represented as a Grade D NCR.');
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.raise')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr')->count());

        $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-raise-001'])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $changed = $body;
        $changed['severity'] = 'critical';
        $this->postJson('/api/v1/site/ncrs', $changed, ['Idempotency-Key' => 'manual-ncr-raise-001'])->assertStatus(409);
        self::assertSame(1, DB::table('site_manual_ncrs')->count());

        $contractorManagerUser = User::factory()->create();
        $contractorManagerId = '74000000-0000-0000-0000-000000000013';
        CustomerAccount::query()->create(['id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $contractorManagerId, 'user_id' => $contractorManagerUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000013', 'customer_account_id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.respond', 'site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $contractorManagerId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertNotFound();
        Passport::actingAs($contractorManagerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()->assertJsonPath('data.items.0.state', 'open')->assertJsonPath('data.items.0.severity', 'major')->assertJsonPath('data.items.0.responsibleCompanyId', self::CONTRACTOR_COMPANY_ID)->assertJsonPath('data.items.0.deadlineAt', Carbon::parse($deadlineAt)->toISOString())->assertJsonMissingPath('data.items.0.storageLocation');
        $responseId = '81000000-0000-0000-0000-000000000014';
        $responseFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$responseId, ['file' => UploadedFile::fake()->create('repair-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-response-evidence-001'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1], 'actionTaken' => 'Completed the specified repair.', 'completedAt' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$responseFileId]], ['Idempotency-Key' => 'manual-ncr-response-001', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.late', false)->assertJsonPath('data.responseRef.recordType', 'ncr-response');
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', $residentId)->where('category', 'approved')->where('required_permission_id', 'site.ncr.raise')->where('requires_execution_appointment', true)->count());
        $responseRecord = DB::table('site_manual_ncr_responses')->where('id', $responseId)->first();
        $responseEvidenceRef = json_decode((string) $responseRecord->evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0];
        self::assertSame($responseFileId, $responseEvidenceRef['fileVersionId']);
        self::assertSame('site-ncr-response', $responseEvidenceRef['owningBusinessVersion']['recordType']);
        self::assertSame($responseId, $responseEvidenceRef['owningBusinessVersion']['recordId']);
        self::assertSame(1, $responseEvidenceRef['owningBusinessVersion']['businessVersion']);
        self::assertNotNull(app(FileVersionRepository::class)->findOriginalVersionForOwner($responseFileId, self::PROJECT_ID, self::CONTRACTOR_COMPANY_ID, 'site-ncr-response', $responseId, 1, self::CONTRACT_ID));
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$responseFileId)->assertOk();
        self::assertSame(1, DB::table('site_manual_ncr_responses')->where('ncr_id', '81000000-0000-0000-0000-000000000010')->count());
        self::assertSame('open', DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('state'));

        $consultantEngineerUser = $this->executionEngineerUser;
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000003')->update(['permission_ids' => ['site.rfi.receive', 'site.ncr.close', 'site.ncr.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open', 'closed']]]);
        $firstDecisionId = '81000000-0000-0000-0000-000000000016';
        Passport::actingAs($consultantEngineerUser);
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => $firstDecisionId, 'businessVersion' => 1], 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1], 'decision' => 'further-instructions', 'reason' => 'Repair evidence needs more detail.', 'furtherInstructions' => 'Add a close-up photo and the material batch record.', 'evidenceFileVersionIds' => []], ['Idempotency-Key' => 'manual-ncr-instructions-001', 'If-Match' => '"2"'])
            ->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.acceptedQuantityRef', null);

        $secondResponseId = '81000000-0000-0000-0000-000000000017';
        $secondResponseFileId = '81000000-0000-0000-0000-000000000018';
        Passport::actingAs($contractorManagerUser);
        $secondResponseFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$secondResponseId, ['file' => UploadedFile::fake()->create('repair-followup.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-response-evidence-002'])->assertCreated()->json('data.file_version_id');
        Carbon::setTestNow(now()->addMinutes(2));
        try {
            $lateResponse = $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 3], 'contractId' => self::CONTRACT_ID, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2], 'actionTaken' => 'Added requested photo and material record.', 'completedAt' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$secondResponseFileId]], ['Idempotency-Key' => 'manual-ncr-response-002', 'If-Match' => '"3"']);
        } finally {
            Carbon::setTestNow();
        }
        $lateResponse->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.late', true);

        $finalDecisionId = '81000000-0000-0000-0000-000000000019';
        $finalDecisionFileId = '81000000-0000-0000-0000-000000000020';
        Passport::actingAs($consultantEngineerUser);
        $finalDecisionFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/decision/'.$finalDecisionId, ['file' => UploadedFile::fake()->create('consultant-closure.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-decision-evidence-001'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 4], 'contractId' => self::CONTRACT_ID, 'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => $finalDecisionId, 'businessVersion' => 1], 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2], 'decision' => 'closed', 'reason' => 'Corrective action verified on site.', 'furtherInstructions' => null, 'evidenceFileVersionIds' => [$finalDecisionFileId]], ['Idempotency-Key' => 'manual-ncr-close-001', 'If-Match' => '"4"'])
            ->assertCreated()->assertJsonPath('data.state', 'closed')->assertJsonPath('data.acceptedQuantityRef', null);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/decision/'.$finalDecisionFileId)->assertOk();
        self::assertSame('closed', DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('state'));
        self::assertSame(
            [],
            app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1),
            'Closing a manual NCR alone must not create a claimable Site accepted quantity.',
        );
    }

    public function test_manual_ncr_evidence_download_requires_exact_record_membership_and_current_read_grant(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000030';
        $ncrId = '81000000-0000-0000-0000-000000000030';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000030', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise', 'site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $bytes = 'private manual NCR observation evidence';
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$ncrId.'?discipline=Structural', ['file' => UploadedFile::fake()->createWithContent('observation.jpg', $bytes)], ['Idempotency-Key' => 'manual-ncr-download-evidence'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/ncrs', ['target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid C-2', 'description' => 'Observed cracking.', 'severity' => 'critical', 'correctiveAction' => 'Repair the affected section.', 'deadlineAt' => now()->addDay()->format('Y-m-d\\TH:i:sP'), 'evidenceFileVersionIds' => [$fileVersionId]], ['Idempotency-Key' => 'manual-ncr-download-raise'])->assertCreated();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()->assertJsonPath('data.items.0.evidence.0.kind', 'ncr')->assertJsonPath('data.items.0.evidence.0.fileVersionId', $fileVersionId);

        $download = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.completed')->where('record_id', $ncrId)->count());

        $unscopedFileVersionId = '81000000-0000-0000-0000-000000000031';
        $unscopedNcrId = '81000000-0000-0000-0000-000000000032';
        $stored = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($stored);
        DB::table('controlled_file_versions')->insert([
            'id' => 'manual-ncr-unscoped-evidence', 'file_version_id' => $unscopedFileVersionId, 'file_id' => '81000000-0000-0000-0000-000000000033',
            'filename' => $stored->filename, 'media_type' => $stored->media_type, 'uploader_actor_id' => $residentId, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => $stored->object_version_id, 'checksum_sha256' => $stored->checksum_sha256, 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID, 'scope_contract_id' => null, 'scope_tender_id' => null,
            'owning_record_type' => 'site-ncr', 'owning_record_id' => $unscopedNcrId, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);
        DB::table('site_manual_ncrs')->insert([
            'id' => $unscopedNcrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'discipline' => 'Structural', 'location' => 'Grid C-3', 'description' => 'Synthetic source for scope denial.', 'severity' => 'major',
            'required_corrective_action' => 'Do not disclose an unscoped file.', 'deadline_at' => now()->addDay(),
            'evidence_refs' => json_encode([['fileVersionId' => $unscopedFileVersionId, 'owningBusinessVersion' => ['recordType' => 'site-ncr', 'recordId' => $unscopedNcrId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR),
            'origin' => 'manual', 'state' => 'open', 'issued_by_customer_account_id' => $residentId, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')
            ->assertOk()
            ->assertJsonMissing(['fileVersionId' => $unscopedFileVersionId]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$unscopedNcrId.'/evidence/ncr/'.$unscopedFileVersionId)->assertNotFound();

        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/79000000-0000-0000-0000-000000000002')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.started')->where('record_id', $ncrId)->count());
    }

    public function test_manual_ncr_rejects_nonexact_evidence_inactive_grant_and_bad_wire_fields(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000012';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000012', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $evidenceId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000012/evidence/ncr/81000000-0000-0000-0000-000000000012?discipline=Structural', ['file' => UploadedFile::fake()->create('ncr-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-negative-evidence'])->assertCreated()->json('data.file_version_id');
        $body = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000012', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid B-4', 'description' => 'Observed defect.', 'severity' => 'major', 'correctiveAction' => 'Repair.', 'deadlineAt' => now()->addDays(3)->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$evidenceId]];

        $wrongEvidence = $body;
        $wrongEvidence['evidenceFileVersionIds'] = ['79000000-0000-0000-0000-000000000002'];
        $this->postJson('/api/v1/site/ncrs', $wrongEvidence, ['Idempotency-Key' => 'manual-ncr-wrong-evidence'])->assertStatus(409);
        $badWire = $body;
        $badWire['issuerCompanyId'] = self::CONSULTANT_COMPANY_ID;
        $this->postJson('/api/v1/site/ncrs', $badWire, ['Idempotency-Key' => 'manual-ncr-client-authority'])->assertStatus(400);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000012')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-revoked-grant'])->assertForbidden();
        self::assertSame(0, DB::table('site_manual_ncrs')->count());
    }

    public function test_contractor_rfi_options_expose_only_current_approved_drawings_without_file_authority(): void
    {
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', '77000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.businessVersion', 1)
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonMissingPath('data.items.0.fileVersionId')
            ->assertJsonMissingPath('data.items.0.storageLocation');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Mechanical'], 'recordStates' => ['submitted']]]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')->assertOk()->assertJsonCount(0, 'data.items');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')->assertNotFound();
    }

    public function test_contractor_cannot_submit_an_rfi_before_site_handover_unlocks_the_contract(): void
    {
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['site_activation' => 'Locked']);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000099', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Premature Site question', 'question' => 'This must not enter Site before handover.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-before-handover', 'If-Match' => '"1"'])->assertNotFound();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000099')->count());
    }

    public function test_contractor_rfi_submit_requires_the_exact_completed_three_party_handover(): void
    {
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000098', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Missing handover', 'question' => 'Site must remain locked without the current signed handover.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-missing-handover', 'If-Match' => '"1"'])->assertNotFound();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000098')->count());
    }

    public function test_contractor_rfi_submission_denies_a_superseded_design_drawing_source(): void
    {
        DB::table('design_drawing_revisions')->where('id', '84000000-0000-0000-0000-000000000003')->update(['status' => 'superseded']);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000097', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Superseded source', 'question' => 'Do not accept a stale Design revision.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-superseded-design-source', 'If-Match' => '"1"'])->assertStatus(409);
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000097')->count());
    }

    public function test_contractor_rfi_submission_honors_the_grants_discipline_restriction(): void
    {
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Mechanical'], 'recordStates' => ['submitted']]]);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000096', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Wrong discipline', 'question' => 'A Mechanical grant must not authorize Structural questions.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-wrong-discipline', 'If-Match' => '"1"'])->assertForbidden();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000096')->count());
    }

    private function seedCompletedSiteHandover(): void
    {
        $ownerManagerId = '74000000-0000-0000-0000-000000000005';
        $contractorManagerId = '74000000-0000-0000-0000-000000000006';
        CustomerAccount::query()->create(['id' => $ownerManagerId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Project Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        $handoverId = '79000000-0000-0000-0000-000000000004';
        $revisionId = '79000000-0000-0000-0000-000000000005';
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1], JSON_THROW_ON_ERROR)]);
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $revisionId, 'handover_id' => $handoverId, 'contract_id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID, 'business_version' => 1, 'contract_business_version' => 1,
            'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Synthetic', 'constraints' => 'None', 'observations' => 'Ready',
            'designated_owner_project_manager_id' => $ownerManagerId, 'designated_contractor_site_manager_id' => $contractorManagerId, 'created_by_customer_account_id' => $ownerManagerId,
            'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'command_id' => 'site-rfi-handover-create', 'command_fingerprint' => str_repeat('f', 64), 'created_at' => now(),
        ]);
        foreach ([[$ownerManagerId, self::OWNER_COMPANY_ID, 'owner-project-manager'], [self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID, 'contractor-site-manager'], [self::DOCUMENT_CONTROLLER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer']] as $index => [$actorId, $companyId, $roleId]) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('79000000-0000-0000-0000-%012d', 6 + $index), 'handover_revision_id' => $revisionId, 'handover_business_version' => 1,
                'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'role_id' => $roleId, 'recorded_at' => now(), 'command_id' => 'site-rfi-handover-sign-'.$index,
                'command_fingerprint' => str_repeat('a', 64), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function test_contractor_submits_an_immutable_rfi_question_with_server_authorship_idempotency_audit_and_outbox(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000001';
        $payload = [
            'target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Column reinforcement clarification', 'question' => 'Please clarify the lap splice detail at Grid A1.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ];

        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'submitted')
            ->assertJsonPath('data.record_ref.recordId', $rfiId);
        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');

        $rfi = DB::table('site_rfis')->where('id', $rfiId)->first();
        self::assertNotNull($rfi);
        self::assertSame('submitted', $rfi->state);
        self::assertSame(self::CONTRACTOR_ACCOUNT_ID, $rfi->submitted_by_customer_account_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $rfi->submitted_by_company_id);
        self::assertNotNull($rfi->submitted_at);
        self::assertSame(1, DB::table('site_rfi_commands')->where('command_id', 'site-rfi-submit-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $rfiId)->where('aggregate_type', 'site.rfi')->count());

        $this->expectException(QueryException::class);
        DB::table('site_rfis')->where('id', $rfiId)->update(['question' => 'Replacement question is prohibited.']);
    }

    public function test_document_controller_routes_a_submitted_rfi_only_to_an_execution_appointed_engineer(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000002';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarification', 'question' => 'Question.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-01', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.state', 'routed');
        self::assertSame('routed', DB::table('site_rfis')->where('id', $rfiId)->value('state'));
        self::assertSame(self::EXECUTION_ENGINEER_ACCOUNT_ID, DB::table('site_rfi_routes')->where('rfi_id', $rfiId)->value('assigned_to_customer_account_id'));
        self::assertSame(1, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.assign')->count());
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::EXECUTION_ENGINEER_ACCOUNT_ID)->first();
        self::assertNotNull($notification);
        self::assertSame('assigned', $notification->category);
        self::assertSame('Clarification', $notification->title);

        Passport::actingAs($this->executionEngineerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.unreadCount', 1)->assertJsonPath('data.items.0.id', $notification->id);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications?category=assigned')
            ->assertOk()->assertJsonPath('data.items.0.id', $notification->id);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications?category=not-a-category')->assertNotFound();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications/'.$notification->id.'/commands:read', [])
            ->assertOk();
        self::assertNotNull(DB::table('site_notifications')->where('id', $notification->id)->value('read_at'));

        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertNotFound();

        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->where('id', '82000000-0000-0000-0000-000000000001')->update(['effective_until' => now()->subSecond()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.unreadCount', 0)->assertJsonCount(0, 'data.items');
    }

    public function test_document_controller_cannot_route_after_the_current_handover_is_removed(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000020';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Handover gate', 'question' => 'Must remain blocked.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-no-handover', 'If-Match' => '"1"'])->assertNotFound();
    }

    public function test_design_consultant_cannot_answer_after_the_current_handover_is_removed(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000021';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Handover gate', 'question' => 'Must remain blocked.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        Passport::actingAs($this->designUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000021', 'businessVersion' => 1], 'answer' => 'Use the approved current revision.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-no-handover', 'If-Match' => '"2"'])->assertNotFound();
    }

    public function test_document_controller_can_list_submitted_questions_and_only_current_eligible_assignees(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000019';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarify reinforcement', 'question' => 'Confirm bar spacing.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.subject', 'Clarify reinforcement')
            ->assertJsonPath('data.assignableAccounts.0.id', self::EXECUTION_ENGINEER_ACCOUNT_ID)
            ->assertJsonMissingPath('data.items.0.storageLocation');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000003')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')->assertOk()->assertJsonCount(0, 'data.assignableAccounts');
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000002')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')->assertNotFound();
    }

    public function test_contractor_question_attachment_is_an_exact_immutable_rfi_pin(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000003';
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/question-attachments', ['file' => UploadedFile::fake()->create('clarification.pdf', 8, 'application/pdf')], ['Idempotency-Key' => 'site-rfi-attachment-01'])->assertCreated();
        $attachmentId = $upload->json('data.file_version_id');
        self::assertIsString($attachmentId);
        $this->postJson('/api/v1/site/rfis', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'subject' => 'Attachment pin', 'question' => 'Use the attached marked-up drawing.', 'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [$attachmentId]], ['Idempotency-Key' => 'site-rfi-submit-attachment-01', 'If-Match' => '"1"'])->assertCreated();
        $stored = json_decode((string) DB::table('site_rfis')->where('id', $rfiId)->value('attachment_refs'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($attachmentId, $stored[0]['fileVersionId']);
        self::assertSame('site-rfi-question', $stored[0]['owningBusinessVersion']['recordType']);
    }

    public function test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000004';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarification', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->designUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 1], 'answer' => 'Use the approved revision A detail.', 'requiresReinspection' => true, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-01', 'If-Match' => '"2"'])->assertCreated()->assertJsonPath('data.state', 'answered');
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 1], 'answer' => 'Use the approved revision A detail.', 'requiresReinspection' => true, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-01', 'If-Match' => '"2"'])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(self::DESIGN_ACCOUNT_ID, DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->value('responded_by_customer_account_id'));
        self::assertTrue((bool) DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->value('requires_reinspection'));
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['permission_ids' => ['site.rfi.respond', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']]]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.answer.requiresReinspection', true);
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->where('category', 'approved')->where('required_permission_id', 'site.rfi.submit')->first();
        self::assertNotNull($notification);
        self::assertSame(self::PROJECT_ID, $notification->project_id);
        self::assertSame(self::CONTRACT_ID, $notification->contract_id);
        self::assertSame('/dashboard/site?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID.'#site-rfi-'.$rfiId, $notification->target_path);
    }

    public function test_answer_requires_the_exact_current_design_revision_linked_to_the_rfi_drawing(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000026';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Wrong drawing source', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000099', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000026', 'businessVersion' => 1], 'answer' => 'Use the approved revision.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-wrong-drawing', 'If-Match' => '"2"'])->assertConflict();
    }

    public function test_answer_attachment_upload_requires_the_rfi_exact_current_drawing_and_discipline(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000027';
        $answerId = '86000000-0000-0000-0000-000000000027';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Wrong attachment source', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000099', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/answers/'.$answerId.'/attachments', ['file' => UploadedFile::fake()->create('answer.pdf', 8, 'application/pdf')], ['Idempotency-Key' => 'answer-attach-red'])->assertNotFound();
        self::assertSame(0, DB::table('controlled_file_versions')->where('owning_record_id', $answerId)->count());
    }

    public function test_design_consultant_cannot_answer_outside_the_current_drawing_discipline_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000024';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Structural question', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Electrical'], 'recordStates' => ['routed']]]);
        Passport::actingAs($this->designUser);

        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000024', 'businessVersion' => 1], 'answer' => 'Answer.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-wrong-discipline', 'If-Match' => '"2"'])->assertForbidden();
    }

    public function test_design_response_options_show_only_routed_questions_and_their_exact_current_design_source(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000025';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarify beam detail', 'question' => 'Confirm the detail.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_routes')->insert(['id' => '86000000-0000-0000-0000-000000000025', 'rfi_id' => $rfiId, 'assigned_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'assigned_by_company_id' => self::CONSULTANT_COMPANY_ID, 'assigned_to_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'assigned_to_company_id' => self::CONSULTANT_COMPANY_ID, 'execution_appointment_id' => '82000000-0000-0000-0000-000000000001', 'assigned_at' => now(), 'business_version' => 2, 'created_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-response-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.state', 'routed')
            ->assertJsonPath('data.items.0.designRevisionRef.recordId', '84000000-0000-0000-0000-000000000003')
            ->assertJsonPath('data.items.0.designRevisionRef.businessVersion', 1)
            ->assertJsonMissingPath('data.items.0.designFileVersionId')
            ->assertJsonMissingPath('data.items.0.storageLocation')
            ->assertJsonCount(1, 'data.items');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-response-options')->assertNotFound();
    }

    public function test_rfi_history_read_is_scoped_to_the_submitting_contractor_with_current_read_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000005';
        $fileVersionId = '87000000-0000-0000-0000-000000000005';
        DB::table('site_rfis')->insert([
            'id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'subject' => 'Private', 'question' => 'Private question.', 'drawing_refs' => '[]',
            'attachment_refs' => json_encode([['fileVersionId' => $fileVersionId, 'fileId' => '87000000-0000-0000-0000-000000000006', 'objectVersionId' => 'private-storage-locator', 'checksumSha256' => str_repeat('a', 64), 'scope' => ['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID], 'owningBusinessVersion' => ['recordType' => 'site-rfi-question', 'recordId' => $rfiId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR),
            'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
            'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => $fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => '87000000-0000-0000-0000-000000000006',
            'filename' => 'question-markup.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID,
            'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'private-storage-locator',
            'checksum_sha256' => str_repeat('a', 64), 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID,
            'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-question', 'owning_record_id' => $rfiId,
            'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now(),
        ]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed', 'answered']]]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ref.recordId', $rfiId)->assertJsonPath('data.question', 'Private question.')
            ->assertJsonPath('data.attachmentRefs.0.fileVersionId', $fileVersionId)
            ->assertJsonPath('data.attachmentRefs.0.filename', 'question-markup.pdf')
            ->assertJsonMissingPath('data.attachmentRefs.0.fileId')
            ->assertJsonMissingPath('data.attachmentRefs.0.objectVersionId')
            ->assertJsonMissingPath('data.attachmentRefs.0.checksumSha256')
            ->assertJsonMissingPath('data.attachmentRefs.0.scope')
            ->assertJsonMissingPath('data.attachmentRefs.0.owningBusinessVersion');
    }

    public function test_contractor_rfi_history_shows_only_its_own_currently_readable_questions_and_formal_answers(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000022';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Beam detail', 'question' => 'Confirm reinforcement spacing.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'answered', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 3, 'record_version' => 3, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_answers')->insert(['id' => '86000000-0000-0000-0000-000000000022', 'rfi_id' => $rfiId, 'answer' => 'Use the current approved Revision A detail.', 'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'attachment_refs' => '[]', 'responded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'responded_by_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1, 'created_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed', 'answered']]]);
        CustomerAccount::query()->create(['id' => '74000000-0000-0000-0000-000000000099', 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Other Contractor Engineer', 'status' => 'active', 'record_version' => 1]);
        DB::table('site_rfis')->insert(['id' => '81000000-0000-0000-0000-000000000023', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Other account', 'question' => 'Private to another account.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => '74000000-0000-0000-0000-000000000099', 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.state', 'answered')
            ->assertJsonPath('data.items.0.question', 'Confirm reinforcement spacing.')
            ->assertJsonPath('data.items.0.answer.text', 'Use the current approved Revision A detail.')
            ->assertJsonMissingPath('data.items.0.answer.fileVersionId')
            ->assertJsonCount(1, 'data.items');
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit']]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')->assertNotFound();
    }

    public function test_rfi_attachment_download_requires_history_access_exact_reference_and_records_site_audit(): void
    {
        Storage::fake('local');
        $rfiId = '81000000-0000-0000-0000-000000000028';
        $answerId = '86000000-0000-0000-0000-000000000028';
        $fileId = '87000000-0000-0000-0000-000000000028';
        $questionFileId = '87000000-0000-0000-0000-000000000031';
        $bytes = 'private RFI answer attachment';
        $checksum = hash('sha256', $bytes);
        $questionBytes = 'private RFI question attachment';
        $questionChecksum = hash('sha256', $questionBytes);
        Storage::disk('local')->put('controlled-evidence/originals/site-rfi-answer-v1', $bytes);
        Storage::disk('local')->put('controlled-evidence/originals/site-rfi-question-v1', $questionBytes);
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Private answer evidence', 'question' => 'Please clarify.', 'drawing_refs' => '[]', 'attachment_refs' => json_encode([['fileVersionId' => $questionFileId, 'owningBusinessVersion' => ['recordType' => 'site-rfi-question', 'recordId' => $rfiId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'state' => 'answered', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 3, 'record_version' => 3, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_answers')->insert(['id' => $answerId, 'rfi_id' => $rfiId, 'answer' => 'See attached.', 'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'attachment_refs' => json_encode([['fileVersionId' => $fileId, 'owningBusinessVersion' => ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'responded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'responded_by_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1, 'created_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => $fileId, 'file_version_id' => $fileId, 'file_id' => '87000000-0000-0000-0000-000000000029', 'filename' => 'answer-note.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'site-rfi-answer-v1', 'checksum_sha256' => $checksum, 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONSULTANT_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-answer', 'owning_record_id' => $answerId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => $questionFileId, 'file_version_id' => $questionFileId, 'file_id' => '87000000-0000-0000-0000-000000000032', 'filename' => 'question-markup.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'site-rfi-question-v1', 'checksum_sha256' => $questionChecksum, 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-question', 'owning_record_id' => $rfiId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']]]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.attachments.0.fileVersionId', $fileId)
            ->assertJsonPath('data.items.0.answer.attachments.0.filename', 'answer-note.pdf')
            ->assertJsonPath('data.items.0.attachments.0.fileVersionId', $questionFileId)
            ->assertJsonMissingPath('data.items.0.answer.attachments.0.object_version_id');

        $questionDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/question/'.$questionFileId);
        self::assertSame($questionBytes, $questionDownload->streamedContent());

        $download = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$fileId);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'completed')->where('bytes_sent', strlen($bytes))->count());

        $otherId = '87000000-0000-0000-0000-000000000030';
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$otherId)->assertNotFound();
        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$fileId)->assertNotFound();
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());
    }

    public function test_design_rfi_read_needs_the_exact_current_design_appointment_even_with_a_broad_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000006';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Design scope', 'question' => 'Clarify detail.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['permission_ids' => ['site.rfi.respond', 'site.rfi.read']]);
        Passport::actingAs($this->designUser);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertOk();
        DB::table('design_appointments')->where('id', '83000000-0000-0000-0000-000000000001')->update(['status' => 'revoked']);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
    }
}
