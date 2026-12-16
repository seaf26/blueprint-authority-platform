<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeDecisionNoticeResolver;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use App\Modules\Contracts\Services\DownloadContractProgrammeSource;
use App\Modules\Contracts\Services\UploadContractProgrammeSource;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\Penalties\Services\ListMilestoneDateVarianceSources;
use App\Modules\Penalties\Services\RecordMilestoneDateVarianceCandidateSource;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ContractProgrammeSourceDeliveryTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER = '55000000-0000-0000-0000-000000000091';

    private const CONTRACTOR = '55000000-0000-0000-0000-000000000092';

    private const PROJECT = '75000000-0000-0000-0000-000000000091';

    private const CONTRACT = '76000000-0000-0000-0000-000000000091';

    private const ACCOUNT = '65000000-0000-0000-0000-000000000091';

    private const OWNER_ACCOUNT = '65000000-0000-0000-0000-000000000094';

    private const CONSULTANT = '55000000-0000-0000-0000-000000000093';

    private const REVIEWER_ACCOUNT = '65000000-0000-0000-0000-000000000093';

    private const PROGRAMME = '76000000-0000-0000-0000-000000000092';

    private const REVISION = '76000000-0000-0000-0000-000000000093';

    private const FILE_VERSION = '79000000-0000-0000-0000-000000000091';

    private User $contractorUser;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->contractorUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic contractor account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $this->contractorUser->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic programme project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->contractorUser->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:programme-source:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '78000000-0000-0000-0000-000000000091',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000092', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000092', 'state' => 'Active',
            'programme_status' => 'PendingApproval', 'site_activation' => 'Locked', 'business_version' => 1, 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000091', 'customer_account_id' => self::ACCOUNT,
            'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.programme.read', 'contract.programme.submit', 'contract.progress.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'programme-source-metadata-v1', 'file_version_id' => self::FILE_VERSION,
            'file_id' => '79000000-0000-0000-0000-000000000093', 'filename' => 'programme.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => (string) $this->contractorUser->id,
            'uploader_company_id' => self::CONTRACTOR, 'server_recorded_at' => now(),
            'object_version_id' => 'private-object-v1', 'checksum_sha256' => hash('sha256', 'synthetic programme bytes'),
            'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => self::CONTRACT,
            'scope_tender_id' => null, 'owning_record_type' => 'contract-programme', 'owning_record_id' => self::PROGRAMME,
            'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);
        DB::table('contract_programme_revisions')->insert([
            'id' => self::REVISION, 'programme_id' => self::PROGRAMME, 'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT, 'awarded_company_id' => self::CONTRACTOR,
            'contract_business_version' => 1, 'business_version' => 1, 'record_version' => 1,
            'status' => 'Draft', 'source_file_version_id' => self::FILE_VERSION,
            'activities' => json_encode([['activity_id' => 'A-1', 'discipline' => 'Civil', 'planned_start' => '2026-11-01', 'planned_end' => '2026-11-02', 'duration_days' => 2, 'predecessors' => [], 'resources' => [], 'milestone_ref' => 'Synthetic milestone A-1', 'critical_path' => false, 'cash_flow' => []]], JSON_THROW_ON_ERROR),
            'planned_completion_date' => '2026-12-01', 'created_by_customer_account_id' => self::ACCOUNT,
            'submitted_at' => null, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used by source download.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                if ($objectVersionId !== 'private-object-v1' || ! hash_equals(hash('sha256', 'synthetic programme bytes'), $expectedChecksumSha256)) {
                    return false;
                }
                $stream = fopen('php://temp', 'r+');
                fwrite($stream, 'synthetic programme bytes');
                rewind($stream);

                return $stream;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
    }

    public function test_only_the_exact_file_version_pinned_to_the_current_contract_programme_can_be_streamed(): void
    {
        $service = app(DownloadContractProgrammeSource::class);
        $result = $service->execute($this->contractorUser, self::CONTRACT, self::PROGRAMME, 1, self::FILE_VERSION);

        self::assertSame('ready', $result['status']);
        $delivery = $result['delivery'];
        self::assertSame(self::FILE_VERSION, $delivery->fileVersionId);
        self::assertSame('programme.pdf', $delivery->filename);
        self::assertSame(strlen('synthetic programme bytes'), $delivery->expectedBytes);
        self::assertIsResource($delivery->stream);
        ob_start();
        $bytes = fpassthru($delivery->stream);
        self::assertSame('synthetic programme bytes', ob_get_clean());
        app(DownloadContractProgrammeSource::class)->recordCompleted($delivery, $bytes, false);
        self::assertSame(1, DB::table('contract_programme_audits')->where('action', 'contracts.programme.source.download.started')->count());
        self::assertSame(1, DB::table('contract_programme_audits')->where('action', 'contracts.programme.source.download.completed')->count());
    }

    /** Owner decision 2026-12-16: the owner CEO may look at the programme and open its file, but gets no action. */
    public function test_the_owner_ceo_can_read_the_programme_without_any_action(): void
    {
        $ceoUser = User::factory()->create();
        $ceoAccount = '65000000-0000-0000-0000-000000000096';
        CustomerAccount::query()->create(['id' => $ceoAccount, 'company_id' => self::OWNER, 'label' => 'Synthetic owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ceoAccount, 'user_id' => $ceoUser->id]);
        $plainUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => '65000000-0000-0000-0000-000000000097', 'company_id' => self::OWNER, 'label' => 'Synthetic plain owner user', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000097', 'user_id' => $plainUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000096', 'customer_account_id' => $ceoAccount,
            'company_id' => self::OWNER, 'role_id' => 'owner-ceo', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ceoAccount, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        $workflow = app(ContractProgrammeWorkflow::class);
        $read = $workflow->read($ceoUser, self::CONTRACT);
        self::assertSame('ready', $read['status']);
        self::assertSame(['can_submit' => false, 'can_review' => false, 'can_override_date' => false, 'can_report' => false], $read['data']['capabilities']);
        self::assertCount(1, $read['data']['revisions']);
        self::assertSame('ready', app(DownloadContractProgrammeSource::class)->execute($ceoUser, self::CONTRACT, self::PROGRAMME, 1, self::FILE_VERSION)['status']);
        self::assertSame('denied', $workflow->submit($ceoUser, self::CONTRACT, self::PROGRAMME, 1, 1, 1, '88000000-0000-0000-0000-000000000096')['status']);

        self::assertSame('denied', $workflow->read($plainUser, self::CONTRACT)['status']);
        self::assertSame('inaccessible', app(DownloadContractProgrammeSource::class)->execute($plainUser, self::CONTRACT, self::PROGRAMME, 1, self::FILE_VERSION)['status']);
    }

    public function test_private_source_download_reports_the_exact_content_length(): void
    {
        Passport::actingAs($this->contractorUser);

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/programme/'.self::PROGRAMME.'/versions/1/source-file/'.self::FILE_VERSION);

        $response->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Length', (string) strlen('synthetic programme bytes'))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertStreamedContent('synthetic programme bytes');
    }

    public function test_unpinned_or_guessed_file_version_is_not_delivered(): void
    {
        $result = app(DownloadContractProgrammeSource::class)->execute(
            $this->contractorUser,
            self::CONTRACT,
            self::PROGRAMME,
            1,
            '79000000-0000-0000-0000-000000000094',
        );

        self::assertSame('inaccessible', $result['status']);
        self::assertSame(0, DB::table('contract_programme_audits')->count());
    }

    public function test_rival_contractor_cannot_guess_the_exact_programme_source_with_a_grant_shaped_read(): void
    {
        $rivalCompanyId = '55000000-0000-0000-0000-000000000094';
        $rivalAccountId = '65000000-0000-0000-0000-000000000095';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000095', 'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.programme.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($rivalUser);
        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/programme/'.self::PROGRAMME.'/versions/1/source-file/'.self::FILE_VERSION);

        $response->assertNotFound()->assertJsonPath('error.code', 'PROGRAMME_SOURCE_NOT_FOUND');
        self::assertNull($response->headers->get('Content-Disposition'));
        self::assertNull($response->headers->get('Content-Length'));
        self::assertNotSame('application/pdf', $response->headers->get('Content-Type'));
        self::assertStringNotContainsString('synthetic programme bytes', $response->getContent());
        self::assertStringNotContainsString('programme.pdf', $response->getContent());
        self::assertStringNotContainsString(self::FILE_VERSION, $response->getContent());
        self::assertStringNotContainsString('private-object-v1', $response->getContent());
        self::assertSame(0, DB::table('contract_programme_audits')
            ->whereIn('action', ['contracts.programme.source.download.started', 'contracts.programme.source.download.completed'])
            ->count());
    }

    public function test_contractor_can_submit_an_exact_saved_version_and_cannot_edit_it_after_submission(): void
    {
        $workflow = app(ContractProgrammeWorkflow::class);
        $activities = [[
            'activity_id' => 'A-1', 'discipline' => 'Civil', 'planned_start' => '2026-11-01',
            'planned_end' => '2026-11-02', 'duration_days' => 2, 'predecessors' => [],
            'resources' => ['Crew A'], 'milestone_ref' => 'foundation', 'critical_path' => false,
            'cash_flow' => [['period' => '2026-11-01', 'amount_minor' => 125000, 'currency' => 'EGP']],
        ]];
        $draft = $workflow->saveDraft($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000091', [
            'programme_id' => self::PROGRAMME,
            'expected_contract_business_version' => 1,
            'expected_contract_record_version' => 1,
            'planned_completion_date' => '2026-12-01',
            'source_file_version_id' => self::FILE_VERSION,
            'activities' => $activities,
        ]);
        self::assertSame('updated', $draft['status']);
        self::assertSame(2, $draft['data']['contract_record_version']);

        $submitted = $workflow->submit($this->contractorUser, self::CONTRACT, self::PROGRAMME, 1, 2, 1, '88000000-0000-0000-0000-000000000092');
        self::assertSame('created', $submitted['status']);
        self::assertSame('Submitted', DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('status'));

        $edit = $workflow->saveDraft($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000093', [
            'programme_id' => self::PROGRAMME,
            'expected_contract_business_version' => 1,
            'expected_contract_record_version' => 3,
            'planned_completion_date' => '2026-12-02',
            'source_file_version_id' => self::FILE_VERSION,
            'activities' => $activities,
        ]);
        self::assertSame('revision-locked', $edit['status']);
        self::assertSame('2026-12-01', DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('planned_completion_date'));
    }

    public function test_programme_source_upload_rechecks_login_identity_before_locked_context_reads(): void
    {
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $auditCount = DB::table('contract_programme_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->twice()
            ->with((int) $this->contractorUser->getAuthIdentifier())
            ->andReturn(self::ACCOUNT, null);

        $result = app(UploadContractProgrammeSource::class)->execute(
            $this->contractorUser,
            self::CONTRACT,
            self::PROGRAMME,
            1,
            'programme-identity-loss-001',
            UploadedFile::fake()->createWithContent('programme-upload.pdf', 'synthetic programme upload bytes'),
        );

        self::assertSame('denied', $result['status']);
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($auditCount, DB::table('contract_programme_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_programme_source_upload_fails_closed_for_malformed_or_unrecognized_accepted_loa_references(): void
    {
        $invalidReferences = [
            json_encode(['recordType' => 'unrelated.record', 'recordId' => '78000000-0000-0000-0000-000000000092', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            json_encode(['recordType' => 'letter-of-award', 'recordId' => '78000000-0000-0000-0000-000000000092', 'businessVersion' => '1'], JSON_THROW_ON_ERROR),
        ];

        foreach ($invalidReferences as $index => $reference) {
            DB::table('contracts')->where('id', self::CONTRACT)->update(['accepted_loa_ref' => $reference]);
            $commandId = 'programme-invalid-accepted-loa-'.($index + 1);
            $result = app(UploadContractProgrammeSource::class)->execute(
                $this->contractorUser,
                self::CONTRACT,
                self::PROGRAMME,
                1,
                $commandId,
                UploadedFile::fake()->createWithContent('programme-invalid-loa.pdf', 'synthetic programme bytes'),
            );

            self::assertSame('denied', $result['status']);
            self::assertDatabaseMissing('controlled_file_upload_receipts', ['command_id' => $commandId]);
        }

        self::assertSame(1, DB::table('contract_programme_revisions')->where('contract_id', self::CONTRACT)->count());
        self::assertSame(0, DB::table('contract_programme_audits')->count());
        self::assertSame(0, DB::table('outbox_messages')->count());
    }

    public function test_programme_source_upload_discards_staged_file_if_login_identity_disappears_at_commit_recheck(): void
    {
        Storage::fake('local');
        // setUp() installs a download-only object store; this upload needs the real local store.
        $this->app->forgetInstance(PrivateEvidenceObjectStore::class);
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $receiptCount = DB::table('controlled_file_upload_receipts')->count();
        $auditCount = DB::table('contract_programme_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(4)
            ->with((int) $this->contractorUser->getAuthIdentifier())
            ->andReturn(self::ACCOUNT, self::ACCOUNT, self::ACCOUNT, null);

        $result = app(UploadContractProgrammeSource::class)->execute(
            $this->contractorUser,
            self::CONTRACT,
            self::PROGRAMME,
            1,
            'programme-identity-loss-commit-recheck-001',
            UploadedFile::fake()->createWithContent('programme-upload.pdf', 'synthetic programme upload bytes'),
        );

        self::assertSame('denied', $result['status']);
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($receiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($auditCount, DB::table('contract_programme_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame(self::FILE_VERSION, DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('source_file_version_id'));
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_contract_has_one_server_registered_programme_identity(): void
    {
        $activity = [[
            'activity_id' => 'A-1', 'discipline' => 'Civil', 'planned_start' => '2026-11-01',
            'planned_end' => '2026-11-02', 'duration_days' => 2, 'predecessors' => [],
            'resources' => [], 'milestone_ref' => null, 'critical_path' => false, 'cash_flow' => [],
        ]];
        $result = app(ContractProgrammeWorkflow::class)->saveDraft($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000095', [
            'programme_id' => '76000000-0000-0000-0000-000000000099',
            'expected_contract_business_version' => 1,
            'expected_contract_record_version' => 1,
            'planned_completion_date' => '2026-12-01',
            'source_file_version_id' => self::FILE_VERSION,
            'activities' => $activity,
        ]);

        self::assertSame('programme-identity-conflict', $result['status']);
        self::assertSame(1, DB::table('contract_programme_revisions')->where('contract_id', self::CONTRACT)->distinct()->count('programme_id'));
    }

    public function test_draft_http_request_accepts_nullable_duration_and_calendar_terms(): void
    {
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR, self::ACCOUNT);
        Passport::actingAs($this->contractorUser);

        $response = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/programme/drafts', [
            'expected_contract_business_version' => 1,
            'expected_contract_record_version' => 1,
            'planned_completion_date' => '2026-12-01',
            'source_file_version_id' => self::FILE_VERSION,
            'activities' => [[
                'activity_id' => 'A-1', 'discipline' => 'Civil', 'planned_start' => '2026-11-01',
                'planned_end' => '2026-11-02', 'duration_days' => null, 'calendar_ref' => null,
                'predecessors' => [], 'resources' => [], 'milestone_ref' => null,
                'critical_path' => false, 'cash_flow' => [],
            ]],
        ], ['Idempotency-Key' => 'm04-null-duration-calendar-001']);

        $response->assertOk();
        $activities = json_decode((string) DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('activities'), true, 512, JSON_THROW_ON_ERROR);
        self::assertNull($activities[0]['duration_days']);
        self::assertNull($activities[0]['calendar_ref']);
    }

    public function test_a_company_other_than_the_awarded_contractor_cannot_submit_even_with_a_misissued_role_grant(): void
    {
        $rivalCompanyId = '55000000-0000-0000-0000-000000000096';
        $rivalAccountId = '65000000-0000-0000-0000-000000000096';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000096', 'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId, 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.programme.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);

        $commandId = '88000000-0000-0000-0000-000000000094';
        $result = app(ContractProgrammeWorkflow::class)->submit($rivalUser, self::CONTRACT, self::PROGRAMME, 1, 1, 1, $commandId);

        self::assertSame('denied', $result['status']);
        self::assertSame('Draft', DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('status'));
        self::assertSame(0, DB::table('contract_programme_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('contract_programme_audits')->where('action', 'contracts.submit')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'contract.programme')->count());
    }

    public function test_appointed_consultant_locks_the_exact_baseline_and_weekly_corrections_preserve_history(): void
    {
        DB::table('contract_programme_revisions')->where('id', self::REVISION)->update([
            'planned_completion_date' => '2026-12-02',
            'activities' => json_encode([['activity_id' => 'A-1', 'discipline' => 'Civil', 'planned_start' => '2026-11-01', 'planned_end' => '2026-11-02', 'duration_days' => 2, 'predecessors' => [], 'resources' => ['Crew A'], 'milestone_ref' => 'Synthetic milestone A-1', 'critical_path' => true, 'cash_flow' => []]], JSON_THROW_ON_ERROR),
        ]);
        $reviewer = User::factory()->create();
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Synthetic consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::REVIEWER_ACCOUNT, 'company_id' => self::CONSULTANT, 'label' => 'Synthetic reviewer account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::REVIEWER_ACCOUNT, 'user_id' => $reviewer->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000093', 'customer_account_id' => self::REVIEWER_ACCOUNT,
            'company_id' => self::CONSULTANT, 'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['contract.programme.read', 'contract.programme.review'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::REVIEWER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('execution_appointments')->insert([
            'id' => '97000000-0000-0000-0000-000000000093', 'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT, 'company_id' => self::CONSULTANT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active',
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('contracts')->where('id', self::CONTRACT)->update([
            'completion_date' => '2026-12-01',
            'completion_date_source_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '77000000-0000-0000-0000-000000000093', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
        ]);

        $workflow = app(ContractProgrammeWorkflow::class);
        $submitted = $workflow->submit($this->contractorUser, self::CONTRACT, self::PROGRAMME, 1, 1, 1, '88000000-0000-0000-0000-000000000096');
        self::assertSame('created', $submitted['status']);

        $missingReason = $workflow->review($reviewer, self::CONTRACT, self::PROGRAMME, '88000000-0000-0000-0000-000000000103', [
            'decision' => 'approve', 'expected_contract_business_version' => 1, 'expected_contract_record_version' => 2,
            'expected_programme_business_version' => 1, 'reason' => null, 'resident_engineer_override' => true,
        ]);
        self::assertSame('completion-date-mismatch', $missingReason['status']);

        $approved = $workflow->review($reviewer, self::CONTRACT, self::PROGRAMME, '88000000-0000-0000-0000-000000000097', [
            'decision' => 'approve', 'expected_contract_business_version' => 1, 'expected_contract_record_version' => 2,
            'expected_programme_business_version' => 1, 'reason' => 'Accepted documented milestone sequencing variance.', 'resident_engineer_override' => true,
        ]);
        self::assertSame('created', $approved['status']);
        $notice = DB::table('project_notifications')->where('source_event_id', $approved['data']['event_id'])->first();
        self::assertNotNull($notice);
        self::assertSame(self::PROJECT, $notice->project_id);
        self::assertSame(self::ACCOUNT, $notice->recipient_customer_account_id);
        self::assertSame('contracts.programme.decision', $notice->source_type);
        self::assertSame(self::REVISION, $notice->source_record_id);
        self::assertSame(1, (int) $notice->source_business_version);
        self::assertSame([
            'code' => 'contract-programme-approved',
            'targetPath' => '/dashboard/projects/'.self::PROJECT.'/contracts/'.self::CONTRACT.'/programme#programme-revision-'.self::REVISION,
        ], app(ContractProgrammeDecisionNoticeResolver::class)->resolve(self::PROJECT, self::REVISION, 1, self::ACCOUNT));
        $otherAccount = '65000000-0000-0000-0000-000000000095';
        CustomerAccount::query()->create(['id' => $otherAccount, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic other contractor account', 'status' => 'active', 'record_version' => 1]);
        self::assertNull(app(ContractProgrammeDecisionNoticeResolver::class)->resolve(self::PROJECT, self::REVISION, 1, $otherAccount));
        self::assertSame('BaselineLocked', DB::table('contracts')->where('id', self::CONTRACT)->value('programme_status'));
        self::assertSame(self::PROGRAMME, json_decode((string) DB::table('contracts')->where('id', self::CONTRACT)->value('approved_programme_ref'), true, 512, JSON_THROW_ON_ERROR)['recordId']);
        $lockedBaselineActivities = DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('activities');
        $reviewDecision = DB::table('contract_programme_reviews')->where('programme_revision_id', self::REVISION)->first();
        self::assertTrue((bool) $reviewDecision->resident_engineer_override);
        self::assertSame('execution-resident-engineer', $reviewDecision->role_reference);
        self::assertSame('Accepted documented milestone sequencing variance.', $reviewDecision->reason);
        self::assertSame('2026-12-01', $reviewDecision->contract_completion_date);
        self::assertSame('2026-12-02', $reviewDecision->planned_completion_date);

        $first = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000098', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-08',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => null, 'percent_complete' => 25]],
            'correction_of_report_id' => null, 'correction_reason' => null,
        ]);
        self::assertSame('created', $first['status']);

        $invalidProgress = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000104', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-08',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => null, 'percent_complete' => 120]],
            'correction_of_report_id' => null, 'correction_reason' => null,
        ]);
        self::assertSame('invalid-actuals', $invalidProgress['status']);

        $correction = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000099', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-08',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => null, 'percent_complete' => 35]],
            'correction_of_report_id' => $first['data']['report_id'], 'correction_reason' => 'Corrected site measurement.',
        ]);
        self::assertSame('created', $correction['status']);

        $branchAttempt = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000100', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-08',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => null, 'percent_complete' => 30]],
            'correction_of_report_id' => $first['data']['report_id'], 'correction_reason' => 'Attempt to branch history.',
        ]);
        self::assertSame('invalid-correction', $branchAttempt['status']);

        $secondCorrection = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000101', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-08',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => null, 'percent_complete' => 40]],
            'correction_of_report_id' => $correction['data']['report_id'], 'correction_reason' => 'Refined corrected site measurement.',
        ]);
        self::assertSame('created', $secondCorrection['status']);

        self::assertSame(3, DB::table('contract_weekly_progress_reports')->where('contract_id', self::CONTRACT)->count());
        $originalReport = DB::table('contract_weekly_progress_reports')->where('id', $first['data']['report_id'])->first();
        $correctedReport = DB::table('contract_weekly_progress_reports')->where('id', $correction['data']['report_id'])->first();
        $latestCorrectedReport = DB::table('contract_weekly_progress_reports')->where('id', $secondCorrection['data']['report_id'])->first();
        self::assertNotNull($originalReport);
        self::assertNotNull($correctedReport);
        self::assertNotNull($latestCorrectedReport);
        self::assertSame(25, json_decode($originalReport->actuals, true, 512, JSON_THROW_ON_ERROR)[0]['percent_complete']);
        self::assertSame(35, json_decode($correctedReport->actuals, true, 512, JSON_THROW_ON_ERROR)[0]['percent_complete']);
        self::assertSame($first['data']['report_id'], $correctedReport->correction_of_report_id);
        self::assertSame('Corrected site measurement.', $correctedReport->correction_reason);
        self::assertSame($correction['data']['report_id'], $latestCorrectedReport->correction_of_report_id);
        self::assertSame('Refined corrected site measurement.', $latestCorrectedReport->correction_reason);

        $lateMilestoneReport = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000102', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-15',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => '2026-11-05', 'percent_complete' => 100]],
            'correction_of_report_id' => null, 'correction_reason' => null,
        ]);
        self::assertSame('created', $lateMilestoneReport['status']);
        self::assertSame($lockedBaselineActivities, DB::table('contract_programme_revisions')->where('id', self::REVISION)->value('activities'));

        $workspace = $workflow->read($reviewer, self::CONTRACT);
        self::assertSame('ready', $workspace['status']);
        $comparedReport = collect($workspace['data']['weekly_reports'])->firstWhere('report_id', $lateMilestoneReport['data']['report_id']);
        self::assertSame(0, $comparedReport['schedule_comparison'][0]['start_variance_calendar_days']);
        self::assertSame(3, $comparedReport['schedule_comparison'][0]['end_variance_calendar_days']);
        self::assertTrue($comparedReport['schedule_comparison'][0]['critical_activity_delayed']);
        self::assertNull($comparedReport['schedule_comparison'][0]['completion_variance_percent_points']);
        $milestoneVarianceEvents = DB::table('outbox_messages')->where('event_type', 'contracts.programme.milestone-date-variance.recorded')->get();
        self::assertCount(1, $milestoneVarianceEvents);
        $milestoneVarianceEnvelope = json_decode($milestoneVarianceEvents[0]->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($lateMilestoneReport['data']['report_id'], $milestoneVarianceEnvelope['source']['recordId']);
        self::assertSame('Synthetic milestone A-1', $milestoneVarianceEnvelope['payload']['milestoneRef']);
        self::assertSame('2026-11-02', $milestoneVarianceEnvelope['payload']['plannedEnd']);
        self::assertSame('2026-11-05', $milestoneVarianceEnvelope['payload']['reportedActualEnd']);
        self::assertSame($lateMilestoneReport['data']['event_id'], $milestoneVarianceEnvelope['causationId']);

        $sourceEventRow = $milestoneVarianceEvents[0];
        app(RecordMilestoneDateVarianceCandidateSource::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: $sourceEventRow->event_id,
            eventType: $sourceEventRow->event_type,
            schemaVersion: (int) $sourceEventRow->schema_version,
            aggregateType: $sourceEventRow->aggregate_type,
            aggregateId: $sourceEventRow->aggregate_id,
            scopeCompanyId: $sourceEventRow->scope_company_id,
            scopeProjectId: $sourceEventRow->scope_project_id,
            payload: json_decode($sourceEventRow->payload, true, 512, JSON_THROW_ON_ERROR),
            occurredAt: (string) $sourceEventRow->occurred_at,
            attempt: 1,
        ));

        $ownerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Synthetic Owner administrator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $ownerUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000094', 'customer_account_id' => self::OWNER_ACCOUNT,
            'company_id' => self::OWNER, 'role_id' => 'owner-administrator', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        $ownerSources = app(ListMilestoneDateVarianceSources::class)->execute($ownerUser, self::CONTRACT);
        self::assertSame('ready', $ownerSources['status']);
        self::assertCount(1, $ownerSources['items']);
        self::assertSame($lateMilestoneReport['data']['report_id'], $ownerSources['items'][0]['report_ref']['recordId']);
        self::assertSame('source-only-no-penalty-event', $ownerSources['items'][0]['status']);
        self::assertSame('inaccessible', app(ListMilestoneDateVarianceSources::class)->execute($this->contractorUser, self::CONTRACT)['status']);

        $futureActual = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000103', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-22',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => '2026-11-01', 'actual_end' => '2026-11-23', 'percent_complete' => 100]],
            'correction_of_report_id' => null, 'correction_reason' => null,
        ]);
        self::assertSame('invalid-actuals', $futureActual['status']);

        $malformedActualDate = $workflow->weekly($this->contractorUser, self::CONTRACT, '88000000-0000-0000-0000-000000000104', [
            'expected_contract_business_version' => 1, 'week_ending' => '2026-11-22',
            'actuals' => [['activity_id' => 'A-1', 'actual_start' => null, 'actual_end' => '2026-02-31', 'percent_complete' => 100]],
            'correction_of_report_id' => null, 'correction_reason' => null,
        ]);
        self::assertSame('invalid-actuals', $malformedActualDate['status']);
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'contracts.programme.milestone-date-variance.recorded')->count());

        $workspace = $workflow->read($this->contractorUser, self::CONTRACT);
        self::assertSame('ready', $workspace['status']);
        self::assertSame(self::ACCOUNT, $workspace['data']['revisions'][0]['created_by_customer_account_id']);
        self::assertSame(self::FILE_VERSION, $workspace['data']['revisions'][0]['source_file_version_id']);
        self::assertSame($approved['data']['programme_revision_id'], $workspace['data']['reviews'][0]['programme_revision_id']);
        self::assertSame($approved['data']['business_version'], $workspace['data']['reviews'][0]['business_version']);
        self::assertSame(self::REVIEWER_ACCOUNT, $workspace['data']['reviews'][0]['actor_customer_account_id']);
        self::assertSame($approved['data']['event_id'], $workspace['data']['reviews'][0]['event_id']);
        $correctedHistory = array_values(array_filter($workspace['data']['weekly_reports'], static fn (array $report): bool => $report['report_id'] === $correction['data']['report_id']));
        self::assertCount(1, $correctedHistory);
        self::assertSame(self::ACCOUNT, $correctedHistory[0]['submitted_by_customer_account_id']);
        self::assertSame('Corrected site measurement.', $correctedHistory[0]['correction_reason']);

        $returnedRevisionId = '76000000-0000-0000-0000-000000000094';
        DB::table('contract_programme_revisions')->insert([
            'id' => $returnedRevisionId, 'programme_id' => self::PROGRAMME, 'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT, 'awarded_company_id' => self::CONTRACTOR,
            'contract_business_version' => 1, 'business_version' => 2, 'record_version' => 2,
            'status' => 'Rejected', 'source_file_version_id' => null, 'activities' => json_encode([], JSON_THROW_ON_ERROR),
            'planned_completion_date' => '2026-12-01', 'created_by_customer_account_id' => self::ACCOUNT,
            'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('contract_programme_reviews')->insert([
            'id' => '76000000-0000-0000-0000-000000000095', 'programme_id' => self::PROGRAMME,
            'programme_revision_id' => $returnedRevisionId, 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
            'actor_customer_account_id' => self::REVIEWER_ACCOUNT, 'role_reference' => 'execution-resident-engineer',
            'decision' => 'Rejected', 'reason' => 'Revise the activity sequence.', 'resident_engineer_override' => false,
            'contract_completion_date' => '2026-12-01', 'planned_completion_date' => '2026-12-01',
            'programme_business_version' => 2, 'recorded_at' => now(), 'event_id' => '76000000-0000-0000-0000-000000000096',
        ]);
        self::assertSame([
            'code' => 'contract-programme-returned',
            'targetPath' => '/dashboard/projects/'.self::PROJECT.'/contracts/'.self::CONTRACT.'/programme#programme-revision-'.$returnedRevisionId,
        ], app(ContractProgrammeDecisionNoticeResolver::class)->resolve(self::PROJECT, $returnedRevisionId, 2, self::ACCOUNT));

        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000091')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'record_version' => 2,
        ]);
        self::assertNull(app(ContractProgrammeDecisionNoticeResolver::class)->resolve(self::PROJECT, self::REVISION, 1, self::ACCOUNT));
        // With no project read and no resolvable notice left, the inbox is concealed (rule since 74eda4af).
        $withoutGrant = app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT);
        self::assertSame('inaccessible', $withoutGrant['status']);
        self::assertSame([], $withoutGrant['items']);

        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000091')->update([
            'status' => 'active', 'revoked_at' => null, 'record_version' => 3,
        ]);
        CustomerAccount::query()->whereKey(self::ACCOUNT)->update(['status' => 'inactive', 'record_version' => 2]);
        self::assertNull(app(ContractProgrammeDecisionNoticeResolver::class)->resolve(self::PROJECT, self::REVISION, 1, self::ACCOUNT));
    }
}
