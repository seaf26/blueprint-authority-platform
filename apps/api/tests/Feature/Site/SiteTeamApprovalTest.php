<?php

namespace Tests\Feature\Site;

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
        Project::query()->create(['id' => self::PROJECT, 'label' => 'Synthetic Site Team', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:site-team:v1']]);
        DB::table('contracts')->insert(['id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'letter-of-award', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'BaselineLocked', 'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('execution_appointments')->insert(['id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONSULTANT, 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $this->grant(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'contractor-site-manager', ['site.team.change.request', 'site.team.member.commence']);
        $this->grant(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'execution-site-engineer', ['site.team.change.review']);
        Passport::actingAs($this->contractor);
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
            ->assertJsonPath('data.items.0.state', 'pending');

        Passport::actingAs($this->consultant);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes')
            ->assertOk()
            ->assertJsonPath('data.items.0.cv_version', 1)
            ->assertJsonPath('data.items.0.decision', null);
    }

    public function test_assigned_consultant_can_download_the_exact_proposed_cv_and_delivery_is_audited(): void
    {
        $this->cv = $this->uploadCv();
        $changeId = $this->requestAddition();
        Passport::actingAs($this->consultant);

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $this->assertDatabaseHas('site_audits', ['action' => 'site.team.cv.download.started', 'record_id' => $changeId]);

        Passport::actingAs($this->contractor);
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/team-changes/'.$changeId.'/cv')->assertNotFound();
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
        Passport::actingAs($this->contractor);
        $stale = array_replace($commence, ['team_version' => 2, 'approval_id' => $approvalId]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $stale, ['Idempotency-Key' => 'team-start-stale-version-001'])->assertUnprocessable();
        $this->assertDatabaseCount('site_team_member_commencements', 0);
        $commence['approval_id'] = $approvalId;
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/commands:commence', $commence, ['Idempotency-Key' => 'team-start-approved-001'])->assertCreated()
            ->assertJsonPath('data.approval_id', $approvalId)->assertJsonPath('data.team_version', 1);
        $this->assertDatabaseHas('site_team_member_commencements', ['contract_id' => self::CONTRACT, 'member_id' => self::MEMBER, 'team_version' => 1, 'approval_id' => $approvalId, 'approval_version' => 1]);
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

    private function uploadCv(): string
    {
        return $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/team-members/'.self::MEMBER.'/cv', ['team_version' => 1, 'file' => UploadedFile::fake()->createWithContent('synthetic-cv.pdf', 'Synthetic Site CV bytes.')], ['Idempotency-Key' => 'site-team-cv-upload-001'])->assertCreated()->json('data.cv_file_version_id');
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
}
