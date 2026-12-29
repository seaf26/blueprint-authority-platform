<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\Design\Models\DesignTransmittal;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\Projects\Models\Project;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DesignTransmittalTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private User $documentController;

    private User $ownerDocumentController;

    private User $ownerReviewer;

    private User $ownerCeo;

    private const OWNER_COMPANY_ID = '55000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '55000000-0000-0000-0000-000000000002';

    private const ACCOUNT_ID = '65000000-0000-0000-0000-000000000001';

    private const OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID = '65000000-0000-0000-0000-000000000002';

    private const OWNER_REVIEWER_ACCOUNT_ID = '65000000-0000-0000-0000-000000000003';

    private const OWNER_CEO_ACCOUNT_ID = '65000000-0000-0000-0000-000000000012';

    private const PROJECT_ID = '75000000-0000-0000-0000-000000000001';

    private const DRAWING_ID = '85000000-0000-0000-0000-000000000001';

    private const REVISION_ID = '85000000-0000-0000-0000-000000000002';

    private const REVISION_FILE_VERSION_ID = '95000000-0000-0000-0000-000000000001';

    private const FROZEN_AT = '2026-10-26 09:00:00';

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(self::FROZEN_AT);

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-transmittal-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Design Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Consultant Document Controller',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->documentController = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::ACCOUNT_ID,
            'user_id' => $this->documentController->id,
        ]);
        CustomerAccount::query()->create([
            'id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner Document Controller',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner Technical Reviewer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->ownerDocumentController = User::factory()->create();
        $this->ownerReviewer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::OWNER_CEO_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner CEO',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->ownerCeo = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'user_id' => $this->ownerDocumentController->id,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'user_id' => $this->ownerReviewer->id,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::OWNER_CEO_ACCOUNT_ID,
            'user_id' => $this->ownerCeo->id,
        ]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Transmittal Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->documentController->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
        DB::table('design_project_concept_gates')->insert([
            'id' => '95000000-0000-0000-0000-000000000099',
            'project_id' => self::PROJECT_ID,
            'enabled' => false,
            'settings_version' => 1,
            'business_revision' => 1,
            'last_command_id' => null,
            'last_command_fingerprint' => null,
            'configured_by_customer_account_id' => null,
            'configured_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DesignAppointment::query()->create([
            'id' => '95000000-0000-0000-0000-000000000002',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-document-controller'],
            'record_version' => 1,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000003',
            'customer_account_id' => self::ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'consultant-document-controller',
            'permission_ids' => ['design.transmittal.issue', 'design.workspace.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000020',
            self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-document-controller',
            ['design.transmittal.receive'],
        );
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000021',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read'],
        );

        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-101',
            'drawing_number_normalized' => 'ARC-101',
            'title' => 'North Elevation',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => '95000000-0000-0000-0000-000000000004',
            'command_fingerprint' => hash('sha256', 'drawing'),
            'registered_by_customer_account_id' => self::ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => self::REVISION_ID,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'architectural',
            'revision_code' => 'A',
            'revision_code_normalized' => 'A',
            'file_version_id' => self::REVISION_FILE_VERSION_ID,
            'evidence_ref' => json_encode(['fileVersionId' => self::REVISION_FILE_VERSION_ID], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => self::ACCOUNT_ID,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-000000000005',
            'command_fingerprint' => hash('sha256', 'revision'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.self::REVISION_FILE_VERSION_ID,
            'file_version_id' => self::REVISION_FILE_VERSION_ID,
            'file_id' => '96000000-0000-0000-0000-000000000001',
            'filename' => 'ARC-101-A.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => self::ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'object-arc-101-a',
            'checksum_sha256' => str_repeat('a', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => self::REVISION_ID,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_document_controller_can_create_transmittal_draft_from_exact_project_revisions(): void
    {
        Passport::actingAs($this->documentController);

        $draft = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000001',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.recipient_company_id', self::OWNER_COMPANY_ID)
            ->assertJsonPath('data.included_revision_ids.0', self::REVISION_ID);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000001',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertOk()->assertJsonPath('data.id', $draft->json('data.id'));
        $this->assertDatabaseCount('design_transmittals', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_assigned_owner_reviewer_cannot_sign_off_an_unsubmitted_revision(): void
    {
        Passport::actingAs($this->documentController);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000039',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.signoff.record'],
        );
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000058',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        Passport::actingAs($this->ownerReviewer);
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/signoff', [
            'commandId' => 'a5000000-0000-0000-0000-000000000059',
            'commandType' => 'design.signoff.record',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertStatus(409)->assertJsonPath('error.code', 'DESIGN_REVISION_NOT_SUBMITTED');

        $this->assertDatabaseCount('design_revision_signoffs', 0);
        $this->assertDatabaseCount('design_drawing_submissions', 0);
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_architectural_revision_submission_fails_closed_until_concept_gate_and_exact_approval_are_ready(): void
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->update(['enabled' => null]);
        Passport::actingAs($engineer);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit';
        $base = [
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        DB::table('design_discipline_assignments')->where('customer_account_id', '65000000-0000-0000-0000-000000000040')->delete();
        $this->postJson($url, ['commandId' => 'a5000000-0000-0000-0000-000000000162', ...$base])
            ->assertForbidden()->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');
        DB::table('design_discipline_assignments')->insert([
            'id' => '95000000-0000-0000-0000-000000000041',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => '65000000-0000-0000-0000-000000000040',
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->postJson($url, ['commandId' => 'a5000000-0000-0000-0000-000000000163', ...$base])
            ->assertUnprocessable()->assertJsonPath('error.code', 'CONCEPT_GATE_UNCONFIGURED');
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->update(['enabled' => true]);
        $this->postJson($url, ['commandId' => 'a5000000-0000-0000-0000-000000000164', ...$base])
            ->assertUnprocessable()->assertJsonPath('error.code', 'CONCEPT_APPROVAL_REQUIRED');

        $this->assertDatabaseCount('design_drawing_submissions', 0);
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_design_drawing_submission_receipt_rejects_mutation_and_deletion(): void
    {
        $this->submitRevisionAsAssignedEngineer('a5000000-0000-0000-0000-000000000165');
        $this->assertDatabaseCount('design_drawing_submission_concept_links', 0);
        foreach (['update', 'delete'] as $operation) {
            try {
                if ($operation === 'update') {
                    DB::table('design_drawing_submissions')->where('revision_id', self::REVISION_ID)->update(['business_version' => 2]);
                } else {
                    DB::table('design_drawing_submissions')->where('revision_id', self::REVISION_ID)->delete();
                }
                self::fail("Design drawing submission receipts must reject {$operation} operations.");
            } catch (QueryException $exception) {
                self::assertStringContainsString('Design drawing submissions are immutable', $exception->getMessage());
            }
        }
        $this->assertDatabaseHas('design_drawing_submissions', [
            'revision_id' => self::REVISION_ID,
            'file_version_id' => self::REVISION_FILE_VERSION_ID,
            'business_version' => 1,
        ]);
    }

    public function test_enabled_architectural_drawing_submission_immutably_links_the_exact_approved_concept_and_history_projects_it(): void
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->update(['enabled' => true]);
        $concept = $this->recordApprovedConceptForDrawingSubmission();
        Passport::actingAs($engineer);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit', [
            'commandId' => 'a5000000-0000-0000-0000-000000000169',
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertCreated();

        $submission = DB::table('design_drawing_submissions')->where('revision_id', self::REVISION_ID)->first();
        self::assertNotNull($submission);
        $this->assertDatabaseHas('design_drawing_submission_concept_links', [
            'drawing_submission_id' => $submission->id,
            'project_id' => self::PROJECT_ID,
            'concept_submission_id' => $concept['submission_id'],
            'concept_decision_id' => $concept['decision_id'],
            'concept_file_version_id' => $concept['file_version_id'],
            'concept_business_version' => 1,
        ]);
        $submissionForeignKeys = Schema::getForeignKeys('design_drawing_submission_concept_links');
        $submissionForeignKeyNames = array_column($submissionForeignKeys, 'name');
        self::assertContains('ddsc_submission_fk', $submissionForeignKeyNames);
        self::assertContains('ddsc_project_fk', $submissionForeignKeyNames);
        self::assertContains('ddsc_concept_submission_fk', $submissionForeignKeyNames);
        self::assertContains('ddsc_concept_decision_fk', $submissionForeignKeyNames);
        $submissionForeignKey = collect($submissionForeignKeys)->firstWhere('name', 'ddsc_submission_fk');
        self::assertNotNull($submissionForeignKey);
        self::assertSame(['drawing_submission_id'], $submissionForeignKey['columns']);
        self::assertSame('design_drawing_submissions', $submissionForeignKey['foreign_table']);
        self::assertSame(['id'], $submissionForeignKey['foreign_columns']);
        foreach (['update', 'delete'] as $operation) {
            try {
                if ($operation === 'update') {
                    DB::table('design_drawing_submission_concept_links')->where('drawing_submission_id', $submission->id)->update(['concept_business_version' => 2]);
                } else {
                    DB::table('design_drawing_submission_concept_links')->where('drawing_submission_id', $submission->id)->delete();
                }
                self::fail("Design drawing concept links must reject {$operation} operations.");
            } catch (QueryException $exception) {
                self::assertStringContainsString('Design drawing concept links are immutable', $exception->getMessage());
            }
        }
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $concept['submission_id'])
            ->assertJsonPath('data.items.0.linked_drawing_count', 1)
            ->assertJsonPath('data.items.0.linked_drawings_truncated', false)
            ->assertJsonPath('data.items.0.linked_drawings.0.drawing_submission_id', $submission->id)
            ->assertJsonPath('data.items.0.linked_drawings.0.drawing_id', self::DRAWING_ID)
            ->assertJsonPath('data.items.0.linked_drawings.0.revision_id', self::REVISION_ID)
            ->assertJsonPath('data.items.0.linked_drawings.0.file_version_id', self::REVISION_FILE_VERSION_ID)
            ->assertJsonPath('data.items.0.linked_drawings.0.business_version', 1);
    }

    public function test_concept_history_bounds_linked_drawings_per_concept_with_exact_counts_and_stable_tie_ordering(): void
    {
        $overLimitConcept = $this->recordApprovedConceptForDrawingSubmission(1);
        $atLimitConcept = $this->recordApprovedConceptForDrawingSubmission(2);
        $overLimitSubmissions = $this->seedConceptLinkedDrawingSubmissions($overLimitConcept, 101, 1);
        $atLimitSubmissions = $this->seedConceptLinkedDrawingSubmissions($atLimitConcept, 100, 2);

        $items = app(DesignConceptApprovalRepository::class)->history(self::PROJECT_ID);
        $itemsById = [];
        foreach ($items as $item) {
            $itemsById[$item['id']] = $item;
        }

        $overLimit = $itemsById[$overLimitConcept['submission_id']];
        self::assertSame(101, $overLimit['linked_drawing_count']);
        self::assertTrue($overLimit['linked_drawings_truncated']);
        self::assertCount(100, $overLimit['linked_drawings']);
        self::assertSame($overLimitSubmissions['submission_ids'][1], $overLimit['linked_drawings'][0]['drawing_submission_id']);
        self::assertSame($overLimitSubmissions['submission_ids'][0], $overLimit['linked_drawings'][1]['drawing_submission_id']);
        self::assertNotContains($overLimitSubmissions['submission_ids'][100], array_column($overLimit['linked_drawings'], 'drawing_submission_id'));

        $atLimit = $itemsById[$atLimitConcept['submission_id']];
        self::assertSame(100, $atLimit['linked_drawing_count']);
        self::assertFalse($atLimit['linked_drawings_truncated']);
        self::assertCount(100, $atLimit['linked_drawings']);
        self::assertSame($atLimitSubmissions['submission_ids'][1], $atLimit['linked_drawings'][0]['drawing_submission_id']);
        self::assertSame($atLimitSubmissions['submission_ids'][0], $atLimit['linked_drawings'][1]['drawing_submission_id']);
    }

    public function test_design_drawing_submission_denies_when_the_pinned_file_version_is_not_the_exact_original(): void
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        $fileVersions = \Mockery::mock(FileVersionRepository::class);
        $fileVersions->shouldReceive('findOriginalDesignRevisionVersion')->once()->andReturn(null);
        $this->app->instance(FileVersionRepository::class, $fileVersions);
        Passport::actingAs($engineer);
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit', [
            'commandId' => 'a5000000-0000-0000-0000-000000000166',
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertNotFound()->assertJsonPath('error.code', 'EVIDENCE_VERSION_NOT_FOUND');

        $this->assertDatabaseCount('design_drawing_submissions', 0);
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_design_drawing_submission_rechecks_revoked_grant_before_writes(): void
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000040')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        Passport::actingAs($engineer);
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit', [
            'commandId' => 'a5000000-0000-0000-0000-000000000168',
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseCount('design_drawing_submissions', 0);
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_design_drawing_submission_rejects_unavailable_locked_project_or_drawing_without_writes(): void
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        Passport::actingAs($engineer);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit';
        $command = [
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];
        $originalRepositories = [
            ProjectRepository::class => app(ProjectRepository::class),
            DesignDrawingRepository::class => app(DesignDrawingRepository::class),
        ];

        foreach ([
            ['repository' => ProjectRepository::class, 'method' => 'findForUpdate'],
            ['repository' => DesignDrawingRepository::class, 'method' => 'findForProjectForUpdate'],
        ] as $index => $missingRecord) {
            $repository = \Mockery::mock($missingRecord['repository']);
            $repository->shouldReceive($missingRecord['method'])->once()->andReturn(null);
            $this->app->instance($missingRecord['repository'], $repository);
            $auditCount = DB::table('design_audits')->count();
            $outboxCount = DB::table('outbox_messages')->count();

            $this->postJson($url, ['commandId' => 'a5000000-0000-0000-0000-000000000'.(170 + $index), ...$command])
                ->assertNotFound()->assertJsonPath('error.code', 'REVISION_NOT_FOUND');

            $this->assertDatabaseCount('design_drawing_submissions', 0);
            self::assertSame($auditCount, DB::table('design_audits')->count());
            self::assertSame($outboxCount, DB::table('outbox_messages')->count());

            $this->app->instance($missingRecord['repository'], $originalRepositories[$missingRecord['repository']]);
        }
    }

    public function test_assigned_owner_reviewer_can_record_exact_revision_signoff(): void
    {
        $submissionEngineer = $this->submitRevisionAsAssignedEngineer('a5000000-0000-0000-0000-000000000159');
        Passport::actingAs($this->documentController);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000041',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.signoff.record'],
        );
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000060',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        Passport::actingAs($this->ownerReviewer);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/signoff';
        $payload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000061',
            'commandType' => 'design.signoff.record',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];
        $response = $this->postJson($url, $payload)->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record.recordType', 'design.drawing-revision')
            ->assertJsonPath('data.record.recordId', self::REVISION_ID)
            ->assertJsonPath('data.record.businessVersion', 2)
            ->assertJsonPath('data.versions.concurrencyVersion', 2);

        self::assertNotNull($response->json('data.result.eventId'));
        $this->assertDatabaseHas('design_revision_signoffs', [
            'revision_id' => self::REVISION_ID,
            'project_id' => self::PROJECT_ID,
            'signed_by_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'source_business_version' => 1,
        ]);
        $this->assertDatabaseHas('design_drawing_revisions', [
            'id' => self::REVISION_ID,
            'status' => 'pending-ceo-approval',
            'business_revision' => 2,
            'record_version' => 2,
        ]);
        $this->assertDatabaseHas('design_audits', ['action' => 'design.signoff.record', 'record_id' => self::REVISION_ID]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'design.drawing-revision',
            'aggregate_id' => self::REVISION_ID,
        ]);
        $ceoNotice = DB::table('outbox_messages')
            ->where('event_type', 'workflow.notification.requested')
            ->where('aggregate_id', self::REVISION_ID)
            ->first();
        self::assertNotNull($ceoNotice);
        self::assertSame('design.ceo-decision', json_decode($ceoNotice->payload, true, 512, JSON_THROW_ON_ERROR)['payload']['requiredAction']);
        Passport::actingAs($submissionEngineer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit', [
            'commandId' => 'a5000000-0000-0000-0000-000000000159',
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        Passport::actingAs($this->ownerReviewer);
        $this->postJson($url, $payload)->assertOk()
            ->assertJsonPath('data.record.recordId', self::REVISION_ID);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.status', 'pending-ceo-approval')
            ->assertJsonPath('data.revisions.0.business_version', 2);
    }

    public function test_drawing_submission_retry_fails_when_its_immutable_outbox_source_changes(): void
    {
        $commandId = 'a5000000-0000-0000-0000-000000000168';
        $this->submitRevisionAsAssignedEngineer($commandId);
        $submissionCount = DB::table('design_drawing_submissions')->count();
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $submission = DB::table('design_drawing_submissions')->where('command_id', $commandId)->first();
        self::assertNotNull($submission);
        $outbox = DB::table('outbox_messages')->where('event_id', $submission->event_id)->first();
        self::assertNotNull($outbox);
        $event = json_decode((string) $outbox->payload, true, 512, JSON_THROW_ON_ERROR);
        $event['payload']['transition'] = 'design.drawing.other';
        DB::table('outbox_messages')->where('id', $outbox->id)->update([
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
        ]);

        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit';
        $payload = [
            'commandId' => $commandId,
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];
        $this->postJson($url, $payload)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE');

        DB::table('outbox_messages')->where('id', $outbox->id)->update([
            'payload' => json_encode(json_decode((string) $outbox->payload, true, 512, JSON_THROW_ON_ERROR), JSON_THROW_ON_ERROR),
        ]);
        $audit = DB::table('design_audits')
            ->where('action', 'design.drawing.submit')
            ->where('project_id', self::PROJECT_ID)
            ->where('record_id', self::REVISION_ID)
            ->first();
        self::assertNotNull($audit);
        DB::table('design_audits')
            ->where('action', 'design.drawing.submit')
            ->where('project_id', self::PROJECT_ID)
            ->where('record_id', self::REVISION_ID)
            ->delete();
        $this->postJson($url, $payload)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE');
        DB::table('design_audits')->insert((array) $audit);

        self::assertSame($submissionCount, DB::table('design_drawing_submissions')->count());
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_signoff_denies_when_actor_company_changes_after_the_locked_revision_read(): void
    {
        $this->submitRevisionAsAssignedEngineer('a5000000-0000-0000-0000-000000000160');
        Passport::actingAs($this->documentController);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000045',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.signoff.record'],
        );
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000071',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        $outboxCountBeforeSignoff = DB::table('outbox_messages')->count();
        $companyChanged = false;
        $this->changeActorCompanyWhenRevisionIsLocked(
            self::OWNER_REVIEWER_ACCOUNT_ID,
            '95000000-0000-0000-0000-000000000045',
            $companyChanged,
        );
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/signoff', [
            'commandId' => 'a5000000-0000-0000-0000-000000000072',
            'commandType' => 'design.signoff.record',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertNotFound()->assertJsonPath('error.code', 'NOT_FOUND');

        self::assertTrue($companyChanged);
        $this->assertDatabaseCount('design_revision_signoffs', 0);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.signoff.record']);
        self::assertSame($outboxCountBeforeSignoff, DB::table('outbox_messages')->count());
    }

    public function test_open_major_comment_blocks_design_technical_signoff(): void
    {
        $this->submitRevisionAsAssignedEngineer('a5000000-0000-0000-0000-000000000161');
        Passport::actingAs($this->documentController);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000042',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.signoff.record'],
        );
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000062',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();
        DB::table('design_comments')->insert([
            'id' => '85000000-0000-0000-0000-000000000010',
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'revision_id' => self::REVISION_ID,
            'discipline' => 'architectural',
            'classification' => 'major',
            'text' => 'Synthetic open Major comment',
            'state' => 'open',
            'author_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_reviewer_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_engineer_customer_account_id' => self::ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'create_command_id' => 'a5000000-0000-0000-0000-000000000063',
            'create_command_fingerprint' => hash('sha256', 'comment'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $outboxCountBeforeAttempt = DB::table('outbox_messages')->count();
        $auditCountBeforeAttempt = DB::table('design_audits')->count();

        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/signoff', [
            'commandId' => 'a5000000-0000-0000-0000-000000000064',
            'commandType' => 'design.signoff.record',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertUnprocessable()->assertJsonPath('error.code', 'MAJOR_COMMENTS_NOT_CLOSED');
        $this->assertDatabaseCount('design_revision_signoffs', 0);
        self::assertSame($auditCountBeforeAttempt, DB::table('design_audits')->count());
        self::assertSame($outboxCountBeforeAttempt, DB::table('outbox_messages')->count());
    }

    public function test_distinct_owner_ceo_can_approve_the_exact_signed_off_revision(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        Passport::actingAs($this->ownerCeo);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-approve';
        $payload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000065',
            'commandType' => 'design.ceo.approve',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];

        $response = $this->postJson($url, $payload)->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record.recordId', self::REVISION_ID)
            ->assertJsonPath('data.record.businessVersion', 2)
            ->assertJsonPath('data.versions.concurrencyVersion', 3);
        self::assertNotNull($response->json('data.result.eventId'));
        $this->assertDatabaseHas('design_drawing_revisions', ['id' => self::REVISION_ID, 'status' => 'approved']);
        $this->assertDatabaseHas('design_revision_ceo_decisions', [
            'revision_id' => self::REVISION_ID,
            'decision' => 'approved',
            'decided_by_customer_account_id' => self::OWNER_CEO_ACCOUNT_ID,
        ]);
        // The approved revision is offered downstream (e.g. as a contractor shop-drawing source) even though the
        // technical sign-off advanced its business version after the evidence file was attached.
        $approved = app(ApprovedDesignRevisionReader::class)->currentApprovedForProject(self::PROJECT_ID);
        self::assertCount(1, $approved);
        self::assertSame(self::REVISION_ID, $approved[0]->revisionId);
        // Site reads Design's "architectural" code under its own discipline name.
        self::assertSame('Architectural', $approved[0]->discipline);
        $this->assertDatabaseHas('design_revision_signoffs', [
            'revision_id' => self::REVISION_ID,
            'signed_by_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
        ]);
        $submission = DB::table('design_drawing_submissions')->where('revision_id', self::REVISION_ID)->first();
        self::assertNotNull($submission);
        $submitterUserId = DB::table('customer_account_login_identities')
            ->where('customer_account_id', $submission->submitted_by_customer_account_id)->value('user_id');
        self::assertIsNumeric($submitterUserId);
        Passport::actingAs(User::query()->findOrFail((int) $submitterUserId));
        $notice = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.code', 'design-revision-ceo-approved')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions#revision-'.self::REVISION_ID);
        self::assertArrayNotHasKey('reason', $notice->json('data.items.0'));
        $notificationId = $notice->json('data.items.0.id');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$notificationId)
            ->assertOk()
            ->assertJsonPath('data.item.code', 'design-revision-ceo-approved');
        Passport::actingAs($this->ownerCeo);
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.record.businessVersion', 2);
    }

    public function test_ceo_rejection_notice_uses_the_exact_revision_event_and_current_submitter_authority(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-reject', [
            'commandId' => 'a5000000-0000-0000-0000-000000000174',
            'commandType' => 'design.ceo.reject',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
            'reason' => 'Synthetic rejection reason that must stay out of the notice.',
        ])->assertCreated()->assertJsonPath('data.outcome', 'committed');

        $submission = DB::table('design_drawing_submissions')->where('revision_id', self::REVISION_ID)->first();
        self::assertNotNull($submission);
        $submitterUserId = DB::table('customer_account_login_identities')
            ->where('customer_account_id', $submission->submitted_by_customer_account_id)->value('user_id');
        self::assertIsNumeric($submitterUserId);
        Passport::actingAs(User::query()->findOrFail((int) $submitterUserId));
        $notice = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.code', 'design-revision-ceo-rejected')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions#revision-'.self::REVISION_ID);
        self::assertStringNotContainsString('Synthetic rejection reason', json_encode($notice->json(), JSON_THROW_ON_ERROR));

        DB::table('scoped_access_grants')
            ->where('id', '95000000-0000-0000-0000-000000000040')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')
            ->assertNotFound();
    }

    public function test_owner_ceo_pending_revision_queue_is_project_scoped_and_contains_only_exact_read_facts(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')->assertNotFound();

        Passport::actingAs($this->ownerCeo);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.items.0.revision_id', self::REVISION_ID)
            ->assertJsonPath('data.items.0.drawing_id', self::DRAWING_ID)
            ->assertJsonPath('data.items.0.status', 'pending-ceo-approval')
            ->assertJsonPath('data.items.0.business_version', 2)
            ->assertJsonPath('data.items.0.concurrency_version', 2)
            ->assertJsonPath('data.items.0.technical_signoff.signed_by_customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.can_approve', true)
            ->assertJsonPath('data.items.0.can_reject', true)
            ->assertJsonMissingPath('data.items.0.file_version_id')
            ->assertJsonMissingPath('data.items.0.storage_key');

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.can_approve_ceo', true)
            ->assertJsonPath('data.revisions.0.can_reject_ceo', true);

        $this->getJson('/api/v1/projects/70000000-0000-0000-0000-000000000199/design/revision-decision-queue')
            ->assertNotFound();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-approve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000169',
            'commandType' => 'design.ceo.approve',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertCreated();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')
            ->assertOk()
            ->assertJsonPath('data.items', []);
    }

    public function test_distinct_ceo_grants_project_only_their_decision_capability(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000044')
            ->update(['permission_ids' => json_encode(['design.ceo.approve'], JSON_THROW_ON_ERROR)]);

        Passport::actingAs($this->ownerCeo);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.can_approve', true)
            ->assertJsonPath('data.items.0.can_reject', false);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.can_approve_ceo', true)
            ->assertJsonPath('data.revisions.0.can_reject_ceo', false);

        $rejectOnlyCeo = $this->createMappedAccount(
            '65000000-0000-0000-0000-000000000019',
            self::OWNER_COMPANY_ID,
            'Synthetic Owner CEO with reject-only authority',
        );
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000046',
            '65000000-0000-0000-0000-000000000019',
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.ceo.reject'],
        );
        Passport::actingAs($rejectOnlyCeo);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.can_approve', false)
            ->assertJsonPath('data.items.0.can_reject', true);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.can_approve_ceo', false)
            ->assertJsonPath('data.revisions.0.can_reject_ceo', true);
    }

    public function test_ceo_who_signed_revision_can_read_pending_item_but_has_no_decision_capabilities(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000045',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.ceo.approve', 'design.ceo.reject'],
        );
        Passport::actingAs($this->ownerReviewer);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revision-decision-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.revision_id', self::REVISION_ID)
            ->assertJsonPath('data.items.0.technical_signoff.signed_by_customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.can_approve', false)
            ->assertJsonPath('data.items.0.can_reject', false);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.revision_id', self::REVISION_ID)
            ->assertJsonPath('data.revisions.0.decision_history.technical_signoff.signed_by_customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->assertJsonPath('data.revisions.0.can_approve_ceo', false)
            ->assertJsonPath('data.revisions.0.can_reject_ceo', false);
    }

    public function test_ceo_decision_denies_when_actor_company_changes_after_the_locked_revision_read(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        $companyChanged = false;
        $this->changeActorCompanyWhenRevisionIsLocked(
            self::OWNER_CEO_ACCOUNT_ID,
            '95000000-0000-0000-0000-000000000044',
            $companyChanged,
        );
        Passport::actingAs($this->ownerCeo);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-approve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000073',
            'commandType' => 'design.ceo.approve',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertNotFound()->assertJsonPath('error.code', 'NOT_FOUND');

        self::assertTrue($companyChanged);
        $this->assertDatabaseCount('design_revision_ceo_decisions', 0);
        $this->assertDatabaseHas('design_drawing_revisions', ['id' => self::REVISION_ID, 'status' => 'pending-ceo-approval']);
    }

    public function test_technical_signoff_and_ceo_decision_history_reject_updates_and_deletes(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-approve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'commandType' => 'design.ceo.approve',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertCreated();

        foreach (['design_revision_signoffs', 'design_revision_ceo_decisions'] as $table) {
            foreach (['update', 'delete'] as $operation) {
                try {
                    if ($operation === 'update') {
                        DB::table($table)->where('revision_id', self::REVISION_ID)->update(['command_fingerprint' => str_repeat('f', 64)]);
                    } else {
                        DB::table($table)->where('revision_id', self::REVISION_ID)->delete();
                    }
                    self::fail("{$table} must reject {$operation} operations.");
                } catch (QueryException $exception) {
                    // The database trigger is the integrity boundary for decision history.
                    self::assertStringContainsString('Design decision history is immutable', $exception->getMessage());
                }
            }
        }

        $this->assertDatabaseCount('design_revision_signoffs', 1);
        $this->assertDatabaseCount('design_revision_ceo_decisions', 1);
    }

    public function test_owner_ceo_rejection_requires_reason_and_preserves_signoff_evidence(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        Passport::actingAs($this->ownerCeo);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-reject';
        $payload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000066',
            'commandType' => 'design.ceo.reject',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
            'reason' => 'The structural coordination still conflicts with the signed-off revision.',
        ];
        $this->postJson($url, array_diff_key($payload, ['reason' => true]))
            ->assertUnprocessable();

        $this->postJson($url, $payload)->assertCreated()
            ->assertJsonPath('data.record.businessVersion', 2);
        $this->assertDatabaseHas('design_drawing_revisions', ['id' => self::REVISION_ID, 'status' => 'rejected']);
        $this->assertDatabaseHas('design_revision_ceo_decisions', [
            'revision_id' => self::REVISION_ID,
            'decision' => 'rejected',
            'reason' => 'The structural coordination still conflicts with the signed-off revision.',
        ]);
        $this->assertDatabaseHas('design_revision_signoffs', [
            'revision_id' => self::REVISION_ID,
            'signed_by_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
        ]);
        Passport::actingAs($this->ownerReviewer);
        $history = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->json('data.revisions.0.decision_history');
        $signoff = DB::table('design_revision_signoffs')->where('revision_id', self::REVISION_ID)->first();
        $decision = DB::table('design_revision_ceo_decisions')->where('revision_id', self::REVISION_ID)->first();
        self::assertSame($signoff->id, $history['technical_signoff']['record_id']);
        self::assertSame(self::REVISION_ID, $history['technical_signoff']['revision_id']);
        self::assertSame(self::OWNER_REVIEWER_ACCOUNT_ID, $history['technical_signoff']['signed_by_customer_account_id']);
        self::assertSame((int) $signoff->source_business_version, $history['technical_signoff']['source_business_version']);
        self::assertSame((int) $signoff->result_business_version, $history['technical_signoff']['result_business_version']);
        self::assertSame($signoff->recorded_at, $history['technical_signoff']['recorded_at']);
        self::assertSame($decision->id, $history['ceo_decision']['record_id']);
        self::assertSame(self::REVISION_ID, $history['ceo_decision']['revision_id']);
        self::assertSame('rejected', $history['ceo_decision']['decision']);
        self::assertSame('The structural coordination still conflicts with the signed-off revision.', $history['ceo_decision']['reason']);
        self::assertSame(self::OWNER_CEO_ACCOUNT_ID, $history['ceo_decision']['decided_by_customer_account_id']);
        self::assertSame(self::OWNER_REVIEWER_ACCOUNT_ID, $history['ceo_decision']['technical_signer_customer_account_id']);
        self::assertSame((int) $decision->source_business_version, $history['ceo_decision']['source_business_version']);
        self::assertSame($decision->decided_at, $history['ceo_decision']['decided_at']);
        $notice = DB::table('outbox_messages')
            ->where('event_type', 'workflow.notification.requested')
            ->where('aggregate_id', self::REVISION_ID)
            ->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['requiredAction'] ?? null) === 'design.revise-rejected-drawing');
        self::assertNotNull($notice);
    }

    public function test_technical_signer_remains_denied_after_receiving_a_combined_ceo_grant(): void
    {
        $this->createSignedOffRevisionForCeoDecision();
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000045',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.ceo.approve'],
        );
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/ceo-approve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000069',
            'commandType' => 'design.ceo.approve',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertForbidden()->assertJsonPath('error.code', 'SEPARATION_OF_DUTIES');
        $this->assertDatabaseCount('design_revision_ceo_decisions', 0);
    }

    public function test_owner_ceo_can_freeze_exact_discipline_package_and_read_all_five_readiness(): void
    {
        Passport::actingAs($this->ownerCeo);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000046',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze', 'design.workspace.read'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);
        $freezePayload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000070',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ];
        Passport::actingAs($this->documentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $freezePayload)
            ->assertForbidden();
        Passport::actingAs($this->ownerCeo);
        $stalePayload = $freezePayload;
        $stalePayload['expectedConcurrencyVersion'] = 9;
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $stalePayload)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $mismatchedTarget = $freezePayload;
        $mismatchedTarget['target']['recordId'] = $packageIds['structural'];
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $mismatchedTarget)
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $freezePayload)
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record.recordId', $packageIds['architectural']);
        $this->assertDatabaseHas('design_discipline_freezes', [
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'package_id' => $packageIds['architectural'],
            'freeze_business_version' => 2,
        ]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $freezePayload)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'committed');
        $this->assertDatabaseCount('design_discipline_freezes', 1);
        $changedRetry = $freezePayload;
        $changedRetry['target']['businessVersion'] = 2;
        $changedRetry['expectedConcurrencyVersion'] = 2;
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', $changedRetry)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000087',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        $readiness = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')->assertOk();
        self::assertFalse($readiness->json('data.ready'));
        self::assertNotContains('architectural', $readiness->json('data.missing'));
        self::assertContains('structural', $readiness->json('data.missing'));
        self::assertCount(5, $readiness->json('data.packages'));
        self::assertContains(
            $packageIds['architectural'],
            array_column($readiness->json('data.packages'), 'recordId'),
        );
        self::assertContains('architectural', $readiness->json('data.freezeAllowedDisciplines'));
        self::assertCount(4, $readiness->json('data.missing'));
        self::assertCount(4, $readiness->json('data.blockers'));
        self::assertSame('structural', $readiness->json('data.blockers.0.discipline'));
        self::assertSame('package-not-frozen', $readiness->json('data.blockers.0.reasons.0.type'));

        DB::table('design_project_disciplines')->where('id', $packageIds['structural'])->update(['state' => 'frozen']);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.blockers.0.discipline', 'structural')
            ->assertJsonPath('data.blockers.0.reasons.0.type', 'freeze-record-missing');
        DB::table('design_project_disciplines')->where('id', $packageIds['structural'])->update(['state' => 'draft']);

        foreach (['structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $payload = [
                'commandId' => sprintf('a5000000-0000-0000-0000-%012d', 71 + $index),
                'commandType' => 'design.discipline.freeze',
                'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds[$discipline], 'businessVersion' => 1],
                'expectedConcurrencyVersion' => 1,
                'fileVersionIds' => [],
            ];
            $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/'.$discipline.'/commands/freeze', $payload)->assertCreated();
        }
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.ready', true)
            ->assertJsonCount(5, 'data.freezeRefs')
            ->assertJsonCount(0, 'data.blockers');
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['business_revision' => 2]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.ready', false)
            ->assertJsonPath('data.blockers.0.discipline', 'architectural')
            ->assertJsonPath('data.blockers.0.reasons.0.type', 'freeze-snapshot-stale')
            ->assertJsonPath('data.blockers.0.reasons.0.frozenSnapshot.0.businessVersion', 1)
            ->assertJsonPath('data.blockers.0.reasons.0.currentSnapshot.0.businessVersion', 2);
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['business_revision' => 1]);
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'draft']);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.ready', false)
            ->assertJsonPath('data.missing.0', 'architectural')
            ->assertJsonPath('data.blockers.0.discipline', 'architectural')
            ->assertJsonPath('data.blockers.0.reasons.0.type', 'freeze-conditions-blocked')
            ->assertJsonPath('data.blockers.0.reasons.0.blockers.0.type', 'drawing-not-approved')
            ->assertJsonCount(4, 'data.freezeRefs');
    }

    public function test_freeze_receipt_collision_does_not_replay_after_the_actor_company_changes(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000046',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        $replacementCompanyId = '55000000-0000-0000-0000-000000000003';
        $replacementCompany = Company::query()->create([
            'id' => $replacementCompanyId,
            'label' => 'Synthetic remapped account company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $recoveryStarted = false;
        $repository = app(DesignDisciplineFreezeRepository::class);
        $package = $repository->packageForUpdate(self::PROJECT_ID, 'architectural');
        $freezes = \Mockery::mock(DesignDisciplineFreezeRepository::class);
        $freezes->shouldReceive('packageForUpdate')->twice()->andReturn($package);
        $commandLookups = 0;
        $freezes->shouldReceive('command')->zeroOrMoreTimes()->andReturnUsing(function () use (&$commandLookups): ?array {
            $commandLookups++;

            return null;
        });
        $freezes->shouldReceive('freezeConditions')->once()->andReturn(['blockers' => [], 'snapshot' => []]);
        $freezes->shouldReceive('commitFreeze')->once()->andReturnUsing(function () use (&$recoveryStarted): array {
            $recoveryStarted = true;
            throw new QueryException('mysql', 'insert into design_discipline_freezes', [], new \PDOException('synthetic receipt collision', 23000));
        });
        $this->app->instance(DesignDisciplineFreezeRepository::class, $freezes);

        CustomerAccount::retrieved(function (CustomerAccount $account) use (&$recoveryStarted, $replacementCompany): void {
            if ($recoveryStarted && $account->id === self::OWNER_CEO_ACCOUNT_ID) {
                $account->company_id = $replacementCompany->id;
                $account->setRelation('company', $replacementCompany);
            }
        });
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use (&$recoveryStarted, $replacementCompanyId): void {
            if ($recoveryStarted && $grant->customer_account_id === self::OWNER_CEO_ACCOUNT_ID) {
                $grant->company_id = $replacementCompanyId;
            }
        });

        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000112',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertForbidden();

        self::assertTrue($recoveryStarted);
        self::assertSame(1, $commandLookups, 'The receipt must not be queried after current account identity changes.');
        $this->assertDatabaseCount('design_discipline_freezes', 0);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.discipline.freeze']);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_unfreeze_receipt_collision_does_not_replay_after_the_actor_company_changes(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000048',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze', 'design.discipline.unfreeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000113',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();

        $replacementCompanyId = '55000000-0000-0000-0000-000000000004';
        $replacementCompany = Company::query()->create([
            'id' => $replacementCompanyId,
            'label' => 'Synthetic remapped unfreeze account company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $recoveryStarted = false;
        $repository = app(DesignDisciplineFreezeRepository::class);
        $package = $repository->packageForUpdate(self::PROJECT_ID, 'architectural');
        $priorFreeze = $repository->freezeForPackageVersion(self::PROJECT_ID, $package['id'], (int) $package['business_revision'], true);
        $freezes = \Mockery::mock(DesignDisciplineFreezeRepository::class);
        $freezes->shouldReceive('packageForUpdate')->twice()->andReturn($package);
        $commandLookups = 0;
        $freezes->shouldReceive('command')->zeroOrMoreTimes()->andReturnUsing(function () use (&$commandLookups): ?array {
            $commandLookups++;

            return null;
        });
        $freezes->shouldReceive('freezeForPackageVersion')->once()->andReturn($priorFreeze);
        $freezes->shouldReceive('commitUnfreeze')->once()->andReturnUsing(function () use (&$recoveryStarted): array {
            $recoveryStarted = true;
            throw new QueryException('mysql', 'insert into design_discipline_unfreezes', [], new \PDOException('synthetic receipt collision', 23000));
        });
        $this->app->instance(DesignDisciplineFreezeRepository::class, $freezes);

        CustomerAccount::retrieved(function (CustomerAccount $account) use (&$recoveryStarted, $replacementCompany): void {
            if ($recoveryStarted && $account->id === self::OWNER_CEO_ACCOUNT_ID) {
                $account->company_id = $replacementCompany->id;
                $account->setRelation('company', $replacementCompany);
            }
        });
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use (&$recoveryStarted, $replacementCompanyId): void {
            if ($recoveryStarted && $grant->customer_account_id === self::OWNER_CEO_ACCOUNT_ID) {
                $grant->company_id = $replacementCompanyId;
            }
        });

        $freezeCount = DB::table('design_discipline_freezes')->count();
        $unfreezeCount = DB::table('design_discipline_unfreezes')->count();
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000114',
            'commandType' => 'design.discipline.unfreeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'reason' => 'Synthetic identity-change receipt-collision regression.',
        ])->assertForbidden();

        self::assertTrue($recoveryStarted);
        self::assertSame(1, $commandLookups, 'The receipt must not be queried after current account identity changes.');
        $this->assertDatabaseCount('design_discipline_freezes', $freezeCount);
        $this->assertDatabaseCount('design_discipline_unfreezes', $unfreezeCount);
        $this->assertDatabaseCount('design_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
        $this->assertDatabaseHas('design_project_disciplines', [
            'id' => $packageIds['architectural'],
            'state' => 'frozen',
            'business_revision' => 2,
            'record_version' => 2,
        ]);
    }

    public function test_tender_readiness_reports_a_missing_required_package_with_its_reason(): void
    {
        Passport::actingAs($this->ownerCeo);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000047',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.workspace.read'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_project_disciplines')->where('id', $packageIds['civil'])->delete();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.missing.4', 'civil')
            ->assertJsonPath('data.blockers.4.discipline', 'civil')
            ->assertJsonPath('data.blockers.4.reasons.0.type', 'package-missing');
    }

    public function test_current_owner_ceo_can_unfreeze_the_package_they_froze_with_a_reason(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000094',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze', 'design.discipline.unfreeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000095',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();

        $payload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000096',
            'commandType' => 'design.discipline.unfreeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'reason' => 'Reopen the package after the formal coordination review.',
        ];
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertCreated()->assertJsonPath('data.record.recordId', $packageIds['architectural']);
        $priorFreezeId = DB::table('design_discipline_freezes')->where('package_id', $packageIds['architectural'])->value('id');
        $this->assertDatabaseHas('design_project_disciplines', ['id' => $packageIds['architectural'], 'state' => 'draft', 'business_revision' => 3, 'record_version' => 3]);
        $this->assertDatabaseHas('design_discipline_unfreezes', [
            'package_id' => $packageIds['architectural'],
            'prior_freeze_id' => $priorFreezeId,
            'unfrozen_by_customer_account_id' => self::OWNER_CEO_ACCOUNT_ID,
            'reason' => $payload['reason'],
        ]);
        $this->assertDatabaseCount('design_discipline_freezes', 1);
        try {
            DB::table('design_discipline_freezes')->where('id', $priorFreezeId)->update(['role_reference' => 'tampered']);
            $this->fail('The prior freeze must not be mutable.');
        } catch (QueryException) {
            $this->assertDatabaseHas('design_discipline_freezes', ['id' => $priorFreezeId, 'role_reference' => 'owner-ceo']);
        }
        try {
            DB::table('design_discipline_freezes')->where('id', $priorFreezeId)->delete();
            $this->fail('The prior freeze must not be deletable.');
        } catch (QueryException) {
            $this->assertDatabaseHas('design_discipline_freezes', ['id' => $priorFreezeId]);
        }
        $this->assertDatabaseHas('design_audits', ['action' => 'design.discipline.unfreeze', 'record_id' => $packageIds['architectural']]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'design.discipline-package', 'aggregate_id' => $packageIds['architectural']]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)->assertOk();
        $changed = $payload;
        $changed['reason'] = 'A different reason must not replay the same command.';
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $changed)
            ->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $stale = $payload;
        $stale['commandId'] = 'a5000000-0000-0000-0000-000000000098';
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $stale)
            ->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
    }

    public function test_command_id_reuse_across_different_design_packages_returns_a_conflict(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000097',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);
        Passport::actingAs($this->ownerCeo);
        $commandId = 'a5000000-0000-0000-0000-000000000097';
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => $commandId,
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/structural/commands/freeze', [
            'commandId' => $commandId,
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['structural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->assertDatabaseHas('design_project_disciplines', ['id' => $packageIds['structural'], 'state' => 'draft']);
    }

    public function test_unfreeze_denies_missing_reason_and_grants_outside_the_exact_owner_ceo_project_scope(): void
    {
        $this->createProjectGrant('95000000-0000-0000-0000-000000000099', self::OWNER_CEO_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['design.discipline.freeze']);
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000099',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();
        $payload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000100',
            'commandType' => 'design.discipline.unfreeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'reason' => 'Reopen the package after a new owner review.',
        ];

        $ownerUser = $this->createMappedAccount('65000000-0000-0000-0000-000000000017', self::OWNER_COMPANY_ID, 'Synthetic scoped Owner CEO');
        $grantId = '95000000-0000-0000-0000-000000000100';
        $this->createProjectGrant($grantId, '65000000-0000-0000-0000-000000000017', self::OWNER_COMPANY_ID, 'owner-ceo', ['design.discipline.unfreeze']);
        Passport::actingAs($ownerUser);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', array_diff_key($payload, ['reason' => true]))
            ->assertUnprocessable();

        ScopedAccessGrant::query()->whereKey($grantId)->update(['role_id' => 'owner-technical-reviewer']);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        ScopedAccessGrant::query()->whereKey($grantId)->update(['role_id' => 'owner-ceo']);

        $otherProjectId = '75000000-0000-0000-0000-000000000099';
        Project::query()->create(['id' => $otherProjectId, 'label' => 'Synthetic other project', 'owner_company_id' => self::OWNER_COMPANY_ID, 'creator_customer_user_id' => $ownerUser->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:other-project:v1']]);
        ScopedAccessGrant::query()->whereKey($grantId)->update(['scope_project_id' => $otherProjectId]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        ScopedAccessGrant::query()->whereKey($grantId)->update(['scope_project_id' => self::PROJECT_ID, 'effective_until' => now()]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        ScopedAccessGrant::query()->whereKey($grantId)->update(['effective_until' => now()->addHour(), 'effective_from' => now()->addSecond()]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $foreignUser = $this->createMappedAccount('65000000-0000-0000-0000-000000000018', self::CONSULTANT_COMPANY_ID, 'Synthetic foreign Owner CEO');
        $this->createProjectGrant('95000000-0000-0000-0000-000000000101', '65000000-0000-0000-0000-000000000018', self::CONSULTANT_COMPANY_ID, 'owner-ceo', ['design.discipline.unfreeze']);
        Passport::actingAs($foreignUser);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', $payload)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        $this->assertDatabaseCount('design_discipline_unfreezes', 0);
        $this->assertDatabaseHas('design_project_disciplines', ['id' => $packageIds['architectural'], 'state' => 'frozen', 'business_revision' => 2, 'record_version' => 2]);
    }

    public function test_discipline_freeze_lists_unresolved_drawing_and_major_comment_blockers_without_mutation(): void
    {
        Passport::actingAs($this->ownerCeo);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000047',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_comments')->insert([
            'id' => '85000000-0000-0000-0000-000000000003',
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'revision_id' => self::REVISION_ID,
            'discipline' => 'architectural',
            'classification' => 'major',
            'state' => 'open',
            'text' => 'Synthetic unresolved major item',
            'author_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_reviewer_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_engineer_customer_account_id' => self::ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'create_command_id' => 'a5000000-0000-0000-0000-000000000084',
            'create_command_fingerprint' => hash('sha256', 'blocker-comment'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000085',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'GUARD_FAILED')
            ->assertJsonPath('error.blockers.0.type', 'drawing-not-approved')
            ->assertJsonPath('error.blockers.0.drawingId', self::DRAWING_ID)
            ->assertJsonPath('error.blockers.1.type', 'major-comment-not-closed')
            ->assertJsonPath('error.blockers.1.commentId', '85000000-0000-0000-0000-000000000003');

        $this->assertDatabaseCount('design_discipline_freezes', 0);
        $this->assertDatabaseMissing('design_package_commands', ['command_id' => 'a5000000-0000-0000-0000-000000000085']);
        $this->assertDatabaseHas('design_project_disciplines', ['id' => $packageIds['architectural'], 'state' => 'draft', 'business_revision' => 1]);
    }

    public function test_tender_readiness_requires_read_access_to_all_five_disciplines(): void
    {
        $accountId = '65000000-0000-0000-0000-000000000013';
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Architectural Reader',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $grantId = '95000000-0000-0000-0000-000000000048';
        $this->createProjectGrant($grantId, $accountId, self::OWNER_COMPANY_ID, 'owner-technical-reviewer', ['design.workspace.read']);
        ScopedAccessGrant::query()->whereKey($grantId)->update([
            'restrictions' => ['phases' => ['Design'], 'disciplines' => ['Architectural'], 'recordStates' => ['ALL_RECORD_STATES']],
        ]);

        Passport::actingAs($user);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_appointed_consultant_project_director_can_freeze_their_exact_discipline(): void
    {
        DesignAppointment::query()->where('project_id', self::PROJECT_ID)->update([
            'authorised_role_ids' => ['consultant-document-controller', 'consultant-project-director'],
        ]);
        $accountId = '65000000-0000-0000-0000-000000000014';
        $director = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Appointed Project Director',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $director->id]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000049',
            $accountId,
            self::CONSULTANT_COMPANY_ID,
            'consultant-project-director',
            ['design.discipline.freeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);

        Passport::actingAs($director);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000088',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])
            ->assertCreated()
            ->assertJsonPath('data.record.recordId', $packageIds['architectural']);
        $this->assertDatabaseHas('design_discipline_freezes', [
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'package_id' => $packageIds['architectural'],
        ]);
    }

    public function test_frozen_discipline_rejects_drawing_and_revision_mutations(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000050',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.discipline.freeze'],
        );
        $packageIds = $this->createAllDisciplinePackages();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'approved']);

        DesignAppointment::query()->where('project_id', self::PROJECT_ID)->update([
            'authorised_role_ids' => ['consultant-document-controller', 'consultant-discipline-engineer'],
        ]);
        $accountId = '65000000-0000-0000-0000-000000000015';
        $engineer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Frozen Discipline Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $engineer->id]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000051',
            $accountId,
            self::CONSULTANT_COMPANY_ID,
            'consultant-discipline-engineer',
            ['design.drawing.register', 'design.revision.upload'],
        );
        DB::table('design_discipline_assignments')->insert([
            'id' => '95000000-0000-0000-0000-000000000052',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => $accountId,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($engineer);
        $pendingRevisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions', [
            'command_id' => 'a5000000-0000-0000-0000-000000000092',
            'revision_code' => 'B',
        ])->assertCreated()->json('data.revision_id');
        $attachableFileVersionId = '95000000-0000-0000-0000-000000000099';
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:frozen-pending-revision',
            'file_version_id' => $attachableFileVersionId,
            'file_id' => '95000000-0000-0000-0000-000000000098',
            'filename' => 'ARC-101-B.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => $accountId,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'object-frozen-pending-revision',
            'checksum_sha256' => str_repeat('b', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $pendingRevisionId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);

        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000089',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();

        Passport::actingAs($engineer);
        Storage::fake('local');
        $fileVersionCountBeforeUpload = DB::table('controlled_file_versions')->count();
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions/'.$pendingRevisionId.'/commands/upload-evidence', [
            'command_id' => 'a5000000-0000-0000-0000-000000000094',
            'file' => UploadedFile::fake()->createWithContent('ARC-101-B.dwg', 'must not be stored after freeze'),
        ], ['Accept' => 'application/json'])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'REVISION_NOT_FOUND');
        self::assertSame($fileVersionCountBeforeUpload, DB::table('controlled_file_versions')->count());
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));

        $revisionCountBeforeAttach = DB::table('design_drawing_revisions')->count();
        $fileVersionCountBeforeAttach = DB::table('controlled_file_versions')->count();
        $auditCountBeforeAttach = DB::table('design_audits')->count();
        $outboxCountBeforeAttach = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions/'.$pendingRevisionId.'/commands/attach-evidence', [
            'command_id' => 'a5000000-0000-0000-0000-000000000093',
            'file_version_id' => $attachableFileVersionId,
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        self::assertSame($revisionCountBeforeAttach, DB::table('design_drawing_revisions')->count());
        self::assertSame($fileVersionCountBeforeAttach, DB::table('controlled_file_versions')->count());
        self::assertSame($auditCountBeforeAttach, DB::table('design_audits')->count());
        self::assertSame($outboxCountBeforeAttach, DB::table('outbox_messages')->count());
        $this->assertDatabaseHas('design_revision_reservations', ['id' => $pendingRevisionId, 'status' => 'reserved']);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', [
            'command_id' => 'a5000000-0000-0000-0000-000000000090',
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-102',
            'title' => 'New frozen-scope drawing',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions', [
            'command_id' => 'a5000000-0000-0000-0000-000000000095',
            'revision_code' => 'C',
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        $this->assertDatabaseCount('design_drawings', 1);
        $this->assertDatabaseCount('design_revision_reservations', 1);
    }

    public function test_document_controller_uploads_transmittal_owned_cover_letter_and_issues_immutable_numbered_package(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');

        $coverLetter = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000002',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonMissingPath('data.object_version_id')
            ->assertJsonMissingPath('data.checksum_sha256')
            ->assertJsonMissingPath('data.storage_key')
            ->assertJsonMissingPath('data.url');

        $coverLetterVersionId = $coverLetter->json('data.cover_letter_file_version_id');
        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $coverLetterVersionId)->first();
        self::assertNotNull($metadata);
        self::assertSame('design-transmittal', $metadata->owning_record_type);
        self::assertSame($transmittalId, $metadata->owning_record_id);
        self::assertSame(1, (int) $metadata->owning_business_version);
        self::assertSame(self::CONSULTANT_COMPANY_ID, $metadata->scope_company_id);
        Storage::disk('local')->assertExists('controlled-evidence/originals/'.$metadata->object_version_id);
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000002',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.cover_letter_file_version_id', $coverLetterVersionId);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        $this->assertDatabaseCount('outbox_messages', 2);

        $issuePayload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000003',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ];
        try {
            DB::table('design_transmittals')->where('id', $transmittalId)->update([
                'status' => 'sent',
                'included_revision_snapshot' => json_encode([], JSON_THROW_ON_ERROR),
            ]);
            self::fail('Issuing a Design transmittal must not change its exact revision snapshot.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('Issued Design transmittal snapshot is immutable', $exception->getMessage());
        }
        $this->assertDatabaseHas('design_transmittals', [
            'id' => $transmittalId,
            'status' => 'draft',
            'issue_number' => null,
        ]);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue';
        $issued = $this->postJson($url, $issuePayload)->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.issuedTransmittalNumber', 'BA-TR-0001')
            ->assertJsonPath('data.record.recordType', 'design.transmittal')
            ->assertJsonPath('data.record.recordId', $transmittalId)
            ->assertJsonPath('data.record.businessVersion', 2)
            ->assertJsonPath('data.versions.businessVersion', 2)
            ->assertJsonPath('data.versions.concurrencyVersion', 3);

        try {
            DB::table('design_transmittals')->where('id', $transmittalId)->update([
                'included_revision_snapshot' => json_encode([], JSON_THROW_ON_ERROR),
            ]);
            self::fail('Issued Design transmittal snapshots must not be mutable.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('Issued Design transmittal snapshot is immutable', $exception->getMessage());
        }
        try {
            DB::table('design_transmittals')->where('id', $transmittalId)->delete();
            self::fail('Issued Design transmittals must not be deletable.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('Issued Design transmittals are immutable', $exception->getMessage());
        }

        $this->assertDatabaseHas('design_transmittals', [
            'id' => $transmittalId,
            'status' => 'sent',
            'issue_number' => 'BA-TR-0001',
            'recipient_company_id' => self::OWNER_COMPANY_ID,
            'cover_letter_file_version_id' => $coverLetterVersionId,
        ]);
        $issuedSnapshot = json_decode(
            DB::table('design_transmittals')->where('id', $transmittalId)->value('included_revision_snapshot'),
            true,
            512,
            JSON_THROW_ON_ERROR,
        );
        self::assertSame(self::REVISION_ID, $issuedSnapshot[0]['revision_id']);
        self::assertSame(self::REVISION_FILE_VERSION_ID, $issuedSnapshot[0]['file_version_id']);
        $this->assertDatabaseHas('design_audits', ['action' => 'design.transmittal.issue', 'record_id' => $transmittalId]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'design.transmittal',
            'aggregate_id' => $transmittalId,
        ]);
        $notification = DB::table('outbox_messages')
            ->where('aggregate_id', $transmittalId)
            ->where('event_type', 'workflow.notification.requested')
            ->first();
        self::assertNotNull($notification);
        $notificationEvent = json_decode($notification->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('design.review-transmittal', $notificationEvent['payload']['requiredAction']);
        self::assertSame(self::ACCOUNT_ID, $notificationEvent['attribution']['actorId']);

        $this->postJson($url, $issuePayload)->assertOk()
            ->assertJsonPath('data.record.recordId', $issued->json('data.record.recordId'))
            ->assertJsonPath('data.issuedTransmittalNumber', $issued->json('data.issuedTransmittalNumber'));
        $this->postJson($url, array_merge($issuePayload, [
            'fileVersionIds' => ['95000000-0000-0000-0000-000000000099'],
        ]))->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000001',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertOk()
            ->assertJsonPath('data.id', $draft->json('data.id'))
            ->assertJsonPath('data.project_id', $draft->json('data.project_id'))
            ->assertJsonPath('data.status', $draft->json('data.status'))
            ->assertJsonPath('data.record_version', $draft->json('data.record_version'))
            ->assertJsonPath('data.recipient_company_id', $draft->json('data.recipient_company_id'))
            ->assertJsonPath('data.included_revision_ids', $draft->json('data.included_revision_ids'))
            ->assertJsonPath('data.cover_letter_file_version_id', $draft->json('data.cover_letter_file_version_id'));
        $this->assertDatabaseCount('design_transmittal_commands', 1);
        $this->assertDatabaseCount('outbox_messages', 4);
    }

    public function test_unset_concept_gate_blocks_architectural_issue_before_sequence_or_issue_side_effects(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000026',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->delete();

        $outboxBefore = DB::table('outbox_messages')->count();
        $auditBefore = DB::table('design_audits')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000027',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertConflict()->assertJsonPath('error.code', 'CONCEPT_GATE_UNCONFIGURED');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft', 'issue_number' => null]);
        $this->assertDatabaseCount('design_transmittal_number_sequences', 0);
        $this->assertDatabaseCount('design_transmittal_commands', 0);
        self::assertSame($outboxBefore, DB::table('outbox_messages')->count());
        self::assertSame($auditBefore, DB::table('design_audits')->count());
    }

    public function test_enabled_concept_gate_requires_a_concept_approval_before_architectural_issue(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000028',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->update(['enabled' => true]);

        $outboxBefore = DB::table('outbox_messages')->count();
        $auditBefore = DB::table('design_audits')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000029',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertConflict()->assertJsonPath('error.code', 'CONCEPT_APPROVAL_REQUIRED');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft', 'issue_number' => null]);
        $this->assertDatabaseCount('design_transmittal_number_sequences', 0);
        $this->assertDatabaseCount('design_transmittal_commands', 0);
        self::assertSame($outboxBefore, DB::table('outbox_messages')->count());
        self::assertSame($auditBefore, DB::table('design_audits')->count());
    }

    public function test_enabled_concept_gate_issues_only_with_exact_latest_approved_file_and_links_that_decision(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000042',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        DB::table('design_project_concept_gates')->where('project_id', self::PROJECT_ID)->update(['enabled' => true]);

        $conceptId = 'a6000000-0000-0000-0000-000000000001';
        $fileVersionId = 'a6000000-0000-0000-0000-000000000002';
        $decisionId = 'a6000000-0000-0000-0000-000000000003';
        $bytes = '%PDF synthetic approved concept';
        $objectVersionId = 'concept-object-v1';
        $checksum = hash('sha256', $bytes);
        Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $bytes);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileVersionId,
            'filename' => 'approved-concept.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => $objectVersionId,
            'checksum_sha256' => $checksum,
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design.concept',
            'owning_record_id' => $conceptId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        DB::table('design_concept_submissions')->insert([
            'id' => $conceptId,
            'project_id' => self::PROJECT_ID,
            'sequence' => 1,
            'file_version_id' => $fileVersionId,
            'business_version' => 1,
            'filename' => 'approved-concept.pdf',
            'media_type' => 'application/pdf',
            'submitted_by_customer_account_id' => self::ACCOUNT_ID,
            'submitted_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'submitted_at' => now()->subMinute(),
            'command_id' => 'a6000000-0000-0000-0000-000000000004',
            'command_fingerprint' => hash('sha256', 'synthetic-concept-submit'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_concept_decisions')->insert([
            'id' => $decisionId,
            'project_id' => self::PROJECT_ID,
            'submission_id' => $conceptId,
            'file_version_id' => $fileVersionId,
            'business_version' => 1,
            'decision' => 'approved',
            'decided_by_customer_account_id' => self::ACCOUNT_ID,
            'decided_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'role_reference' => 'consultant-project-director',
            'decided_at' => now(),
            'command_id' => 'a6000000-0000-0000-0000-000000000005',
            'command_fingerprint' => hash('sha256', 'synthetic-concept-approve'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000043',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertCreated()->assertJsonPath('data.issuedTransmittalNumber', 'BA-TR-0001');

        $this->assertDatabaseHas('design_transmittal_concept_links', [
            'transmittal_id' => $transmittalId,
            'submission_id' => $conceptId,
            'decision_id' => $decisionId,
            'file_version_id' => $fileVersionId,
            'business_version' => 1,
        ]);
        $this->assertDatabaseCount('design_transmittal_number_sequences', 1);
    }

    public function test_owner_receipt_assigns_reviewers_and_only_the_assigned_reviewer_sees_the_exact_package_in_queue(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $coverLetter = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000010',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $coverLetterVersionId = $coverLetter->json('data.cover_letter_file_version_id');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000011',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertCreated()->assertJsonPath('data.record.businessVersion', 2);
        $sentAt = DB::table('design_transmittals')->where('id', $transmittalId)->value('sent_at');

        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')
            ->assertOk()
            ->assertJsonCount(0, 'data.items');

        Passport::actingAs($this->ownerDocumentController);
        $receiveUrl = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive';
        $receivePayload = [
            'commandId' => 'a5000000-0000-0000-0000-000000000012',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ];
        $received = $this->postJson($receiveUrl, $receivePayload)->assertCreated()
            ->assertJsonPath('data.record.businessVersion', 2)
            ->assertJsonPath('data.receipt.status', 'under-review')
            ->assertJsonPath('data.receipt.reviewSlaDurationSeconds', null)
            ->assertJsonPath('data.receipt.reviewDueAt', null)
            ->assertJsonPath('data.receipt.reviewSlaStatus', 'not-configured')
            ->assertJsonPath('data.receipt.overdue', null)
            ->assertJsonPath('data.receipt.assignedReviewerCustomerAccountIds.0', self::OWNER_REVIEWER_ACCOUNT_ID);
        self::assertNotNull($received->json('data.receipt.receivedAt'));
        self::assertNotSame($sentAt, $received->json('data.receipt.receivedAt'));

        $this->assertDatabaseHas('design_transmittal_receipts', [
            'transmittal_id' => $transmittalId,
            'source_business_version' => 2,
            'status' => 'under-review',
            'received_by_customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
        ]);
        $this->assertDatabaseHas('design_transmittal_review_assignments', [
            'transmittal_id' => $transmittalId,
            'reviewer_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_by_customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
        ]);
        $this->assertDatabaseHas('design_audits', [
            'action' => 'design.transmittal.receive',
            'record_id' => $transmittalId,
            'company_id' => self::OWNER_COMPANY_ID,
        ]);
        $receiveEvent = DB::table('outbox_messages')
            ->where('aggregate_id', $transmittalId)
            ->where('event_type', 'workflow.transition.committed')
            ->get()
            ->first(static function (object $row): bool {
                $event = json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR);

                return $event['payload']['transition'] === 'design.transmittal.receive';
            });
        self::assertNotNull($receiveEvent);
        $receiveEventPayload = json_decode($receiveEvent->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(2, $receiveEventPayload['source']['businessVersion']);
        self::assertSame(self::CONSULTANT_COMPANY_ID, $receiveEventPayload['scope']['companyId']);
        self::assertSame(self::OWNER_COMPANY_ID, $receiveEventPayload['attribution']['organisationId']);
        self::assertSame('owner-document-controller', $receiveEventPayload['attribution']['roleReference']);
        self::assertSame($sentAt, DB::table('design_transmittals')->where('id', $transmittalId)->value('sent_at'));

        $this->assertDatabaseHas('project_notifications', [
            'project_id' => self::PROJECT_ID,
            'recipient_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'source_type' => 'design.transmittal.reviewer-assigned',
            'source_record_id' => $transmittalId,
            'source_business_version' => 2,
            'source_event_id' => $receiveEvent->event_id,
            'dedupe_key' => hash('sha256', $receiveEvent->event_id.'|'.self::OWNER_REVIEWER_ACCOUNT_ID),
        ]);
        $this->assertDatabaseCount('project_notifications', 1);

        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000023',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['project.read'],
        );
        Passport::actingAs($this->ownerDocumentController);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')->assertForbidden();
        Passport::actingAs($this->ownerReviewer);
        $queue = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')->assertOk()
            ->assertJsonPath('data.items.0.transmittalId', $transmittalId)
            ->assertJsonPath('data.items.0.status', 'under-review')
            ->assertJsonPath('data.items.0.reviewSlaStatus', 'not-configured')
            ->assertJsonPath('data.items.0.overdue', null)
            ->assertJsonPath('data.items.0.coverLetterFileVersionId', $coverLetterVersionId)
            ->assertJsonPath('data.items.0.includedRevisions.0.fileVersionId', self::REVISION_FILE_VERSION_ID)
            ->assertJsonMissingPath('data.items.0.objectVersionId')
            ->assertJsonMissingPath('data.items.0.includedRevisions.0.checksumSha256');
        self::assertCount(1, $queue->json('data.items'));

        $notices = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonPath('data.items.0.code', 'design-transmittal-review-assigned')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design/review?transmittalId='.$transmittalId)
            ->assertJsonMissingPath('data.items.0.title')
            ->assertJsonMissingPath('data.items.0.fileVersionId');
        self::assertCount(1, $notices->json('data.items'));
        $noticeId = $notices->json('data.items.0.id');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId)->assertOk()
            ->assertJsonPath('data.item.code', 'design-transmittal-review-assigned')
            ->assertJsonPath('data.item.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design/review?transmittalId='.$transmittalId)
            ->assertJsonPath('data.item.readAt', null);
        self::assertNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', ['unexpected' => true])
            ->assertUnprocessable();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])
            ->assertOk()->assertJsonPath('data.status', 'read');
        self::assertNotNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId)->assertOk()
            ->assertJsonPath('data.item.readAt', fn ($readAt) => is_string($readAt) && $readAt !== '');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])
            ->assertOk()->assertJsonPath('data.status', 'read');

        DB::table('project_notifications')->where('id', $noticeId)->update(['read_at' => null]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertOk()->assertJsonPath('data.status', 'read')->assertJsonPath('data.changedCount', 1);
        self::assertNotNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        DB::table('project_notifications')->where('id', $noticeId)->update(['read_at' => null]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000023')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $this->assertDatabaseHas('scoped_access_grants', [
            'id' => '95000000-0000-0000-0000-000000000021',
            'status' => 'active',
        ]);
        // Without project.read the reviewer may still mark own notices whose source the design grant opens.
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertOk()->assertJsonPath('data.status', 'read')->assertJsonPath('data.changedCount', 1);
        self::assertNotNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        DB::table('project_notifications')->where('id', $noticeId)->update(['read_at' => null]);
        // With neither grant the inbox is refused and nothing changes.
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000021')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertNotFound();
        self::assertNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000021')->update([
            'status' => 'active',
            'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000023')->update([
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->postJson('/api/v1/projects/75000000-0000-0000-0000-000000000002/notifications/'.$noticeId.'/commands:read', [])
            ->assertNotFound();
        $this->postJson('/api/v1/projects/75000000-0000-0000-0000-000000000002/notifications/commands:read-all', [])
            ->assertNotFound();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])->assertNotFound();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertNotFound();
        Passport::actingAs($this->ownerReviewer);

        $coverLetterDownload = $this->get('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/files/'.$coverLetterVersionId.'/content')
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Length', (string) strlen('synthetic cover letter'))
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame('synthetic cover letter', $coverLetterDownload->streamedContent());
        $this->assertDatabaseHas('design_audits', [
            'action' => 'design.transmittal-file.download.completed',
            'record_id' => $transmittalId,
        ]);

        $rivalCompanyId = '55000000-0000-0000-0000-000000000003';
        $rivalAccountId = '65000000-0000-0000-0000-000000000013';
        Company::query()->create([
            'id' => $rivalCompanyId,
            'label' => 'Synthetic Rival Owner',
            'company_types' => ['Owner'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $rival = $this->createMappedAccount($rivalAccountId, $rivalCompanyId, 'Synthetic Rival Owner Technical Reviewer');
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000024',
            $rivalAccountId,
            $rivalCompanyId,
            'owner-technical-reviewer',
            ['design.workspace.read'],
        );
        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $receiptCount = DB::table('design_transmittal_receipts')->count();
        $assignmentCount = DB::table('design_transmittal_review_assignments')->count();
        $transmittalBefore = (array) DB::table('design_transmittals')
            ->where('id', $transmittalId)
            ->first(['status', 'record_version', 'business_revision', 'sent_at']);

        Passport::actingAs($rival);
        foreach ([$coverLetterVersionId, self::REVISION_FILE_VERSION_ID] as $guessedFileVersionId) {
            $rivalDownload = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/files/'.$guessedFileVersionId.'/content');
            $rivalDownload->assertNotFound()
                ->assertJsonPath('error.code', 'TRANSMITTAL_FILE_NOT_FOUND')
                ->assertJsonMissingPath('data')
                ->assertJsonMissingPath('error.file_version_id')
                ->assertJsonMissingPath('error.filename')
                ->assertJsonMissingPath('error.object_version_id')
                ->assertJsonMissingPath('error.storage_locator');
            $rivalDownload->assertDontSee('synthetic cover letter', false)
                ->assertDontSee('cover-letter.pdf', false)
                ->assertDontSee('ARC-101-A.dwg', false)
                ->assertDontSee($guessedFileVersionId, false)
                ->assertDontSee('object-arc-101-a', false)
                ->assertDontSee('controlled-evidence/originals', false);
            self::assertNull($rivalDownload->headers->get('Content-Disposition'));
            self::assertNull($rivalDownload->headers->get('Content-Length'));
        }
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame($receiptCount, DB::table('design_transmittal_receipts')->count());
        self::assertSame($assignmentCount, DB::table('design_transmittal_review_assignments')->count());
        self::assertSame($transmittalBefore, (array) DB::table('design_transmittals')
            ->where('id', $transmittalId)
            ->first(['status', 'record_version', 'business_revision', 'sent_at']));

        Passport::actingAs($this->ownerDocumentController);
        $this->postJson($receiveUrl, $receivePayload)->assertOk()
            ->assertJsonPath('data.receipt.receivedAt', $received->json('data.receipt.receivedAt'));
        $this->assertDatabaseCount('design_transmittal_receipts', 1);
        $this->assertDatabaseCount('design_transmittal_review_assignments', 1);

        Passport::actingAs($this->ownerReviewer);
        DB::table('design_transmittal_review_assignments')->where('transmittal_id', $transmittalId)->update([
            'reviewer_customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()->assertJsonCount(0, 'data.items');
        DB::table('project_notifications')->where('id', $noticeId)->update(['read_at' => null]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])->assertNotFound();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertOk()->assertJsonPath('data.changedCount', 0);
        self::assertNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        DB::table('design_transmittal_review_assignments')->where('transmittal_id', $transmittalId)->update([
            'reviewer_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
        ]);
        DB::table('project_notifications')->where('id', $noticeId)->update(['source_business_version' => 3]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()->assertJsonCount(0, 'data.items');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId)->assertNotFound();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])->assertNotFound();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertOk()->assertJsonPath('data.changedCount', 0);
        self::assertNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
        DB::table('project_notifications')->where('id', $noticeId)->update(['source_business_version' => 2]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000021')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()->assertJsonCount(0, 'data.items');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId)->assertNotFound();
        DB::table('project_notifications')->where('id', $noticeId)->update(['read_at' => null]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$noticeId.'/commands:read', [])->assertNotFound();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/commands:read-all', [])
            ->assertOk()->assertJsonPath('data.changedCount', 0);
        self::assertNull(DB::table('project_notifications')->where('id', $noticeId)->value('read_at'));
    }

    public function test_configured_review_sla_starts_at_owner_receipt_and_flags_overdue_without_approval(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000099',
            self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-document-controller',
            ['design.transmittal.sla.configure'],
        );
        Passport::actingAs($this->ownerDocumentController);
        $slaUrl = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/review-sla/commands/configure';
        $this->putJson($slaUrl, [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 3600,
        ])->assertCreated()->assertJsonPath('data.reviewDurationSeconds', 3600);

        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $received = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000029',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated()
            ->assertJsonPath('data.receipt.reviewSlaDurationSeconds', 3600)
            ->assertJsonPath('data.receipt.reviewDueAt', '2026-10-26T10:00:00.000000Z')
            ->assertJsonPath('data.receipt.reviewSlaStatus', 'within-sla')
            ->assertJsonPath('data.receipt.overdue', false);
        self::assertNotNull($received->json('data.receipt.receivedAt'));
        $this->assertDatabaseHas('design_transmittal_receipts', [
            'transmittal_id' => $transmittalId,
            'review_sla_duration_seconds' => 3600,
            'review_due_at' => '2026-10-26 10:00:00',
        ]);

        Passport::actingAs($this->ownerDocumentController);
        $this->putJson($slaUrl, [
            'commandId' => 'a5000000-0000-0000-0000-000000000068',
            'expectedSettingsVersion' => 1,
            'reviewDurationSeconds' => null,
        ])->assertOk()->assertJsonPath('data.state', 'unset');

        DB::table('scoped_access_grants')
            ->where('customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->update(['effective_until' => '2026-10-27 00:00:00']);
        Carbon::setTestNow('2026-10-26 10:00:01');
        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.reviewSlaStatus', 'overdue')
            ->assertJsonPath('data.items.0.overdue', true)
            ->assertJsonPath('data.items.0.reviewSlaDurationSeconds', 3600)
            ->assertJsonPath('data.items.0.reviewDueAt', '2026-10-26T10:00:00.000000Z')
            ->assertJsonPath('data.items.0.status', 'under-review');
        $this->assertDatabaseHas('design_transmittal_receipts', [
            'transmittal_id' => $transmittalId,
            'status' => 'under-review',
        ]);
        $this->assertDatabaseCount('design_revision_ceo_decisions', 0);
    }

    public function test_review_sla_configuration_requires_an_explicit_scoped_action_grant_and_can_be_unset(): void
    {
        Passport::actingAs($this->ownerDocumentController);
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/review-sla/commands/configure';
        $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000027',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 3600,
        ])->assertForbidden();
        $this->assertDatabaseCount('design_project_transmittal_review_slas', 0);

        $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000028',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 3600,
            'targetAccountId' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
        ])->assertUnprocessable();
        $this->assertDatabaseCount('design_project_transmittal_review_slas', 0);

        $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000031',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 4294967296,
        ])->assertUnprocessable();
        $this->assertDatabaseCount('design_project_transmittal_review_slas', 0);

        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000032',
            self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-document-controller',
            ['design.transmittal.sla.configure'],
        );
        $grantCount = DB::table('scoped_access_grants')->count();
        $configured = $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000029',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 3600,
        ])->assertCreated()
            ->assertJsonPath('data.reviewDurationSeconds', 3600)
            ->assertJsonPath('data.state', 'configured')
            ->assertJsonPath('data.settingsVersion', 1)
            ->assertJsonPath('data.replayed', false);
        $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000029',
            'expectedSettingsVersion' => 0,
            'reviewDurationSeconds' => 3600,
        ])->assertOk()->assertJsonPath('data.replayed', true);
        self::assertNotNull($configured->json('data.configuredByCustomerAccountId'));

        $this->putJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000030',
            'expectedSettingsVersion' => 1,
            'reviewDurationSeconds' => null,
        ])->assertOk()
            ->assertJsonPath('data.reviewDurationSeconds', null)
            ->assertJsonPath('data.state', 'unset')
            ->assertJsonPath('data.settingsVersion', 2);

        $this->assertDatabaseHas('design_project_transmittal_review_slas', [
            'project_id' => self::PROJECT_ID,
            'review_duration_seconds' => null,
            'settings_version' => 2,
        ]);
        self::assertSame($grantCount, DB::table('scoped_access_grants')->count(), 'Configuring or unsetting the SLA must not issue an access grant.');
    }

    public function test_owner_document_controller_can_read_only_sent_transmittals_awaiting_receipt(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();

        Passport::actingAs($this->ownerDocumentController);
        $response = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/receipt-inbox')
            ->assertOk()
            ->assertJsonPath('data.projectId', self::PROJECT_ID)
            ->assertJsonPath('data.items.0.transmittalId', $transmittalId)
            ->assertJsonPath('data.items.0.issueNumber', 'BA-TR-0001')
            ->assertJsonPath('data.items.0.sourceBusinessVersion', 2)
            ->assertJsonPath('data.items.0.expectedConcurrencyVersion', 3)
            ->assertJsonPath('data.items.0.includedRevisions.0.revisionId', self::REVISION_ID)
            ->assertJsonPath('data.items.0.includedRevisions.0.fileVersionId', self::REVISION_FILE_VERSION_ID)
            ->assertJsonMissingPath('data.items.0.objectVersionId')
            ->assertJsonMissingPath('data.items.0.checksumSha256')
            ->assertJsonMissingPath('data.items.0.storageKey')
            ->assertJsonMissingPath('data.items.0.url');
        self::assertCount(1, $response->json('data.items'));

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000024',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/receipt-inbox')
            ->assertOk()->assertJsonCount(0, 'data.items');
    }

    public function test_only_owner_document_controller_can_read_the_receipt_inbox_and_eligible_reviewer_directory(): void
    {
        $expiredReviewerId = '65000000-0000-0000-0000-000000000004';
        CustomerAccount::query()->create([
            'id' => $expiredReviewerId,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Expired Owner Technical Reviewer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $expiredGrantId = '95000000-0000-0000-0000-000000000023';
        $this->createProjectGrant(
            $expiredGrantId,
            $expiredReviewerId,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read'],
        );
        ScopedAccessGrant::query()->whereKey($expiredGrantId)->update(['effective_until' => now()->subSecond()]);

        Passport::actingAs($this->documentController);
        $this->createIssuedTransmittal();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/receipt-inbox')->assertForbidden();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/reviewers')->assertForbidden();

        Passport::actingAs($this->ownerDocumentController);
        $response = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/reviewers')
            ->assertOk()
            ->assertJsonPath('data.projectId', self::PROJECT_ID)
            ->assertJsonPath('data.reviewers.0.customerAccountId', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->assertJsonPath('data.reviewers.0.label', 'Synthetic Owner Technical Reviewer')
            ->assertJsonMissingPath('data.reviewers.0.email')
            ->assertJsonMissingPath('data.reviewers.0.phone');
        self::assertCount(1, $response->json('data.reviewers'));
        self::assertNotContains($expiredReviewerId, array_column($response->json('data.reviewers'), 'customerAccountId'));
    }

    public function test_combined_owner_roles_do_not_allow_document_controller_to_self_assign_as_reviewer(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000022',
            self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read'],
        );
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();

        Passport::actingAs($this->ownerDocumentController);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/reviewers')
            ->assertOk()->assertJsonCount(1, 'data.reviewers')
            ->assertJsonMissing(['customerAccountId' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000025',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID],
        ])->assertUnprocessable()->assertJsonPath('error.code', 'REVIEWER_NOT_ELIGIBLE');

        $this->assertDatabaseCount('design_transmittal_receipts', 0);
        $this->assertDatabaseCount('design_transmittal_review_assignments', 0);
    }

    public function test_consultant_cannot_log_owner_receipt(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        $outboxCount = DB::table('outbox_messages')->count();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000013',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertForbidden();

        $this->assertDatabaseCount('design_transmittal_receipts', 0);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
    }

    public function test_controller_cannot_assign_consultant_account_as_owner_reviewer(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000014',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::ACCOUNT_ID],
        ])->assertUnprocessable();

        $this->assertDatabaseCount('design_transmittal_receipts', 0);
        $this->assertDatabaseCount('design_transmittal_review_assignments', 0);
    }

    public function test_issue_rejects_empty_or_changed_packages_without_number_or_issue_event(): void
    {
        Passport::actingAs($this->documentController);
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000004',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertUnprocessable()->assertJsonPath('error.code', 'TRANSMITTAL_PACKAGE_INVALID');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft', 'issue_number' => null]);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.transmittal.issue', 'record_id' => $transmittalId]);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_id' => $transmittalId, 'event_type' => 'workflow.notification.requested']);
    }

    public function test_issue_rejects_cover_letter_evidence_outside_the_consultant_company_scope(): void
    {
        Passport::actingAs($this->documentController);
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $wrongScopeFileVersionId = '96000000-0000-0000-0000-000000000003';
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$wrongScopeFileVersionId,
            'file_version_id' => $wrongScopeFileVersionId,
            'file_id' => '96000000-0000-0000-0000-000000000002',
            'filename' => 'owner-cover-letter.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::ACCOUNT_ID,
            'uploader_company_id' => self::OWNER_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'owner-cover-letter-object',
            'checksum_sha256' => str_repeat('b', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::OWNER_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-transmittal',
            'owning_record_id' => $transmittalId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        DB::table('design_transmittals')->where('id', $transmittalId)->update([
            'cover_letter_file_version_id' => $wrongScopeFileVersionId,
        ]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000009',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertNotFound()->assertJsonPath('error.code', 'TRANSMITTAL_NOT_AVAILABLE');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft', 'issue_number' => null]);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.transmittal.issue', 'record_id' => $transmittalId]);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_id' => $transmittalId, 'event_type' => 'workflow.notification.requested']);
    }

    public function test_replacing_a_draft_revision_after_preparation_blocks_issue(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000005',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update([
            'file_version_id' => '95000000-0000-0000-0000-000000000099',
            'business_revision' => 2,
        ]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000006',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft', 'issue_number' => null]);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_id' => $transmittalId, 'event_type' => 'workflow.notification.requested']);
    }

    public function test_discipline_engineer_cannot_create_a_transmittal_even_with_the_issue_permission(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000003')->update([
            'role_id' => 'consultant-discipline-engineer',
        ]);
        Passport::actingAs($this->documentController);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000007',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_transmittals', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_create_draft_rechecks_current_document_controller_authority_after_generic_guard_before_idempotency_or_writes(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000102',
            self::ACCOUNT_ID,
            self::CONSULTANT_COMPANY_ID,
            'consultant-discipline-engineer',
            ['design.transmittal.issue'],
        );
        Passport::actingAs($this->documentController);

        $validGrantId = '95000000-0000-0000-0000-000000000003';
        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use ($validGrantId, &$revokedBetweenChecks): void {
            if ($grant->id === $validGrantId && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000102',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The valid Document Controller grant must be revoked after the generic action guard reads it.');
        $this->assertDatabaseCount('design_transmittals', 0);
        $this->assertDatabaseCount('design_transmittal_commands', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_create_draft_database_conflict_recovery_rechecks_current_authority_before_command_receipt_lookup(): void
    {
        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000003');
        $grants = \Mockery::mock(ScopedAccessGrantRepository::class);
        $grants->shouldReceive('activeForCustomerAccountAt')->times(3)->andReturn(
            collect([$grant]),
            collect([$grant]),
            collect(),
        );
        $this->app->instance(ScopedAccessGrantRepository::class, $grants);

        $transmittals = \Mockery::mock(DesignTransmittalRepository::class);
        $transmittals->shouldReceive('findCommand')->once()->andReturn(null);
        $transmittals->shouldReceive('create')->once()->andThrow(new QueryException(
            'sqlite', 'insert into design_transmittals', [], new \PDOException('synthetic constraint race'),
        ));
        $this->app->instance(DesignTransmittalRepository::class, $transmittals);
        Passport::actingAs($this->documentController);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000103',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_transmittals', 0);
        $this->assertDatabaseCount('design_transmittal_commands', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_issue_database_conflict_recovery_rechecks_current_authority_before_command_receipt_lookup(): void
    {
        Passport::actingAs($this->documentController);
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000104',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $transmittal = DesignTransmittal::query()->findOrFail($transmittalId);

        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000003');
        $grants = \Mockery::mock(ScopedAccessGrantRepository::class);
        $grants->shouldReceive('activeForCustomerAccountAt')->times(5)->andReturn(
            collect([$grant]),
            collect([$grant]),
            collect([$grant]),
            collect([$grant]),
            collect(),
        );
        $this->app->instance(ScopedAccessGrantRepository::class, $grants);

        $transmittals = \Mockery::mock(DesignTransmittalRepository::class);
        $transmittals->shouldReceive('findForProject')->once()->andReturn($transmittal);
        $transmittals->shouldReceive('findCommand')->once()->andReturn(null);
        $transmittals->shouldReceive('findForProjectForUpdate')->once()->andReturn($transmittal);
        $transmittals->shouldReceive('allocateIssueNumber')->once()->andReturn('BA-TR-0001');
        $transmittals->shouldReceive('issue')->once()->andThrow(new QueryException(
            'sqlite', 'update design_transmittals', [], new \PDOException('synthetic constraint race'),
        ));
        $this->app->instance(DesignTransmittalRepository::class, $transmittals);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000105',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertNotFound()
            ->assertJsonPath('error.code', 'TRANSMITTAL_NOT_AVAILABLE');

        $this->assertDatabaseHas('design_transmittals', ['id' => $transmittalId, 'status' => 'draft']);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.transmittal.issue', 'record_id' => $transmittalId]);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_id' => $transmittalId, 'event_type' => 'workflow.notification.requested']);
    }

    public function test_receipt_database_conflict_recovery_rechecks_current_authority_before_command_receipt_lookup(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        $transmittal = DesignTransmittal::query()->findOrFail($transmittalId);

        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000020');
        $reviewerGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000021');
        $authorityState = new class
        {
            public bool $withdrawn = false;
        };
        $grants = \Mockery::mock(ScopedAccessGrantRepository::class);
        $grants->shouldReceive('activeForCustomerAccountAt')->andReturnUsing(
            static function (string $customerAccountId) use ($authorityState, $grant, $reviewerGrant) {
                if ($customerAccountId === self::OWNER_REVIEWER_ACCOUNT_ID) {
                    return collect([$reviewerGrant]);
                }

                return $authorityState->withdrawn ? collect() : collect([$grant]);
            },
        );
        $this->app->instance(ScopedAccessGrantRepository::class, $grants);

        $transmittals = \Mockery::mock(DesignTransmittalRepository::class);
        $transmittals->shouldReceive('findForProject')->once()->andReturn($transmittal);
        $transmittals->shouldReceive('findCommand')->once()->andReturn(null);
        $transmittals->shouldReceive('findForProjectForUpdate')->once()->andReturn($transmittal);
        $transmittals->shouldReceive('hasReceipt')->once()->andReturn(false);
        $transmittals->shouldReceive('lockProjectForUpdate')->once()->andReturn(true);
        $transmittals->shouldReceive('reviewSlaDurationSecondsForProjectForUpdate')->once()->andReturn(null);
        $transmittals->shouldReceive('createReceiptAndAssignments')->once()->andReturnUsing(
            static function () use ($authorityState): never {
                $authorityState->withdrawn = true;
                throw new QueryException(
                    'sqlite', 'insert into design_transmittal_receipts', [], new \PDOException('synthetic constraint race'),
                );
            },
        );
        $this->app->instance(DesignTransmittalRepository::class, $transmittals);
        Passport::actingAs($this->ownerDocumentController);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000106',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($authorityState->withdrawn, 'The Owner grant must be withdrawn by the simulated receipt conflict before recovery authorization.');
        $this->assertDatabaseCount('design_transmittal_receipts', 0);
        $this->assertDatabaseCount('design_transmittal_review_assignments', 0);
        $this->assertDatabaseMissing('design_audits', ['action' => 'design.transmittal.receive', 'record_id' => $transmittalId]);
    }

    public function test_mysql_comment_lifecycle_retains_multiple_dispute_response_resolution_cycles(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000030',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['project.read', 'design.workspace.read', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute'],
        );
        $engineerAccountId = '65000000-0000-0000-0000-000000000030';
        $engineer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $engineerAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Architectural Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $engineerAccountId,
            'user_id' => $engineer->id,
        ]);
        DesignAppointment::query()->create([
            'id' => '95000000-0000-0000-0000-000000000031',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design-engineer',
            'source_ref' => 'fixture:design-engineer-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000032',
            $engineerAccountId,
            self::CONSULTANT_COMPANY_ID,
            'consultant-discipline-engineer',
            ['project.read', 'design.comment.respond', 'design.comment.resolve'],
        );
        DB::table('design_discipline_assignments')->insert([
            'id' => '95000000-0000-0000-0000-000000000033',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => $engineerAccountId,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_project_disciplines')->insert([
            'id' => '95000000-0000-0000-0000-000000000034',
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'lead_customer_account_id' => $engineerAccountId,
            'state' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-000000000035',
            'command_fingerprint' => hash('sha256', 'test-design-lead'),
            'configured_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000030',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.can_raise_comment', true);
        $raised = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revisions/'.self::REVISION_ID.'/comments', [
            'commandId' => 'a5000000-0000-0000-0000-000000000031',
            'classification' => 'major',
            'text' => 'Confirm the north elevation opening dimension.',
        ])->assertCreated()
            ->assertJsonPath('data.comment.classification', 'major')
            ->assertJsonPath('data.comment.state', 'open')
            ->assertJsonPath('data.comment.revisionId', self::REVISION_ID)
            ->assertJsonPath('data.comment.assignedReviewerCustomerAccountId', self::OWNER_REVIEWER_ACCOUNT_ID)
            ->assertJsonPath('data.comment.assignedEngineerCustomerAccountId', $engineerAccountId)
            ->assertJsonPath('data.comment.history.0.transition', 'raised')
            ->assertJsonMissingPath('data.comment.storageKey')
            ->assertJsonMissingPath('data.comment.url');
        $commentId = $raised->json('data.comment.id');
        self::assertSame(1, DB::table('project_notifications')->where('source_type', 'design.comment.assignment')->count());
        Passport::actingAs($engineer);
        $assignmentNotice = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonPath('data.items.0.code', 'design-comment-assigned')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId);
        $assignmentNoticeId = $assignmentNotice->json('data.items.0.id');
        $raiseEvent = DB::table('outbox_messages')
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'design.comment')
            ->where('aggregate_id', $commentId)
            ->get()
            ->first(static fn (object $row): bool => (json_decode((string) $row->payload, true)['payload']['transition'] ?? null) === 'design.comment.raise');
        self::assertNotNull($raiseEvent);
        $this->assertDatabaseHas('project_notifications', [
            'id' => $assignmentNoticeId,
            'recipient_customer_account_id' => $engineerAccountId,
            'source_type' => 'design.comment.assignment',
            'source_record_id' => $commentId,
            'source_business_version' => 1,
            'source_event_id' => $raiseEvent->event_id,
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$assignmentNoticeId)->assertOk()
            ->assertJsonPath('data.item.code', 'design-comment-assigned');
        $correctingRevisionId = '85000000-0000-0000-0000-000000000003';
        $correctingFileVersionId = '95000000-0000-0000-0000-000000000050';
        DB::table('design_drawing_revisions')->insert([
            'id' => $correctingRevisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'architectural',
            'revision_code' => 'B',
            'revision_code_normalized' => 'B',
            'file_version_id' => $correctingFileVersionId,
            'evidence_ref' => json_encode(['fileVersionId' => $correctingFileVersionId], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $engineerAccountId,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => $engineerAccountId,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-000000000051',
            'command_fingerprint' => hash('sha256', 'correction-revision'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$correctingFileVersionId,
            'file_version_id' => $correctingFileVersionId,
            'file_id' => '96000000-0000-0000-0000-000000000050',
            'filename' => 'ARC-101-B.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => $engineerAccountId,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'object-arc-101-b',
            'checksum_sha256' => str_repeat('c', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $correctingRevisionId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        $otherDrawingId = '85000000-0000-0000-0000-000000000004';
        $otherDrawingRevisionId = '85000000-0000-0000-0000-000000000005';
        $otherDrawingFileVersionId = '95000000-0000-0000-0000-000000000052';
        DB::table('design_drawings')->insert([
            'id' => $otherDrawingId,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-102',
            'drawing_number_normalized' => 'ARC-102',
            'title' => 'East Elevation',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => '95000000-0000-0000-0000-000000000053',
            'command_fingerprint' => hash('sha256', 'other-comment-drawing'),
            'registered_by_customer_account_id' => self::ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => $otherDrawingRevisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => $otherDrawingId,
            'discipline' => 'architectural',
            'revision_code' => 'B',
            'revision_code_normalized' => 'B',
            'file_version_id' => $otherDrawingFileVersionId,
            'evidence_ref' => json_encode(['fileVersionId' => $otherDrawingFileVersionId], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $engineerAccountId,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => $engineerAccountId,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-000000000054',
            'command_fingerprint' => hash('sha256', 'other-drawing-revision'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$otherDrawingFileVersionId,
            'file_version_id' => $otherDrawingFileVersionId,
            'file_id' => '96000000-0000-0000-0000-000000000052',
            'filename' => 'ARC-102-B.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => $engineerAccountId,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'object-arc-102-b',
            'checksum_sha256' => str_repeat('d', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $otherDrawingRevisionId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        $commentId = $raised->json('data.comment.id');
        $commentOutboxCount = DB::table('outbox_messages')
            ->where('aggregate_type', 'design.comment')->where('aggregate_id', $commentId)->count();
        Passport::actingAs($engineer);
        $missingCorrection = [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'A response without a correction link must not be recorded.',
        ];
        $auditCountBeforeMissingCorrection = DB::table('design_audits')->count();
        $outboxCountBeforeMissingCorrection = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', $missingCorrection)
            ->assertUnprocessable();
        self::assertSame(0, DB::table('design_comment_responses')->where('comment_id', $commentId)->count());
        $this->assertDatabaseHas('design_comments', ['id' => $commentId, 'state' => 'open', 'record_version' => 1]);
        self::assertSame($auditCountBeforeMissingCorrection, DB::table('design_audits')->count());
        self::assertSame($outboxCountBeforeMissingCorrection, DB::table('outbox_messages')->count());

        $nullCorrection = $missingCorrection;
        $nullCorrection['commandId'] = 'a5000000-0000-0000-0000-000000000068';
        $nullCorrection['correctingRevisionId'] = null;
        $auditCountBeforeNullCorrection = DB::table('design_audits')->count();
        $outboxCountBeforeNullCorrection = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', $nullCorrection)
            ->assertUnprocessable();
        self::assertSame(0, DB::table('design_comment_responses')->where('comment_id', $commentId)->count());
        $this->assertDatabaseHas('design_comments', ['id' => $commentId, 'state' => 'open', 'record_version' => 1]);
        self::assertSame($auditCountBeforeNullCorrection, DB::table('design_audits')->count());
        self::assertSame($outboxCountBeforeNullCorrection, DB::table('outbox_messages')->count());
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000066',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'A different drawing revision must not correct this comment.',
            'correctingRevisionId' => $otherDrawingRevisionId,
        ])->assertUnprocessable()->assertJsonPath('error.code', 'CORRECTION_REVISION_NOT_AVAILABLE');
        $this->assertDatabaseCount('design_comment_responses', 0);
        $this->assertDatabaseHas('design_comments', ['id' => $commentId, 'state' => 'open', 'record_version' => 1]);
        self::assertSame($commentOutboxCount, DB::table('outbox_messages')
            ->where('aggregate_type', 'design.comment')->where('aggregate_id', $commentId)->count());
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revisions/'.self::REVISION_ID.'/comments', [
            'commandId' => 'a5000000-0000-0000-0000-000000000031',
            'classification' => 'major',
            'text' => 'Confirm the north elevation opening dimension.',
        ])->assertNotFound();

        $this->assertDatabaseHas('design_comments', [
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'revision_id' => self::REVISION_ID,
            'classification' => 'major',
            'state' => 'open',
            'assigned_reviewer_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'assigned_engineer_customer_account_id' => $engineerAccountId,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.notification.requested',
            'aggregate_type' => 'design.comment',
        ]);
        $this->assertDatabaseCount('design_comments', 1);

        Passport::actingAs($engineer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$raised->json('data.comment.id').'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000064',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'The original revision cannot be used as a correcting revision.',
            'correctingRevisionId' => self::REVISION_ID,
        ])->assertUnprocessable()->assertJsonPath('error.code', 'CORRECTION_REVISION_NOT_AVAILABLE');
        $recordedResponse = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$raised->json('data.comment.id').'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000052',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'The opening dimension was corrected in revision B.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'in-progress')
            ->assertJsonPath('data.comment.responses.0.authorCustomerAccountId', $engineerAccountId)
            ->assertJsonPath('data.comment.responses.0.cycleNumber', 1)
            ->assertJsonPath('data.comment.responses.0.correctingRevisionId', $correctingRevisionId);
        self::assertNotEmpty($recordedResponse->json('data.comment.responses.0.recordedAt'));
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000052',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'The opening dimension was corrected in revision B.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertOk()
            ->assertJsonPath('data.comment.responses.0.cycleNumber', 1);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000052',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'Changed response content cannot reuse the committed command.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->assertDatabaseCount('design_comment_responses', 1);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')
            ->assertOk()
            ->assertJsonPath('data.comments.0.id', $commentId)
            ->assertJsonPath('data.comments.0.drawingNumber', 'ARC-101')
            ->assertJsonPath('data.comments.0.revisionId', self::REVISION_ID)
            ->assertJsonPath('data.comments.0.latestCorrectingRevisionId', $correctingRevisionId)
            ->assertJsonPath('data.comments.0.viewerActions.0', 'design.comment.respond');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments?page_size=0')->assertBadRequest();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments?cursor=forged')->assertBadRequest();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)
            ->assertOk()
            ->assertJsonPath('data.comment.viewerActions.0', 'design.comment.respond')
            ->assertJsonPath('data.comment.latestCorrectingFileVersionId', $correctingFileVersionId)
            ->assertJsonPath('data.comment.eligibleCorrectionRevisions.0.revisionId', $correctingRevisionId)
            ->assertJsonPath('data.comment.eligibleCorrectionRevisions.0.revisionCode', 'B')
            ->assertJsonMissingPath('data.comment.eligibleCorrectionRevisions.0.storageKey');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000054',
            'commandType' => 'design.comment.resolve',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => ['95000000-0000-0000-0000-000000000099'],
        ])->assertUnprocessable()->assertJsonPath('error.code', 'CORRECTION_REVISION_NOT_AVAILABLE');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$raised->json('data.comment.id').'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000053',
            'commandType' => 'design.comment.resolve',
            'target' => [
                'recordType' => 'design.comment',
                'recordId' => $raised->json('data.comment.id'),
                'businessVersion' => 2,
            ],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [$correctingFileVersionId],
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'resolved')
            ->assertJsonPath('data.comment.recordVersion', 3);
        Passport::actingAs($this->ownerReviewer);
        $firstReadyNotice = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonFragment(['code' => 'design-comment-ready-for-review']);
        $firstReadyNoticeId = $firstReadyNotice->json('data.items.0.id');
        self::assertIsString($firstReadyNoticeId);
        Passport::actingAs($engineer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/close', [
            'commandId' => 'a5000000-0000-0000-0000-000000000055',
            'commandType' => 'design.comment.close',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 3],
            'expectedConcurrencyVersion' => 3,
        ])->assertForbidden()->assertJsonPath('error.code', 'COMMENT_ACTION_NOT_ALLOWED');
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000062',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'explanation' => 'Stale version must not change the comment.',
        ])->assertConflict()->assertJsonPath('error.code', 'COMMENT_VERSION_STALE');
        $this->assertDatabaseHas('design_comments', ['id' => $commentId, 'state' => 'resolved', 'record_version' => 3]);
        $unassignedReviewerAccountId = '65000000-0000-0000-0000-000000000031';
        $unassignedReviewer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $unassignedReviewerAccountId,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Unassigned Owner Reviewer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $unassignedReviewerAccountId,
            'user_id' => $unassignedReviewer->id,
        ]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000060',
            $unassignedReviewerAccountId,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.comment.close', 'design.comment.dispute'],
        );
        Passport::actingAs($unassignedReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000061',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 3],
            'expectedConcurrencyVersion' => 3,
            'explanation' => 'Unassigned reviewer must not decide this comment.',
        ])->assertForbidden()->assertJsonPath('error.code', 'COMMENT_ACTION_NOT_ALLOWED');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')
            ->assertOk()->assertJsonCount(0, 'data.comments');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)
            ->assertNotFound()->assertJsonPath('error.code', 'COMMENT_NOT_AVAILABLE');
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000063',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 3],
            'expectedConcurrencyVersion' => 3,
            'explanation' => '    ',
        ])->assertUnprocessable();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000056',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 3],
            'expectedConcurrencyVersion' => 3,
            'explanation' => 'The revised sheet still conflicts with the approved grid dimensions.',
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'disputed')
            ->assertJsonPath('data.comment.recordVersion', 4);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000056',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 3],
            'expectedConcurrencyVersion' => 3,
            'explanation' => 'The revised sheet still conflicts with the approved grid dimensions.',
        ])->assertOk()->assertJsonPath('data.comment.state', 'disputed');
        $disputeNotice = DB::table('outbox_messages')
            ->where('aggregate_type', 'design.comment')
            ->where('aggregate_id', $commentId)
            ->where('event_type', 'workflow.notification.requested')
            ->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['requiredAction'] ?? null) === 'design.respond-comment'
                && ($event['payload']['recipientAccountId'] ?? null) === $engineerAccountId);
        self::assertNotNull($disputeNotice);
        Passport::actingAs($engineer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonFragment(['code' => 'design-comment-returned']);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000057',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 4,
            'text' => 'The grid dimensions were corrected in the same exact revision.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertCreated()
            ->assertJsonPath('data.comment.recordVersion', 5)
            ->assertJsonPath('data.comment.responses.1.cycleNumber', 2);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000058',
            'commandType' => 'design.comment.resolve',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 5],
            'expectedConcurrencyVersion' => 5,
            'fileVersionIds' => [$correctingFileVersionId],
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'resolved')
            ->assertJsonPath('data.comment.recordVersion', 6);
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000065',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 6],
            'expectedConcurrencyVersion' => 6,
            'explanation' => 'The second correction still omits the verified north elevation note.',
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'disputed')
            ->assertJsonPath('data.comment.recordVersion', 7);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/dispute', [
            'commandId' => 'a5000000-0000-0000-0000-000000000065',
            'commandType' => 'design.comment.dispute',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 6],
            'expectedConcurrencyVersion' => 6,
            'explanation' => 'The second correction still omits the verified north elevation note.',
        ])->assertOk()
            ->assertJsonPath('data.comment.state', 'disputed')
            ->assertJsonPath('data.comment.recordVersion', 7);
        Passport::actingAs($engineer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000066',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 7,
            'text' => 'The north elevation note is now corrected in revision B.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'in-progress')
            ->assertJsonPath('data.comment.recordVersion', 8)
            ->assertJsonPath('data.comment.responses.2.cycleNumber', 3)
            ->assertJsonPath('data.comment.responses.2.correctingRevisionId', $correctingRevisionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'commandType' => 'design.comment.resolve',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 8],
            'expectedConcurrencyVersion' => 8,
            'fileVersionIds' => [$correctingFileVersionId],
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'resolved')
            ->assertJsonPath('data.comment.recordVersion', 9);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'commandType' => 'design.comment.resolve',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 8],
            'expectedConcurrencyVersion' => 8,
            'fileVersionIds' => [$correctingFileVersionId],
        ])->assertOk()
            ->assertJsonPath('data.comment.state', 'resolved')
            ->assertJsonPath('data.comment.recordVersion', 9);
        Passport::actingAs($this->ownerReviewer);
        // Simulate a repeated source version so this regression specifically exercises the event identity.
        DB::table('project_notifications')->where('id', $firstReadyNoticeId)->update(['source_business_version' => 9]);
        $latestReadyNotices = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk();
        $commentReviewNotices = collect($latestReadyNotices->json('data.items'))
            ->where('code', 'design-comment-ready-for-review')->values();
        self::assertCount(1, $commentReviewNotices);
        $latestReadyNoticeId = $commentReviewNotices->first()['id'];
        self::assertIsString($latestReadyNoticeId);
        self::assertNotSame($firstReadyNoticeId, $latestReadyNoticeId);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$firstReadyNoticeId)->assertNotFound();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$latestReadyNoticeId)->assertOk()
            ->assertJsonPath('data.item.code', 'design-comment-ready-for-review');
        $latestReadyNoticeRow = DB::table('project_notifications')->where('id', $latestReadyNoticeId)->first();
        self::assertNotNull($latestReadyNoticeRow);
        $latestTransitionEvent = DB::table('outbox_messages')
            ->where('scope_project_id', self::PROJECT_ID)
            ->where('aggregate_type', 'design.comment')
            ->where('aggregate_id', $commentId)
            ->where('event_type', 'workflow.transition.committed')
            ->get()
            ->map(static fn (object $row): array => [
                'event_id' => $row->event_id,
                'event' => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR),
            ])
            ->first(static fn (array $row): bool => ($row['event']['source']['businessVersion'] ?? null) === 9);
        self::assertNotNull($latestTransitionEvent);
        self::assertSame($latestTransitionEvent['event_id'], $latestReadyNoticeRow->source_event_id);
        self::assertSame(
            [1, 2, 3],
            DB::table('design_comment_responses')->where('comment_id', $commentId)->orderBy('cycle_number')->pluck('cycle_number')->map(static fn (mixed $cycle): int => (int) $cycle)->all(),
        );
        self::assertSame([
            ['transition' => 'raised', 'from_state' => null, 'to_state' => 'open', 'actor_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID, 'explanation' => null],
            ['transition' => 'responded', 'from_state' => 'open', 'to_state' => 'in-progress', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
            ['transition' => 'resolved', 'from_state' => 'in-progress', 'to_state' => 'resolved', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
            ['transition' => 'disputed', 'from_state' => 'resolved', 'to_state' => 'disputed', 'actor_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID, 'explanation' => 'The revised sheet still conflicts with the approved grid dimensions.'],
            ['transition' => 'responded', 'from_state' => 'disputed', 'to_state' => 'in-progress', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
            ['transition' => 'resolved', 'from_state' => 'in-progress', 'to_state' => 'resolved', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
            ['transition' => 'disputed', 'from_state' => 'resolved', 'to_state' => 'disputed', 'actor_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID, 'explanation' => 'The second correction still omits the verified north elevation note.'],
            ['transition' => 'responded', 'from_state' => 'disputed', 'to_state' => 'in-progress', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
            ['transition' => 'resolved', 'from_state' => 'in-progress', 'to_state' => 'resolved', 'actor_customer_account_id' => $engineerAccountId, 'explanation' => null],
        ], DB::table('design_comment_history')->where('comment_id', $commentId)->orderBy('sequence')->get([
            'transition', 'from_state', 'to_state', 'actor_customer_account_id', 'explanation',
        ])->map(static fn (object $history): array => (array) $history)->all());
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/close', [
            'commandId' => 'a5000000-0000-0000-0000-000000000059',
            'commandType' => 'design.comment.close',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 9],
            'expectedConcurrencyVersion' => 9,
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'closed')
            ->assertJsonPath('data.comment.recordVersion', 10)
            ->assertJsonPath('data.comment.responses.2.cycleNumber', 3)
            ->assertJsonPath('data.comment.history.3.transition', 'disputed')
            ->assertJsonPath('data.comment.history.6.transition', 'disputed')
            ->assertJsonPath('data.comment.history.9.transition', 'closed');
        Passport::actingAs($engineer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')
            ->assertOk()->assertJsonPath('data.comments.0.state', 'closed')->assertJsonCount(0, 'data.comments.0.viewerActions');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)
            ->assertOk()->assertJsonPath('data.comment.state', 'closed')->assertJsonPath('data.comment.history.9.transition', 'closed');
        DB::table('design_appointments')->where('project_id', self::PROJECT_ID)->where('consultant_company_id', self::CONSULTANT_COMPANY_ID)->update(['status' => 'revoked']);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)
            ->assertNotFound()->assertJsonPath('error.code', 'COMMENT_NOT_AVAILABLE');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')->assertNotFound();
        $resolveNotice = DB::table('outbox_messages')
            ->where('aggregate_type', 'design.comment')
            ->where('aggregate_id', $commentId)
            ->where('event_type', 'workflow.notification.requested')
            ->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['requiredAction'] ?? null) === 'design.verify-comment');
        self::assertNotNull($resolveNotice);
        self::assertSame(self::OWNER_REVIEWER_ACCOUNT_ID, $resolveNotice['payload']['recipientAccountId']);
        $notification = DB::table('outbox_messages')
            ->where('event_type', 'workflow.notification.requested')
            ->where('aggregate_type', 'design.comment')
            ->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['requiredAction'] ?? null) === 'design.respond-comment');
        self::assertNotNull($notification);
        $notificationPayload = $notification;
        self::assertSame('workflow-notification', $notificationPayload['payload']['kind']);
        self::assertSame('design.respond-comment', $notificationPayload['payload']['requiredAction']);
        self::assertSame($engineerAccountId, $notificationPayload['payload']['recipientAccountId']);
        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$raised->json('data.comment.id'))
            ->assertOk()
            ->assertJsonPath('data.comment.history.0.transition', 'raised')
            ->assertJsonPath('data.comment.history.1.transition', 'responded')
            ->assertJsonPath('data.comment.responses.0.correctingRevisionId', $correctingRevisionId);
        $this->getJson('/api/v1/projects/75000000-0000-0000-0000-000000000099/design/comments/'.$raised->json('data.comment.id'))
            ->assertNotFound()->assertJsonPath('error.code', 'COMMENT_NOT_AVAILABLE');

        Passport::actingAs($this->ownerReviewer);
        $realComments = app(DesignCommentRepository::class);
        $revokedBeforeReceiptLookup = false;
        $comments = \Mockery::mock(DesignCommentRepository::class);
        $comments->shouldReceive('findCommentForProject')->zeroOrMoreTimes()->andReturnUsing(
            static fn (string $scopedProjectId, string $scopedCommentId): ?array => $realComments->findCommentForProject($scopedProjectId, $scopedCommentId),
        );
        $comments->shouldReceive('isLatestTransitionEvent')->zeroOrMoreTimes()->andReturnUsing(
            static fn (string $scopedProjectId, string $scopedCommentId, string $eventId): bool => $realComments->isLatestTransitionEvent($scopedProjectId, $scopedCommentId, $eventId),
        );
        $comments->shouldReceive('findCommentForUpdate')->zeroOrMoreTimes()->andReturnUsing(
            function (string $scopedProjectId, string $scopedCommentId) use ($realComments, &$revokedBeforeReceiptLookup): ?array {
                DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000030')->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
                $revokedBeforeReceiptLookup = true;

                return $realComments->findCommentForUpdate($scopedProjectId, $scopedCommentId);
            },
        );
        $comments->shouldNotReceive('command');
        $this->app->instance(DesignCommentRepository::class, $comments);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/close', [
            'commandId' => 'a5000000-0000-0000-0000-000000000059',
            'commandType' => 'design.comment.close',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 9],
            'expectedConcurrencyVersion' => 9,
        ])->assertForbidden()->assertJsonPath('error.code', 'COMMENT_ACTION_NOT_ALLOWED');

        self::assertTrue($revokedBeforeReceiptLookup, 'The reviewer grant must be revoked after the locked comment read begins.');
        $this->assertDatabaseHas('design_comments', ['id' => $commentId, 'state' => 'closed', 'record_version' => 10]);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000030')->update([
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($engineer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()->assertJsonCount(0, 'data.items');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$assignmentNoticeId)->assertNotFound();
    }

    public function test_reviewer_can_pin_a_comment_to_a_spot_on_the_drawing(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000930',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['project.read', 'design.workspace.read', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute'],
        );
        $engineerAccountId = '65000000-0000-0000-0000-000000000930';
        $engineer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $engineerAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Architectural Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $engineerAccountId,
            'user_id' => $engineer->id,
        ]);
        DesignAppointment::query()->create([
            'id' => '95000000-0000-0000-0000-000000000931',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design-engineer',
            'source_ref' => 'fixture:design-engineer-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000932',
            $engineerAccountId,
            self::CONSULTANT_COMPANY_ID,
            'consultant-discipline-engineer',
            ['project.read', 'design.comment.respond', 'design.comment.resolve'],
        );
        DB::table('design_discipline_assignments')->insert([
            'id' => '95000000-0000-0000-0000-000000000933',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => $engineerAccountId,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_project_disciplines')->insert([
            'id' => '95000000-0000-0000-0000-000000000934',
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'lead_customer_account_id' => $engineerAccountId,
            'state' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-000000000935',
            'command_fingerprint' => hash('sha256', 'test-design-lead'),
            'configured_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000930',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        Passport::actingAs($this->ownerReviewer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.can_raise_comment', true);

        // Owner, 10 Dec 2026: pins are reviewers' comments placed on the drawing (the drawing viewer's own point).
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/revisions/'.self::REVISION_ID.'/comments';
        $pinned = [
            'commandId' => 'a5000000-0000-0000-0000-000000000931',
            'classification' => 'minor',
            'text' => 'Check the slab edge detail here.',
            'anchor' => ['x' => 12.5, 'y' => -3.25, 'z' => 0],
        ];
        $raised = $this->postJson($url, $pinned)->assertCreated()
            ->assertJsonPath('data.comment.anchor.x', 12.5)
            ->assertJsonPath('data.comment.anchor.y', -3.25)
            ->assertJsonPath('data.comment.anchor.z', 0);
        $commentId = $raised->json('data.comment.id');
        $this->postJson($url, $pinned)->assertOk()->assertJsonPath('data.comment.id', $commentId);
        $moved = $pinned;
        $moved['anchor'] = ['x' => 99, 'y' => -3.25, 'z' => 0];
        $this->postJson($url, $moved)->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->postJson($url, [
            'commandId' => 'a5000000-0000-0000-0000-000000000932',
            'classification' => 'major',
            'text' => 'A comment without a spot still works.',
        ])->assertCreated()->assertJsonPath('data.comment.anchor', null);
        foreach ([['x' => 1, 'y' => 2], ['x' => 'left', 'y' => 2, 'z' => 0], ['x' => 1, 'y' => 2, 'z' => 0, 'w' => 4]] as $index => $bad) {
            $this->postJson($url, [
                'commandId' => 'a5000000-0000-0000-0000-00000000094'.$index,
                'classification' => 'minor',
                'text' => 'Bad spot.',
                'anchor' => $bad,
            ])->assertUnprocessable();
        }
        self::assertSame(2, DB::table('design_comments')->count());

        $list = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')->assertOk();
        $byId = collect($list->json('data.comments'))->keyBy('id');
        self::assertSame(['x' => 12.5, 'y' => -3.25, 'z' => 0], $byId[$commentId]['anchor']);
        self::assertCount(1, $byId->filter(static fn (array $comment): bool => $comment['anchor'] === null));
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)->assertOk()
            ->assertJsonPath('data.comment.anchor.x', 12.5);
    }

    public function test_owner_reviewer_without_receipt_assignment_cannot_raise_comment(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000040',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.comment.raise'],
        );
        Passport::actingAs($this->documentController);
        $this->createIssuedTransmittal();

        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revisions/'.self::REVISION_ID.'/comments', [
            'commandId' => 'a5000000-0000-0000-0000-000000000041',
            'classification' => 'minor',
            'text' => 'Check the sheet note alignment.',
        ])->assertForbidden()->assertJsonPath('error.code', 'COMMENT_ACTION_NOT_ALLOWED');

        $this->assertDatabaseCount('design_comments', 0);
        $this->assertDatabaseCount('design_comment_history', 0);
    }

    public function test_transmittal_register_shows_drafts_only_to_the_consultant_company(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createDraft()->json('data.id');
        $register = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals';

        $this->getJson($register)
            ->assertOk()
            ->assertJsonPath('data.viewerSide', 'consultant')
            ->assertJsonPath('data.items.0.transmittalId', $transmittalId)
            ->assertJsonPath('data.items.0.stage', 'draft')
            ->assertJsonPath('data.items.0.issueNumber', null)
            ->assertJsonPath('data.items.0.drawingCount', 1)
            ->assertJsonPath('data.items.0.disciplines', ['architectural'])
            ->assertJsonPath('data.items.0.consultantLabel', 'Synthetic Design Consultant')
            ->assertJsonPath('data.truncated', false);

        Passport::actingAs($this->ownerDocumentController);
        $this->getJson($register)->assertOk()->assertJsonPath('data.viewerSide', 'owner')->assertJsonCount(0, 'data.items');
        $this->getJson($register.'/'.$transmittalId)->assertNotFound();
    }

    public function test_transmittal_register_and_record_follow_receipt_and_hide_owner_reviewers_from_the_consultant(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        $register = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals';

        Passport::actingAs($this->ownerDocumentController);
        $this->getJson($register)
            ->assertOk()
            ->assertJsonPath('data.items.0.transmittalId', $transmittalId)
            ->assertJsonPath('data.items.0.issueNumber', 'BA-TR-0001')
            ->assertJsonPath('data.items.0.stage', 'awaiting-receipt')
            ->assertJsonPath('data.items.0.receivedAt', null);
        $this->postJson($register.'/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000170',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();

        $owner = $this->getJson($register.'/'.strtoupper($transmittalId))
            ->assertOk()
            ->assertJsonPath('data.transmittal.stage', 'under-review')
            ->assertJsonPath('data.transmittal.recipientLabel', 'Synthetic Owner Company')
            ->assertJsonPath('data.transmittal.createdByLabel', 'Synthetic Consultant Document Controller')
            ->assertJsonPath('data.transmittal.issuedByLabel', 'Synthetic Consultant Document Controller')
            ->assertJsonPath('data.transmittal.receivedByLabel', 'Synthetic Owner Document Controller')
            ->assertJsonPath('data.transmittal.hasCoverLetter', true)
            ->assertJsonPath('data.transmittal.documents.0.drawingNumber', 'ARC-101')
            ->assertJsonPath('data.transmittal.documents.0.title', 'North Elevation')
            ->assertJsonPath('data.transmittal.documents.0.revisionCode', 'A')
            ->assertJsonPath('data.transmittal.reviewers.0.label', 'Synthetic Owner Technical Reviewer')
            ->assertJsonMissingPath('data.transmittal.documents.0.fileVersionId')
            ->assertJsonMissingPath('data.transmittal.coverLetterFileVersionId');
        self::assertNotNull($owner->json('data.transmittal.receivedAt'));

        Passport::actingAs($this->ownerReviewer);
        $this->getJson($register)->assertOk()->assertJsonCount(1, 'data.items');

        Passport::actingAs($this->documentController);
        $this->getJson($register.'/'.$transmittalId)
            ->assertOk()
            ->assertJsonPath('data.viewerSide', 'consultant')
            ->assertJsonPath('data.transmittal.stage', 'under-review')
            ->assertJsonPath('data.transmittal.reviewers', []);
    }

    public function test_transmittal_register_hides_packages_outside_the_viewers_disciplines_and_from_outsiders(): void
    {
        Passport::actingAs($this->documentController);
        $transmittalId = $this->createIssuedTransmittal();
        $register = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals';

        $structuralId = '65000000-0000-0000-0000-000000000170';
        $structural = $this->createMappedAccount($structuralId, self::OWNER_COMPANY_ID, 'Structural Reviewer');
        $this->createProjectGrant('95000000-0000-0000-0000-000000000170', $structuralId, self::OWNER_COMPANY_ID, 'owner-technical-reviewer', ['design.workspace.read']);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000170')->update([
            'context' => ['phase' => 'Design', 'designDisciplines' => ['structural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
        ]);
        Passport::actingAs($structural);
        $this->getJson($register)->assertOk()->assertJsonCount(0, 'data.items');
        $this->getJson($register.'/'.$transmittalId)->assertNotFound();

        $outsider = $this->createMappedAccount('65000000-0000-0000-0000-000000000171', self::CONSULTANT_COMPANY_ID, 'No Grant');
        Passport::actingAs($outsider);
        $this->getJson($register)->assertNotFound();
        $this->getJson($register.'/'.$transmittalId)->assertNotFound();
    }

    private function changeActorCompanyWhenRevisionIsLocked(string $accountId, string $grantId, bool &$changed): void
    {
        $repository = app(DesignDecisionRepository::class);
        $revision = $repository->revisionForProject(self::PROJECT_ID, self::DRAWING_ID, self::REVISION_ID);
        $signoff = $repository->signoffForRevision(self::REVISION_ID);
        $mock = \Mockery::mock(DesignDecisionRepository::class);
        $mock->shouldReceive('revisionForProject')->zeroOrMoreTimes()->andReturnUsing(
            function (string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false) use (
                $revision,
                $accountId,
                $grantId,
                &$changed,
            ): ?array {
                if ($forUpdate && ! $changed) {
                    DB::table('customer_accounts')->where('id', $accountId)->update([
                        'company_id' => self::CONSULTANT_COMPANY_ID,
                    ]);
                    DB::table('scoped_access_grants')->where('id', $grantId)->update([
                        'company_id' => self::CONSULTANT_COMPANY_ID,
                    ]);
                    $changed = true;
                }

                return $revision;
            },
        );
        $mock->shouldReceive('hasOpenMajorComments')->zeroOrMoreTimes()->andReturn(false);
        $mock->shouldReceive('signoffForRevision')->zeroOrMoreTimes()->andReturn($signoff);
        $this->app->instance(DesignDecisionRepository::class, $mock);
    }

    private function prepareAssignedDesignEngineer(): User
    {
        $accountId = '65000000-0000-0000-0000-000000000040';
        $engineer = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Assigned Design Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $engineer->id]);
        DesignAppointment::query()->where('project_id', self::PROJECT_ID)->update([
            'authorised_role_ids' => ['consultant-document-controller', 'consultant-discipline-engineer'],
        ]);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000040',
            $accountId,
            self::CONSULTANT_COMPANY_ID,
            'consultant-discipline-engineer',
            ['project.read', 'design.drawing.submit', 'design.workspace.read'],
        );
        DB::table('design_discipline_assignments')->insert([
            'id' => '95000000-0000-0000-0000-000000000041',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => $accountId,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $engineer;
    }

    private function submitRevisionAsAssignedEngineer(string $commandId): User
    {
        $engineer = $this->prepareAssignedDesignEngineer();
        Passport::actingAs($engineer);
        $payload = [
            'commandId' => $commandId,
            'commandType' => 'design.drawing.submit',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ];
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/submit';
        $this->postJson($url, $payload)->assertCreated()->assertJsonPath('data.outcome', 'committed');
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $changedRetry = $payload;
        $changedRetry['expectedConcurrencyVersion'] = 2;
        $this->postJson($url, $changedRetry)->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $stale = $payload;
        $stale['commandId'] = 'a5000000-0000-0000-0000-000000000167';
        $stale['expectedConcurrencyVersion'] = 2;
        $this->postJson($url, $stale)->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertDatabaseCount('design_drawing_submissions', 1);
        $history = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.can_submit', true)
            ->assertJsonPath('data.revisions.0.can_raise_comment', false)
            ->assertJsonPath('data.revisions.0.status', 'submitted');
        self::assertSame(self::REVISION_ID, $history->json('data.revisions.0.revision_id'));
        self::assertNotNull($history->json('data.revisions.0.submission_id'));
        self::assertNotNull($history->json('data.revisions.0.submitted_at'));

        return $engineer;
    }

    /** @return array{submission_id:string,decision_id:string,file_version_id:string} */
    private function recordApprovedConceptForDrawingSubmission(int $sequence = 1): array
    {
        $conceptId = sprintf('a6000000-0000-0000-0000-%012d', ($sequence * 10) + 1);
        $fileVersionId = sprintf('a6000000-0000-0000-0000-%012d', ($sequence * 10) + 2);
        $decisionId = sprintf('a6000000-0000-0000-0000-%012d', ($sequence * 10) + 3);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileVersionId,
            'filename' => "approved-drawing-concept-{$sequence}.pdf",
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => "approved-drawing-concept-object-{$sequence}",
            'checksum_sha256' => hash('sha256', "synthetic approved drawing concept {$sequence}"),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design.concept',
            'owning_record_id' => $conceptId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        DB::table('design_concept_submissions')->insert([
            'id' => $conceptId,
            'project_id' => self::PROJECT_ID,
            'sequence' => $sequence,
            'file_version_id' => $fileVersionId,
            'business_version' => 1,
            'filename' => "approved-drawing-concept-{$sequence}.pdf",
            'media_type' => 'application/pdf',
            'submitted_by_customer_account_id' => self::ACCOUNT_ID,
            'submitted_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'submitted_at' => now()->subMinute(),
            'command_id' => sprintf('a6000000-0000-0000-0000-%012d', ($sequence * 10) + 4),
            'command_fingerprint' => hash('sha256', "synthetic-drawing-concept-submit-{$sequence}"),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_concept_decisions')->insert([
            'id' => $decisionId,
            'project_id' => self::PROJECT_ID,
            'submission_id' => $conceptId,
            'file_version_id' => $fileVersionId,
            'business_version' => 1,
            'decision' => 'approved',
            'decided_by_customer_account_id' => self::ACCOUNT_ID,
            'decided_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'role_reference' => 'consultant-project-director',
            'decided_at' => now(),
            'command_id' => sprintf('a6000000-0000-0000-0000-%012d', ($sequence * 10) + 5),
            'command_fingerprint' => hash('sha256', "synthetic-drawing-concept-approve-{$sequence}"),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return ['submission_id' => $conceptId, 'decision_id' => $decisionId, 'file_version_id' => $fileVersionId];
    }

    /** @param array{submission_id:string,decision_id:string,file_version_id:string} $concept
     * @return array{submission_ids:list<string>}
     */
    private function seedConceptLinkedDrawingSubmissions(array $concept, int $count, int $group): array
    {
        $drawings = [];
        $revisions = [];
        $submissions = [];
        $links = [];
        $submissionIds = [];
        for ($index = 1; $index <= $count; $index++) {
            $identity = ($group * 1000) + $index;
            $drawingId = sprintf('8c000000-0000-0000-0000-%012d', $identity);
            $revisionId = sprintf('8d000000-0000-0000-0000-%012d', $identity);
            $fileVersionId = sprintf('9c000000-0000-0000-0000-%012d', $identity);
            $submissionId = sprintf('8e000000-0000-0000-0000-%012d', $identity);
            $submissionIds[] = $submissionId;
            $submittedAt = $index <= 2 ? now()->addMinute() : now()->subMinutes($index);
            $drawings[] = [
                'id' => $drawingId,
                'project_id' => self::PROJECT_ID,
                'discipline' => 'architectural',
                'drawing_number' => "ARC-HISTORY-{$identity}",
                'drawing_number_normalized' => "ARC-HISTORY-{$identity}",
                'title' => "Synthetic history drawing {$identity}",
                'drawing_type' => 'elevation',
                'scale' => '1:100',
                'status' => 'draft',
                'command_id' => sprintf('8f000000-0000-0000-0000-%012d', $identity),
                'command_fingerprint' => hash('sha256', "history-drawing-{$identity}"),
                'registered_by_customer_account_id' => self::ACCOUNT_ID,
                'record_version' => 1,
                'business_revision' => 1,
                'registered_at' => $submittedAt,
                'created_at' => $submittedAt,
                'updated_at' => $submittedAt,
            ];
            $revisions[] = [
                'id' => $revisionId,
                'project_id' => self::PROJECT_ID,
                'drawing_id' => $drawingId,
                'discipline' => 'architectural',
                'revision_code' => 'A',
                'revision_code_normalized' => 'A',
                'file_version_id' => $fileVersionId,
                'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR),
                'recorded_by_customer_account_id' => self::ACCOUNT_ID,
                'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
                'evidence_uploader_actor_id' => self::ACCOUNT_ID,
                'evidence_uploaded_at' => $submittedAt,
                'status' => 'draft',
                'record_version' => 1,
                'business_revision' => 1,
                'command_id' => sprintf('90000000-0000-0000-0000-%012d', $identity),
                'command_fingerprint' => hash('sha256', "history-revision-{$identity}"),
                'recorded_at' => $submittedAt,
                'created_at' => $submittedAt,
                'updated_at' => $submittedAt,
            ];
            $submissions[] = [
                'id' => $submissionId,
                'project_id' => self::PROJECT_ID,
                'drawing_id' => $drawingId,
                'revision_id' => $revisionId,
                'file_version_id' => $fileVersionId,
                'business_version' => 1,
                'expected_concurrency_version' => 1,
                'submitted_by_customer_account_id' => self::ACCOUNT_ID,
                'company_id' => self::CONSULTANT_COMPANY_ID,
                'role_reference' => 'consultant-discipline-engineer',
                'command_id' => sprintf('91000000-0000-0000-0000-%012d', $identity),
                'command_fingerprint' => hash('sha256', "history-submission-{$identity}"),
                'result_id' => sprintf('92000000-0000-0000-0000-%012d', $identity),
                'event_id' => sprintf('93000000-0000-0000-0000-%012d', $identity),
                'submitted_at' => $submittedAt,
            ];
            $links[] = [
                'drawing_submission_id' => $submissionId,
                'project_id' => self::PROJECT_ID,
                'concept_submission_id' => $concept['submission_id'],
                'concept_decision_id' => $concept['decision_id'],
                'concept_file_version_id' => $concept['file_version_id'],
                'concept_business_version' => 1,
                'linked_at' => $submittedAt,
            ];
        }
        DB::table('design_drawings')->insert($drawings);
        DB::table('design_drawing_revisions')->insert($revisions);
        DB::table('design_drawing_submissions')->insert($submissions);
        DB::table('design_drawing_submission_concept_links')->insert($links);

        return ['submission_ids' => $submissionIds];
    }

    private function createDraft(): TestResponse
    {
        return $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000001',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertCreated();
    }

    private function createSignedOffRevisionForCeoDecision(): void
    {
        $this->submitRevisionAsAssignedEngineer('a5000000-0000-0000-0000-000000000162');
        Passport::actingAs($this->documentController);
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000043',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.signoff.record'],
        );
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000044',
            self::OWNER_CEO_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-ceo',
            ['design.ceo.approve', 'design.ceo.reject'],
        );
        $transmittalId = $this->createIssuedTransmittal();
        Passport::actingAs($this->ownerDocumentController);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/receive', [
            'commandId' => 'a5000000-0000-0000-0000-000000000067',
            'commandType' => 'design.transmittal.receive',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 3,
            'fileVersionIds' => [],
            'reviewerCustomerAccountIds' => [self::OWNER_REVIEWER_ACCOUNT_ID],
        ])->assertCreated();
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/commands/signoff', [
            'commandId' => 'a5000000-0000-0000-0000-000000000068',
            'commandType' => 'design.signoff.record',
            'target' => ['recordType' => 'design.drawing-revision', 'recordId' => self::REVISION_ID, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
            'revisionId' => self::REVISION_ID,
        ])->assertCreated();
    }

    /** @return array<string,string> */
    private function createAllDisciplinePackages(): array
    {
        $ids = [];
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $id = sprintf('86000000-0000-0000-0000-%012d', $index + 1);
            $ids[$discipline] = $id;
            DB::table('design_project_disciplines')->insert([
                'id' => $id,
                'project_id' => self::PROJECT_ID,
                'discipline' => $discipline,
                'lead_customer_account_id' => null,
                'state' => 'draft',
                'record_version' => 1,
                'business_revision' => 1,
                'command_id' => sprintf('a5000000-0000-0000-0000-%012d', 80 + $index),
                'command_fingerprint' => hash('sha256', $discipline),
                'configured_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        return $ids;
    }

    private function createIssuedTransmittal(): string
    {
        Storage::fake('local');
        $draft = $this->createDraft();
        $transmittalId = $draft->json('data.id');
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/upload-cover-letter', [
            'commandId' => 'a5000000-0000-0000-0000-000000000015',
            'file' => UploadedFile::fake()->createWithContent('cover-letter.pdf', 'synthetic cover letter'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue', [
            'commandId' => 'a5000000-0000-0000-0000-000000000016',
            'commandType' => 'design.transmittal.issue',
            'target' => ['recordType' => 'design.transmittal', 'recordId' => $transmittalId, 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [self::REVISION_FILE_VERSION_ID],
        ])->assertCreated();

        return $transmittalId;
    }

    private function createMappedAccount(string $accountId, string $companyId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => $label,
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }

    /** @param list<string> $permissions */
    private function createProjectGrant(string $grantId, string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $grantId,
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }
}
