<?php

namespace Tests\Feature\Site;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Services\MaterializeInAppNotification;
use App\Modules\Site\Services\ListSiteNotifications;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class SiteTeamApprovalTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'b1000000-0000-4000-8000-000000000001';

    private const CONTRACTOR = 'b1000000-0000-4000-8000-000000000002';

    private const CONSULTANT = 'b1000000-0000-4000-8000-000000000003';

    private const PROJECT = 'b1000000-0000-4000-8000-000000000004';

    private const CONTRACT = 'b1000000-0000-4000-8000-000000000005';

    private const OWNER_ACCOUNT = 'b1000000-0000-4000-8000-000000000006';

    private const CONTRACTOR_ACCOUNT = 'b1000000-0000-4000-8000-000000000007';

    private const CONSULTANT_ACCOUNT = 'b1000000-0000-4000-8000-000000000008';

    private const MEMBER = 'b1000000-0000-4000-8000-000000000009';

    private const BASELINE_MEMBER = 'b1000000-0000-4000-8000-000000000010';

    private User $contractor;

    private User $consultant;

    private string $cv;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        foreach ([[self::OWNER, 'Client'], [self::CONTRACTOR, 'Contractor'], [self::CONSULTANT, 'Consultant']] as [$id, $type]) {
            Company::query()->create(['id' => $id, 'label' => 'Synthetic '.$type, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        $owner = User::factory()->create();
        $this->contractor = User::factory()->create();
        $this->consultant = User::factory()->create();
        foreach ([[self::OWNER_ACCOUNT, self::OWNER, $owner], [self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, $this->contractor], [self::CONSULTANT_ACCOUNT, self::CONSULTANT, $this->consultant]] as [$accountId, $companyId, $user]) {
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => 'Synthetic account', 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        }
        $this->seedActiveCompanySubscriptions();
        Project::query()->create(['id' => self::PROJECT, 'label' => 'Synthetic Site Team', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:site-team:v1']]);
        DB::table('contracts')->insert(['id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'letter-of-award', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'BaselineLocked', 'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_contract_team_rosters')->insert([
            'id' => (string) Str::uuid(), 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'member_id' => self::BASELINE_MEMBER, 'team_version' => 1,
            'name' => 'Synthetic Baseline Site Manager', 'role' => 'Site Manager',
            'qualification' => 'BSc Civil Engineering (synthetic)', 'professional_body' => 'Example Engineering Society (synthetic)',
            'registration_no' => 'SYN-ENG-001', 'years_experience' => 14,
            'project_experience' => json_encode([['project' => 'Synthetic Community Centre', 'scope' => 'Building construction', 'role' => 'Site Manager', 'completed_year' => 2024]], JSON_THROW_ON_ERROR),
            'source_ref' => json_encode(['recordType' => 'synthetic.awarded-team', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        DB::table('execution_appointments')->insert(['id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONSULTANT, 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $this->grant(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'contractor-site-manager', ['site.team.change.request', 'site.team.member.commence']);
        $this->grant(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'execution-site-engineer', ['site.team.change.review']);
        Passport::actingAs($this->contractor);
    }

    public function test_commencement_rechecks_the_login_account_mapping_inside_the_transaction(): void
    {
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->contractor->getAuthIdentifier())
            ->andReturn(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_ACCOUNT, null);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', [
            'member_id' => self::MEMBER,
            'team_version' => 1,
            'approval_id' => (string) Str::uuid(),
            'approval_version' => 1,
        ], ['Idempotency-Key' => 'team-commence-remapped-account-001'])->assertNotFound();

        $this->assertDatabaseCount('site_team_member_commencements', 0);
        $this->assertDatabaseCount('site_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_cv_upload_is_pinned_and_replayed_with_site_audit_and_outbox(): void
    {
        $this->cv = $this->uploadCv();
        $fileVersion = DB::table('controlled_file_versions')->where('file_version_id', $this->cv)->first();
        $this->assertNotNull($fileVersion);
        $this->assertDatabaseHas('controlled_file_versions', ['file_version_id' => $this->cv, 'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => self::CONTRACT, 'owning_record_type' => 'site.team-change', 'owning_record_id' => self::MEMBER, 'owning_business_version' => 1, 'evidence_kind' => 'site-team-cv']);
        $this->assertDatabaseHas('site_audits', ['action' => 'site.team.cv.upload', 'record_id' => self::MEMBER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'site.team-member-cv', 'aggregate_id' => $this->cv]);
        $uploadEvent = json_decode(DB::table('outbox_messages')->where('aggregate_id', $this->cv)->value('payload'), true, flags: JSON_THROW_ON_ERROR);
        $this->assertEqualsCanonicalizing($this->evidenceRef($fileVersion), $uploadEvent['payload']['evidenceRefs'][0]);
        $uploadAudit = json_decode(DB::table('site_audits')->where('action', 'site.team.cv.upload')->where('record_id', self::MEMBER)->value('metadata'), true, flags: JSON_THROW_ON_ERROR);
        $this->assertEqualsCanonicalizing($this->evidenceRef($fileVersion), $uploadAudit['evidenceRef']);
        $this->assertSame(self::MEMBER, $uploadAudit['memberId']);
        $this->assertSame(1, $uploadAudit['teamVersion']);
        $this->assertSame(1, $uploadAudit['cvVersion']);
        $this->assertSame($this->cv, $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/cv', ['team_version' => 1, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv.pdf', 'Synthetic Site CV bytes.')], ['Idempotency-Key' => 'site-team-cv-upload-001'])->assertOk()->json('data.cv_file_version_id'));
        $this->assertDatabaseCount('controlled_file_versions', 1);
    }

    public function test_awarded_contractor_and_assigned_consultant_can_read_contract_scoped_team_change_queue(): void
    {
        $this->cv = $this->uploadCv();
        $changeId = $this->requestAddition();

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $changeId)
            ->assertJsonPath('data.items.0.member_id', self::MEMBER)
            ->assertJsonPath('data.items.0.state', 'pending')
            ->assertJsonPath('data.current_team.0.member_id', self::BASELINE_MEMBER)
            ->assertJsonPath('data.current_team.0.qualification', 'BSc Civil Engineering (synthetic)');

        Passport::actingAs($this->consultant);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes')
            ->assertOk()
            ->assertJsonPath('data.items.0.cv_version', 1)
            ->assertJsonPath('data.items.0.decision', null);
    }

    public function test_approved_addition_is_included_in_the_composed_current_team(): void
    {
        $this->cv = $this->uploadCv();
        $changeId = $this->requestAddition();

        Passport::actingAs($this->consultant);
        $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', [
            'team_version' => 1,
            'cv_version' => 1,
            'decision' => 'approved',
            'reason' => 'Synthetic addition approved for the accepted team.',
        ], ['Idempotency-Key' => 'team-review-addition-roster-001'])->assertOk();

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes')
            ->assertOk()
            ->assertJsonFragment(['member_id' => self::BASELINE_MEMBER, 'name' => 'Synthetic Baseline Site Manager'])
            ->assertJsonFragment(['member_id' => self::MEMBER, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'qualification' => null]);
    }

    public function test_team_change_request_replays_same_command_and_rejects_changed_payload(): void
    {
        $this->cv = $this->uploadCv();
        $input = $this->changeInput();
        $commandId = 'team-change-idempotency-001';
        $path = '/api/v1/contracts/'.self::CONTRACT.'/site/team-changes';

        $created = $this->postJson($path, $input, ['Idempotency-Key' => $commandId])->assertCreated();
        $changeId = $created->json('data.change_id');

        $this->postJson($path, $input, ['Idempotency-Key' => $commandId])
            ->assertOk()
            ->assertJsonPath('data.change_id', $changeId);
        self::assertSame(1, DB::table('site_team_change_requests')->where('id', $changeId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.team.change.request')->where('record_id', $changeId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.team-change')->where('aggregate_id', $changeId)->count());

        $this->postJson($path, array_replace($input, ['reason' => 'Different synthetic payload.']), ['Idempotency-Key' => $commandId])
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $grant = DB::table('scoped_access_grants')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->where('role_id', 'contractor-site-manager')->first();
        self::assertNotNull($grant);
        DB::table('scoped_access_grants')->where('id', $grant->id)->update([
            'scope_kind' => 'company', 'scope_company_id' => self::OWNER, 'scope_project_id' => null, 'scope_contract_id' => null,
        ]);
        $this->postJson($path, $input, ['Idempotency-Key' => $commandId])->assertNotFound();

        $this->assertDatabaseCount('site_team_change_requests', 1);
        $this->assertDatabaseCount('site_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_assigned_consultant_can_download_the_exact_proposed_cv_and_delivery_is_audited(): void
    {
        $this->cv = $this->uploadCv();
        $changeId = $this->requestAddition();
        Passport::actingAs($this->consultant);

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Length', (string) strlen('Synthetic Site CV bytes.'));
        self::assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $this->assertDatabaseHas('site_audits', ['action' => 'site.team.cv.download.started', 'record_id' => $changeId]);
        $this->assertUnstatableTeamCvUnavailable($changeId);

        Passport::actingAs($this->contractor);
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')->assertNotFound();

        $foreignCompanyId = 'b1000000-0000-4000-8000-000000000099';
        $foreignAccountId = 'b1000000-0000-4000-8000-000000000099';
        $foreignUser = User::factory()->create();
        Company::query()->create(['id' => $foreignCompanyId, 'label' => 'Synthetic Foreign Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $foreignAccountId, 'company_id' => $foreignCompanyId, 'label' => 'Foreign Consultant Reviewer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $foreignAccountId, 'user_id' => $foreignUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $foreignAccountId, 'company_id' => $foreignCompanyId,
            'role_id' => 'execution-site-engineer', 'permission_ids' => ['site.team.change.review'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $foreignAccountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        $fileVersions = \Mockery::mock(FileVersionRepository::class)->shouldIgnoreMissing();
        $fileVersions->shouldNotReceive('findOriginalVersionForExactOwnerScope');
        $this->app->instance(FileVersionRepository::class, $fileVersions);
        $privateFiles = \Mockery::mock(PrivateEvidenceDeliveryRepository::class)->shouldIgnoreMissing();
        $privateFiles->shouldNotReceive('findOriginal');
        $this->app->instance(PrivateEvidenceDeliveryRepository::class, $privateFiles);
        $privateObjects = \Mockery::mock(PrivateEvidenceObjectStore::class)->shouldIgnoreMissing();
        $privateObjects->shouldNotReceive('open');
        $this->app->instance(PrivateEvidenceObjectStore::class, $privateObjects);
        Passport::actingAs($foreignUser);
        $foreignCvResponse = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TEAM_CV_NOT_FOUND');
        self::assertStringNotContainsString($changeId, $foreignCvResponse->getContent());
        self::assertStringNotContainsString($this->cv, $foreignCvResponse->getContent());
        self::assertStringNotContainsString('Synthetic Site CV bytes.', $foreignCvResponse->getContent());
        self::assertFalse($foreignCvResponse->headers->has('Content-Disposition'));
        self::assertFalse($foreignCvResponse->headers->has('Content-Length'));
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.team.cv.download.started')->where('record_id', $changeId)->count());

        DB::table('contracts')->where('id', self::CONTRACT)->update(['site_activation' => 'Unavailable']);
        Passport::actingAs($this->consultant);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.team.cv.download.started')->where('record_id', $changeId)->count());
    }

    public function test_a_person_team_version_cannot_receive_a_second_cv_version_one(): void
    {
        $first = $this->uploadCv();
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/cv', ['team_version' => 1, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv-replacement.pdf', 'Synthetic replacement CV bytes.')], ['Idempotency-Key' => 'site-team-cv-upload-002'])
            ->assertStatus(409)->assertJsonPath('error.code', 'TEAM_CV_VERSION_EXISTS');
        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertSame($first, DB::table('controlled_file_versions')->where('file_version_id', $first)->value('file_version_id'));
        $this->assertDatabaseCount('site_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_cv_versions_increase_monotonically_for_the_same_person_across_team_versions(): void
    {
        $first = $this->uploadCv();
        $secondResponse = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/cv', ['team_version' => 2, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv-v2.pdf', 'Synthetic updated CV bytes.')], ['Idempotency-Key' => 'site-team-cv-upload-version-2'])->assertCreated();
        $second = $secondResponse->json('data.cv_file_version_id');
        $secondFile = DB::table('controlled_file_versions')->where('file_version_id', $second)->first();
        $secondAuditRecord = DB::table('site_audits')->where('action', 'site.team.cv.upload')->where('record_id', self::MEMBER)->get()->first(function (object $audit) use ($second): bool {
            $metadata = json_decode($audit->metadata, true, flags: JSON_THROW_ON_ERROR);

            return $metadata['cvFileVersionId'] === $second;
        });
        $this->assertNotNull($secondAuditRecord);
        $secondAudit = json_decode($secondAuditRecord->metadata, true, flags: JSON_THROW_ON_ERROR);
        $secondEvent = json_decode(DB::table('outbox_messages')->where('aggregate_id', $second)->value('payload'), true, flags: JSON_THROW_ON_ERROR);

        $this->assertSame(1, $this->cvVersion($first));
        $this->assertSame(2, $secondResponse->json('data.cv_version'));
        $this->assertSame(2, $this->cvVersion($second));
        $this->assertSame(2, $secondAudit['cvVersion']);
        $this->assertEqualsCanonicalizing($this->evidenceRef($secondFile), $secondAudit['evidenceRef']);
        $this->assertEqualsCanonicalizing($this->evidenceRef($secondFile), $secondEvent['payload']['evidenceRefs'][0]);
        $this->assertDatabaseHas('controlled_file_versions', ['file_version_id' => $second, 'owning_record_id' => self::MEMBER, 'owning_business_version' => 2, 'evidence_kind' => 'site-team-cv']);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/cv', ['team_version' => 2, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv-v2.pdf', 'Synthetic updated CV bytes.')], ['Idempotency-Key' => 'site-team-cv-upload-version-2'])->assertOk()->assertJsonPath('data.cv_file_version_id', $second)->assertJsonPath('data.cv_version', 2);
        $this->assertDatabaseCount('site_team_member_cv_versions', 2);
    }

    public function test_uploaded_cv_file_version_cannot_be_mutated(): void
    {
        $cv = $this->uploadCv();
        try {
            DB::table('controlled_file_versions')->where('file_version_id', $cv)->update(['filename' => 'changed.pdf']);
            self::fail('Controlled FileVersion metadata must be immutable.');
        } catch (QueryException) {
            $this->assertDatabaseHas('controlled_file_versions', ['file_version_id' => $cv, 'filename' => 'synthetic-cv.pdf']);
        }
    }

    public function test_approval_is_required_before_commencement_and_success_binds_exact_approval(): void
    {
        $changeId = $this->requestAddition();
        $this->assertDatabaseHas('site_team_change_requests', ['id' => $changeId, 'contract_id' => self::CONTRACT, 'member_id' => self::MEMBER, 'team_version' => 1, 'cv_file_version_id' => $this->cv, 'cv_version' => 1, 'state' => 'pending']);
        $this->assertDatabaseHas('site_audits', ['action' => 'site.team.change.request', 'record_id' => $changeId]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'site.team-change', 'aggregate_id' => $changeId]);
        $cvRow = DB::table('controlled_file_versions')->where('file_version_id', $this->cv)->first();
        $cvRef = $this->evidenceRef($cvRow);
        $requestAudit = json_decode(DB::table('site_audits')->where('action', 'site.team.change.request')->where('record_id', $changeId)->value('metadata'), true, flags: JSON_THROW_ON_ERROR);
        $requestEvent = json_decode(DB::table('outbox_messages')->where('aggregate_id', $changeId)->value('payload'), true, flags: JSON_THROW_ON_ERROR);
        $this->assertEqualsCanonicalizing($cvRef, $requestAudit['evidenceRef']);
        $this->assertEqualsCanonicalizing($cvRef, $requestEvent['payload']['evidenceRefs'][0]);
        $this->assertSame(self::MEMBER, $requestAudit['memberId']);
        $this->assertSame(1, $requestAudit['teamVersion']);
        $this->assertSame(1, $requestAudit['cvVersion']);
        $commence = ['member_id' => self::MEMBER, 'team_version' => 1, 'approval_id' => (string) Str::uuid(), 'approval_version' => 1];
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $commence, ['Idempotency-Key' => 'team-start-blocked-001'])->assertUnprocessable()->assertJsonPath('error.code', 'SITE_TEAM_APPROVAL_REQUIRED');
        $this->assertDatabaseCount('site_team_member_commencements', 0);
        $this->assertDatabaseHas('site_audits', ['action' => 'site.team.member.commence.denied', 'record_id' => self::MEMBER]);

        Passport::actingAs($this->consultant);
        $review = $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', ['team_version' => 1, 'cv_version' => 1, 'decision' => 'approved', 'reason' => 'Synthetic CV and named role approved.'], ['Idempotency-Key' => 'team-review-approved-001'])->assertOk();
        $approvalId = $review->json('data.approval_id');
        $reviewAudit = json_decode(DB::table('site_audits')->where('action', 'site.team.change.review')->where('record_id', $changeId)->value('metadata'), true, flags: JSON_THROW_ON_ERROR);
        $reviewEvent = DB::table('outbox_messages')->where('aggregate_id', $changeId)->get(['payload'])->map(static fn (object $row): array => json_decode($row->payload, true, flags: JSON_THROW_ON_ERROR))->first(static fn (array $event): bool => $event['payload']['transition'] === 'site.team.change.review');
        $this->assertEqualsCanonicalizing($cvRef, $reviewAudit['evidenceRef']);
        $this->assertNotNull($reviewEvent);
        $this->assertEqualsCanonicalizing($cvRef, $reviewEvent['payload']['evidenceRefs'][0]);
        $this->assertSame(self::MEMBER, $reviewAudit['memberId']);
        $this->assertSame($this->cv, $reviewAudit['cvFileVersionId']);
        $this->assertSame(1, $reviewAudit['cvVersion']);
        $notificationOutbox = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_type', 'site.team-change')->where('aggregate_id', $changeId)->first();
        $this->assertNotNull($notificationOutbox);
        $intentPayload = json_decode((string) $notificationOutbox->payload, true, flags: JSON_THROW_ON_ERROR);
        $intent = $intentPayload['in_app_notification'];
        $this->assertSame($reviewEvent['eventId'], $intent['source_event_key']);
        $this->assertSame(self::CONTRACTOR_ACCOUNT, $intent['recipient_account_id']);
        $this->assertSame('contractor-site-manager', $intent['recipient_role']);
        $this->assertSame('site-team-change-approved', $intent['system_notice_code']);
        $this->assertSame('Active', $intent['record_state']);
        $this->assertArrayNotHasKey('reason', $intent);
        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            (string) $notificationOutbox->event_id,
            (string) $notificationOutbox->event_type,
            (int) $notificationOutbox->schema_version,
            (string) $notificationOutbox->aggregate_type,
            (string) $notificationOutbox->aggregate_id,
            $notificationOutbox->scope_company_id,
            $notificationOutbox->scope_project_id,
            $intentPayload,
            now()->toISOString(),
            0,
        ));
        $this->assertDatabaseHas('in_app_notification_delivery_attempts', ['event_id' => $notificationOutbox->event_id, 'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'outcome' => 'materialized']);
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT)->where('source_record_id', $changeId)->where('system_notice_code', 'site-team-change-approved')->count());
        $misdirectedPayload = $intentPayload;
        $misdirectedPayload['in_app_notification']['recipient_account_id'] = self::OWNER_ACCOUNT;
        $misdirectedEventId = (string) Str::uuid();
        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $misdirectedEventId, (string) $notificationOutbox->event_type, (int) $notificationOutbox->schema_version,
            (string) $notificationOutbox->aggregate_type, (string) $notificationOutbox->aggregate_id,
            $notificationOutbox->scope_company_id, $notificationOutbox->scope_project_id, $misdirectedPayload,
            now()->toISOString(), 0,
        ));
        $this->assertDatabaseHas('in_app_notification_delivery_attempts', ['event_id' => $misdirectedEventId, 'recipient_customer_account_id' => self::OWNER_ACCOUNT, 'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable']);
        $this->assertDatabaseHas('site_notifications', [
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'category' => 'approved',
            'required_permission_id' => 'site.team.change.request',
            'source_record_type' => 'site.team-change',
            'source_record_id' => $changeId,
            'source_business_version' => 1,
            'system_notice_code' => 'site-team-change-approved',
            'target_path' => '/dashboard/projects/'.self::PROJECT.'/contracts/'.self::CONTRACT.'/team#site-team-change-'.$changeId,
        ]);
        $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', [
            'team_version' => 1,
            'cv_version' => 1,
            'decision' => 'approved',
            'reason' => 'Synthetic CV and named role approved.',
        ], ['Idempotency-Key' => 'team-review-approved-001'])->assertOk()->assertJsonPath('data.approval_id', $approvalId);
        self::assertSame(1, DB::table('site_notifications')->where('source_record_type', 'site.team-change')->where('source_record_id', $changeId)->count());
        Passport::actingAs($this->contractor);
        $inbox = app(ListSiteNotifications::class)->list($this->contractor, self::CONTRACT);
        self::assertSame('ready', $inbox['status']);
        self::assertContains('site-team-change-approved', array_column($inbox['items'], 'systemNoticeCode'));
        $stale = array_replace($commence, ['team_version' => 2, 'approval_id' => $approvalId]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $stale, ['Idempotency-Key' => 'team-start-stale-version-001'])->assertUnprocessable();
        $this->assertDatabaseCount('site_team_member_commencements', 0);
        $commence['approval_id'] = $approvalId;
        $response = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $commence, ['Idempotency-Key' => 'team-start-approved-001'])->assertCreated()
            ->assertJsonPath('data.approval_id', $approvalId)->assertJsonPath('data.team_version', 1);
        $this->assertDatabaseHas('site_team_member_commencements', ['contract_id' => self::CONTRACT, 'member_id' => self::MEMBER, 'team_version' => 1, 'approval_id' => $approvalId, 'approval_version' => 1]);
        $commencementId = $response->json('data.commencement_id');
        $auditCount = DB::table('site_audits')->where('action', 'site.team.member.commence')->where('record_id', self::MEMBER)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_type', 'site.team-member-commencement')->where('scope_project_id', self::PROJECT)->count();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $commence, ['Idempotency-Key' => 'team-start-approved-001'])
            ->assertOk()
            ->assertJsonPath('data.commencement_id', $commencementId)
            ->assertJsonPath('data.approval_id', $approvalId)
            ->assertJsonPath('data.team_version', 1);
        $this->assertDatabaseCount('site_team_member_commencements', 1);
        self::assertSame($auditCount, DB::table('site_audits')->where('action', 'site.team.member.commence')->where('record_id', self::MEMBER)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_type', 'site.team-member-commencement')->where('scope_project_id', self::PROJECT)->count());
        self::assertSame(1, DB::table('site_notifications')->where('source_record_type', 'site.team-change')->where('source_record_id', $changeId)->count());
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $revokedInbox = app(ListSiteNotifications::class)->list($this->contractor, self::CONTRACT);
        self::assertNotContains('site-team-change-approved', array_column($revokedInbox['items'], 'systemNoticeCode'));
    }

    public function test_replacement_request_must_target_a_current_contract_team_member(): void
    {
        $this->cv = $this->uploadCv();
        $input = array_replace($this->changeInput(), [
            'change_type' => 'replacement',
            'replaces_member_id' => (string) Str::uuid(),
            'reason' => 'Synthetic replacement request for a member outside this contract roster.',
        ]);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $input, ['Idempotency-Key' => 'team-change-replace-unknown-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TEAM_MEMBER_NOT_CURRENT');
        $this->assertDatabaseCount('site_team_change_requests', 0);
    }

    public function test_addition_cannot_reuse_a_current_contract_team_member_id(): void
    {
        $this->cv = $this->uploadCv(self::BASELINE_MEMBER);
        $input = array_replace($this->changeInput(), [
            'member_id' => self::BASELINE_MEMBER,
            'cv_file_version_id' => $this->cv,
            'change_type' => 'addition',
            'replaces_member_id' => null,
        ]);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $input, ['Idempotency-Key' => 'team-change-add-existing-member-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TEAM_MEMBER_ALREADY_CURRENT');
        $this->assertDatabaseCount('site_team_change_requests', 0);
    }

    public function test_team_change_request_requires_an_explicit_nullable_replacement_target(): void
    {
        $this->cv = $this->uploadCv();
        $input = $this->changeInput();
        unset($input['replaces_member_id']);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $input, ['Idempotency-Key' => 'team-change-explicit-target-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');
        $this->assertDatabaseCount('site_team_change_requests', 0);
    }

    public function test_roster_member_from_another_company_cannot_be_used_as_replacement_target(): void
    {
        $this->cv = $this->uploadCv();
        DB::table('site_contract_team_rosters')->insert([
            'id' => (string) Str::uuid(), 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
            'company_id' => self::CONSULTANT, 'member_id' => 'b1000000-0000-4000-8000-000000000014', 'team_version' => 1,
            'name' => 'Synthetic Other Company Engineer', 'role' => 'Site Engineer', 'qualification' => 'Synthetic degree',
            'professional_body' => null, 'registration_no' => null, 'years_experience' => 5,
            'project_experience' => json_encode([], JSON_THROW_ON_ERROR),
            'source_ref' => json_encode(['recordType' => 'synthetic.awarded-team', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        $input = array_replace($this->changeInput(), [
            'change_type' => 'replacement',
            'replaces_member_id' => 'b1000000-0000-4000-8000-000000000014',
        ]);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $input, ['Idempotency-Key' => 'team-change-cross-company-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TEAM_MEMBER_NOT_CURRENT');
        $this->assertDatabaseCount('site_team_change_requests', 0);
    }

    public function test_approved_replacement_replaces_only_the_selected_current_team_member(): void
    {
        $this->cv = $this->uploadCv();
        $replacement = array_replace($this->changeInput(), [
            'change_type' => 'replacement',
            'replaces_member_id' => self::BASELINE_MEMBER,
            'reason' => 'Synthetic replacement with a stronger relevant site delivery profile.',
        ]);
        $changeId = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $replacement, ['Idempotency-Key' => 'team-change-replace-valid-001'])
            ->assertCreated()->json('data.change_id');

        Passport::actingAs($this->consultant);
        $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', [
            'team_version' => 1, 'cv_version' => 1, 'decision' => 'approved', 'reason' => 'Synthetic replacement qualifications approved.',
        ], ['Idempotency-Key' => 'team-review-replace-valid-001'])->assertOk();

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes')
            ->assertOk()
            ->assertJsonPath('data.current_team.0.member_id', self::MEMBER)
            ->assertJsonPath('data.current_team.0.name', 'Synthetic Site Manager');
        $this->assertDatabaseHas('site_team_change_requests', ['id' => $changeId, 'replaces_member_id' => self::BASELINE_MEMBER, 'state' => 'approved']);
    }

    public function test_only_one_pending_replacement_can_target_a_current_member(): void
    {
        $this->cv = $this->uploadCv();
        $replacement = array_replace($this->changeInput(), ['change_type' => 'replacement', 'replaces_member_id' => self::BASELINE_MEMBER]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $replacement, ['Idempotency-Key' => 'team-change-replace-pending-001'])->assertCreated();

        $secondMemberId = (string) Str::uuid();
        $secondCv = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.$secondMemberId.'/cv', [
            'team_version' => 1,
            'file' => UploadedFile::fake()->createWithContent('synthetic-second-replacement-cv.pdf', 'Synthetic second replacement CV bytes.'),
        ], ['Idempotency-Key' => 'team-change-replace-pending-cv-002'])->assertCreated()->json('data.cv_file_version_id');
        $secondReplacement = array_replace($replacement, ['member_id' => $secondMemberId, 'cv_file_version_id' => $secondCv]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $secondReplacement, ['Idempotency-Key' => 'team-change-replace-pending-002'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'TEAM_MEMBER_REPLACEMENT_PENDING');
        $this->assertDatabaseCount('site_team_change_requests', 1);
    }

    public function test_consultant_rejection_and_cv_scope_mismatch_never_authorize_start(): void
    {
        $this->cv = $this->uploadCv();
        $wrongCv = (string) Str::uuid();
        DB::table('controlled_file_versions')->insert(['id' => 'file:'.$wrongCv, 'file_version_id' => $wrongCv, 'file_id' => (string) Str::uuid(), 'filename' => 'synthetic-foreign-cv.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT, 'uploader_company_id' => self::CONTRACTOR, 'server_recorded_at' => now(), 'object_version_id' => 'synthetic-foreign-cv-object', 'checksum_sha256' => hash('sha256', $wrongCv), 'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => null, 'scope_tender_id' => null, 'owning_record_type' => 'site.team-change', 'owning_record_id' => self::MEMBER, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'evidence_kind' => 'site-team-cv', 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now()]);
        $invalid = array_replace($this->changeInput(), ['cv_file_version_id' => $wrongCv]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $invalid, ['Idempotency-Key' => 'team-cv-wrong-scope-001'])->assertUnprocessable()->assertJsonPath('error.code', 'TEAM_CV_INVALID');
        $this->assertDatabaseCount('site_team_change_requests', 0);
        $wrongCvVersion = array_replace($this->changeInput(), ['cv_version' => 2]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $wrongCvVersion, ['Idempotency-Key' => 'team-cv-wrong-version-001'])->assertUnprocessable()->assertJsonPath('error.code', 'TEAM_CV_INVALID');
        $this->assertDatabaseCount('site_team_change_requests', 0);
        $changeId = $this->requestAddition();
        Passport::actingAs($this->consultant);
        $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', ['team_version' => 1, 'cv_version' => 1, 'decision' => 'rejected', 'reason' => 'Synthetic CV does not meet the proposed role.'], ['Idempotency-Key' => 'team-review-rejected-001'])->assertOk()->assertJsonPath('data.decision', 'rejected');
        $this->assertDatabaseHas('site_notifications', [
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'category' => 'returned',
            'source_record_type' => 'site.team-change',
            'source_record_id' => $changeId,
            'system_notice_code' => 'site-team-change-rejected',
            'target_path' => '/dashboard/projects/'.self::PROJECT.'/contracts/'.self::CONTRACT.'/team#site-team-change-'.$changeId,
        ]);
        $rejectionIntent = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_type', 'site.team-change')->where('aggregate_id', $changeId)->first();
        self::assertNotNull($rejectionIntent);
        $rejectionPayload = json_decode((string) $rejectionIntent->payload, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame('site-team-change-rejected', $rejectionPayload['in_app_notification']['system_notice_code']);
        self::assertSame('returned', $rejectionPayload['in_app_notification']['category']);
        $this->postJson('/api/v1/site/team-changes/'.$changeId.'/commands:review', ['team_version' => 1, 'cv_version' => 1, 'decision' => 'rejected', 'reason' => 'Synthetic CV does not meet the proposed role.'], ['Idempotency-Key' => 'team-review-rejected-001'])->assertOk();
        self::assertSame(1, DB::table('site_notifications')->where('source_record_type', 'site.team-change')->where('source_record_id', $changeId)->count());
        Passport::actingAs($this->contractor);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', ['member_id' => self::MEMBER, 'team_version' => 1, 'approval_id' => (string) Str::uuid(), 'approval_version' => 1], ['Idempotency-Key' => 'team-start-rejected-001'])->assertUnprocessable();
        $this->assertDatabaseCount('site_team_member_commencements', 0);
    }

    private function requestAddition(): string
    {
        if (! isset($this->cv)) {
            $this->cv = $this->uploadCv();
        }

        return $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes', $this->changeInput(), ['Idempotency-Key' => 'team-change-addition-001'])->assertCreated()->json('data.change_id');
    }

    /** @return array<string, mixed> */
    private function changeInput(): array
    {
        return ['member_id' => self::MEMBER, 'team_version' => 1, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $this->cv, 'cv_version' => 1, 'change_type' => 'addition', 'replaces_member_id' => null, 'reason' => 'Synthetic post-award staffing addition.'];
    }

    private function assertUnstatableTeamCvUnavailable(string $changeId): void
    {
        if (! in_array('unstatable-site-team-cv', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-team-cv', UnstatableSiteTeamCvStream::class);
        }
        UnstatableSiteTeamCvStream::$closeCount = 0;
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-team-cv://cv', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        $startedBefore = DB::table('site_audits')->where('record_id', $changeId)->where('action', 'site.team.cv.download.started')->count();
        $completedBefore = DB::table('site_audits')->where('record_id', $changeId)->where('action', 'site.team.cv.download.completed')->count();

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv');

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')->assertJsonPath('error.retryable', true)
            ->assertDontSee('Synthetic Site CV bytes.', false)
            ->assertDontSee('synthetic-cv.pdf', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteTeamCvStream::$closeCount);
        self::assertSame($startedBefore, DB::table('site_audits')->where('record_id', $changeId)->where('action', 'site.team.cv.download.started')->count());
        self::assertSame($completedBefore, DB::table('site_audits')->where('record_id', $changeId)->where('action', 'site.team.cv.download.completed')->count());
    }

    private function uploadCv(string $memberId = self::MEMBER): string
    {
        $commandId = $memberId === self::MEMBER ? 'site-team-cv-upload-001' : $memberId;

        return $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.$memberId.'/cv', ['team_version' => 1, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv.pdf', 'Synthetic Site CV bytes.')], ['Idempotency-Key' => $commandId])->assertCreated()->json('data.cv_file_version_id');
    }

    private function cvVersion(string $fileVersionId): int
    {
        return (int) DB::table('site_team_member_cv_versions')->where('file_version_id', $fileVersionId)->value('cv_version');
    }

    /** @return array<string, mixed> */
    private function evidenceRef(object $fileVersion): array
    {
        return [
            'fileVersionId' => $fileVersion->file_version_id,
            'fileId' => $fileVersion->file_id,
            'objectVersionId' => $fileVersion->object_version_id,
            'checksumSha256' => $fileVersion->checksum_sha256,
            'scope' => ['projectId' => $fileVersion->project_id, 'companyId' => $fileVersion->scope_company_id, 'contractId' => $fileVersion->scope_contract_id],
            'owningBusinessVersion' => ['recordType' => $fileVersion->owning_record_type, 'recordId' => $fileVersion->owning_record_id, 'businessVersion' => (int) $fileVersion->owning_business_version],
        ];
    }

    /** @param list<string> $permissions */
    private function grant(string $account, string $company, string $role, array $permissions): void
    {
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $account, 'company_id' => $company, 'role_id' => $role, 'permission_ids' => $permissions, 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(10), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function seedActiveCompanySubscriptions(): void
    {
        $planId = 'b1000000-0000-4000-8000-000000000011';
        $planVersionId = 'b1000000-0000-4000-8000-000000000012';

        DB::table('platform_plans')->insert([
            'id' => $planId,
            'code' => 'synthetic-site-operational-plan',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('platform_plan_versions')->insert([
            'id' => $planVersionId,
            'platform_plan_id' => $planId,
            'version' => 1,
            'amount_minor' => 100,
            'currency' => 'EGP',
            'interval_count' => 1,
            'interval_unit' => 'month',
            'entitlements' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        foreach ([
            [self::CONTRACTOR, self::CONTRACTOR_ACCOUNT, '13', '15', '17', '19'],
            [self::CONSULTANT, self::CONSULTANT_ACCOUNT, '14', '16', '18', '20'],
        ] as [$companyId, $accountId, $subscriptionSuffix, $acceptanceSuffix, $checkoutSuffix, $periodSuffix]) {
            $subscriptionId = 'b1000000-0000-4000-8000-0000000000'.$subscriptionSuffix;
            $checkoutId = 'b1000000-0000-4000-8000-0000000000'.$checkoutSuffix;

            DB::table('company_subscriptions')->insert([
                'id' => $subscriptionId,
                'company_id' => $companyId,
                'current_plan_version_id' => $planVersionId,
                'state' => 'active',
                'business_version' => 1,
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('company_subscription_acceptances')->insert([
                'id' => 'b1000000-0000-4000-8000-0000000000'.$acceptanceSuffix,
                'company_subscription_id' => $subscriptionId,
                'platform_plan_version_id' => $planVersionId,
                'accepted_by_customer_account_id' => $accountId,
                'accepted_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('company_subscription_checkout_requests')->insert([
                'id' => $checkoutId,
                'company_id' => $companyId,
                'company_subscription_id' => $subscriptionId,
                'platform_plan_version_id' => $planVersionId,
                'idempotency_key' => 'synthetic-site-checkout-'.$companyId,
                'provider_key' => 'paymob',
                'provider_order_reference' => 'synthetic-site-order-'.$companyId,
                'amount_minor' => 100,
                'currency' => 'EGP',
                'requested_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('company_subscription_periods')->insert([
                'id' => 'b1000000-0000-4000-8000-0000000000'.$periodSuffix,
                'company_subscription_id' => $subscriptionId,
                'platform_plan_version_id' => $planVersionId,
                'checkout_request_id' => $checkoutId,
                'starts_at' => now()->subDay(),
                'ends_at' => now()->addDays(30),
                'state' => 'verified',
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
}

final class UnstatableSiteTeamCvStream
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
