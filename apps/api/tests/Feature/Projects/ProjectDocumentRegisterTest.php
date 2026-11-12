<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ProjectDocumentRegisterTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '8f000000-0000-4000-8000-000000000001';

    private const PROJECT_ID = '8f000000-0000-4000-8000-000000000002';

    private const OWNER_ACCOUNT_ID = '8f000000-0000-4000-8000-000000000003';

    private const DOCUMENT_ID = '8f000000-0000-4000-8000-000000000004';

    private const COMMAND_ID = '8f000000-0000-4000-8000-000000000005';

    private const RIVAL_COMPANY_ID = '8f000000-0000-4000-8000-000000000007';

    private const RIVAL_PROJECT_ID = '8f000000-0000-4000-8000-000000000008';

    private const RIVAL_ACCOUNT_ID = '8f000000-0000-4000-8000-000000000009';

    private const RIVAL_GRANT_ID = '8f000000-0000-4000-8000-000000000010';

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->owner = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::OWNER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Procurement Manager',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::OWNER_ACCOUNT_ID,
            'user_id' => $this->owner->id,
        ]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Project Documents',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->owner->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-document-register:v1'],
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '8f000000-0000-4000-8000-000000000006',
            'customer_account_id' => self::OWNER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-procurement-manager',
            'permission_ids' => ['tender.publish'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    public function test_project_tender_publisher_uploads_and_lists_an_exact_private_boq_version(): void
    {
        Passport::actingAs($this->owner);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/documents')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $uploaded = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), [
            'Accept' => 'application/json',
        ])->assertCreated()
            ->assertJsonPath('data.id', self::DOCUMENT_ID)
            ->assertJsonPath('data.kind', 'boq')
            ->assertJsonPath('data.title', 'Bill of quantities')
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.file_version.filename', 'boq-v1.pdf')
            ->assertJsonMissingPath('data.file_version.object_version_id')
            ->assertJsonMissingPath('data.file_version.checksum_sha256')
            ->assertJsonMissingPath('data.file_version.storage_key');
        $fileVersionId = $uploaded->json('data.file_version.file_version_id');

        $this->assertDatabaseHas('project_documents', [
            'id' => self::DOCUMENT_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'document_kind' => 'boq',
            'title' => 'Bill of quantities',
        ]);
        $this->assertDatabaseCount('project_document_versions', 1);
        $this->assertDatabaseCount('controlled_file_versions', 1);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/documents')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', self::DOCUMENT_ID)
            ->assertJsonPath('data.0.file_version_id', $fileVersionId)
            ->assertJsonMissingPath('data.0.object_version_id')
            ->assertJsonMissingPath('data.0.checksum_sha256');
    }

    public function test_project_tender_publisher_can_register_an_exact_penalty_rules_document_version(): void
    {
        Passport::actingAs($this->owner);
        $payload = $this->uploadPayload();
        $payload['kind'] = 'penaltyRules';
        $payload['title'] = 'Owner-approved penalty rules';

        $uploaded = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.kind', 'penaltyRules')
            ->assertJsonPath('data.title', 'Owner-approved penalty rules');

        $fileVersionId = $uploaded->json('data.file_version.file_version_id');
        $this->assertDatabaseHas('project_documents', [
            'id' => self::DOCUMENT_ID,
            'project_id' => self::PROJECT_ID,
            'document_kind' => 'penaltyRules',
        ]);
        $this->assertDatabaseHas('project_document_versions', [
            'project_document_id' => self::DOCUMENT_ID,
            'business_version' => 1,
            'file_version_id' => $fileVersionId,
        ]);
    }

    public function test_project_tender_publisher_streams_only_the_registered_exact_document_version(): void
    {
        Passport::actingAs($this->owner);
        $upload = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertCreated();
        $fileVersionId = $upload->json('data.file_version.file_version_id');

        $response = $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/1/files/'.$fileVersionId.'/content');

        $response->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen('synthetic BOQ contents'))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertStreamedContent('synthetic BOQ contents');
        $this->assertDatabaseHas('project_document_content_delivery_audits', [
            'event_type' => 'started', 'file_version_id' => $fileVersionId,
            'project_id' => self::PROJECT_ID, 'document_id' => self::DOCUMENT_ID,
            'document_business_version' => 1, 'actor_user_id' => $this->owner->id,
            'actor_customer_account_id' => self::OWNER_ACCOUNT_ID, 'company_id' => self::OWNER_COMPANY_ID,
        ]);
        $this->assertDatabaseHas('project_document_content_delivery_audits', [
            'event_type' => 'completed', 'file_version_id' => $fileVersionId,
            'project_id' => self::PROJECT_ID, 'document_id' => self::DOCUMENT_ID,
            'document_business_version' => 1, 'bytes_sent' => strlen('synthetic BOQ contents'),
        ]);
        $this->assertDatabaseCount('project_document_content_delivery_audits', 2);
    }

    public function test_project_document_stream_reports_unavailable_storage_without_starting_a_delivery(): void
    {
        Passport::actingAs($this->owner);
        $upload = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertCreated();
        $fileVersionId = $upload->json('data.file_version.file_version_id');
        $objectVersionId = DB::table('controlled_file_versions')
            ->where('file_version_id', $fileVersionId)
            ->value('object_version_id');
        Storage::disk('local')->delete('controlled-evidence/originals/'.$objectVersionId);

        $response = $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/1/files/'.$fileVersionId.'/content');

        $response->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options')
            ->assertHeaderMissing('Cache-Control')
            ->assertHeaderMissing('Pragma')
            ->assertDontSee('synthetic BOQ contents')
            ->assertDontSee($objectVersionId);
        $this->assertStringNotContainsString($objectVersionId, json_encode($response->headers->all(), JSON_THROW_ON_ERROR));
        $this->assertDatabaseCount('project_document_content_delivery_audits', 0);
    }

    public function test_project_document_stream_rejects_mismatched_document_and_business_versions(): void
    {
        Passport::actingAs($this->owner);
        $upload = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertCreated();
        $fileVersionId = $upload->json('data.file_version.file_version_id');

        $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/8f000000-0000-4000-8000-000000000011/versions/1/files/'.$fileVersionId.'/content')
            ->assertNotFound();
        $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/2/files/'.$fileVersionId.'/content')
            ->assertNotFound();
        $this->assertDatabaseCount('project_document_content_delivery_audits', 0);
    }

    public function test_project_document_stream_denies_guessed_file_ids_across_company_scopes(): void
    {
        Passport::actingAs($this->owner);
        $upload = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertCreated();
        $fileVersionId = $upload->json('data.file_version.file_version_id');
        [$rival] = $this->createRivalProjectOwner();
        Passport::actingAs($rival);

        $this->get('/api/v1/projects/'.self::RIVAL_PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/1/files/'.$fileVersionId.'/content')
            ->assertNotFound();
        $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/1/files/'.$fileVersionId.'/content')
            ->assertNotFound();
        $this->assertDatabaseCount('project_document_content_delivery_audits', 0);
    }

    public function test_project_document_stream_rechecks_current_authority_after_grant_revocation(): void
    {
        Passport::actingAs($this->owner);
        $upload = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertCreated();
        $fileVersionId = $upload->json('data.file_version.file_version_id');

        ScopedAccessGrant::query()->whereKey('8f000000-0000-4000-8000-000000000006')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
            'permission_ids' => [],
        ]);

        $response = $this->get('/api/v1/projects/'.self::PROJECT_ID.'/documents/'.self::DOCUMENT_ID.'/versions/1/files/'.$fileVersionId.'/content');

        $response->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_DOCUMENT_NOT_FOUND')
            ->assertHeaderMissing('Content-Disposition')
            ->assertDontSee('synthetic BOQ contents');
        $this->assertDatabaseCount('project_document_content_delivery_audits', 0);
    }

    public function test_identical_document_upload_retry_returns_the_same_registered_version(): void
    {
        Passport::actingAs($this->owner);
        $payload = $this->uploadPayload();

        $first = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertCreated();
        $versionId = $first->json('data.file_version.file_version_id');

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.file_version.file_version_id', $versionId);

        $this->assertDatabaseCount('project_documents', 1);
        $this->assertDatabaseCount('project_document_versions', 1);
        $this->assertDatabaseCount('controlled_file_versions', 1);

        $changedTitle = $this->uploadPayload();
        $changedTitle['title'] = 'Different title under same command';
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $changedTitle, ['Accept' => 'application/json'])
            ->assertConflict();
        $this->assertDatabaseCount('project_documents', 1);
        $this->assertDatabaseCount('project_document_versions', 1);
    }

    public function test_new_document_revision_appends_and_marks_only_the_exact_latest_version_current(): void
    {
        Passport::actingAs($this->owner);
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])->assertCreated();
        $payload = $this->uploadPayload();
        $payload['commandId'] = '8f000000-0000-4000-8000-000000000007';
        $payload['expectedVersion'] = 1;
        $payload['file'] = UploadedFile::fake()->createWithContent('boq-v2.pdf', 'synthetic revised BOQ contents');

        $second = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.version', 2);

        $this->assertDatabaseCount('project_document_versions', 2);
        $this->assertDatabaseCount('controlled_file_versions', 2);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/documents')
            ->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.is_current', false)
            ->assertJsonPath('data.1.is_current', true)
            ->assertJsonPath('data.1.file_version_id', $second->json('data.file_version.file_version_id'));
    }

    public function test_document_identity_and_exact_version_rows_are_database_immutable(): void
    {
        Passport::actingAs($this->owner);
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])->assertCreated();
        try {
            DB::table('project_documents')->where('id', self::DOCUMENT_ID)->update(['title' => 'Rewritten']);
            self::fail('Expected the document identity trigger to reject a rewrite.');
        } catch (QueryException) {
            self::assertDatabaseHas('project_documents', ['id' => self::DOCUMENT_ID, 'title' => 'Bill of quantities']);
        }
        try {
            DB::table('project_document_versions')->where('project_document_id', self::DOCUMENT_ID)->update(['business_version' => 2]);
            self::fail('Expected the exact version trigger to reject a rewrite.');
        } catch (QueryException) {
            self::assertDatabaseHas('project_document_versions', ['project_document_id' => self::DOCUMENT_ID, 'business_version' => 1]);
        }
    }

    public function test_project_document_upload_rejects_unlisted_kind_and_unknown_fields(): void
    {
        Passport::actingAs($this->owner);
        $payload = $this->uploadPayload();
        $payload['kind'] = 'penalty-rules';

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('project_documents', 0);

        $payload = $this->uploadPayload();
        $payload['owner_company_id'] = self::OWNER_COMPANY_ID;
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $payload, ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('project_documents', 0);
    }

    public function test_project_document_list_and_upload_require_current_project_tender_grant(): void
    {
        Passport::actingAs($this->owner);
        ScopedAccessGrant::query()->whereKey('8f000000-0000-4000-8000-000000000006')->update(['permission_ids' => []]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/documents')->assertForbidden();
        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/documents', $this->uploadPayload(), ['Accept' => 'application/json'])
            ->assertForbidden();
        $this->assertDatabaseCount('project_documents', 0);
        $this->assertDatabaseCount('controlled_file_versions', 0);
    }

    /** @return array<string, mixed> */
    private function uploadPayload(): array
    {
        return [
            'commandId' => self::COMMAND_ID,
            'documentId' => self::DOCUMENT_ID,
            'kind' => 'boq',
            'title' => 'Bill of quantities',
            'file' => UploadedFile::fake()->createWithContent('boq-v1.pdf', 'synthetic BOQ contents'),
        ];
    }

    /** @return array{0:User,1:Project} */
    private function createRivalProjectOwner(): array
    {
        Company::query()->create([
            'id' => self::RIVAL_COMPANY_ID, 'label' => 'Synthetic Rival', 'company_types' => ['Client'],
            'status' => 'active', 'record_version' => 1,
        ]);
        $rival = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::RIVAL_ACCOUNT_ID, 'company_id' => self::RIVAL_COMPANY_ID,
            'label' => 'Synthetic Rival Procurement Manager', 'status' => 'active', 'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::RIVAL_ACCOUNT_ID, 'user_id' => $rival->id,
        ]);
        $project = Project::query()->create([
            'id' => self::RIVAL_PROJECT_ID, 'label' => 'Synthetic Rival Project',
            'owner_company_id' => self::RIVAL_COMPANY_ID, 'creator_customer_user_id' => $rival->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1,
            'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:project-document-register:rival-v1'],
        ]);
        ScopedAccessGrant::query()->create([
            'id' => self::RIVAL_GRANT_ID, 'customer_account_id' => self::RIVAL_ACCOUNT_ID,
            'company_id' => self::RIVAL_COMPANY_ID, 'role_id' => 'owner-procurement-manager',
            'permission_ids' => ['tender.publish'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::RIVAL_PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::RIVAL_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        return [$rival, $project];
    }
}
