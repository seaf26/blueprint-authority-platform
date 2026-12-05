<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DesignDrawingEvidenceDownloadTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000101';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000102';

    private const RIVAL_COMPANY_ID = '50000000-0000-0000-0000-000000000103';

    private const UNAPPOINTED_COMPANY_ID = '50000000-0000-0000-0000-000000000104';

    private const OWNER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000101';

    private const CONSULTANT_ACCOUNT_ID = '60000000-0000-0000-0000-000000000102';

    private const RIVAL_ACCOUNT_ID = '60000000-0000-0000-0000-000000000103';

    private const UNAPPOINTED_ACCOUNT_ID = '60000000-0000-0000-0000-000000000104';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000101';

    private const DRAWING_ID = '80000000-0000-0000-0000-000000000101';

    private const FIRST_REVISION_ID = '90000000-0000-0000-0000-000000000101';

    private const LATER_REVISION_ID = '90000000-0000-0000-0000-000000000102';

    private const FOREIGN_UPLOADER_REVISION_ID = '90000000-0000-0000-0000-000000000103';

    private const FOREIGN_OWNER_REVISION_ID = '90000000-0000-0000-0000-000000000104';

    private const WRONG_BUSINESS_VERSION_REVISION_ID = '90000000-0000-0000-0000-000000000105';

    private const BAD_CHECKSUM_REVISION_ID = '90000000-0000-0000-0000-000000000106';

    private const FIRST_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000101';

    private const LATER_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000102';

    private const FOREIGN_UPLOADER_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000103';

    private const FOREIGN_OWNER_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000104';

    private const WRONG_BUSINESS_VERSION_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000105';

    private const BAD_CHECKSUM_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000106';

    private const FIRST_OBJECT_VERSION_ID = 'design-revision-object-101';

    private const LATER_OBJECT_VERSION_ID = 'design-revision-object-102';

    private const BAD_CHECKSUM_OBJECT_VERSION_ID = 'design-revision-object-bad-checksum';

    private const FIRST_BYTES = 'synthetic immutable architectural revision A bytes';

    private const LATER_BYTES = 'synthetic immutable architectural revision B bytes';

    private string $passportTestKeyPath;

    private User $owner;

    private User $consultant;

    private User $rival;

    private User $unappointedConsultant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-evidence-download-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        Storage::fake('local');

        $this->createCompany(self::OWNER_COMPANY_ID, 'Client');
        $this->createCompany(self::CONSULTANT_COMPANY_ID, 'Consultant');
        $this->createCompany(self::RIVAL_COMPANY_ID, 'Consultant');
        $this->createCompany(self::UNAPPOINTED_COMPANY_ID, 'Consultant');

        $this->owner = $this->createMappedUser(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'Synthetic Owner Design Reader');
        $this->consultant = $this->createMappedUser(self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'Synthetic Consultant Design Reader');
        $this->rival = $this->createMappedUser(self::RIVAL_ACCOUNT_ID, self::RIVAL_COMPANY_ID, 'Synthetic Rival Design Reader');
        $this->unappointedConsultant = $this->createMappedUser(self::UNAPPOINTED_ACCOUNT_ID, self::UNAPPOINTED_COMPANY_ID, 'Synthetic Unappointed Design Reader');

        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Evidence Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->owner->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:design-evidence-project:v1'],
        ]);
        $this->createDesignReadGrant('b0000000-0000-0000-0000-000000000101', self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-design-reader', ['architectural']);
        $this->createDesignReadGrant('b0000000-0000-0000-0000-000000000102', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'design-reader', ['architectural']);
        $this->createDesignReadGrant('b0000000-0000-0000-0000-000000000104', self::UNAPPOINTED_ACCOUNT_ID, self::UNAPPOINTED_COMPANY_ID, 'design-reader', ['architectural']);
        DesignAppointment::query()->create([
            'id' => 'c0000000-0000-0000-0000-000000000102',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'fixture:design-evidence-appointment',
            'source_ref' => 'fixture:design-evidence-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['design-reader'],
            'record_version' => 1,
        ]);
        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-101',
            'drawing_number_normalized' => 'ARC-101',
            'title' => 'Synthetic Architectural Drawing',
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => 'd0000000-0000-0000-0000-000000000101',
            'command_fingerprint' => hash('sha256', 'synthetic-design-drawing'),
            'registered_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->createRevision(
            self::FIRST_REVISION_ID,
            self::FIRST_FILE_VERSION_ID,
            self::FIRST_OBJECT_VERSION_ID,
            'A',
            1,
            self::FIRST_BYTES,
        );
        $this->createRevision(
            self::LATER_REVISION_ID,
            self::LATER_FILE_VERSION_ID,
            self::LATER_OBJECT_VERSION_ID,
            'B',
            2,
            self::LATER_BYTES,
        );
        $this->createRevision(self::FOREIGN_UPLOADER_REVISION_ID, self::FOREIGN_UPLOADER_FILE_VERSION_ID, 'foreign-uploader-object', 'C', 3, 'synthetic mismatched uploader bytes', ['uploader_company_id' => self::RIVAL_COMPANY_ID]);
        $this->createRevision(self::FOREIGN_OWNER_REVISION_ID, self::FOREIGN_OWNER_FILE_VERSION_ID, 'foreign-owner-object', 'D', 4, 'synthetic mismatched owner bytes', ['owning_record_id' => self::LATER_REVISION_ID]);
        $this->createRevision(self::WRONG_BUSINESS_VERSION_REVISION_ID, self::WRONG_BUSINESS_VERSION_FILE_VERSION_ID, 'wrong-business-version-object', 'E', 5, 'synthetic mismatched business version bytes', ['owning_business_version' => 99]);
        $this->createRevision(self::BAD_CHECKSUM_REVISION_ID, self::BAD_CHECKSUM_FILE_VERSION_ID, self::BAD_CHECKSUM_OBJECT_VERSION_ID, 'F', 6, 'synthetic checksum mismatch bytes', ['checksum_sha256' => str_repeat('0', 64)]);
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_revision_evidence_stream_requires_authentication(): void
    {
        $this->getJson($this->url(self::FIRST_REVISION_ID))->assertUnauthorized();
    }

    public function test_owner_with_current_design_read_authority_streams_only_the_pinned_revision_bytes_and_records_design_audits(): void
    {
        Passport::actingAs($this->owner);

        $response = $this->get($this->url(self::FIRST_REVISION_ID))
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen(self::FIRST_BYTES))
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        self::assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        self::assertSame(self::FIRST_BYTES, $response->streamedContent());
        self::assertNull($response->headers->get('X-Object-Version-Id'));
        self::assertNull($response->headers->get('X-Checksum-Sha256'));
        self::assertNull($response->headers->get('X-Storage-Path'));

        $this->assertDeliveryAudit('design.drawing-revision.evidence.download.started', self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, null);
        $this->assertDeliveryAudit('design.drawing-revision.evidence.download.completed', self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, strlen(self::FIRST_BYTES));
        self::assertSame(0, DB::table('outbox_messages')->count());
    }

    public function test_consultant_with_current_appointment_exact_scope_and_discipline_grant_streams_the_pinned_bytes(): void
    {
        Passport::actingAs($this->consultant);

        $response = $this->get($this->url(self::FIRST_REVISION_ID))->assertOk()->assertStreamed();

        self::assertSame(self::FIRST_BYTES, $response->streamedContent());
        $this->assertDeliveryAudit('design.drawing-revision.evidence.download.started', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, null);
        $this->assertDeliveryAudit('design.drawing-revision.evidence.download.completed', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, strlen(self::FIRST_BYTES));
    }

    public function test_earlier_revision_streams_its_own_original_bytes_after_a_later_revision_exists(): void
    {
        Passport::actingAs($this->owner);

        $response = $this->get($this->url(self::FIRST_REVISION_ID))->assertOk()->assertStreamed();

        $bytes = $response->streamedContent();
        self::assertSame(self::FIRST_BYTES, $bytes);
        self::assertNotSame(self::LATER_BYTES, $bytes);
    }

    public function test_approved_revision_still_streams_the_file_attached_before_review_advanced_its_business_version(): void
    {
        // The technical sign-off and CEO decision advance the revision's business version after the file was
        // attached; the exact file stays owned by the version recorded on the submission of that same file.
        $this->advanceAfterSubmission(self::FIRST_REVISION_ID, self::FIRST_FILE_VERSION_ID, 1, 2);
        Passport::actingAs($this->owner);

        $response = $this->get($this->url(self::FIRST_REVISION_ID))->assertOk()->assertStreamed();

        self::assertSame(self::FIRST_BYTES, $response->streamedContent());
    }

    public function test_a_submission_of_another_file_never_unlocks_an_advanced_revision(): void
    {
        $this->advanceAfterSubmission(self::FIRST_REVISION_ID, self::LATER_FILE_VERSION_ID, 1, 2);
        Passport::actingAs($this->owner);

        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));
        self::assertSame(0, DB::table('design_audits')->where('record_id', self::FIRST_REVISION_ID)->count());
    }

    public function test_guessed_foreign_and_mismatched_revision_evidence_records_are_non_disclosing_and_unaudited(): void
    {
        Passport::actingAs($this->owner);

        $this->assertInaccessible($this->getJson($this->url('90000000-0000-0000-0000-000000000199')));
        $this->assertInaccessible($this->getJson('/api/v1/projects/70000000-0000-0000-0000-000000000199/design/drawings/'.self::DRAWING_ID.'/revisions/'.self::FIRST_REVISION_ID.'/evidence'));
        $this->assertInaccessible($this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/80000000-0000-0000-0000-000000000199/revisions/'.self::FIRST_REVISION_ID.'/evidence'));
        $this->assertInaccessible($this->getJson($this->url(self::FOREIGN_UPLOADER_REVISION_ID)));
        $this->assertInaccessible($this->getJson($this->url(self::FOREIGN_OWNER_REVISION_ID)));
        $this->assertInaccessible($this->getJson($this->url(self::WRONG_BUSINESS_VERSION_REVISION_ID)));

        self::assertSame(0, DB::table('design_audits')->whereIn('action', [
            'design.drawing-revision.evidence.download.started',
            'design.drawing-revision.evidence.download.completed',
        ])->count());
    }

    public function test_revoked_or_expired_design_read_authority_cannot_stream_evidence(): void
    {
        Passport::actingAs($this->consultant);
        ScopedAccessGrant::query()->whereKey('b0000000-0000-0000-0000-000000000102')->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));

        ScopedAccessGrant::query()->whereKey('b0000000-0000-0000-0000-000000000102')->update(['status' => 'active', 'revoked_at' => null, 'effective_until' => now()]);
        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));
        self::assertSame(0, DB::table('design_audits')->where('record_id', self::FIRST_REVISION_ID)->count());
    }

    public function test_consultants_without_a_current_appointment_or_matching_discipline_and_rival_companies_cannot_stream_evidence(): void
    {
        Passport::actingAs($this->unappointedConsultant);
        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));

        Passport::actingAs($this->consultant);
        ScopedAccessGrant::query()->whereKey('b0000000-0000-0000-0000-000000000102')->update([
            'context' => json_encode(['phase' => 'Design', 'designDisciplines' => ['structural']], JSON_THROW_ON_ERROR),
        ]);
        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));

        Passport::actingAs($this->rival);
        $this->assertInaccessible($this->getJson($this->url(self::FIRST_REVISION_ID)));
        self::assertSame(0, DB::table('design_audits')->where('record_id', self::FIRST_REVISION_ID)->count());
    }

    public function test_missing_or_checksum_mismatched_private_bytes_are_non_disclosing_and_never_complete_delivery_audits(): void
    {
        Passport::actingAs($this->owner);
        Storage::disk('local')->delete('controlled-evidence/originals/'.self::FIRST_OBJECT_VERSION_ID);

        $this->assertUnavailable($this->getJson($this->url(self::FIRST_REVISION_ID)));
        self::assertSame(0, DB::table('design_audits')->where('record_id', self::FIRST_REVISION_ID)->count());

        $this->assertUnavailable($this->getJson($this->url(self::BAD_CHECKSUM_REVISION_ID)));
        self::assertSame(0, DB::table('design_audits')->where('record_id', self::BAD_CHECKSUM_REVISION_ID)->count());
    }

    private function createCompany(string $id, string $type): void
    {
        Company::query()->create([
            'id' => $id,
            'label' => 'Synthetic '.$type.' Company '.substr($id, -3),
            'company_types' => [$type],
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    private function createMappedUser(string $accountId, string $companyId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => $label,
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $accountId,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    /** @param list<string> $disciplines */
    private function createDesignReadGrant(string $id, string $accountId, string $companyId, string $roleId, array $disciplines): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => ['design.workspace.read'],
            'context' => ['phase' => 'Design', 'designDisciplines' => $disciplines],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function createRevision(
        string $revisionId,
        string $fileVersionId,
        string $objectVersionId,
        string $revisionCode,
        int $businessVersion,
        string $bytes,
        array $metadataOverrides = [],
    ): void {
        DB::table('design_drawing_revisions')->insert([
            'id' => $revisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'architectural',
            'revision_code' => $revisionCode,
            'revision_code_normalized' => $revisionCode,
            'file_version_id' => $fileVersionId,
            'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => $businessVersion,
            'command_id' => 'd0000000-0000-0000-0000-'.substr($revisionId, -12),
            'command_fingerprint' => hash('sha256', 'synthetic-design-revision-'.$revisionCode),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert(array_merge([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileVersionId,
            'filename' => 'synthetic-design-revision-'.$revisionCode.'.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => $objectVersionId,
            'checksum_sha256' => hash('sha256', $bytes),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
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
        ], $metadataOverrides));
        Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $bytes);
    }

    private function advanceAfterSubmission(string $revisionId, string $submittedFileVersionId, int $submittedVersion, int $currentVersion): void
    {
        DB::table('design_drawing_submissions')->insert([
            'id' => 'c0000000-0000-0000-0000-'.substr($revisionId, -12),
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'revision_id' => $revisionId,
            'file_version_id' => $submittedFileVersionId,
            'business_version' => $submittedVersion,
            'expected_concurrency_version' => 1,
            'submitted_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_reference' => 'consultant-discipline-engineer',
            'command_id' => 'c1000000-0000-0000-0000-'.substr($revisionId, -12),
            'command_fingerprint' => hash('sha256', 'synthetic-submission-'.$revisionId),
            'result_id' => 'c2000000-0000-0000-0000-'.substr($revisionId, -12),
            'event_id' => 'c3000000-0000-0000-0000-'.substr($revisionId, -12),
            'submitted_at' => now(),
        ]);
        DB::table('design_drawing_revisions')->where('id', $revisionId)->update([
            'status' => 'approved',
            'business_revision' => $currentVersion,
            'record_version' => 3,
        ]);
    }

    private function url(string $revisionId): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions/'.$revisionId.'/evidence';
    }

    private function assertInaccessible(TestResponse $response): void
    {
        $response->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_REVISION_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_path');
        $response->assertDontSee(self::FIRST_BYTES, false);
        $response->assertDontSee(self::LATER_BYTES, false);
    }

    private function assertUnavailable(TestResponse $response): void
    {
        $response->assertStatus(503)
            ->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_path');
        $response->assertDontSee(self::FIRST_BYTES, false);
    }

    private function assertDeliveryAudit(string $action, string $accountId, string $companyId, ?int $bytesSent): void
    {
        $audit = DB::table('design_audits')
            ->where('action', $action)
            ->where('record_id', self::FIRST_REVISION_ID)
            ->first();

        self::assertNotNull($audit);
        self::assertSame($accountId, $audit->actor_customer_account_id);
        self::assertSame($companyId, $audit->company_id);
        self::assertSame(self::PROJECT_ID, $audit->project_id);
        $metadata = json_decode($audit->metadata, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(self::DRAWING_ID, $metadata['drawingId']);
        self::assertSame(self::FIRST_REVISION_ID, $metadata['revisionId']);
        self::assertSame(self::FIRST_FILE_VERSION_ID, $metadata['fileVersionId']);
        self::assertSame(1, $metadata['businessVersion']);
        if ($bytesSent === null) {
            self::assertArrayNotHasKey('bytesSent', $metadata);
        } else {
            self::assertSame($bytesSent, $metadata['bytesSent']);
        }
    }
}
