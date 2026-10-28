<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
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

    public function test_assigned_owner_reviewer_can_record_exact_revision_signoff(): void
    {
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
        $this->postJson($url, $payload)->assertOk()
            ->assertJsonPath('data.record.recordId', self::REVISION_ID);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions')
            ->assertOk()
            ->assertJsonPath('data.revisions.0.status', 'pending-ceo-approval')
            ->assertJsonPath('data.revisions.0.business_version', 2);
    }

    public function test_open_major_comment_blocks_design_technical_signoff(): void
    {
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
        $this->assertDatabaseHas('design_revision_signoffs', [
            'revision_id' => self::REVISION_ID,
            'signed_by_customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
        ]);
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.record.businessVersion', 2);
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
            ->assertJsonCount(5, 'data.freezeRefs');
        DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->update(['status' => 'draft']);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/tender-readiness')
            ->assertOk()
            ->assertJsonPath('data.ready', false)
            ->assertJsonPath('data.missing.0', 'architectural')
            ->assertJsonCount(4, 'data.freezeRefs');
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

    public function test_frozen_discipline_rejects_new_drawings_and_revision_reservations(): void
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
        Passport::actingAs($this->ownerCeo);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/freeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000089',
            'commandType' => 'design.discipline.freeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageIds['architectural'], 'businessVersion' => 1],
            'expectedConcurrencyVersion' => 1,
            'fileVersionIds' => [],
        ])->assertCreated();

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
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', [
            'command_id' => 'a5000000-0000-0000-0000-000000000090',
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-102',
            'title' => 'New frozen-scope drawing',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions', [
            'command_id' => 'a5000000-0000-0000-0000-000000000091',
            'revision_code' => 'B',
        ])->assertStatus(409)->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
        $this->assertDatabaseCount('design_drawings', 1);
        $this->assertDatabaseCount('design_revision_reservations', 0);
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
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals/'.$transmittalId.'/commands/issue';
        $issued = $this->postJson($url, $issuePayload)->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.issuedTransmittalNumber', 'BA-TR-0001')
            ->assertJsonPath('data.record.recordType', 'design.transmittal')
            ->assertJsonPath('data.record.recordId', $transmittalId)
            ->assertJsonPath('data.record.businessVersion', 2)
            ->assertJsonPath('data.versions.businessVersion', 2)
            ->assertJsonPath('data.versions.concurrencyVersion', 3);

        $this->assertDatabaseHas('design_transmittals', [
            'id' => $transmittalId,
            'status' => 'sent',
            'issue_number' => 'BA-TR-0001',
            'recipient_company_id' => self::OWNER_COMPANY_ID,
            'cover_letter_file_version_id' => $coverLetterVersionId,
        ]);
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

        Passport::actingAs($this->ownerDocumentController);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')->assertForbidden();
        Passport::actingAs($this->ownerReviewer);
        $queue = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/review-queue')->assertOk()
            ->assertJsonPath('data.items.0.transmittalId', $transmittalId)
            ->assertJsonPath('data.items.0.status', 'under-review')
            ->assertJsonPath('data.items.0.coverLetterFileVersionId', $coverLetterVersionId)
            ->assertJsonPath('data.items.0.includedRevisions.0.fileVersionId', self::REVISION_FILE_VERSION_ID)
            ->assertJsonMissingPath('data.items.0.objectVersionId')
            ->assertJsonMissingPath('data.items.0.includedRevisions.0.checksumSha256');
        self::assertCount(1, $queue->json('data.items'));

        Passport::actingAs($this->ownerDocumentController);
        $this->postJson($receiveUrl, $receivePayload)->assertOk()
            ->assertJsonPath('data.receipt.receivedAt', $received->json('data.receipt.receivedAt'));
        $this->assertDatabaseCount('design_transmittal_receipts', 1);
        $this->assertDatabaseCount('design_transmittal_review_assignments', 1);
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

    public function test_assigned_owner_reviewer_can_raise_exact_revision_comment_with_transactional_outbox(): void
    {
        $this->createProjectGrant(
            '95000000-0000-0000-0000-000000000030',
            self::OWNER_REVIEWER_ACCOUNT_ID,
            self::OWNER_COMPANY_ID,
            'owner-technical-reviewer',
            ['design.workspace.read', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute'],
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
            ['design.comment.respond', 'design.comment.resolve'],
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
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/revisions/'.self::REVISION_ID.'/comments', [
            'commandId' => 'a5000000-0000-0000-0000-000000000031',
            'classification' => 'major',
            'text' => 'Confirm the north elevation opening dimension.',
        ])->assertOk()->assertJsonPath('data.comment.id', $raised->json('data.comment.id'));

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
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$raised->json('data.comment.id').'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000052',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 1,
            'text' => 'The opening dimension was corrected in revision B.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'in-progress')
            ->assertJsonPath('data.comment.responses.0.authorCustomerAccountId', $engineerAccountId)
            ->assertJsonPath('data.comment.responses.0.correctingRevisionId', $correctingRevisionId);
        $commentId = $raised->json('data.comment.id');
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
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/respond', [
            'commandId' => 'a5000000-0000-0000-0000-000000000057',
            'commandType' => 'design.comment.respond',
            'expectedConcurrencyVersion' => 4,
            'text' => 'The grid dimensions were corrected in the same exact revision.',
            'correctingRevisionId' => $correctingRevisionId,
        ])->assertCreated()
            ->assertJsonPath('data.comment.responses.1.cycleNumber', 2);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/resolve', [
            'commandId' => 'a5000000-0000-0000-0000-000000000058',
            'commandType' => 'design.comment.resolve',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 5],
            'expectedConcurrencyVersion' => 5,
            'fileVersionIds' => [$correctingFileVersionId],
        ])->assertCreated()->assertJsonPath('data.comment.state', 'resolved');
        Passport::actingAs($this->ownerReviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId.'/commands/close', [
            'commandId' => 'a5000000-0000-0000-0000-000000000059',
            'commandType' => 'design.comment.close',
            'target' => ['recordType' => 'design.comment', 'recordId' => $commentId, 'businessVersion' => 6],
            'expectedConcurrencyVersion' => 6,
        ])->assertCreated()
            ->assertJsonPath('data.comment.state', 'closed')
            ->assertJsonPath('data.comment.recordVersion', 7)
            ->assertJsonPath('data.comment.responses.1.cycleNumber', 2)
            ->assertJsonPath('data.comment.history.3.transition', 'disputed')
            ->assertJsonPath('data.comment.history.6.transition', 'closed');
        Passport::actingAs($engineer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments')
            ->assertOk()->assertJsonPath('data.comments.0.state', 'closed')->assertJsonCount(0, 'data.comments.0.viewerActions');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/comments/'.$commentId)
            ->assertOk()->assertJsonPath('data.comment.state', 'closed')->assertJsonPath('data.comment.history.6.transition', 'closed');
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

    private function createDraft(): TestResponse
    {
        return $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/transmittals', [
            'commandId' => 'a5000000-0000-0000-0000-000000000001',
            'includedRevisionIds' => [self::REVISION_ID],
        ])->assertCreated();
    }

    private function createSignedOffRevisionForCeoDecision(): void
    {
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
