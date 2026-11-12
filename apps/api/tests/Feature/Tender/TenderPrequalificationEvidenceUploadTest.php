<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderPrequalificationEvidenceUploadTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '56000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '56000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '76000000-0000-0000-0000-000000000001';

    private const TENDER_ID = '88000000-0000-0000-0000-000000000001';

    private const REGISTRATION_ID = '89000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_ACCOUNT_ID = '66000000-0000-0000-0000-000000000002';

    private User $contractor;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');

        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $ownerUser = User::factory()->create();
        $this->contractor = User::factory()->create();
        CustomerAccount::query()->create(['id' => '66000000-0000-0000-0000-000000000001', 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Representative', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'user_id' => $this->contractor->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Tender Evidence Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $ownerUser->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-evidence-upload:v1'],
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '96000000-0000-0000-0000-000000000001',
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
        DB::table('tender_packages')->insert([
            'id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'TND-20261026-001',
            'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => '66000000-0000-0000-0000-000000000001',
            'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'publish-evidence-fixture',
            'command_fingerprint' => hash('sha256', 'publish-evidence-fixture'),
            'issued_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => '8a000000-0000-0000-0000-000000000001',
            'tender_package_id' => self::TENDER_ID,
            'initial_deadline' => now()->addDay(),
            'resubmission_deadline' => now()->addDays(2),
            'bid_deadline' => now()->addDays(4),
            'opening_at' => now()->addDays(5),
            'bid_bond_required' => false,
            'bid_bond_requirement_text' => null,
            'required_evidence_kinds' => json_encode(['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'], JSON_THROW_ON_ERROR),
            'required_evidence_formats' => json_encode([
                'companyRegistration' => ['application/pdf'],
                'projectHistory' => ['application/pdf'],
            ], JSON_THROW_ON_ERROR),
            'required_evidence_expiry' => json_encode([
                'companyRegistration' => true,
                'projectHistory' => false,
                'employeeCount' => false,
                'equipment' => false,
                'financialStatements' => false,
                'solvencyLetter' => false,
            ], JSON_THROW_ON_ERROR),
            'configured_by_customer_account_id' => '66000000-0000-0000-0000-000000000001',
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
            'command_id' => 'registration-evidence-fixture',
            'command_fingerprint' => hash('sha256', 'registration-evidence-fixture'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_registered_contracts_manager_uploads_exact_package_configured_evidence_and_retries_idempotently(): void
    {
        Passport::actingAs($this->contractor);
        $url = $this->uploadUrl();
        $headers = ['Idempotency-Key' => 'prequal-upload-success-01'];
        $payload = ['evidence_kind' => 'companyRegistration', 'expires_at' => '2030-06-30', 'file' => UploadedFile::fake()->create('registration.pdf', 32, 'application/pdf')];

        $first = $this->post($url, $payload, $headers)->assertCreated();
        $fileVersionId = $first->json('data.file_version_id');
        self::assertIsString($fileVersionId);
        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $fileVersionId,
            'evidence_kind' => 'companyRegistration',
            'expires_at' => '2030-06-30',
            'scope_tender_id' => self::TENDER_ID,
            'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'owning_record_type' => 'tender.prequalification-evidence',
            'owning_record_id' => self::REGISTRATION_ID,
        ]);

        $this->post($url, $payload, $headers)->assertOk()->assertJsonPath('data.file_version_id', $fileVersionId);
        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.prequalification.evidence-upload', 'tender_package_id' => self::TENDER_ID]);
        $this->assertDatabaseCount('outbox_messages', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_upload_denies_wrong_registration_scope_role_category_or_mime_without_storing_bytes_or_metadata(): void
    {
        Passport::actingAs($this->contractor);
        $url = $this->uploadUrl();
        ScopedAccessGrant::query()->update(['permission_ids' => []]);
        $this->post($url, $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-no-grant'])
            ->assertForbidden();

        ScopedAccessGrant::query()->update(['permission_ids' => ['tender.prequalification.submit'], 'role_id' => 'contractor-estimator']);
        $this->post($url, $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-wrong-role'])
            ->assertForbidden();

        ScopedAccessGrant::query()->update(['permission_ids' => ['tender.prequalification.submit'], 'role_id' => 'contractor-contracts-manager', 'scope_tender_id' => '88000000-0000-0000-0000-000000000099']);
        $this->post($url, $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-wrong-tender'])
            ->assertForbidden();

        ScopedAccessGrant::query()->update(['scope_tender_id' => self::TENDER_ID]);
        $this->post($url, $this->payload('equipment'), ['Idempotency-Key' => 'prequal-upload-unknown-kind'])
            ->assertUnprocessable();
        $this->post($url, ['evidence_kind' => 'companyRegistration', 'file' => UploadedFile::fake()->create('registration.txt', 32, 'text/plain')], ['Idempotency-Key' => 'prequal-upload-wrong-mime'])
            ->assertUnprocessable();

        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_denied_or_cross_company_registration_upload_does_not_create_evidence(): void
    {
        Passport::actingAs($this->contractor);
        $this->post($this->uploadUrl('88000000-0000-0000-0000-000000000099'), $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-wrong-package'])
            ->assertNotFound();

        DB::table('tender_registrations')->where('id', self::REGISTRATION_ID)->update(['company_id' => self::OWNER_COMPANY_ID]);

        $this->post($this->uploadUrl(), $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-other-company'])
            ->assertForbidden();

        DB::table('tender_registrations')->where('id', self::REGISTRATION_ID)->update(['company_id' => self::CONTRACTOR_COMPANY_ID]);
        Company::query()->whereKey(self::CONTRACTOR_COMPANY_ID)->update(['company_types' => ['Consultant']]);
        $this->post($this->uploadUrl(), $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-not-contractor'])
            ->assertForbidden();

        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_upload_denies_and_cleans_staged_file_if_login_identity_disappears_inside_transaction(): void
    {
        Passport::actingAs($this->contractor);
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->delete();
        });

        $this->post($this->uploadUrl(), $this->payload('companyRegistration'), ['Idempotency-Key' => 'prequal-upload-identity-loss'])
            ->assertForbidden();

        self::assertTrue($mappingRemoved, 'The upload must re-check the Contractor identity inside its storage transaction.');
        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_upload_enforces_the_package_expiry_requirement_without_creating_invalid_evidence(): void
    {
        Passport::actingAs($this->contractor);
        $this->post($this->uploadUrl(), [
            'evidence_kind' => 'companyRegistration',
            'file' => UploadedFile::fake()->create('registration-without-expiry.pdf', 32, 'application/pdf'),
        ], ['Idempotency-Key' => 'prequal-upload-expiry-required'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'EVIDENCE_EXPIRY_REQUIRED');
        $this->post($this->uploadUrl(), [
            'evidence_kind' => 'companyRegistration',
            'expires_at' => now()->subDay()->toDateString(),
            'file' => UploadedFile::fake()->create('expired.pdf', 32, 'application/pdf'),
        ], ['Idempotency-Key' => 'prequal-upload-expired'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'EVIDENCE_EXPIRED');
        $this->post($this->uploadUrl(), [
            'evidence_kind' => 'projectHistory',
            'expires_at' => now()->subDay()->toDateString(),
            'file' => UploadedFile::fake()->create('expired-project-history.pdf', 32, 'application/pdf'),
        ], ['Idempotency-Key' => 'prequal-upload-optional-expiry-past'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'EVIDENCE_EXPIRED');

        $this->post($this->uploadUrl(), $this->payload('projectHistory'), ['Idempotency-Key' => 'prequal-upload-expiry-optional'])
            ->assertCreated();
        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertDatabaseHas('controlled_file_versions', [
            'evidence_kind' => 'projectHistory',
            'expires_at' => null,
        ]);
    }

    public function test_reusing_an_upload_idempotency_key_with_different_evidence_conflicts(): void
    {
        Passport::actingAs($this->contractor);
        $url = $this->uploadUrl();
        $headers = ['Idempotency-Key' => 'prequal-upload-conflict-01'];

        $this->post($url, $this->payload('companyRegistration'), $headers)->assertCreated();
        $this->post($url, [
            'evidence_kind' => 'companyRegistration',
            'expires_at' => now()->addYear()->toDateString(),
            'file' => UploadedFile::fake()->create('different.pdf', 32, 'application/pdf'),
        ], $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    private function uploadUrl(?string $tenderId = null, ?string $registrationId = null): string
    {
        return '/api/v1/tenders/'.($tenderId ?? self::TENDER_ID).'/registrations/'.($registrationId ?? self::REGISTRATION_ID).'/commands:upload-prequalification-evidence';
    }

    /** @return array{evidence_kind:string,file:UploadedFile,expires_at?:string} */
    private function payload(string $kind): array
    {
        $payload = ['evidence_kind' => $kind, 'file' => UploadedFile::fake()->create('evidence.pdf', 32, 'application/pdf')];
        if ($kind === 'companyRegistration') {
            $payload['expires_at'] = now()->addYear()->toDateString();
        }

        return $payload;
    }
}
