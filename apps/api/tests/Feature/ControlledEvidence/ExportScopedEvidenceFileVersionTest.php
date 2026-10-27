<?php

namespace Tests\Feature\ControlledEvidence;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceExportRequest;
use App\Modules\ControlledEvidence\Services\ExportScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ExportScopedEvidenceFileVersionTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT_A = '20000000-0000-4000-8000-000000000001';

    private const PROJECT_B = '20000000-0000-4000-8000-000000000002';

    private const COMPANY_A = '30000000-0000-0000-0000-000000000001';

    private const COMPANY_B = '30000000-0000-0000-0000-000000000002';

    private const ACCOUNT_A = '50000000-0000-4000-8000-000000000001';

    private const ACCOUNT_B = '50000000-0000-4000-8000-000000000002';

    private const CONTRACT_A = '22000000-0000-0000-0000-000000000001';

    private const RECORD_A = '19000000-0000-4000-8000-000000000201';

    private string $passportTestKeyPath;

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-test-'.bin2hex(random_bytes(16));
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

    public function test_current_company_grant_resolves_only_the_requested_exact_version(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $versionId = '19000000-0000-4000-8000-000000000001';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, self::RECORD_A, 1);

        $resolved = $this->service()->resolve($this->request($versionId));

        self::assertNotNull($resolved);
        self::assertSame($versionId, $resolved->id);
        self::assertSame(self::PROJECT_A, $resolved->evidenceRef['scope']['projectId']);
        self::assertArrayNotHasKey('url', $resolved->toArray());
        self::assertArrayNotHasKey('storageKey', $resolved->toArray());
    }

    public function test_guessed_foreign_company_version_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $foreignVersionId = '19000000-0000-4000-8000-000000000002';
        $this->createFileVersion($foreignVersionId, self::PROJECT_A, self::COMPANY_B, self::RECORD_A, 1);

        self::assertNull($this->service()->resolve($this->request($foreignVersionId)));
    }

    public function test_guessed_foreign_project_version_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $foreignVersionId = '19000000-0000-4000-8000-000000000003';
        $this->createFileVersion($foreignVersionId, self::PROJECT_B, self::COMPANY_A, self::RECORD_A, 1);

        self::assertNull($this->service()->resolve($this->request($foreignVersionId)));
    }

    public function test_guessed_version_for_another_business_version_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $versionId = '19000000-0000-4000-8000-000000000004';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, self::RECORD_A, 2);

        self::assertNull($this->service()->resolve($this->request($versionId, businessVersion: 1)));
    }

    public function test_guessed_version_for_another_record_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $versionId = '19000000-0000-4000-8000-000000000007';
        $otherRecordId = '19000000-0000-4000-8000-000000000202';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, $otherRecordId, 1);

        self::assertNull($this->service()->resolve($this->request($versionId)));
    }

    public function test_guessed_version_for_another_contract_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $versionId = '19000000-0000-4000-8000-000000000008';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, self::RECORD_A, 1);

        $request = new ScopedEvidenceExportRequest(
            projectId: self::PROJECT_A,
            fileVersionId: $versionId,
            owningRecordType: 'design-drawing-revision',
            owningRecordId: self::RECORD_A,
            businessVersion: 1,
            contractId: '22000000-0000-0000-0000-000000000002',
        );

        self::assertNull($this->service()->resolve($request));
    }

    public function test_revoked_export_grant_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $grant = $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A);
        $versionId = '19000000-0000-4000-8000-000000000005';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, self::RECORD_A, 1);
        $grant->forceFill(['revoked_at' => now(), 'status' => 'revoked'])->save();

        self::assertNull($this->service()->resolve($this->request($versionId)));
    }

    public function test_expired_export_grant_returns_no_metadata(): void
    {
        $this->actingAsCompanyA();
        $this->createExportGrant(self::ACCOUNT_A, self::COMPANY_A, self::PROJECT_A, now()->subSecond());
        $versionId = '19000000-0000-4000-8000-000000000006';
        $this->createFileVersion($versionId, self::PROJECT_A, self::COMPANY_A, self::RECORD_A, 1);

        self::assertNull($this->service()->resolve($this->request($versionId)));
    }

    private function service(): ExportScopedEvidenceFileVersion
    {
        return $this->app->make(ExportScopedEvidenceFileVersion::class);
    }

    private function request(string $fileVersionId, int $businessVersion = 1): ScopedEvidenceExportRequest
    {
        return new ScopedEvidenceExportRequest(
            projectId: self::PROJECT_A,
            fileVersionId: $fileVersionId,
            owningRecordType: 'design-drawing-revision',
            owningRecordId: self::RECORD_A,
            businessVersion: $businessVersion,
            contractId: self::CONTRACT_A,
        );
    }

    private function actingAsCompanyA(): void
    {
        $user = User::factory()->create();
        $this->createCompany(self::COMPANY_A);
        $this->createCompany(self::COMPANY_B);
        CustomerAccount::query()->create([
            'id' => self::ACCOUNT_A,
            'company_id' => self::COMPANY_A,
            'label' => 'Synthetic Company A Exporter',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::ACCOUNT_B,
            'company_id' => self::COMPANY_B,
            'label' => 'Synthetic Company B Exporter',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::ACCOUNT_A,
            'user_id' => $user->id,
        ]);

        Passport::actingAs($user, ['token.scope.not.used.for.authorisation']);
    }

    private function createCompany(string $id): void
    {
        Company::query()->create([
            'id' => $id,
            'label' => 'Synthetic '.substr($id, -1),
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    private function createExportGrant(
        string $accountId,
        string $companyId,
        string $projectId,
        ?\DateTimeInterface $effectiveUntil = null,
    ): ScopedAccessGrant {
        return ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-'.str_pad((string) (ScopedAccessGrant::query()->count() + 1), 12, '0', STR_PAD_LEFT),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => 'owner-auditor',
            'permission_ids' => ['design.evidence.export'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_A,
            'effective_from' => now()->subMinute(),
            'effective_until' => $effectiveUntil ?? now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function createFileVersion(string $fileVersionId, string $projectId, string $scopeCompanyId, string $recordId, int $businessVersion): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => '19000000-0000-4000-8000-'.substr($fileVersionId, -12),
            'filename' => 'private-export-source.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => self::ACCOUNT_B,
            'uploader_company_id' => $scopeCompanyId,
            'server_recorded_at' => '2026-10-26 09:00:00',
            'object_version_id' => 'object.'.$fileVersionId,
            'checksum_sha256' => str_repeat('a', 64),
            'project_id' => $projectId,
            'scope_company_id' => $scopeCompanyId,
            'scope_contract_id' => self::CONTRACT_A,
            'scope_tender_id' => null,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => $recordId,
            'owning_business_version' => $businessVersion,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
    }
}
