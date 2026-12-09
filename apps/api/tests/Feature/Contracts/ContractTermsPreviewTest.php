<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\Contracts\Services\DownloadContractTerms;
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
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ContractTermsPreviewTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '55000000-0000-0000-0000-000000000191';

    private const CONTRACTOR = '55000000-0000-0000-0000-000000000192';

    private const PROJECT = '75000000-0000-0000-0000-000000000191';

    private const CONTRACT = '76000000-0000-0000-0000-000000000191';

    private const ACCOUNT = '65000000-0000-0000-0000-000000000191';

    private const TERMS = '79000000-0000-0000-0000-000000000191';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->user = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $this->user->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic terms project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->user->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:contract-terms-preview:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '78000000-0000-0000-0000-000000000191',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000192', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => self::TERMS, 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000191', 'customer_account_id' => self::ACCOUNT,
            'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'terms-preview-metadata-v1', 'file_version_id' => self::TERMS, 'file_id' => '79000000-0000-0000-0000-000000000192',
            'filename' => 'accepted-terms.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => (string) $this->user->id,
            'uploader_company_id' => self::CONTRACTOR, 'server_recorded_at' => now(), 'object_version_id' => 'terms-object-v1',
            'checksum_sha256' => hash('sha256', 'synthetic terms'), 'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR,
            'scope_contract_id' => self::CONTRACT, 'scope_tender_id' => null, 'owning_record_type' => 'contract-terms',
            'owning_record_id' => self::CONTRACT, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                if ($objectVersionId !== 'terms-object-v1' || ! hash_equals(hash('sha256', 'synthetic terms'), $expectedChecksumSha256)) {
                    return false;
                }
                $stream = fopen('php://temp', 'r+');
                fwrite($stream, 'synthetic terms');
                rewind($stream);

                return $stream;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
    }

    public function test_contract_read_streams_only_the_terms_version_pinned_by_that_contract(): void
    {
        Passport::actingAs($this->user);
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/terms/content')
            ->assertOk()->assertStreamed()->assertHeader('Content-Length', (string) strlen('synthetic terms'))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertStreamedContent('synthetic terms');
        self::assertSame(2, DB::table('controlled_scoped_file_delivery_audits')->where('file_version_id', self::TERMS)->count());
    }

    public function test_head_contract_terms_stream_closes_private_stream_without_recording_completion(): void
    {
        $store = new class implements PrivateEvidenceObjectStore
        {
            public mixed $openedStream = null;

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                $this->openedStream = fopen('php://temp', 'r+');
                fwrite($this->openedStream, 'synthetic terms');
                rewind($this->openedStream);

                return $this->openedStream;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        };
        $this->app->instance(PrivateEvidenceObjectStore::class, $store);
        Passport::actingAs($this->user);

        $response = $this->head('/api/v1/contracts/'.self::CONTRACT.'/terms/content');

        $response->assertOk()
            ->assertHeader('Content-Length', (string) strlen('synthetic terms'))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame('', $response->getContent());
        self::assertFalse(is_resource($store->openedStream));
        self::assertSame(1, DB::table('controlled_scoped_file_delivery_audits')
            ->where('file_version_id', self::TERMS)->where('event_type', 'started')->count());
        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')
            ->where('file_version_id', self::TERMS)->where('event_type', 'completed')->count());
    }

    public function test_private_object_open_failure_returns_retryable_unavailable_without_delivery_audit(): void
    {
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return false;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        Passport::actingAs($this->user);

        $this->get('/api/v1/contracts/'.self::CONTRACT.'/terms/content')
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.retryable', true);

        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')->count());
    }

    public function test_checksum_mismatch_returns_retryable_unavailable_without_delivery_audit(): void
    {
        // File version rows are database-immutable, so simulate a damaged stored file
        // the way the real store reports it: opening fails the checksum check.
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return false;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        Passport::actingAs($this->user);

        $this->get('/api/v1/contracts/'.self::CONTRACT.'/terms/content')
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.retryable', true);

        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')
            ->whereIn('event_type', ['started', 'completed'])
            ->count());
    }

    public function test_missing_or_wrong_project_contract_and_terms_linkage_fail_closed(): void
    {
        $wrongProjectVersion = '79000000-0000-0000-0000-000000000193';
        $this->addTermsVersion($wrongProjectVersion, '75000000-0000-0000-0000-000000000192', self::CONTRACT, 1);
        DB::table('contracts')->where('id', self::CONTRACT)->update(['terms_file_version_id' => $wrongProjectVersion]);
        $response = app(DownloadContractTerms::class)->execute($this->user, self::CONTRACT);
        self::assertSame('inaccessible', $response['status']);
        DB::table('contracts')->where('id', self::CONTRACT)->update(['terms_file_version_id' => '79000000-0000-0000-0000-000000000194']);
        self::assertSame('inaccessible', app(DownloadContractTerms::class)->execute($this->user, self::CONTRACT)['status']);
        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')->count());
    }

    public function test_stale_business_version_and_file_scoped_to_another_contract_fail_closed(): void
    {
        $staleVersion = '79000000-0000-0000-0000-000000000195';
        $this->addTermsVersion($staleVersion, self::PROJECT, self::CONTRACT, 2);
        DB::table('contracts')->where('id', self::CONTRACT)->update(['terms_file_version_id' => $staleVersion]);
        self::assertSame('inaccessible', app(DownloadContractTerms::class)->execute($this->user, self::CONTRACT)['status']);
        $wrongContractVersion = '79000000-0000-0000-0000-000000000196';
        $this->addTermsVersion($wrongContractVersion, self::PROJECT, '76000000-0000-0000-0000-000000000192', 1);
        DB::table('contracts')->where('id', self::CONTRACT)->update(['terms_file_version_id' => $wrongContractVersion]);
        self::assertSame('inaccessible', app(DownloadContractTerms::class)->execute($this->user, self::CONTRACT)['status']);
        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')->count());
    }

    public function test_revoked_contract_read_scope_cannot_stream_terms(): void
    {
        DB::table('scoped_access_grants')->where('scope_contract_id', self::CONTRACT)->update(['status' => 'revoked', 'revoked_at' => now()]);
        self::assertSame('inaccessible', app(DownloadContractTerms::class)->execute($this->user, self::CONTRACT)['status']);
        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')->count());
    }

    public function test_rival_contractor_cannot_guess_the_terms_stream_with_a_grant_shaped_contract_read(): void
    {
        $rivalCompanyId = '55000000-0000-0000-0000-000000000193';
        $rivalAccountId = '65000000-0000-0000-0000-000000000193';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000193', 'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($rivalUser);
        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/terms/content');

        $response->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');
        self::assertNull($response->headers->get('Content-Disposition'));
        self::assertNull($response->headers->get('Content-Length'));
        self::assertNotSame('application/pdf', $response->headers->get('Content-Type'));
        self::assertStringNotContainsString('synthetic terms', $response->getContent());
        self::assertStringNotContainsString('accepted-terms.pdf', $response->getContent());
        self::assertStringNotContainsString(self::TERMS, $response->getContent());
        self::assertStringNotContainsString('79000000-0000-0000-0000-000000000192', $response->getContent());
        self::assertStringNotContainsString('terms-object-v1', $response->getContent());
        self::assertSame(0, DB::table('controlled_scoped_file_delivery_audits')
            ->where('file_version_id', self::TERMS)
            ->whereIn('event_type', ['started', 'completed'])
            ->count());
    }

    private function addTermsVersion(string $fileVersionId, string $projectId, string $contractId, int $businessVersion): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'terms-preview-metadata-'.$fileVersionId, 'file_version_id' => $fileVersionId,
            'file_id' => '79000000-0000-0000-0000-000000000192', 'filename' => 'accepted-terms.pdf', 'media_type' => 'application/pdf',
            'uploader_actor_id' => (string) $this->user->id, 'uploader_company_id' => self::CONTRACTOR, 'server_recorded_at' => now(),
            'object_version_id' => 'terms-object-v1', 'checksum_sha256' => hash('sha256', 'synthetic terms'), 'project_id' => $projectId,
            'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => $contractId, 'scope_tender_id' => null,
            'owning_record_type' => 'contract-terms', 'owning_record_id' => self::CONTRACT, 'owning_business_version' => $businessVersion,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null,
            'correction' => null, 'created_at' => now(),
        ]);
    }
}
