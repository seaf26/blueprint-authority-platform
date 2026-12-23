<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ContractFieldDocumentRegisterTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = '51000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY = '51000000-0000-0000-0000-000000000002';

    private const CONSULTANT_COMPANY = '51000000-0000-0000-0000-000000000003';

    private const OTHER_APPOINTED_COMPANY = '51000000-0000-0000-0000-000000000004';

    private const PROJECT = '52000000-0000-0000-0000-000000000001';

    private const CONTRACT = '53000000-0000-0000-0000-000000000001';

    private const OWNER_READER = '54000000-0000-0000-0000-000000000001';

    private const CONSULTANT_READER = '54000000-0000-0000-0000-000000000002';

    private const CONTRACTOR_READER = '54000000-0000-0000-0000-000000000003';

    private const OTHER_APPOINTED_READER = '54000000-0000-0000-0000-000000000004';

    /** @var array<string,User> */
    private array $users = [];

    private string $passportTestKeyPath;

    protected function setUp(): void
    {
        parent::setUp();

        // Private keys with safe permissions, so the tests also run from a shared Windows folder.
        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-field-documents-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_field_register_fails_closed_for_an_unresolvable_design_source_and_keeps_it_in_not_for_site_use_history(): void
    {
        $this->setUpContractReaders();
        $this->insertDrawing([
            'id' => '55000000-0000-0000-0000-000000000001',
            'series_id' => '56000000-0000-0000-0000-000000000001',
            'series_revision' => 1,
            'design_drawing_id' => '57000000-0000-0000-0000-000000000001',
            'design_revision_id' => '58000000-0000-0000-0000-000000000001',
            'design_revision_business_version' => 4,
            'file_version_id' => '59000000-0000-0000-0000-000000000001',
            'status' => 'approved-for-field',
            'business_version' => 2,
            'drawing_number' => 'S-100',
            'submitted_at' => now()->subMinute(),
        ]);
        $this->insertDrawing([
            'id' => '55000000-0000-0000-0000-000000000002',
            'series_id' => '56000000-0000-0000-0000-000000000002',
            'series_revision' => 1,
            'design_drawing_id' => '57000000-0000-0000-0000-000000000002',
            'design_revision_id' => '58000000-0000-0000-0000-000000000002',
            'design_revision_business_version' => 2,
            'file_version_id' => '59000000-0000-0000-0000-000000000002',
            'status' => 'submitted',
            'business_version' => 1,
            'drawing_number' => 'S-101',
            'submitted_at' => now(),
        ]);

        Passport::actingAs($this->users[self::OWNER_READER]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/history')
            ->assertOk()
            ->assertJsonPath('data.0.site_use', 'not-for-site-use')
            ->assertJsonPath('data.0.reason', 'design-source-not-current')
            ->assertJsonPath('data.0.shop_revision', [
                'record_type' => 'shop-drawing',
                'record_id' => '55000000-0000-0000-0000-000000000001',
                'business_version' => 2,
            ])
            ->assertJsonPath('data.0.design_revision', [
                'record_type' => 'design.drawing-revision',
                'record_id' => '58000000-0000-0000-0000-000000000001',
                'business_version' => 4,
            ])
            ->assertJsonPath('data.0.file_version_id', '59000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.1.site_use', 'not-for-site-use')
            ->assertJsonPath('data.1.reason', 'submitted')
            ->assertJsonPath('data.1.field_eligible', false);
    }

    public function test_field_register_and_history_keep_current_contract_read_scope_for_an_execution_consultant_and_conceal_revoked_grants(): void
    {
        $this->setUpContractReaders();
        Passport::actingAs($this->users[self::CONSULTANT_READER]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')->assertOk();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/history')->assertOk();

        DB::table('scoped_access_grants')->where('customer_account_id', self::CONSULTANT_READER)->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/history')->assertNotFound();
    }

    public function test_field_drawing_stream_serves_only_current_approved_shop_file_and_stops_after_grant_revocation(): void
    {
        Storage::fake('local');
        $this->setUpContractReaders();
        $drawingId = '55000000-0000-0000-0000-000000000009';
        $designDrawingId = '57000000-0000-0000-0000-000000000009';
        $revisionId = '58000000-0000-0000-0000-000000000009';
        $designFileVersionId = '64000000-0000-0000-0000-000000000009';
        $shopFileVersionId = '59000000-0000-0000-0000-000000000009';
        $bytes = "%PDF-1.7\nSynthetic approved shop drawing\n";
        Storage::disk('local')->put('controlled-evidence/originals/m02-design-object-v4', $bytes);
        $this->seedCurrentDesignSource($designDrawingId, $revisionId, $designFileVersionId, 4, hash('sha256', $bytes));
        $this->insertDrawing([
            'id' => $drawingId,
            'series_id' => '56000000-0000-0000-0000-000000000009',
            'series_revision' => 1,
            'design_drawing_id' => $designDrawingId,
            'design_revision_id' => $revisionId,
            'design_revision_business_version' => 4,
            'design_file_version_id' => $designFileVersionId,
            'file_version_id' => $shopFileVersionId,
            'status' => 'approved-for-field',
            'business_version' => 2,
            'drawing_number' => 'S-109',
            'submitted_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$shopFileVersionId,
            'file_version_id' => $shopFileVersionId,
            'file_id' => '69000000-0000-0000-0000-000000000009',
            'filename' => 'S-109-approved.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONTRACTOR_READER,
            'uploader_company_id' => self::CONTRACTOR_COMPANY,
            'server_recorded_at' => now(),
            'object_version_id' => 'm02-shop-object-v2',
            'checksum_sha256' => hash('sha256', $bytes),
            'project_id' => self::PROJECT,
            'scope_company_id' => self::CONTRACTOR_COMPANY,
            'scope_contract_id' => self::CONTRACT,
            'scope_tender_id' => null,
            'owning_record_type' => 'shop-drawing',
            'owning_record_id' => $drawingId,
            // The file is saved when the shop drawing is sent (version 1); approval moved the drawing to version 2.
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        Storage::disk('local')->put('controlled-evidence/originals/m02-shop-object-v2', $bytes);

        $path = '/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.$drawingId.'/content';
        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $download = $this->get($path);
        $download
            ->assertOk()
            ->assertHeader('Content-Length', (string) strlen($bytes))
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        $this->assertUnstatableFieldDrawingUnavailable($path, $drawingId, $bytes, 'S-109-approved.pdf');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/55000000-0000-0000-0000-000000000099/content')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.field-drawing.download.completed')->where('record_id', $drawingId)->count());

        DB::table('scoped_access_grants')->where('customer_account_id', self::CONTRACTOR_READER)->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $this->getJson($path)->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());

        Passport::actingAs($this->users[self::OWNER_READER]);
        $ownerDownload = $this->get($path)->assertOk();
        self::assertSame($bytes, $ownerDownload->streamedContent());
        self::assertSame(2, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());

        Passport::actingAs($this->users[self::CONSULTANT_READER]);
        $consultantDownload = $this->get($path)->assertOk();
        self::assertSame($bytes, $consultantDownload->streamedContent());
        self::assertSame(3, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());

        Company::query()->create([
            'id' => self::OTHER_APPOINTED_COMPANY,
            'label' => 'Secondary Contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->createReader(self::OTHER_APPOINTED_READER, self::OTHER_APPOINTED_COMPANY);
        DB::table('execution_appointments')->insert([
            'id' => '63000000-0000-0000-0000-000000000004',
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'company_id' => self::OTHER_APPOINTED_COMPANY,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Passport::actingAs($this->users[self::OTHER_APPOINTED_READER]);
        $startedAuditCount = DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count();
        $completedAuditCount = DB::table('site_audits')->where('action', 'site.field-drawing.download.completed')->where('record_id', $drawingId)->count();
        $otherContractorResponse = $this->getJson($path);
        $otherContractorResponse->assertNotFound()
            ->assertJsonPath('error.code', 'FIELD_DRAWING_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.file_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.media_type')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.storage_locator')
            ->assertDontSee($bytes, false)
            ->assertDontSee('69000000-0000-0000-0000-000000000009', false)
            ->assertDontSee($shopFileVersionId, false)
            ->assertDontSee('S-109-approved.pdf', false)
            ->assertDontSee('application/pdf', false)
            ->assertDontSee(hash('sha256', $bytes), false)
            ->assertDontSee('m02-shop-object-v2', false)
            ->assertDontSee('controlled-evidence/originals', false);
        self::assertNull($otherContractorResponse->headers->get('Content-Disposition'));
        self::assertNull($otherContractorResponse->headers->get('Content-Length'));
        self::assertSame($startedAuditCount, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());
        self::assertSame($completedAuditCount, DB::table('site_audits')->where('action', 'site.field-drawing.download.completed')->where('record_id', $drawingId)->count());

        DB::table('execution_appointments')->where('id', '63000000-0000-0000-0000-000000000001')->update([
            'effective_until' => now()->subSecond(),
        ]);
        Passport::actingAs($this->users[self::CONSULTANT_READER]);
        $this->getJson($path)->assertNotFound();
        self::assertSame(3, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());

        $otherProjectId = '52000000-0000-0000-0000-000000000002';
        $otherContractId = '53000000-0000-0000-0000-000000000002';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'M-02 other project',
            'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users[self::OWNER_READER]->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:m02-field-register:other-project:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => $otherContractId,
            'project_id' => $otherProjectId,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '60000000-0000-0000-0000-000000000002',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '61000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '62000000-0000-0000-0000-000000000002',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Available',
            'business_version' => 2,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('scoped_access_grants')->insert([
            'id' => (string) str()->uuid(),
            'customer_account_id' => self::CONSULTANT_READER,
            'company_id' => self::CONSULTANT_COMPANY,
            'role_id' => 'field-register-reader',
            'permission_ids' => json_encode(['contract.read'], JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $otherProjectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $otherContractId,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONSULTANT_READER,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DB::table('execution_appointments')->insert([
            'id' => '63000000-0000-0000-0000-000000000005',
            'project_id' => $otherProjectId,
            'contract_id' => $otherContractId,
            'company_id' => self::CONSULTANT_COMPANY,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->getJson('/api/v1/contracts/'.$otherContractId.'/field-documents/'.$drawingId.'/content')->assertNotFound();
        self::assertSame(3, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());

        // File version rows are database-immutable: move the drawing's version so it no longer matches the file's.
        DB::table('site_contractor_drawings')->where('id', $drawingId)->update(['business_version' => 1]);
        $this->getJson($path)->assertNotFound();
        self::assertSame(3, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());
        DB::table('site_contractor_drawings')->where('id', $drawingId)->update(['business_version' => 2]);
        DB::table('design_drawing_revisions')->where('id', $revisionId)->update(['status' => 'rejected']);
        $this->getJson($path)->assertNotFound();
        self::assertSame(3, DB::table('site_audits')->where('action', 'site.field-drawing.download.started')->where('record_id', $drawingId)->count());
    }

    public function test_open_major_comment_moves_an_exact_current_design_source_out_of_the_field_register_without_selecting_another_revision(): void
    {
        $this->setUpContractReaders();
        $this->seedCurrentDesignSource(
            '57000000-0000-0000-0000-000000000003',
            '58000000-0000-0000-0000-000000000003',
            '64000000-0000-0000-0000-000000000003',
            4,
        );
        $this->insertDrawing([
            'id' => '55000000-0000-0000-0000-000000000003',
            'series_id' => '56000000-0000-0000-0000-000000000003',
            'series_revision' => 1,
            'design_drawing_id' => '57000000-0000-0000-0000-000000000003',
            'design_revision_id' => '58000000-0000-0000-0000-000000000003',
            'design_revision_business_version' => 4,
            'design_file_version_id' => '64000000-0000-0000-0000-000000000003',
            'file_version_id' => '59000000-0000-0000-0000-000000000003',
            'status' => 'approved-for-field',
            'business_version' => 2,
            'drawing_number' => 'S-102',
            'submitted_at' => now(),
        ]);

        Passport::actingAs($this->users[self::OWNER_READER]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.shop_revision.record_id', '55000000-0000-0000-0000-000000000003')
            ->assertJsonPath('data.0.design_revision.business_version', 4)
            ->assertJsonPath('data.0.file_version_id', '59000000-0000-0000-0000-000000000003');

        DB::table('design_comments')->insert([
            'id' => '65000000-0000-0000-0000-000000000003',
            'project_id' => self::PROJECT,
            'drawing_id' => '57000000-0000-0000-0000-000000000003',
            'revision_id' => '58000000-0000-0000-0000-000000000003',
            'discipline' => 'structural',
            'classification' => 'major',
            'text' => 'Open structural coordination conflict.',
            'state' => 'open',
            'author_customer_account_id' => self::OWNER_READER,
            'assigned_reviewer_customer_account_id' => self::OWNER_READER,
            'assigned_engineer_customer_account_id' => self::CONSULTANT_READER,
            'record_version' => 1,
            'business_revision' => 1,
            'create_command_id' => '66000000-0000-0000-0000-000000000003',
            'create_command_fingerprint' => hash('sha256', 'm02-open-major'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/history')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.shop_revision.record_id', '55000000-0000-0000-0000-000000000003')
            ->assertJsonPath('data.0.field_eligible', false)
            ->assertJsonPath('data.0.site_use', 'not-for-site-use')
            ->assertJsonPath('data.0.reason', 'design-source-not-current');
    }

    private const NOTE_SHOP_DRAWING = '55000000-0000-0000-0000-000000000021';

    private const NOTE_DESIGN_DRAWING = '57000000-0000-0000-0000-000000000021';

    private const NOTE_DESIGN_REVISION = '58000000-0000-0000-0000-000000000021';

    private const RESIDENT_ENGINEER = '54000000-0000-0000-0000-000000000005';

    public function test_resident_engineer_adds_and_withdraws_notes_that_site_readers_see_read_only(): void
    {
        $this->setUpFieldDrawingWithResidentEngineer();
        $url = $this->noteUrl();

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_manage', true)->assertJsonCount(0, 'data.notes');
        $created = $this->postJson($url, $this->notePayload())
            ->assertCreated()
            ->assertJsonPath('data.note.title', 'Crane swing clash')
            ->assertJsonPath('data.note.anchor', null)
            ->assertJsonPath('data.note.created_by_customer_account_id', self::RESIDENT_ENGINEER);
        $noteId = $created->json('data.note.note_id');

        // The note lives on the Design revision behind the field drawing.
        $row = DB::table('design_revision_site_notes')->first();
        self::assertSame(self::NOTE_DESIGN_REVISION, $row->revision_id);
        self::assertSame(self::NOTE_DESIGN_DRAWING, $row->drawing_id);
        $audit = DB::table('design_audits')->where('action', 'design.site-note.created')->first();
        self::assertSame(self::CONTRACT, json_decode($audit->metadata, true)['contractId']);

        // A contractor-side reader sees it but cannot change it.
        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->getJson($url)
            ->assertOk()
            ->assertJsonPath('data.can_manage', false)
            ->assertJsonPath('data.notes.0.note_id', $noteId);
        $this->postJson($url, $this->notePayload(['command_id' => '5a000000-0000-0000-0000-000000000002']))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FIELD_DRAWING_NOTE_FORBIDDEN');
        $this->postJson($url.'/'.$noteId.'/commands/withdraw', ['reason' => 'Not mine'])->assertForbidden();

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->postJson($url.'/'.$noteId.'/commands/withdraw', ['reason' => 'Crane moved'])
            ->assertOk()
            ->assertJsonPath('data.note.status', 'withdrawn')
            ->assertJsonPath('data.note.withdraw_reason', 'Crane moved');
        $this->postJson($url.'/'.$noteId.'/commands/withdraw', ['reason' => 'Again'])
            ->assertOk()
            ->assertJsonPath('data.note.withdraw_reason', 'Crane moved');
        self::assertSame(1, DB::table('design_audits')->where('action', 'design.site-note.withdrawn')->count());
    }

    public function test_field_drawing_notes_retry_safely_and_stay_concealed_from_outsiders_and_revoked_grants(): void
    {
        $this->setUpFieldDrawingWithResidentEngineer();
        $url = $this->noteUrl();

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $first = $this->postJson($url, $this->notePayload())->assertCreated();
        $this->postJson($url, $this->notePayload())->assertOk()->assertJsonPath('data.note.note_id', $first->json('data.note.note_id'));
        $this->postJson($url, $this->notePayload(['title' => 'Changed']))->assertStatus(409);
        $this->postJson($url, $this->notePayload(['command_id' => '5a000000-0000-0000-0000-000000000003', 'category' => 'gossip']))->assertUnprocessable();
        self::assertSame(1, DB::table('design_revision_site_notes')->count());

        // A drawing that is not a current field drawing of this contract is concealed.
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/55000000-0000-0000-0000-000000000099/site-notes')->assertNotFound();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/55000000-0000-0000-0000-000000000099/site-notes', $this->notePayload(['command_id' => '5a000000-0000-0000-0000-000000000004']))->assertNotFound();

        // A Consultant reader who is not the Resident Engineer can read but not change.
        Passport::actingAs($this->users[self::CONSULTANT_READER]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_manage', false);
        $this->postJson($url, $this->notePayload(['command_id' => '5a000000-0000-0000-0000-000000000005']))->assertForbidden();

        // Revoking the Resident Engineer's grant stops everything immediately.
        DB::table('scoped_access_grants')->where('customer_account_id', self::RESIDENT_ENGINEER)->update(['status' => 'revoked', 'revoked_at' => now()]);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->getJson($url)->assertNotFound();
        $this->postJson($url, $this->notePayload(['command_id' => '5a000000-0000-0000-0000-000000000006']))->assertNotFound();
        self::assertSame(1, DB::table('design_revision_site_notes')->count());
    }

    public function test_markup_drafts_stay_in_the_drawers_company_until_shared_and_shared_markups_are_frozen(): void
    {
        $this->setUpMarkupReaders();
        $url = $this->markupUrl();
        $draft = '5b000000-0000-0000-0000-000000000001';

        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->postJson($url, $this->markupPayload($draft))->assertCreated()
            ->assertJsonPath('data.state', 'draft')->assertJsonPath('data.mine', true)->assertJsonPath('data.recordVersion', 1)
            ->assertJsonPath('data.shapes.0.points.0', [0.25, 0.5]);
        $this->postJson($url, $this->markupPayload($draft))->assertOk();
        $this->postJson($url, $this->markupPayload($draft, ['page' => 2]))->assertStatus(409);
        $this->postJson($url, $this->markupPayload('5b000000-0000-0000-0000-000000000002', ['shapes' => [['type' => 'pin', 'points' => [[1.5, 0.2]], 'number' => 1]]]))
            ->assertStatus(422)->assertJsonPath('error.code', 'MARKUP_INVALID');
        $this->postJson($url, $this->markupPayload('5b000000-0000-0000-0000-000000000002', ['fileVersionId' => '59000000-0000-0000-0000-000000000099']))
            ->assertStatus(422);

        // The consultant does not see the contractor's draft.
        Passport::actingAs($this->users[self::CONSULTANT_READER]);
        $this->getJson($url)->assertOk()->assertJsonCount(0, 'data');

        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->putJson("{$url}/{$draft}", ['recordVersion' => 1, 'shapes' => [['type' => 'text', 'points' => [[0.1, 0.1]], 'text' => 'Check cover']]])
            ->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->putJson("{$url}/{$draft}", ['recordVersion' => 1, 'shapes' => []])->assertStatus(409);
        $this->postJson("{$url}/{$draft}/commands/share", ['recordVersion' => 2])->assertOk()->assertJsonPath('data.state', 'shared');
        $this->postJson("{$url}/{$draft}/commands/share", ['recordVersion' => 2])->assertOk();
        // Frozen once shared.
        $this->putJson("{$url}/{$draft}", ['recordVersion' => 3, 'shapes' => []])->assertNotFound();
        $this->postJson("{$url}/{$draft}/commands/discard", ['recordVersion' => 3])->assertNotFound();

        foreach ([self::CONSULTANT_READER, self::OWNER_READER] as $reader) {
            Passport::actingAs($this->users[$reader]);
            $this->getJson($url)->assertOk()->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.markupId', $draft)->assertJsonPath('data.0.mine', false)->assertJsonPath('data.0.shapes.0.text', 'Check cover');
        }
        self::assertSame(3, DB::table('site_audits')->where('record_id', $draft)->count());
    }

    public function test_a_shared_markup_is_replaced_once_by_its_own_company_and_drafts_can_be_discarded(): void
    {
        $this->setUpMarkupReaders();
        $url = $this->markupUrl();
        $first = '5b000000-0000-0000-0000-000000000011';
        $second = '5b000000-0000-0000-0000-000000000012';

        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->postJson($url, $this->markupPayload($first))->assertCreated();
        $this->postJson("{$url}/{$first}/commands/share", ['recordVersion' => 1])->assertOk();

        // Another company cannot replace it.
        Passport::actingAs($this->users[self::CONSULTANT_READER]);
        $this->postJson($url, $this->markupPayload('5b000000-0000-0000-0000-000000000013', ['replacesMarkupId' => $first]))->assertStatus(422);

        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->postJson($url, $this->markupPayload($second, ['replacesMarkupId' => $first]))->assertCreated();
        $this->postJson($url, $this->markupPayload('5b000000-0000-0000-0000-000000000014', ['replacesMarkupId' => $first]))->assertStatus(409);
        $this->postJson("{$url}/{$second}/commands/share", ['recordVersion' => 1])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.0.replacedByMarkupId', $second)->assertJsonPath('data.1.replacesMarkupId', $first);

        $scratch = '5b000000-0000-0000-0000-000000000015';
        $this->postJson($url, $this->markupPayload($scratch))->assertCreated();
        $this->postJson("{$url}/{$scratch}/commands/discard", ['recordVersion' => 1])->assertOk();
        self::assertNull(DB::table('field_drawing_markups')->where('id', $scratch)->first());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $scratch)->where('action', 'site.drawing.markup.discard')->count());

        // A drawing that is not a current field drawing of this contract is concealed, and so is a revoked reader.
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/55000000-0000-0000-0000-000000000099/markups')->assertNotFound();
        DB::table('scoped_access_grants')->where('customer_account_id', self::CONTRACTOR_READER)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($url)->assertNotFound();
    }

    public function test_raise_options_say_who_may_start_an_ncr_or_rfi_from_a_pin(): void
    {
        $this->setUpMarkupReaders();
        $url = '/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.self::NOTE_SHOP_DRAWING.'/raise-options';

        foreach ([self::OWNER_READER, self::CONTRACTOR_READER, self::CONSULTANT_READER, self::RESIDENT_ENGINEER] as $reader) {
            Passport::actingAs($this->users[$reader]);
            // The shop drawing's own discipline value in this fixture.
            $this->getJson($url)->assertOk()->assertJsonPath('data.discipline', 'structural')
                ->assertJsonPath('data.ncr', false)->assertJsonPath('data.rfi', false);
        }

        // The resident engineer of the appointed Consultant, with the NCR grant for the drawing's discipline and after
        // the completed handover, may start an NCR; a Consultant never starts an RFI.
        $this->seedCompletedHandover();
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => self::RESIDENT_ENGINEER,
            'company_id' => self::CONSULTANT_COMPANY,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.ncr.raise'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['open']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::RESIDENT_ENGINEER,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $response = $this->getJson($url)->assertOk();
        $response->assertJsonPath('data.ncr', true)->assertJsonPath('data.rfi', false);

        // Only current field drawings of this contract answer.
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.self::NOTE_DESIGN_DRAWING.'/raise-options')
            ->assertNotFound();
    }

    public function test_compare_sources_show_sent_back_submissions_only_to_contractor_and_consultant(): void
    {
        $this->setUpMarkupReaders();
        $earlier = '5d000000-0000-0000-0000-000000000001';
        $this->insertDrawing([
            'id' => $earlier,
            'series_id' => '56000000-0000-0000-0000-000000000021',
            'series_revision' => 0,
            'design_drawing_id' => self::NOTE_DESIGN_DRAWING,
            'design_revision_id' => self::NOTE_DESIGN_REVISION,
            'design_revision_business_version' => 4,
            'design_file_version_id' => '64000000-0000-0000-0000-000000000021',
            'file_version_id' => '5d000000-0000-0000-0000-0000000000f1',
            'status' => 'revise-and-resubmit',
            'business_version' => 2,
            'drawing_number' => 'S-121',
            'submitted_at' => now()->subDay(),
        ]);
        $base = '/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.self::NOTE_SHOP_DRAWING.'/compare-sources';
        $kinds = fn (string $reader): array => (function () use ($reader, $base): array {
            Passport::actingAs($this->users[$reader]);

            return collect($this->getJson($base)->assertOk()->json('data.items'))->pluck('kind')->all();
        })();

        $this->assertSame(['earlier', 'design'], $kinds(self::CONTRACTOR_READER));
        $this->assertSame(['earlier', 'design'], $kinds(self::CONSULTANT_READER));
        $ownerKinds = $kinds(self::OWNER_READER);
        $this->assertNotContains('earlier', $ownerKinds, 'the Owner never sees sent-back submissions');

        // Files: the Owner cannot open an earlier submission; a stranger cannot open anything.
        Passport::actingAs($this->users[self::OWNER_READER]);
        $this->getJson($base.'/earlier/'.$earlier.'/content')->assertNotFound();
        Company::query()->create(['id' => self::OTHER_APPOINTED_COMPANY, 'label' => 'Secondary Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->createReader(self::OTHER_APPOINTED_READER, self::OTHER_APPOINTED_COMPANY);
        Passport::actingAs($this->users[self::OTHER_APPOINTED_READER]);
        $this->getJson($base)->assertNotFound();
        $this->getJson($base.'/earlier/'.$earlier.'/content')->assertNotFound();
        // Unknown ids and the current drawing itself are not sources.
        Passport::actingAs($this->users[self::CONTRACTOR_READER]);
        $this->getJson($base.'/earlier/'.self::NOTE_SHOP_DRAWING.'/content')->assertNotFound();
        $this->getJson($base.'/design/'.$earlier.'/content')->assertNotFound();
    }

    /** A handover revision signed by all three roles and named by the contract, so Site work may start. */
    private function seedCompletedHandover(): void
    {
        $revision = '5c000000-0000-0000-0000-000000000001';
        $handover = '5c000000-0000-0000-0000-000000000002';
        $contractVersion = (int) DB::table('contracts')->where('id', self::CONTRACT)->value('business_version');
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $revision,
            'handover_id' => $handover,
            'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT,
            'business_version' => 1,
            'contract_business_version' => $contractVersion,
            'inspection_date' => '2026-12-01',
            'effective_date' => '2026-12-01',
            'site_conditions' => 'Synthetic: site clear.',
            'constraints' => 'None.',
            'observations' => 'None.',
            'designated_owner_project_manager_id' => self::OWNER_READER,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_READER,
            'created_by_customer_account_id' => self::OWNER_READER,
            'command_id' => 'markup-raise-options-handover',
            'command_fingerprint' => str_repeat('a', 64),
            'created_at' => now(),
        ]);
        foreach ([
            ['owner-project-manager', self::OWNER_READER, self::OWNER_COMPANY],
            ['contractor-site-manager', self::CONTRACTOR_READER, self::CONTRACTOR_COMPANY],
            ['execution-resident-engineer', self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY],
        ] as $index => [$role, $account, $company]) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('5c000000-0000-0000-0000-%012d', $index + 10),
                'handover_revision_id' => $revision,
                'handover_business_version' => 1,
                'actor_customer_account_id' => $account,
                'company_id' => $company,
                'role_id' => $role,
                'recorded_at' => now(),
                'command_id' => 'markup-raise-options-signature-'.$index,
                'command_fingerprint' => str_repeat('b', 64),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        DB::table('contracts')->where('id', self::CONTRACT)->update([
            'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handover, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
        ]);
    }

    private function setUpMarkupReaders(): void
    {
        $this->setUpFieldDrawingWithResidentEngineer();
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::CONTRACTOR_READER);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::CONSULTANT_READER);
    }

    private function markupUrl(): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.self::NOTE_SHOP_DRAWING.'/markups';
    }

    /**
     * @param  array<string,mixed>  $overrides
     * @return array<string,mixed>
     */
    private function markupPayload(string $markupId, array $overrides = []): array
    {
        return array_merge([
            'markupId' => $markupId,
            'fileVersionId' => '59000000-0000-0000-0000-000000000021',
            'page' => 1,
            'shapes' => [
                ['type' => 'pin', 'points' => [[0.25, 0.5]], 'number' => 1, 'text' => 'Honeycombing at column C3'],
                ['type' => 'cloud', 'points' => [[0.2, 0.45], [0.3, 0.55]], 'color' => 'red', 'width' => 3],
            ],
        ], $overrides);
    }

    /** @param array<string,mixed> $overrides */
    private function notePayload(array $overrides = []): array
    {
        return array_merge([
            'command_id' => '5a000000-0000-0000-0000-000000000001',
            'category' => 'coordination',
            'title' => 'Crane swing clash',
            'body' => 'Confirm the crane swing radius against the slab edge before casting.',
        ], $overrides);
    }

    private function noteUrl(): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/field-documents/'.self::NOTE_SHOP_DRAWING.'/site-notes';
    }

    private function setUpFieldDrawingWithResidentEngineer(): void
    {
        $this->setUpContractReaders();
        $this->seedCurrentDesignSource(self::NOTE_DESIGN_DRAWING, self::NOTE_DESIGN_REVISION, '64000000-0000-0000-0000-000000000021', 4);
        $this->insertDrawing([
            'id' => self::NOTE_SHOP_DRAWING,
            'series_id' => '56000000-0000-0000-0000-000000000021',
            'series_revision' => 1,
            'design_drawing_id' => self::NOTE_DESIGN_DRAWING,
            'design_revision_id' => self::NOTE_DESIGN_REVISION,
            'design_revision_business_version' => 4,
            'design_file_version_id' => '64000000-0000-0000-0000-000000000021',
            'file_version_id' => '59000000-0000-0000-0000-000000000021',
            'status' => 'approved-for-field',
            'business_version' => 2,
            'drawing_number' => 'S-121',
            'submitted_at' => now(),
        ]);

        $user = User::factory()->create();
        $this->users[self::RESIDENT_ENGINEER] = $user;
        CustomerAccount::query()->create([
            'id' => self::RESIDENT_ENGINEER,
            'company_id' => self::CONSULTANT_COMPANY,
            'label' => 'synthetic-resident-engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::RESIDENT_ENGINEER, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => self::RESIDENT_ENGINEER,
            'company_id' => self::CONSULTANT_COMPANY,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['contract.read', 'site.drawing.note.manage'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::RESIDENT_ENGINEER,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function setUpContractReaders(): void
    {
        foreach ([
            [self::OWNER_COMPANY, 'Owner'],
            [self::CONTRACTOR_COMPANY, 'Contractor'],
            [self::CONSULTANT_COMPANY, 'Consultant'],
        ] as [$id, $label]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$label], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT,
            'label' => 'M-02 field register',
            'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:m02-field-register:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT,
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '60000000-0000-0000-0000-000000000001',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '61000000-0000-0000-0000-000000000001', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '62000000-0000-0000-0000-000000000001',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Available',
            'business_version' => 2,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->createReader(self::OWNER_READER, self::OWNER_COMPANY);
        $this->createReader(self::CONSULTANT_READER, self::CONSULTANT_COMPANY);
        $this->createReader(self::CONTRACTOR_READER, self::CONTRACTOR_COMPANY);
        DB::table('execution_appointments')->insert([
            'id' => '63000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /** @param array<string,mixed> $drawing */
    private function insertDrawing(array $drawing): void
    {
        DB::table('site_contractor_drawings')->insert($drawing + [
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'contract_business_version' => 2,
            'contractor_company_id' => self::CONTRACTOR_COMPANY,
            'design_file_version_id' => '64000000-0000-0000-0000-000000000001',
            'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
            'discipline' => 'structural',
            'title' => 'Synthetic field drawing',
            'parent_review_id' => null,
            'submitted_by_customer_account_id' => self::OWNER_READER,
            'reviewed_by_customer_account_id' => $drawing['status'] === 'submitted' ? null : self::CONSULTANT_READER,
            'review_reason' => $drawing['status'] === 'submitted' ? null : 'Approved previously.',
            'reviewed_at' => $drawing['status'] === 'submitted' ? null : now(),
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function createReader(string $accountId, string $companyId): void
    {
        $roleId = match ($companyId) {
            self::OWNER_COMPANY => 'owner-project-manager',
            self::CONSULTANT_COMPANY => 'execution-document-controller',
            default => 'contractor-document-controller',
        };
        $user = User::factory()->create();
        $this->users[$accountId] = $user;
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => 'field-register-reader',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function assertUnstatableFieldDrawingUnavailable(string $path, string $drawingId, string $privateBytes, string $privateFilename): void
    {
        $originalObjectStore = app(PrivateEvidenceObjectStore::class);
        if (! in_array('unstatable-site-field-drawing', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-field-drawing', UnstatableSiteFieldDrawingStream::class);
        }
        UnstatableSiteFieldDrawingStream::$closeCount = 0;
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-field-drawing://drawing', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        $startedBefore = DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.field-drawing.download.started')->count();
        $completedBefore = DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.field-drawing.download.completed')->count();

        $response = $this->get($path);

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')->assertJsonPath('error.retryable', true)
            ->assertDontSee($privateBytes, false)
            ->assertDontSee($privateFilename, false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteFieldDrawingStream::$closeCount);
        self::assertSame($startedBefore, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.field-drawing.download.started')->count());
        self::assertSame($completedBefore, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.field-drawing.download.completed')->count());
        $this->app->instance(PrivateEvidenceObjectStore::class, $originalObjectStore);
    }

    private function seedCurrentDesignSource(string $drawingId, string $revisionId, string $fileVersionId, int $businessVersion, ?string $checksum = null): void
    {
        DB::table('design_drawings')->insert([
            'id' => $drawingId,
            'project_id' => self::PROJECT,
            'discipline' => 'structural',
            'drawing_number' => 'D-'.$drawingId,
            'drawing_number_normalized' => 'D-'.$drawingId,
            'title' => 'Current structural source',
            'drawing_type' => 'structural',
            'scale' => null,
            'status' => 'approved',
            'command_id' => '67000000-0000-0000-0000-000000000003',
            'command_fingerprint' => hash('sha256', 'm02-design-drawing'),
            'registered_by_customer_account_id' => self::OWNER_READER,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => $revisionId,
            'project_id' => self::PROJECT,
            'drawing_id' => $drawingId,
            'discipline' => 'structural',
            'revision_code' => 'A',
            'revision_code_normalized' => 'A',
            'file_version_id' => $fileVersionId,
            'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::CONSULTANT_READER,
            'uploader_company_id' => self::CONSULTANT_COMPANY,
            'evidence_uploader_actor_id' => self::CONSULTANT_READER,
            'evidence_uploaded_at' => now(),
            'status' => 'approved',
            'record_version' => 2,
            'business_revision' => $businessVersion,
            'command_id' => '68000000-0000-0000-0000-000000000003',
            'command_fingerprint' => hash('sha256', 'm02-design-revision'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => '69000000-0000-0000-0000-000000000003',
            'filename' => 'S-102-A.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => self::CONSULTANT_READER,
            'uploader_company_id' => self::CONSULTANT_COMPANY,
            'server_recorded_at' => now(),
            'object_version_id' => 'm02-design-object-v4',
            'checksum_sha256' => $checksum ?? str_repeat('a', 64),
            'project_id' => self::PROJECT,
            'scope_company_id' => self::CONSULTANT_COMPANY,
            'scope_contract_id' => null,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $revisionId,
            'owning_business_version' => $businessVersion,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        DB::table('design_revision_ceo_decisions')->insert([
            'id' => '70000000-0000-0000-0000-000000000003',
            'project_id' => self::PROJECT,
            'drawing_id' => $drawingId,
            'revision_id' => $revisionId,
            'owner_company_id' => self::OWNER_COMPANY,
            'technical_signer_customer_account_id' => self::OWNER_READER,
            'decided_by_customer_account_id' => self::OWNER_READER,
            'decision' => 'approved',
            'reason' => null,
            'source_business_version' => $businessVersion,
            'result_record_version' => 2,
            'command_id' => '71000000-0000-0000-0000-000000000003',
            'command_fingerprint' => hash('sha256', 'm02-design-ceo'),
            'result' => json_encode(['outcome' => 'approved'], JSON_THROW_ON_ERROR),
            'decided_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}

final class UnstatableSiteFieldDrawingStream
{
    public $context;

    public static int $closeCount = 0;

    public function stream_open(string $path, string $mode, int $options): bool
    {
        return true;
    }

    public function stream_stat(): false
    {
        return false;
    }

    public function stream_close(): void
    {
        self::$closeCount++;
    }
}
