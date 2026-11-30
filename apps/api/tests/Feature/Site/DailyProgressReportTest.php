<?php

namespace Tests\Feature\Site;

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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DailyProgressReportTest extends TestCase
{
    use RefreshDatabase;

    public function test_daily_report_storage_is_available_for_the_site_module(): void
    {
        self::assertTrue(Schema::hasTable('site_daily_reports'));
        self::assertTrue(Schema::hasTable('site_daily_report_commands'));
    }

    public function test_unappointed_foreign_consultant_cannot_stream_a_pinned_daily_report_photo_or_create_a_delivery_audit(): void
    {
        $ownerCompanyId = 'd1000000-0000-4000-8000-000000000001';
        $contractorCompanyId = 'd1000000-0000-4000-8000-000000000002';
        $foreignConsultantCompanyId = 'd1000000-0000-4000-8000-000000000003';
        $rivalContractorCompanyId = 'd1000000-0000-4000-8000-000000000016';
        $projectId = 'd1000000-0000-4000-8000-000000000004';
        $contractId = 'd1000000-0000-4000-8000-000000000005';
        $reportId = 'd1000000-0000-4000-8000-000000000006';
        $photoFileVersionId = 'd1000000-0000-4000-8000-000000000007';
        $ownerAccountId = 'd1000000-0000-4000-8000-000000000008';
        $reportAuthorAccountId = 'd1000000-0000-4000-8000-000000000009';
        $foreignConsultantAccountId = 'd1000000-0000-4000-8000-000000000010';
        $rivalContractorAccountId = 'd1000000-0000-4000-8000-000000000017';
        $photoBytes = 'synthetic private daily-report photo';

        foreach ([
            [$ownerCompanyId, 'Synthetic Owner', ['Client']],
            [$contractorCompanyId, 'Synthetic Awarded Contractor', ['Contractor']],
            [$foreignConsultantCompanyId, 'Synthetic Unappointed Consultant', ['Consultant']],
            [$rivalContractorCompanyId, 'Synthetic Rival Contractor', ['Contractor']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }

        $owner = User::factory()->create();
        $foreignConsultant = User::factory()->create();
        $rivalContractor = User::factory()->create();
        foreach ([
            [$ownerAccountId, $ownerCompanyId, 'Synthetic Owner Account'],
            [$reportAuthorAccountId, $contractorCompanyId, 'Synthetic Report Author'],
            [$foreignConsultantAccountId, $foreignConsultantCompanyId, 'Synthetic Foreign Consultant'],
            [$rivalContractorAccountId, $rivalContractorCompanyId, 'Synthetic Rival Contractor Site Manager'],
        ] as [$id, $companyId, $label]) {
            CustomerAccount::query()->create(['id' => $id, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        }
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $foreignConsultantAccountId, 'user_id' => $foreignConsultant->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalContractorAccountId, 'user_id' => $rivalContractor->id]);

        Project::query()->create([
            'id' => $projectId,
            'label' => 'Synthetic Daily Photo Scope',
            'owner_company_id' => $ownerCompanyId,
            'creator_customer_user_id' => $owner->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:daily-photo-denial:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => $contractId,
            'project_id' => $projectId,
            'owner_company_id' => $ownerCompanyId,
            'awarded_company_id' => $contractorCompanyId,
            'tender_package_id' => 'd1000000-0000-4000-8000-000000000011',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'd1000000-0000-4000-8000-000000000012', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'd1000000-0000-4000-8000-000000000013',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Available',
            'required_handover_ref' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('site_daily_reports')->insert([
            'id' => $reportId,
            'root_report_id' => null,
            'corrects_report_id' => null,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'contract_business_version' => 1,
            'author_customer_account_id' => $reportAuthorAccountId,
            'author_company_id' => $contractorCompanyId,
            'report_date' => now()->toDateString(),
            'content' => json_encode([
                'weather' => 'Clear', 'labourCount' => 12, 'equipment' => ['Mixer'], 'completedActivities' => ['Pouring'],
                'ongoingActivities' => ['Curing'], 'issues' => [], 'delays' => [], 'photoFileVersionIds' => [$photoFileVersionId],
            ], JSON_THROW_ON_ERROR),
            'state' => 'draft',
            'correction_reason' => null,
            'submitted_at' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$photoFileVersionId,
            'file_version_id' => $photoFileVersionId,
            'file_id' => 'd1000000-0000-4000-8000-000000000014',
            'filename' => 'synthetic-daily-photo.jpg',
            'media_type' => 'image/jpeg',
            'uploader_actor_id' => $reportAuthorAccountId,
            'uploader_company_id' => $contractorCompanyId,
            'server_recorded_at' => now(),
            'object_version_id' => 'object:'.$photoFileVersionId,
            'checksum_sha256' => hash('sha256', $photoBytes),
            'project_id' => $projectId,
            'scope_company_id' => $contractorCompanyId,
            'scope_contract_id' => $contractId,
            'scope_tender_id' => null,
            'owning_record_type' => 'daily-report-photo',
            'owning_record_id' => $reportId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'evidence_kind' => 'daily-report-photo',
            'expires_at' => now()->addYear()->toDateString(),
            'created_at' => now(),
        ]);
        Storage::fake('local');
        Storage::disk('local')->put('controlled-evidence/originals/object:'.$photoFileVersionId, $photoBytes);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000015',
            'customer_account_id' => $foreignConsultantAccountId,
            'company_id' => $foreignConsultantCompanyId,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000018',
            'customer_account_id' => $rivalContractorAccountId,
            'company_id' => $rivalContractorCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        Passport::actingAs($foreignConsultant);
        $response = $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-reports/'.$reportId.'/photos/'.$photoFileVersionId)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'REPORT_PHOTO_NOT_FOUND')
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id']])
            ->assertHeaderMissing('Content-Disposition');

        self::assertStringNotContainsString($photoBytes, $response->getContent());
        self::assertStringNotContainsString($photoFileVersionId, $response->getContent());
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'action' => 'site.daily-report.photo.download.started']);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'action' => 'site.daily-report.photo.download.completed']);

        Passport::actingAs($rivalContractor);
        $rivalResponse = $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-reports/'.$reportId.'/photos/'.$photoFileVersionId)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'REPORT_PHOTO_NOT_FOUND')
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id']])
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length');

        foreach ([$reportId, $photoFileVersionId, 'synthetic-daily-photo.jpg', $photoBytes] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $rivalResponse->getContent());
        }
        $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-report-drafts')->assertNotFound();
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertNotFound();
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'actor_customer_account_id' => $rivalContractorAccountId, 'action' => 'site.daily-report.photo.download.started']);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'actor_customer_account_id' => $rivalContractorAccountId, 'action' => 'site.daily-report.photo.download.completed']);

        $authorUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $reportAuthorAccountId, 'user_id' => $authorUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000019',
            'customer_account_id' => $reportAuthorAccountId,
            'company_id' => $contractorCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000020',
            'customer_account_id' => $reportAuthorAccountId,
            'company_id' => $contractorCompanyId,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['site.daily-report.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $staleDraftId = 'd1000000-0000-4000-8000-000000000021';
        DB::table('site_daily_reports')->insert([
            'id' => $staleDraftId,
            'root_report_id' => null,
            'corrects_report_id' => null,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'contract_business_version' => 2,
            'author_customer_account_id' => $reportAuthorAccountId,
            'author_company_id' => $contractorCompanyId,
            'report_date' => now()->subDay()->toDateString(),
            'content' => json_encode(['photoFileVersionIds' => []], JSON_THROW_ON_ERROR),
            'state' => 'draft',
            'correction_reason' => null,
            'submitted_at' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerAccountId, 'user_id' => $owner->id]);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000022',
            'customer_account_id' => $ownerAccountId,
            'company_id' => $ownerCompanyId,
            'role_id' => 'owner-project-manager',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued', 'draft']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $issuedReportId = 'd1000000-0000-4000-8000-000000000025';
        DB::table('site_daily_reports')->insert([
            'id' => $issuedReportId,
            'root_report_id' => null,
            'corrects_report_id' => null,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'contract_business_version' => 1,
            'author_customer_account_id' => $reportAuthorAccountId,
            'author_company_id' => $contractorCompanyId,
            'report_date' => now()->subDay()->toDateString(),
            'content' => json_encode(['weather' => 'Clear', 'photoFileVersionIds' => []], JSON_THROW_ON_ERROR),
            'state' => 'issued',
            'correction_reason' => null,
            'submitted_at' => now()->subDay(),
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now()->subDay(),
            'updated_at' => now()->subDay(),
        ]);

        Passport::actingAs($authorUser);
        $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-report-drafts')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', $reportId)
            ->assertJsonPath('data.items.0.state', 'draft')
            ->assertJsonMissingPath('data.items.1');
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertOk()
            ->assertJsonPath('data.content.weather', 'Clear')
            ->assertJsonPath('data.content.photoFileVersionIds.0', $photoFileVersionId);
        $this->getJson('/api/v1/site/daily-reports/'.$staleDraftId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertNotFound();
        Passport::actingAs($owner);
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertNotFound();
        $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-report-drafts')->assertNotFound();
        DB::table('execution_appointments')->insert([
            'id' => 'd1000000-0000-4000-8000-000000000026',
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'company_id' => $foreignConsultantCompanyId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->getJson('/api/v1/site/daily-reports/'.$issuedReportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertOk()
            ->assertJsonPath('data.state', 'issued');
        Passport::actingAs($foreignConsultant);
        $this->getJson('/api/v1/site/daily-reports/'.$issuedReportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertOk()
            ->assertJsonPath('data.state', 'issued');

        $otherContractorRoleAccountId = 'd1000000-0000-4000-8000-000000000023';
        $otherContractorRoleUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $otherContractorRoleAccountId,
            'company_id' => $contractorCompanyId,
            'label' => 'Synthetic Contractor Site Manager',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $otherContractorRoleAccountId,
            'user_id' => $otherContractorRoleUser->id,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'd1000000-0000-4000-8000-000000000024',
            'customer_account_id' => $otherContractorRoleAccountId,
            'company_id' => $contractorCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.daily-report.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($otherContractorRoleUser);
        $this->getJson('/api/v1/contracts/'.$contractId.'/site/daily-report-drafts')->assertNotFound();
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.$projectId.'&contractId='.$contractId)
            ->assertNotFound();

        if (! in_array('unstatable-site-daily-report-photo', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-daily-report-photo', UnstatableSiteDailyReportPhotoStream::class);
        }
        UnstatableSiteDailyReportPhotoStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-daily-report-photo://photo', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        Passport::actingAs($authorUser);

        $unstatableResponse = $this->get('/api/v1/contracts/'.$contractId.'/site/daily-reports/'.$reportId.'/photos/'.$photoFileVersionId);

        $unstatableResponse->assertStatus(503)->assertJsonPath('error.code', 'REPORT_PHOTO_UNAVAILABLE')
            ->assertDontSee($photoBytes, false)
            ->assertDontSee('synthetic-daily-photo.jpg', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteDailyReportPhotoStream::$closeCount);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'action' => 'site.daily-report.photo.download.started']);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'action' => 'site.daily-report.photo.download.completed']);
    }
}

final class UnstatableSiteDailyReportPhotoStream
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
