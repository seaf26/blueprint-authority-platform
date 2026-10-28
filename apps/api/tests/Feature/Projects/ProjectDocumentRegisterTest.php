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
}
