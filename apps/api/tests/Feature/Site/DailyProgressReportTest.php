<?php

namespace Tests\Feature\Site;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
            'content' => json_encode(['photoFileVersionIds' => [$photoFileVersionId]], JSON_THROW_ON_ERROR),
            'state' => 'issued',
            'correction_reason' => null,
            'submitted_at' => now(),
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
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'actor_id' => $rivalContractorAccountId, 'action' => 'site.daily-report.photo.download.started']);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $reportId, 'actor_id' => $rivalContractorAccountId, 'action' => 'site.daily-report.photo.download.completed']);
    }
}
