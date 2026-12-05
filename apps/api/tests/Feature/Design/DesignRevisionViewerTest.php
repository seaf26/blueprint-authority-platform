<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Jobs\ConvertDesignRevisionForViewer;
use App\Modules\Design\Services\Autodesk\AutodeskViewerException;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;
use App\Modules\Design\Services\DesignRevisionViewerEligibility;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 300: Autodesk viewer for Design CAD drawings, exercised only against a fake Autodesk gateway. */
final class DesignRevisionViewerTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000301';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000302';

    private const RIVAL_COMPANY_ID = '50000000-0000-0000-0000-000000000303';

    private const OWNER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000301';

    private const RIVAL_ACCOUNT_ID = '60000000-0000-0000-0000-000000000303';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000301';

    private const DRAWING_ID = '80000000-0000-0000-0000-000000000301';

    private const DWG_REVISION_ID = '90000000-0000-0000-0000-000000000301';

    private const PDF_REVISION_ID = '90000000-0000-0000-0000-000000000302';

    private const DWG_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000301';

    private const PDF_FILE_VERSION_ID = 'a0000000-0000-0000-0000-000000000302';

    private const DWG_OBJECT_VERSION_ID = 'design-viewer-object-301';

    private const DWG_BYTES = 'synthetic dwg bytes for the viewer conversion';

    private string $passportTestKeyPath;

    private User $owner;

    private User $rival;

    private FakeAutodeskViewerGateway $gateway;

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-viewer-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        Storage::fake('local');

        $this->gateway = new FakeAutodeskViewerGateway;
        $this->app->instance(AutodeskViewerGateway::class, $this->gateway);

        $this->createCompany(self::OWNER_COMPANY_ID, 'Client');
        $this->createCompany(self::CONSULTANT_COMPANY_ID, 'Consultant');
        $this->createCompany(self::RIVAL_COMPANY_ID, 'Consultant');
        $this->owner = $this->createMappedUser(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'Synthetic Owner Viewer Reader');
        $this->rival = $this->createMappedUser(self::RIVAL_ACCOUNT_ID, self::RIVAL_COMPANY_ID, 'Synthetic Rival Viewer Reader');

        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Viewer Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->owner->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:design-viewer-project:v1'],
        ]);
        $this->createDesignReadGrant('b0000000-0000-0000-0000-000000000301', self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-design-reader');
        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-301',
            'drawing_number_normalized' => 'ARC-301',
            'title' => 'Synthetic Viewer Drawing',
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => 'd0000000-0000-0000-0000-000000000301',
            'command_fingerprint' => hash('sha256', 'synthetic-design-viewer-drawing'),
            'registered_by_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->createRevision(self::DWG_REVISION_ID, self::DWG_FILE_VERSION_ID, self::DWG_OBJECT_VERSION_ID, 'A', 'ARC-301-A.dwg', self::DWG_BYTES);
        $this->createRevision(self::PDF_REVISION_ID, self::PDF_FILE_VERSION_ID, 'design-viewer-object-302', 'B', 'ARC-301-B.pdf', 'synthetic pdf bytes');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_viewer_requires_authentication(): void
    {
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertUnauthorized();
    }

    public function test_provider_off_offers_no_viewer_and_sends_nothing_to_autodesk(): void
    {
        Queue::fake();
        $this->gateway->configured = false;
        Passport::actingAs($this->owner);

        $this->getJson($this->url(self::DWG_REVISION_ID))
            ->assertOk()
            ->assertJsonPath('data.status', 'not-configured')
            ->assertJsonMissingPath('data.viewer');

        self::assertFalse($this->eligibility()->revisionIsViewable(self::PROJECT_ID, $this->revisionRow(self::DWG_REVISION_ID)));
        self::assertSame(0, DB::table('design_revision_viewer_derivatives')->count());
        self::assertSame([], $this->gateway->uploads);
        Queue::assertNothingPushed();
    }

    public function test_only_cad_revisions_are_viewable_when_the_provider_is_on(): void
    {
        Queue::fake();
        Passport::actingAs($this->owner);

        self::assertTrue($this->eligibility()->revisionIsViewable(self::PROJECT_ID, $this->revisionRow(self::DWG_REVISION_ID)));
        self::assertFalse($this->eligibility()->revisionIsViewable(self::PROJECT_ID, $this->revisionRow(self::PDF_REVISION_ID)));

        $this->getJson($this->url(self::PDF_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'unsupported');
        self::assertSame(0, DB::table('design_revision_viewer_derivatives')->count());
        Queue::assertNothingPushed();
    }

    public function test_an_approved_cad_revision_stays_viewable_after_review_advanced_its_business_version(): void
    {
        Queue::fake();
        DB::table('design_drawing_submissions')->insert([
            'id' => 'c0000000-0000-0000-0000-000000000301',
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'revision_id' => self::DWG_REVISION_ID,
            'file_version_id' => self::DWG_FILE_VERSION_ID,
            'business_version' => 1,
            'expected_concurrency_version' => 1,
            'submitted_by_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_reference' => 'consultant-discipline-engineer',
            'command_id' => 'c1000000-0000-0000-0000-000000000301',
            'command_fingerprint' => hash('sha256', 'synthetic-viewer-submission'),
            'result_id' => 'c2000000-0000-0000-0000-000000000301',
            'event_id' => 'c3000000-0000-0000-0000-000000000301',
            'submitted_at' => now(),
        ]);
        DB::table('design_drawing_revisions')->where('id', self::DWG_REVISION_ID)->update(['status' => 'approved', 'business_revision' => 2]);
        Passport::actingAs($this->owner);

        self::assertTrue($this->eligibility()->revisionIsViewable(self::PROJECT_ID, $this->revisionRow(self::DWG_REVISION_ID)));
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'preparing');
        Queue::assertPushed(ConvertDesignRevisionForViewer::class, 1);
    }

    public function test_first_open_converts_once_then_serves_a_short_lived_read_only_token_and_audits(): void
    {
        Queue::fake();
        Passport::actingAs($this->owner);

        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'preparing');
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'preparing');
        Queue::assertPushed(ConvertDesignRevisionForViewer::class, 1);
        self::assertSame(1, DB::table('design_revision_viewer_derivatives')->count());
        self::assertSame('pending', DB::table('design_revision_viewer_derivatives')->value('status'));

        $this->runConversion();
        self::assertCount(1, $this->gateway->uploads);
        self::assertSame(self::DWG_BYTES, $this->gateway->uploads[0]['bytes']);
        self::assertStringEndsWith('.dwg', $this->gateway->uploads[0]['key'], 'Autodesk reads the drawing format from the object name.');
        self::assertSame('translating', DB::table('design_revision_viewer_derivatives')->value('status'));

        $this->gateway->state = 'pending';
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'preparing');
        self::assertSame(0, $this->gateway->tokenCalls);

        $this->gateway->state = 'ready';
        $ready = $this->getJson($this->url(self::DWG_REVISION_ID));
        self::assertStringContainsString('no-store', (string) $ready->headers->get('Cache-Control'));
        self::assertStringContainsString('private', (string) $ready->headers->get('Cache-Control'));
        $ready->assertOk()
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.viewer.document_urn', 'urn-1')
            ->assertJsonPath('data.viewer.access_token', 'fake-viewer-token')
            ->assertJsonPath('data.viewer.expires_in', 3599)
            ->assertJsonPath('data.viewer.region', 'EMEA');
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'ready');

        self::assertCount(1, $this->gateway->uploads, 'A converted file version is never uploaded twice.');
        self::assertSame(2, $this->gateway->tokenCalls, 'A fresh token is issued per request, never reused.');
        self::assertStringNotContainsString('fake-viewer-token', json_encode(DB::table('design_revision_viewer_derivatives')->get(), JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString('fake-viewer-token', json_encode(DB::table('design_audits')->get(), JSON_THROW_ON_ERROR));
        self::assertSame(1, DB::table('design_audits')->where('action', 'design.drawing-revision.viewer.requested')->count());
        self::assertSame(2, DB::table('design_audits')->where('action', 'design.drawing-revision.viewer.opened')->count());
        $audit = DB::table('design_audits')->where('action', 'design.drawing-revision.viewer.opened')->first();
        self::assertSame(self::OWNER_ACCOUNT_ID, $audit->actor_customer_account_id);
        self::assertSame(self::DWG_REVISION_ID, $audit->record_id);
    }

    public function test_outsiders_revoked_readers_and_guessed_ids_are_concealed_and_start_nothing(): void
    {
        Queue::fake();

        Passport::actingAs($this->rival);
        $this->getJson($this->url(self::DWG_REVISION_ID))
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_REVISION_VIEWER_NOT_FOUND');

        Passport::actingAs($this->owner);
        $this->getJson($this->url('90000000-0000-0000-0000-000000000399'))->assertNotFound();

        ScopedAccessGrant::query()->whereKey('b0000000-0000-0000-0000-000000000301')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertNotFound();

        self::assertSame(0, DB::table('design_revision_viewer_derivatives')->count());
        self::assertSame(0, DB::table('design_audits')->where('action', 'like', 'design.drawing-revision.viewer.%')->count());
        Queue::assertNothingPushed();
    }

    public function test_failed_conversion_is_reported_and_retried_only_on_explicit_request(): void
    {
        Queue::fake();
        Passport::actingAs($this->owner);
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertJsonPath('data.status', 'preparing');

        $this->gateway->failUpload = true;
        $this->runConversion();
        self::assertSame('failed', DB::table('design_revision_viewer_derivatives')->value('status'));
        self::assertSame('provider-status-500', DB::table('design_revision_viewer_derivatives')->value('failure_code'));

        $this->getJson($this->url(self::DWG_REVISION_ID))->assertOk()->assertJsonPath('data.status', 'failed');
        Queue::assertPushed(ConvertDesignRevisionForViewer::class, 1);

        $this->gateway->failUpload = false;
        $this->getJson($this->url(self::DWG_REVISION_ID).'?retry=1')->assertOk()->assertJsonPath('data.status', 'preparing');
        Queue::assertPushed(ConvertDesignRevisionForViewer::class, 2);
        self::assertSame('pending', DB::table('design_revision_viewer_derivatives')->value('status'));
    }

    public function test_conversion_fails_closed_when_the_private_bytes_are_missing(): void
    {
        Queue::fake();
        Passport::actingAs($this->owner);
        $this->getJson($this->url(self::DWG_REVISION_ID))->assertJsonPath('data.status', 'preparing');

        Storage::disk('local')->delete('controlled-evidence/originals/'.self::DWG_OBJECT_VERSION_ID);
        $this->runConversion();

        self::assertSame('failed', DB::table('design_revision_viewer_derivatives')->value('status'));
        self::assertSame('source-unavailable', DB::table('design_revision_viewer_derivatives')->value('failure_code'));
        self::assertSame([], $this->gateway->uploads);
    }

    private function runConversion(): void
    {
        $id = (string) DB::table('design_revision_viewer_derivatives')->value('id');
        $this->app->call([new ConvertDesignRevisionForViewer($id, 'dwg'), 'handle']);
    }

    private function eligibility(): DesignRevisionViewerEligibility
    {
        return $this->app->make(DesignRevisionViewerEligibility::class);
    }

    private function revisionRow(string $revisionId): object
    {
        return DB::table('design_drawing_revisions')->where('id', $revisionId)->first();
    }

    private function url(string $revisionId): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions/'.$revisionId.'/viewer';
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

    private function createDesignReadGrant(string $id, string $accountId, string $companyId, string $roleId): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => ['design.workspace.read'],
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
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

    private function createRevision(string $revisionId, string $fileVersionId, string $objectVersionId, string $revisionCode, string $filename, string $bytes): void
    {
        DB::table('design_drawing_revisions')->insert([
            'id' => $revisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'architectural',
            'revision_code' => $revisionCode,
            'revision_code_normalized' => $revisionCode,
            'file_version_id' => $fileVersionId,
            'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => self::OWNER_ACCOUNT_ID,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => 'd0000000-0000-0000-0000-'.substr($revisionId, -12),
            'command_fingerprint' => hash('sha256', 'synthetic-design-viewer-revision-'.$revisionCode),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file-version:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileVersionId,
            'filename' => $filename,
            'media_type' => 'application/octet-stream',
            'uploader_actor_id' => self::OWNER_ACCOUNT_ID,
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
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $bytes);
    }
}

/** Records every call so tests prove what would have left the system; never contacts Autodesk. */
final class FakeAutodeskViewerGateway implements AutodeskViewerGateway
{
    public bool $configured = true;

    public bool $failUpload = false;

    public string $state = 'pending';

    public int $tokenCalls = 0;

    /** @var list<array{key: string, bytes: string}> */
    public array $uploads = [];

    public function isConfigured(): bool
    {
        return $this->configured;
    }

    public function uploadObject(string $objectKey, mixed $stream): string
    {
        if ($this->failUpload) {
            throw new AutodeskViewerException('provider-status-500');
        }
        $this->uploads[] = ['key' => $objectKey, 'bytes' => (string) stream_get_contents($stream)];

        return 'urn-'.count($this->uploads);
    }

    public function viewerRegion(): string
    {
        return 'EMEA';
    }

    public function startTranslation(string $urn): void {}

    public function translationState(string $urn): string
    {
        return $this->state;
    }

    public function viewerToken(): array
    {
        $this->tokenCalls++;

        return ['access_token' => 'fake-viewer-token', 'expires_in' => 3599];
    }
}
