<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteInspectionRepository;
use App\Modules\Site\Services\ApproveSiteContractorDrawing;
use App\Modules\Site\Services\ClaimSiteInspection;
use App\Modules\Site\Services\DownloadGradeCCorrectionEvidence;
use App\Modules\Site\Services\DownloadGradeDSiteNcrResponseEvidence;
use App\Modules\Site\Services\DownloadManualSiteNcrEvidence;
use App\Modules\Site\Services\DownloadSiteInspectionEvidence;
use App\Modules\Site\Services\DownloadSiteRfiAttachment;
use App\Modules\Site\Services\GradeDSiteNcrEvidenceDelivery;
use App\Modules\Site\Services\SiteInspectionEvidenceDelivery;
use App\Modules\Site\Services\SiteManualNcrEvidenceDelivery;
use App\Modules\Site\Services\SiteRfiAttachmentDelivery;
use App\Modules\Site\Services\SubmitSiteContractorDrawing;
use App\Modules\Site\Services\SubmitSiteGradeDispute;
use App\Modules\Site\Services\SubmitSiteInspection;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ExecutionAppointmentLookupTest extends TestCase
{
    use DatabaseMigrations;
    use SeedsCompanyOperationalSubscription;

    private User $consultantUser;

    private User $contractorUser;

    private const OWNER_COMPANY_ID = '55000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '55000000-0000-0000-0000-000000000002';

    private const CONSULTANT_COMPANY_ID = '55000000-0000-0000-0000-000000000003';

    private const PROJECT_ID = '75000000-0000-0000-0000-000000000001';

    private const CONTRACT_ID = '76000000-0000-0000-0000-000000000001';

    private const FOREIGN_CONTRACT_ID = '76000000-0000-0000-0000-000000000002';

    private const CONSULTANT_ACCOUNT_ID = '65000000-0000-0000-0000-000000000003';

    private const CONTRACTOR_ENTITLEMENT_ACCOUNT_ID = '65000000-0000-0000-0000-000000000099';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-26 10:30:00');

        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Execution Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $user = User::factory()->create();
        $this->consultantUser = $user;
        CustomerAccount::query()->create([
            'id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Resident Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Subscription Acceptance Account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY_ID, self::CONSULTANT_ACCOUNT_ID);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY_ID, self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Contract Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $user->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:contract-project:v1'],
        ]);
        $this->insertContract(self::CONTRACT_ID, 'Active');
        $this->insertContract(self::FOREIGN_CONTRACT_ID, 'Active');
        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => '2026-10-26 10:00:00',
            'updated_at' => '2026-10-26 10:00:00',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-site-engineer',
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_current_execution_appointment_unlocks_only_the_matching_contract_grant(): void
    {
        $policy = $this->app->make(ScopedAccessPolicy::class);
        $request = new ScopedAccessRequest(
            self::CONSULTANT_ACCOUNT_ID,
            'contract.read',
            ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
            AppointmentRequirement::Execution,
            Carbon::parse('2026-10-26 10:30:00'),
        );

        self::assertTrue($policy->allows($request));
        self::assertFalse($policy->allows(new ScopedAccessRequest(
            self::CONSULTANT_ACCOUNT_ID,
            'contract.read',
            ScopedGrantScope::contract(self::PROJECT_ID, self::FOREIGN_CONTRACT_ID),
            AppointmentRequirement::Execution,
            Carbon::parse('2026-10-26 10:30:00'),
        )));
    }

    public function test_execution_appointment_uses_inclusive_start_exclusive_end_and_active_contract_state(): void
    {
        $policy = $this->app->make(ScopedAccessPolicy::class);
        self::assertTrue($policy->allows($this->requestAt('2026-10-26 10:00:00')));
        self::assertFalse($policy->allows($this->requestAt('2026-10-26 11:00:00')));

        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['state' => 'Draft']);
        self::assertFalse($policy->allows($this->requestAt('2026-10-26 10:30:00')));
    }

    public function test_contract_read_returns_only_the_current_contract_lifecycle_projection(): void
    {
        Passport::actingAs($this->consultantUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.contract_id', self::CONTRACT_ID)
            ->assertJsonPath('data.business_version', 1)
            ->assertJsonPath('data.state', 'Active')
            ->assertJsonPath('data.programme_status', 'PendingApproval')
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonMissingPath('data.awarded_company_id')
            ->assertJsonMissingPath('data.terms_file_version_id');
    }

    public function test_contract_read_hides_a_record_when_the_grant_targets_another_contract(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['scope_contract_id' => self::FOREIGN_CONTRACT_ID]);
        Passport::actingAs($this->consultantUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');
    }

    public function test_open_site_inspection_is_claimed_once_by_an_appointed_engineer_while_programme_is_pending(): void
    {
        $this->seedClaimableSiteInspection();
        Passport::actingAs($this->consultantUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.work_item.code', 'STR-01');

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000001',
        ])->assertCreated()
            ->assertJsonPath('data.inspection_request_id', '81000000-0000-0000-0000-000000000001');

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(1, DB::table('site_inspection_claims')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.claim')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(['name' => 'site-contract', 'version' => '1.0.0'], $event['producer']);
        self::assertSame('site.ir.claim', $event['payload']['transition']);
        self::assertSame([], $event['payload']['evidenceRefs']);
        self::assertSame('81000000-0000-0000-0000-000000000001', $event['payload']['result']['recordId']);
        self::assertSame('PendingApproval', DB::table('contracts')->where('id', self::CONTRACT_ID)->value('programme_status'));

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000002',
        ])->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_ALREADY_CLAIMED');
    }

    public function test_concurrent_site_first_claim_commits_only_one_claim_audit_and_outbox_event(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->assertParallelCommandStatuses(
            ClaimSiteInspection::class,
            $this->consultantUser->id,
            ['command_id' => 'claim-race-first'],
            ['command_id' => 'claim-race-second'],
            'site_inspection_requests',
            $inspectionId,
            ['claimed', 'already-claimed'],
            [self::CONTRACT_ID, $inspectionId],
        );

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', $inspectionId)->value('state'));
        self::assertSame(1, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.claim')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->where('aggregate_id', $inspectionId)->count());
    }

    public function test_distinct_eligible_site_engineers_compete_for_one_claim_and_exactly_one_wins(): void
    {
        $this->seedClaimableSiteInspection();
        $secondUser = User::factory()->create();
        $secondAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create([
            'id' => $secondAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Second Consultant Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $secondAccountId,
            'user_id' => $secondUser->id,
        ]);
        $secondGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $secondGrant->id = '95000000-0000-0000-0000-000000000009';
        $secondGrant->customer_account_id = $secondAccountId;
        $secondGrant->save();

        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->assertParallelCommandStatuses(
            ClaimSiteInspection::class,
            [$this->consultantUser->id, $secondUser->id],
            ['command_id' => 'claim-race-distinct-first'],
            ['command_id' => 'claim-race-distinct-second'],
            'site_inspection_requests',
            $inspectionId,
            ['claimed', 'already-claimed'],
            [self::CONTRACT_ID, $inspectionId],
        );

        self::assertContains(DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'), [self::CONSULTANT_ACCOUNT_ID, $secondAccountId]);
        self::assertSame(1, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.claim')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->where('aggregate_id', $inspectionId)->count());
    }

    public function test_contractor_submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000011';
        $this->seedSubmissionEvidence($inspectionId);

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-success-01'))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', $inspectionId)
            ->assertJsonPath('data.record_ref.businessVersion', 1);

        $this->assertDatabaseHas('site_inspection_requests', [
            'id' => $inspectionId,
            'contract_id' => self::CONTRACT_ID,
            'state' => 'submitted',
            'submitted_by_customer_account_id' => '65000000-0000-0000-0000-000000000007',
        ]);
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', 'submit-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.submit')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.ir.submit', $event['payload']['transition']);
        self::assertSame('88000000-0000-0000-0000-000000000005', $event['payload']['evidenceRefs'][0]['fileVersionId']);
        self::assertSame('PendingApproval', DB::table('contracts')->where('id', self::CONTRACT_ID)->value('programme_status'));

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonFragment(['id' => $inspectionId, 'state' => 'open']);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000011',
        ])->assertCreated();
    }

    public function test_contractor_can_submit_a_new_inspection_linked_to_its_exact_issued_rfi_answer(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $readGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007');
        $readGrant->permission_ids = ['site.ir.submit', 'site.drawing.submit', 'site.rfi.read'];
        $readGrant->restrictions = ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft', 'correction-required', 'answered', 'submitted']];
        $readGrant->save();
        $rfiId = '89000000-0000-0000-0000-000000000001';
        $answerId = '89000000-0000-0000-0000-000000000002';
        $this->seedInspectionLinkedRfiAnswer($rfiId, $answerId, requiresReinspection: true);
        self::assertNotNull(app(SiteRfiRepository::class)->answerForSubmitterInContract($answerId, 1, self::PROJECT_ID, self::CONTRACT_ID, 1, '65000000-0000-0000-0000-000000000007'));
        self::assertTrue(app(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            '65000000-0000-0000-0000-000000000007', 'site.rfi.read', ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
            AppointmentRequirement::None, Carbon::parse('2026-10-26 10:30:00'), ['contractor-site-engineer'],
            phase: 'Execution', recordState: 'answered',
        )));
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.answerRef.recordId', $answerId)
            ->assertJsonPath('data.items.0.answer.reinspectionStatus', 'required')
            ->assertJsonPath('data.items.0.answer.followUpInspectionRef', null);

        $inspectionId = '81000000-0000-0000-0000-000000000022';
        $this->seedSubmissionEvidence($inspectionId, '88000000-0000-0000-0000-000000000022', 'site-ir-evidence-meta-22');
        $payload = $this->submissionPayload($inspectionId);
        $payload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000022'];
        $payload['rfiAnswerRef'] = ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1];

        $response = $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-answers/'.$answerId.'/commands:submit-reinspection', $payload, $this->submissionHeaders('submit-rfi-linked-ir-01'));
        self::assertSame(201, $response->status(), $response->getContent());
        $response
            ->assertJsonPath('data.linked_rfi_answer_ref.recordType', 'site-rfi-answer')
            ->assertJsonPath('data.linked_rfi_answer_ref.recordId', $answerId)
            ->assertJsonPath('data.linked_rfi_answer_ref.businessVersion', 1);

        $this->assertDatabaseHas('site_inspection_requests', ['id' => $inspectionId, 'linked_rfi_answer_id' => $answerId]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.answerRef.recordId', $answerId)
            ->assertJsonPath('data.items.0.answer.reinspectionStatus', 'request-submitted')
            ->assertJsonPath('data.items.0.answer.followUpInspectionRef.recordId', $inspectionId)
            ->assertJsonMissingPath('data.items.0.answer.followUpInspectionRef.grade');
        $audit = json_decode((string) DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.submit')->value('metadata'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($answerId, $audit['rfiAnswerId']);
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(['name' => 'site-contract', 'version' => '1.0.0'], $event['producer']);
        self::assertArrayNotHasKey('linkedRfiAnswerRef', $event['payload']);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-answers/'.$answerId.'/commands:submit-reinspection', $payload, $this->submissionHeaders('submit-rfi-linked-ir-01'))
            ->assertOk()
            ->assertJsonPath('data.linked_rfi_answer_ref.recordId', $answerId);

        $replacementAnswerId = '89000000-0000-0000-0000-000000000016';
        $this->seedInspectionLinkedRfiAnswer('89000000-0000-0000-0000-000000000015', $replacementAnswerId);
        $changedRetry = $payload;
        $changedRetry['rfiAnswerRef']['recordId'] = $replacementAnswerId;
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-answers/'.$answerId.'/commands:submit-reinspection', $changedRetry, $this->submissionHeaders('submit-rfi-linked-ir-01'))
            ->assertStatus(400)
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');
        self::assertSame($answerId, DB::table('site_inspection_requests')->where('id', $inspectionId)->value('linked_rfi_answer_id'));

        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.linkedRfiAnswerRef.recordId', $answerId)
            ->assertJsonPath('data.linkedRfiAnswerRef.businessVersion', 1);
        try {
            DB::table('site_inspection_requests')->where('id', $inspectionId)->update(['linked_rfi_answer_id' => null]);
            self::fail('The linked RFI answer must remain immutable after submission.');
        } catch (QueryException) {
            self::assertSame($answerId, DB::table('site_inspection_requests')->where('id', $inspectionId)->value('linked_rfi_answer_id'));
        }

        $foreignAnswerId = '89000000-0000-0000-0000-000000000014';
        $foreignInspectionId = '81000000-0000-0000-0000-000000000023';
        CustomerAccount::query()->create([
            'id' => '65000000-0000-0000-0000-000000000008',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Different Contractor Account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $this->seedInspectionLinkedRfiAnswer('89000000-0000-0000-0000-000000000013', $foreignAnswerId, '65000000-0000-0000-0000-000000000008');
        $this->seedSubmissionEvidence($foreignInspectionId, '88000000-0000-0000-0000-000000000023', 'site-ir-evidence-meta-23');
        $foreignPayload = $this->submissionPayload($foreignInspectionId);
        $foreignPayload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000023'];
        $foreignPayload['rfiAnswerRef'] = ['recordType' => 'site-rfi-answer', 'recordId' => $foreignAnswerId, 'businessVersion' => 1];
        $this->postJson('/api/v1/site/inspection-requests', $foreignPayload, $this->submissionHeaders('submit-rfi-other-account-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertDatabaseMissing('site_inspection_requests', ['id' => $foreignInspectionId]);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $foreignInspectionId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $foreignInspectionId)->count());

        $foreignContractAnswerId = '89000000-0000-0000-0000-000000000018';
        $foreignContractInspectionId = '81000000-0000-0000-0000-000000000024';
        $this->seedInspectionLinkedRfiAnswer('89000000-0000-0000-0000-000000000017', $foreignContractAnswerId, '65000000-0000-0000-0000-000000000007', self::FOREIGN_CONTRACT_ID);
        $this->seedSubmissionEvidence($foreignContractInspectionId, '88000000-0000-0000-0000-000000000024', 'site-ir-evidence-meta-24');
        $foreignContractPayload = $this->submissionPayload($foreignContractInspectionId);
        $foreignContractPayload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000024'];
        $foreignContractPayload['rfiAnswerRef'] = ['recordType' => 'site-rfi-answer', 'recordId' => $foreignContractAnswerId, 'businessVersion' => 1];
        $this->postJson('/api/v1/site/inspection-requests', $foreignContractPayload, $this->submissionHeaders('submit-rfi-other-contract-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertDatabaseMissing('site_inspection_requests', ['id' => $foreignContractInspectionId]);
    }

    public function test_rfi_reinspection_follow_up_requires_its_exact_answer_and_generic_inspections_remain_unrelated(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007');
        $grant->permission_ids = ['site.ir.submit', 'site.drawing.submit', 'site.rfi.read'];
        $grant->restrictions = ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft', 'correction-required', 'answered', 'submitted']];
        $grant->save();
        $rfiId = '89000000-0000-0000-0000-000000000030';
        $answerId = '89000000-0000-0000-0000-000000000031';
        $this->seedInspectionLinkedRfiAnswer($rfiId, $answerId, requiresReinspection: true);

        $unrelatedInspectionId = '81000000-0000-0000-0000-000000000030';
        $this->seedSubmissionEvidence($unrelatedInspectionId, '88000000-0000-0000-0000-000000000030', 'site-ir-evidence-meta-30');
        $unrelatedPayload = $this->submissionPayload($unrelatedInspectionId);
        $unrelatedPayload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000030'];
        $this->postJson('/api/v1/site/inspection-requests', $unrelatedPayload, $this->submissionHeaders('submit-unrelated-ir-30'))
            ->assertCreated();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.reinspectionStatus', 'required');

        $followUpInspectionId = '81000000-0000-0000-0000-000000000031';
        $this->seedSubmissionEvidence($followUpInspectionId, '88000000-0000-0000-0000-000000000031', 'site-ir-evidence-meta-31');
        $followUpPayload = $this->submissionPayload($followUpInspectionId);
        $followUpPayload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000031'];
        $followUpPath = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-answers/'.$answerId.'/commands:submit-reinspection';

        $this->postJson($followUpPath, $followUpPayload, $this->submissionHeaders('submit-rfi-follow-up-missing-31'))
            ->assertStatus(400)
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');
        self::assertDatabaseMissing('site_inspection_requests', ['id' => $followUpInspectionId]);

        $wrongVersion = $followUpPayload;
        $wrongVersion['rfiAnswerRef'] = ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 2];
        $this->postJson($followUpPath, $wrongVersion, $this->submissionHeaders('submit-rfi-follow-up-wrong-version-31'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertDatabaseMissing('site_inspection_requests', ['id' => $followUpInspectionId]);

        $followUpPayload['rfiAnswerRef'] = ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1];
        $this->postJson($followUpPath, $followUpPayload, $this->submissionHeaders('submit-rfi-follow-up-31'))
            ->assertCreated()
            ->assertJsonPath('data.linked_rfi_answer_ref.recordId', $answerId)
            ->assertJsonPath('data.linked_rfi_answer_ref.businessVersion', 1);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.reinspectionStatus', 'request-submitted')
            ->assertJsonPath('data.items.0.answer.followUpInspectionRef.recordId', $followUpInspectionId);
    }

    public function test_inspection_options_show_only_current_issued_answers_to_their_original_contractor_submitter(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007');
        $grant->permission_ids = ['site.ir.submit', 'site.drawing.submit', 'site.rfi.read'];
        $grant->restrictions = ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft', 'correction-required', 'answered']];
        $grant->save();
        $this->seedInspectionLinkedRfiAnswer('89000000-0000-0000-0000-000000000011', '89000000-0000-0000-0000-000000000012', requiresReinspection: true);
        $this->seedInspectionLinkedRfiAnswer('89000000-0000-0000-0000-000000000019', '89000000-0000-0000-0000-000000000020', '65000000-0000-0000-0000-000000000007', self::FOREIGN_CONTRACT_ID);

        $options = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonPath('data.rfiAnswers.0.answerRef.recordType', 'site-rfi-answer')
            ->assertJsonPath('data.rfiAnswers.0.answerRef.recordId', '89000000-0000-0000-0000-000000000012')
            ->assertJsonPath('data.rfiAnswers.0.answerRef.businessVersion', 1)
            ->assertJsonPath('data.rfiAnswers.0.requiresReinspection', true)
            ->assertJsonPath('data.rfiAnswers.0.subject', 'Clarify corrected column work');
        self::assertCount(1, $options->json('data.rfiAnswers'));

        $grant->permission_ids = ['site.ir.submit', 'site.drawing.submit'];
        $grant->save();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonPath('data.rfiAnswers', []);
    }

    public function test_contractor_drawing_options_expose_only_current_approved_design_revisions_to_the_current_submitter(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')
            ->update(['permission_ids' => ['site.drawing.submit']]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonPath('data.items.0.designRevisionRef.recordId', '87000000-0000-0000-0000-000000000002')
            ->assertJsonMissingPath('data.items.0.fileVersionId');
    }

    public function test_contractor_uploads_one_private_drawing_version_for_an_exact_current_design_source(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $drawingId = '86000000-0000-0000-0000-000000000084';
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId.'/evidence', [
            'designRevisionId' => '87000000-0000-0000-0000-000000000002',
            'designRevisionBusinessVersion' => 2,
            'discipline' => 'Structural',
            'file' => UploadedFile::fake()->create('shop-drawing.pdf', 10, 'application/pdf'),
        ], ['Idempotency-Key' => 'drawing-evidence-01'])
            ->assertCreated()
            ->assertJsonStructure(['data' => ['file_version_id']]);
    }

    public function test_consultant_review_queue_exposes_only_current_submitted_drawings_with_live_scope(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();

        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000085';
        $this->seedContractorDrawingEvidence($drawingId);
        $contractorUser = $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayload($drawingId), $this->drawingHeaders('drawing-queue-01', 1))->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', $drawingId)
            ->assertJsonPath('data.items.0.ref.businessVersion', 1)
            ->assertJsonPath('data.items.0.discipline', 'Structural');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', $drawingId);

        $secondDrawingId = '86000000-0000-0000-0000-000000000086';
        $secondFileVersionId = '88000000-0000-0000-0000-000000000017';
        $this->seedContractorDrawingEvidence($secondDrawingId, $secondFileVersionId, 'site-drawing-file-meta-cache-02');
        Passport::actingAs($contractorUser);
        $secondDrawingPayload = $this->contractorDrawingPayloadForEvidence($secondDrawingId, $secondFileVersionId);
        $secondDrawingPayload['drawingNumber'] = 'SD-03';
        $this->postJson('/api/v1/site/contractor-drawings', $secondDrawingPayload, $this->drawingHeaders('drawing-queue-02', 1))->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')
            ->assertOk()
            ->assertJsonCount(2, 'data.items')
            ->assertJsonFragment(['recordType' => 'shop-drawing', 'recordId' => $secondDrawingId, 'businessVersion' => 1]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $drawingId);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId)->assertNotFound();
    }

    public function test_contractor_history_lists_only_own_currently_authorized_requests_and_stored_deadlines(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000081';
        $this->seedSubmissionEvidence($inspectionId);
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('site-history-01'))
            ->assertCreated();
        $submittedAt = (string) DB::table('site_inspection_requests')->where('id', $inspectionId)->value('submitted_at');
        $storedDueAt = '2026-10-29 14:45:00';
        $dueRequest = (array) DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $dueRequest['id'] = '81000000-0000-0000-0000-000000000082';
        $dueRequest['submitted_at'] = '2026-10-29 14:30:00';
        $dueRequest['due_at'] = $storedDueAt;
        $dueRequest['created_at'] = '2026-10-29 14:30:00';
        $dueRequest['updated_at'] = '2026-10-29 14:30:00';
        DB::table('site_inspection_requests')->insert($dueRequest);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')
            ->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'submitted', 'correction-required']]]);

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/my-inspection-requests')
            ->assertOk()
            ->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.ref.recordId', $dueRequest['id'])
            ->assertJsonPath('data.items.0.submittedAt', Carbon::parse($dueRequest['submitted_at'])->toISOString())
            ->assertJsonPath('data.items.0.dueAt', Carbon::parse($storedDueAt)->toISOString())
            ->assertJsonPath('data.items.1.ref.recordId', $inspectionId)
            ->assertJsonPath('data.items.1.state', 'submitted')
            ->assertJsonPath('data.items.1.activity', 'Completed concrete work')
            ->assertJsonPath('data.items.1.submittedAt', Carbon::parse($submittedAt)->toISOString())
            ->assertJsonPath('data.items.1.dueAt', null);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/my-inspection-requests')
            ->assertOk()
            ->assertJsonCount(0, 'data.items');
    }

    public function test_original_inspection_request_evidence_download_requires_current_scoped_read_access(): void
    {
        Storage::fake('local');
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000012';
        $photo = UploadedFile::fake()->image('completed-work.jpg', 1, 1);
        $expectedBytes = file_get_contents($photo->getRealPath());
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$inspectionId.'/evidence', [
            'workItemId' => '85000000-0000-0000-0000-000000000001',
            'drawingId' => '86000000-0000-0000-0000-000000000001',
            'drawingBusinessVersion' => 2,
            'file' => $photo,
        ], ['Idempotency-Key' => 'site-ir-download-upload-01'])->assertCreated()->json('data.file_version_id');

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionId, $fileVersionId), $this->submissionHeaders('site-ir-download-submit-01'))
            ->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000012',
        ])->assertCreated();
        $this->grantGradeCAuthority();
        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertOk();
        $consultantDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId);
        $consultantDownload->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('private', (string) $consultantDownload->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $consultantDownload->headers->get('Cache-Control'));
        self::assertSame($expectedBytes, $consultantDownload->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.evidence.download.started')->where('record_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.evidence.download.completed')->where('record_id', $inspectionId)->count());

        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000158', '89000000-0000-0000-0000-000000000158', inspectionId: $inspectionId);
        $gradePayload = $this->gradeCPayload('88000000-0000-0000-0000-000000000158', '89000000-0000-0000-0000-000000000158');
        $gradePayload['target']['recordId'] = $inspectionId;
        $this->postJson('/api/v1/site/inspection-requests/'.$inspectionId.'/grades', $gradePayload, $this->gradeCHeaders('site-ir-download-grade-c-01'))->assertCreated();

        Passport::actingAs($this->contractorUser);
        $this->grantGradeDisputeAuthority();
        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'/dispute-context?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.evidenceFileVersionIds.0', $fileVersionId);
        $disputeManagerDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId);
        $disputeManagerDownload->assertOk();
        self::assertSame($expectedBytes, $disputeManagerDownload->streamedContent());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/88000000-0000-0000-0000-000000000158')->assertNotFound();
        $this->assertEvidenceDownloadStartedCount($inspectionId, 2);

        Passport::actingAs($this->consultantUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/79000000-0000-0000-0000-000000000002')->assertNotFound();
        $this->assertEvidenceDownloadStartedCount($inspectionId, 2);
    }

    public function test_grade_c_correction_evidence_download_is_bound_to_the_exact_follow_up_and_current_reader(): void
    {
        Storage::fake('local');
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000061', '89000000-0000-0000-0000-000000000061');
        $contractor = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000005', 'user_id' => $contractor->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000061',
            'customer_account_id' => '65000000-0000-0000-0000-000000000005',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['site.ir.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($contractor);
        $photo = UploadedFile::fake()->image('corrected-work.jpg', 1, 1);
        $expectedBytes = file_get_contents($photo->getRealPath());
        $fileVersionId = $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', [
            'file' => $photo,
        ], ['Idempotency-Key' => 'site-corr-dl-01'])->assertCreated()->json('data.file_version_id');

        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction',
            $this->correctionResubmissionPayload($correctionId, $fileVersionId),
            $this->correctionResubmissionHeaders('site-corr-dl-submit'))
            ->assertCreated();

        Passport::actingAs($contractor);
        $parentId = '81000000-0000-0000-0000-000000000001';
        $this->getJson('/api/v1/site/inspection-requests/'.$parentId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.correctionFollowUp.ref.recordId', $correctionId)
            ->assertJsonPath('data.correctionFollowUp.evidenceFileVersionIds.0', $fileVersionId);
        $download = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$parentId.'/correction-follow-ups/'.$correctionId.'/evidence/'.$fileVersionId);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($expectedBytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.correction-evidence.download.started')->where('record_id', $correctionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.correction-evidence.download.completed')->where('record_id', $correctionId)->count());

        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$parentId.'/correction-follow-ups/'.$correctionId.'/evidence/'.$fileVersionId)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$parentId.'/correction-follow-ups/'.$correctionId.'/evidence/79000000-0000-0000-0000-000000000002')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.correction-evidence.download.started')->where('record_id', $correctionId)->count());
    }

    public function test_grade_c_download_does_not_record_completion_when_stream_copy_fails(): void
    {
        $stream = fopen('php://temp', 'r+');
        self::assertIsResource($stream);
        $delivery = new SiteInspectionEvidenceDelivery(
            '82000000-0000-0000-0000-000000000061',
            '81000000-0000-0000-0000-000000000061',
            '79000000-0000-0000-0000-000000000061',
            'correction.jpg',
            $stream,
            [
                'projectId' => self::PROJECT_ID,
                'contractId' => self::CONTRACT_ID,
                'inspectionId' => '81000000-0000-0000-0000-000000000061',
                'parentInspectionId' => '81000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
                'actorId' => '65000000-0000-0000-0000-000000000005',
                'companyId' => self::CONTRACTOR_COMPANY_ID,
                'userId' => '83000000-0000-0000-0000-000000000061',
            ],
        );

        try {
            app(DownloadGradeCCorrectionEvidence::class)->recordCompleted($delivery, false);
        } finally {
            fclose($stream);
        }

        self::assertSame(0, DB::table('site_audits')
            ->where('action', 'site.ir.correction-evidence.download.completed')
            ->where('record_id', $delivery->inspectionId)
            ->count());
    }

    public function test_site_evidence_downloads_never_record_false_stream_copy_as_completion(): void
    {
        $stream = fopen('php://temp', 'r+');
        self::assertIsResource($stream);
        $actorContext = [
            'projectId' => self::PROJECT_ID,
            'contractId' => self::CONTRACT_ID,
            'actorId' => self::CONSULTANT_ACCOUNT_ID,
            'companyId' => self::CONSULTANT_COMPANY_ID,
            'userId' => $this->consultantUser->id,
        ];
        $recordIds = [
            '81000000-0000-0000-0000-000000000071',
            '81000000-0000-0000-0000-000000000072',
            '81000000-0000-0000-0000-000000000073',
            '81000000-0000-0000-0000-000000000074',
            '81000000-0000-0000-0000-000000000075',
        ];

        try {
            app(DownloadSiteInspectionEvidence::class)->recordCompleted(new SiteInspectionEvidenceDelivery(
                '82000000-0000-0000-0000-000000000071', $recordIds[0], '79000000-0000-0000-0000-000000000071', 'file.jpg', $stream,
                [...$actorContext, 'inspectionId' => $recordIds[0], 'businessVersion' => 1],
            ), false);
            app(DownloadGradeCCorrectionEvidence::class)->recordCompleted(new SiteInspectionEvidenceDelivery(
                '82000000-0000-0000-0000-000000000072', $recordIds[1], '79000000-0000-0000-0000-000000000072', 'file.jpg', $stream,
                [...$actorContext, 'inspectionId' => $recordIds[1], 'parentInspectionId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => 1],
            ), false);
            app(DownloadGradeDSiteNcrResponseEvidence::class)->recordCompleted(new GradeDSiteNcrEvidenceDelivery(
                '82000000-0000-0000-0000-000000000073', '79000000-0000-0000-0000-000000000073', 'file.jpg', $stream,
                [...$actorContext, 'ncrId' => $recordIds[2], 'ownerRecordId' => $recordIds[2], 'businessVersion' => 1],
            ), false);
            app(DownloadManualSiteNcrEvidence::class)->recordCompleted(new SiteManualNcrEvidenceDelivery(
                '82000000-0000-0000-0000-000000000074', '79000000-0000-0000-0000-000000000074', 'file.jpg', $stream,
                [...$actorContext, 'ncrId' => $recordIds[3], 'ownerRecordType' => 'site-ncr', 'ownerRecordId' => $recordIds[3], 'businessVersion' => 1, 'evidenceKind' => 'ncr'],
            ), false);
            app(DownloadSiteRfiAttachment::class)->recordCompleted(new SiteRfiAttachmentDelivery(
                '82000000-0000-0000-0000-000000000075', '79000000-0000-0000-0000-000000000075', 'file.jpg', $stream,
                ['project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'rfi_id' => $recordIds[4], 'owning_record_type' => 'site-rfi', 'owning_record_id' => $recordIds[4], 'business_version' => 1, 'actor_user_id' => $this->consultantUser->id, 'actor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID],
            ), false);
        } finally {
            fclose($stream);
        }

        foreach (['site.ir.evidence.download.completed', 'site.ir.correction-evidence.download.completed', 'site.grade-d-ncr.evidence.download.completed', 'site.ncr.evidence.download.completed'] as $action) {
            self::assertSame(0, DB::table('site_audits')->where('action', $action)->count());
        }
        self::assertSame(0, DB::table('site_rfi_attachment_download_audits')->whereIn('delivery_id', array_map(
            static fn (int $index): string => '82000000-0000-0000-0000-0000000000'.str_pad((string) $index, 2, '0', STR_PAD_LEFT),
            [71, 72, 73, 74, 75],
        ))->count());
    }

    public function test_contractor_sees_only_current_signed_work_items_and_approved_field_drawings_for_inspection(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', '85000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonPath('data.items.0.drawings.0.id', '86000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.drawings.0.businessVersion', 2)
            ->assertJsonMissingPath('data.items.0.drawings.0.storageLocation');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'INSPECTION_OPTIONS_NOT_FOUND');
    }

    public function test_contractor_uploads_inspection_evidence_only_for_a_current_permitted_submission_source(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $targetId = '81000000-0000-0000-0000-000000000088';
        $payload = [
            'workItemId' => '85000000-0000-0000-0000-000000000001',
            'drawingId' => '86000000-0000-0000-0000-000000000001',
            'drawingBusinessVersion' => 2,
        ];
        $headers = ['Idempotency-Key' => 'site-ir-evidence-upload-01'];
        $photo = UploadedFile::fake()->image('completed-work.jpg');

        $response = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$targetId.'/evidence', [
            ...$payload,
            'file' => $photo,
        ], $headers)->assertCreated();
        $fileVersionId = $response->json('data.file_version_id');
        self::assertIsString($fileVersionId);
        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($metadata);
        self::assertSame('inspection-request', $metadata->owning_record_type);
        self::assertSame($targetId, $metadata->owning_record_id);
        self::assertSame(1, (int) $metadata->owning_business_version);
        self::assertSame(self::CONTRACT_ID, $metadata->scope_contract_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $metadata->scope_company_id);

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$targetId.'/evidence', [
            ...$payload,
            'file' => $photo,
        ], $headers)->assertOk()->assertJsonPath('data.file_version_id', $fileVersionId);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$targetId.'/evidence', [
            ...$payload,
            'file' => UploadedFile::fake()->image('different-work.jpg', 16, 16),
        ], $headers)->assertStatus(409)->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/81000000-0000-0000-0000-000000000089/evidence', [
            ...$payload,
            'file' => UploadedFile::fake()->image('completed-work.jpg'),
        ], ['Idempotency-Key' => 'site-ir-evidence-upload-denied'])->assertNotFound();
    }

    public function test_concurrent_inspection_submission_for_the_same_target_creates_only_one_open_task(): void
    {
        $this->seedClaimableSiteInspection();
        $contractor = $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000099';
        $this->seedSubmissionEvidence($inspectionId, '88000000-0000-0000-0000-000000000099', 'site-ir-race-evidence-meta');
        $first = $this->inspectionCommandInput($inspectionId, 'submit-race-first');
        $second = $this->inspectionCommandInput($inspectionId, 'submit-race-second');

        $this->assertParallelCommandStatuses(
            SubmitSiteInspection::class,
            $contractor->id,
            $first,
            $second,
            'contracts',
            self::CONTRACT_ID,
            ['submitted', 'target-exists'],
        );

        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_inspection_commands')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->count());
    }

    public function test_appointed_consultant_records_an_atomic_grade_c_correction_without_quantity_or_ncr(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000040', '89000000-0000-0000-0000-000000000040');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000040', '89000000-0000-0000-0000-000000000040'),
            $this->gradeCHeaders('grade-c-success-01'),
        )->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.record_ref.businessVersion', 3)
            ->assertJsonPath('data.operative_decision_ref.recordType', 'inspection-grade')
            ->assertJsonPath('data.correction_ir_ref.recordType', 'inspection-request')
            ->assertJsonMissingPath('data.accepted_quantity_ref')
            ->assertJsonMissingPath('data.linked_ncr_ref');

        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(3, (int) DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('business_version'));
        $decision = DB::table('site_inspection_grade_c_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertSame('Grade C defect requires correction.', $decision->reason);
        self::assertSame('86000000-0000-0000-0000-000000000001', $decision->site_contractor_drawing_id);
        self::assertSame(2, (int) $decision->drawing_business_version);
        self::assertSame('88000000-0000-0000-0000-000000000040', json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        self::assertSame(1, DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->where('state', 'correction-required')->count());
        self::assertSame(1, DB::table('site_inspection_grade_c_commands')->where('command_id', 'grade-c-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decision->id)->where('action', 'site.ir.grade-c')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $decision->id)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.ir.grade-c', $event['payload']['transition']);
        self::assertArrayNotHasKey('acceptedQuantityRef', $event['payload']);
        self::assertArrayNotHasKey('linkedNcrRef', $event['payload']);
        self::assertSame(0, DB::table('site_accepted_quantities')->count());
        self::assertSame(0, DB::table('site_ncrs')->count());
    }

    public function test_grade_a_denies_verified_quantity_above_the_signed_contract_work_item_total(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000041', '89000000-0000-0000-0000-000000000041');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000041', '89000000-0000-0000-0000-000000000041');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '100.000000001';
        unset($payload['reason']);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            ['Idempotency-Key' => 'grade-a-over-contract-total-01', 'If-Match' => '"2"'],
        )->assertStatus(409)->assertJsonPath('error.code', 'QUANTITY_LIMIT_EXCEEDED');

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.grade-a')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('payload', 'like', '%site.ir.grade-a%')->count());
    }

    public function test_grade_a_accepts_quantity_within_the_signed_contract_work_item_total(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '60.250000001';
        unset($payload['reason']);

        $response = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            ['Idempotency-Key' => 'grade-a-accepted-quantity-01', 'If-Match' => '"2"'],
        )->assertCreated()
            ->assertJsonPath('data.grade', 'A')
            ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity');

        self::assertSame('accepted', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        $decision = DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertNull($decision->reason);
        self::assertSame(1, $decision->business_version);
        $quantity = DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($quantity);
        self::assertSame('60.250000001', $quantity->verified_quantity);
        self::assertSame(1, $quantity->business_version);
        self::assertSame($response->json('data.accepted_quantity_ref.recordId'), $quantity->id);

        try {
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->update(['reason' => 'A Grade A decision must remain unchanged.']);
            self::fail('A persisted Grade A decision must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->update(['verified_quantity' => '60.250000000']);
            self::fail('An accepted Grade A quantity must reject mutation.');
        } catch (QueryException) {
        }
    }

    public function test_grade_a_blocks_quantity_that_would_push_cumulative_acceptance_over_the_signed_contract_total(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $first = $this->gradeCPayload('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $first['grade'] = 'A';
        $first['verifiedQuantity'] = '30.000000000';
        unset($first['reason']);

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $first, [
            'Idempotency-Key' => 'grade-a-cumulative-first-30', 'If-Match' => '"2"',
        ])->assertCreated();

        $secondInspectionId = '81000000-0000-0000-0000-000000000002';
        $this->cloneInspectionRequest('81000000-0000-0000-0000-000000000001', $secondInspectionId);

        $this->claimSeededInspection($secondInspectionId);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044', inspectionId: $secondInspectionId);
        $second = $this->gradeCPayload('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $second['target']['recordId'] = $secondInspectionId;
        $second['grade'] = 'A';
        $second['verifiedQuantity'] = '40.000000000';
        unset($second['reason']);

        $this->postJson('/api/v1/site/inspection-requests/'.$secondInspectionId.'/grades', $second, [
            'Idempotency-Key' => 'grade-a-cumulative-second-40', 'If-Match' => '"2"',
        ])->assertCreated();

        $thirdInspectionId = '81000000-0000-0000-0000-000000000003';
        $this->cloneInspectionRequest($secondInspectionId, $thirdInspectionId);
        $this->claimSeededInspection($thirdInspectionId);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000045', '89000000-0000-0000-0000-000000000045', inspectionId: $thirdInspectionId);
        $this->getJson('/api/v1/site/inspection-requests/'.$thirdInspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.quantityLimit.contractedQuantity', '100.000000000')
            ->assertJsonPath('data.quantityLimit.previouslyAcceptedQuantity', '70.000000000')
            ->assertJsonPath('data.quantityLimit.remainingQuantity', '30.000000000');
        $third = $this->gradeCPayload('88000000-0000-0000-0000-000000000045', '89000000-0000-0000-0000-000000000045');
        $third['target']['recordId'] = $thirdInspectionId;
        $third['grade'] = 'A';
        $third['verifiedQuantity'] = '31.000000000';
        unset($third['reason']);

        $this->postJson('/api/v1/site/inspection-requests/'.$thirdInspectionId.'/grades', $third, [
            'Idempotency-Key' => 'grade-a-cumulative-over-cap-31', 'If-Match' => '"2"',
        ])->assertStatus(409)->assertJsonPath('error.code', 'QUANTITY_LIMIT_EXCEEDED');

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', $thirdInspectionId)->value('state'));
        self::assertSame(2, DB::table('site_accepted_quantities')->where('contract_id', self::CONTRACT_ID)->count());
        self::assertEquals('70.000000000', DB::table('site_accepted_quantities')->where('contract_id', self::CONTRACT_ID)->sum('verified_quantity'));
    }

    public function test_grade_a_fails_closed_when_signed_contract_quantity_is_missing(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '1';
        unset($payload['reason']);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            ['Idempotency-Key' => 'grade-a-missing-contract-quantity-01', 'If-Match' => '"2"'],
        )->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(0, DB::table('site_accepted_quantities')->count());
    }

    public function test_grade_b_is_accepted_with_an_open_contractor_condition_and_payable_quantity(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-b'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload['grade'] = 'B';
        $payload['verifiedQuantity'] = '25.5';
        $payload['reason'] = 'Minor edge repair remains open';

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            ['Idempotency-Key' => 'grade-b-accepted-quantity-01', 'If-Match' => '"2"'],
        )->assertCreated()
            ->assertJsonPath('data.grade', 'B')
            ->assertJsonPath('data.outcome_state', 'accepted-with-conditions')
            ->assertJsonPath('data.warnings.0', 'condition remains visible')
            ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity');

        self::assertSame('accepted', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        $decision = DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertSame('B', $decision->grade);
        self::assertSame('Minor edge repair remains open', $decision->reason);
        self::assertSame(1, $decision->business_version);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $decision->condition_responsible_company_id);
        self::assertSame('open', $decision->condition_status);
        $quantity = DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($quantity);
        self::assertSame('25.500000000', $quantity->verified_quantity);
        self::assertSame(1, $quantity->business_version);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.gradeOutcome.grade', 'B')
            ->assertJsonPath('data.gradeOutcome.outcomeState', 'accepted-with-conditions')
            ->assertJsonPath('data.gradeOutcome.conditionDescription', 'Minor edge repair remains open')
            ->assertJsonPath('data.gradeOutcome.acceptedQuantity.verifiedQuantity', '25.500000000')
            ->assertJsonPath('data.quantityLimit.contractedQuantity', '100.000000000')
            ->assertJsonPath('data.quantityLimit.previouslyAcceptedQuantity', '25.500000000');

        try {
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->update(['reason' => 'A Grade B condition must remain unchanged.']);
            self::fail('A persisted Grade B decision must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->update(['verified_quantity' => '25.499999999']);
            self::fail('An accepted Grade B quantity must reject mutation.');
        } catch (QueryException) {
        }
    }

    public function test_grade_b_cannot_push_cumulative_accepted_quantity_over_the_signed_contract_total(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a', 'site.ir.grade-b'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000046', '89000000-0000-0000-0000-000000000046');
        $first = $this->gradeCPayload('88000000-0000-0000-0000-000000000046', '89000000-0000-0000-0000-000000000046');
        $first['grade'] = 'A';
        $first['verifiedQuantity'] = '70.000000000';
        unset($first['reason']);

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $first, [
            'Idempotency-Key' => 'grade-a-before-grade-b-cap-01', 'If-Match' => '"2"',
        ])->assertCreated();

        $secondInspectionId = '81000000-0000-0000-0000-000000000002';
        $this->cloneInspectionRequest('81000000-0000-0000-0000-000000000001', $secondInspectionId);
        $this->claimSeededInspection($secondInspectionId);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000047', '89000000-0000-0000-0000-000000000047', inspectionId: $secondInspectionId);
        $second = $this->gradeCPayload('88000000-0000-0000-0000-000000000047', '89000000-0000-0000-0000-000000000047');
        $second['target']['recordId'] = $secondInspectionId;
        $second['grade'] = 'B';
        $second['verifiedQuantity'] = '31.000000000';
        $second['reason'] = 'Minor edge repair remains open';

        $this->postJson('/api/v1/site/inspection-requests/'.$secondInspectionId.'/grades', $second, [
            'Idempotency-Key' => 'grade-b-cumulative-over-cap-31', 'If-Match' => '"2"',
        ])->assertStatus(409)->assertJsonPath('error.code', 'QUANTITY_LIMIT_EXCEEDED');

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', $secondInspectionId)->value('state'));
        self::assertSame(1, DB::table('site_accepted_quantities')->where('contract_id', self::CONTRACT_ID)->count());
        self::assertEquals('70.000000000', DB::table('site_accepted_quantities')->where('contract_id', self::CONTRACT_ID)->sum('verified_quantity'));
    }

    public function test_appointed_consultant_records_grade_d_with_one_linked_ncr_and_exact_consultant_evidence(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000060', '89000000-0000-0000-0000-000000000060');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000060', '89000000-0000-0000-0000-000000000060'),
            $this->gradeDHeaders('grade-d-success-01'),
        )->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.record_ref.businessVersion', 3)
            ->assertJsonPath('data.operative_decision_ref.recordType', 'inspection-grade')
            ->assertJsonPath('data.linked_ncr_ref.recordType', 'ncr')
            ->assertJsonMissingPath('data.accepted_quantity_ref');

        self::assertSame('rejected', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        $decision = DB::table('site_inspection_grade_d_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertSame('Grade D defect requires NCR.', $decision->reason);
        self::assertSame('88000000-0000-0000-0000-000000000060', json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        $ncr = DB::table('site_ncrs')->where('grade_d_decision_id', $decision->id)->first();
        self::assertNotNull($ncr);
        self::assertSame($decision->id, $ncr->grade_d_decision_id);
        self::assertSame('81000000-0000-0000-0000-000000000001', $ncr->inspection_request_id);
        self::assertSame('Grade D defect requires NCR.', $ncr->reason);
        self::assertSame('88000000-0000-0000-0000-000000000060', json_decode($ncr->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        self::assertSame(1, DB::table('site_inspection_grade_d_commands')->where('command_id', 'grade-d-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decision->id)->where('action', 'site.ir.grade-d')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $decision->id)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.ir.grade-d', $event['payload']['transition']);
        self::assertSame($ncr->id, $event['payload']['linkedNcrRef']['recordId']);
    }

    public function test_grade_d_replays_only_the_exact_command_and_keeps_decision_and_ncr_immutable(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000061', '89000000-0000-0000-0000-000000000061');
        $payload = $this->gradeDPayload('88000000-0000-0000-0000-000000000061', '89000000-0000-0000-0000-000000000061');
        $headers = $this->gradeDHeaders('grade-d-replay-01');

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)->assertCreated();
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', [...$payload, 'reason' => 'Changed reason'], $headers)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_inspection_grade_d_decisions')->count());
        self::assertSame(1, DB::table('site_ncrs')->count());

        $ncrId = (string) DB::table('site_ncrs')->value('id');
        $this->expectException(QueryException::class);
        DB::table('site_ncrs')->where('id', $ncrId)->update(['reason' => 'Rewritten NCR']);
    }

    public function test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000062', '89000000-0000-0000-0000-000000000062');
        $grade = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000062', '89000000-0000-0000-0000-000000000062'),
            $this->gradeDHeaders('grade-d-response-setup'),
        )->assertCreated();
        $ncrId = (string) $grade->json('data.linked_ncr_ref.recordId');

        $this->actAsContractorSubmitter();
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/evidence/response/86000000-0000-0000-0000-000000000062', [
            'file' => UploadedFile::fake()->image('unauthorized-repair.jpg'),
        ], ['Idempotency-Key' => 'grade-d-response-denied-upload'])->assertNotFound();
        $deniedPayload = [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => '86000000-0000-0000-0000-000000000062', 'businessVersion' => 1],
            'actionTaken' => 'This engineer does not hold Contractor Site Manager authority.',
            'completedAt' => now()->subMinute()->format('Y-m-d\\TH:i:sP'),
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000062'],
        ];
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $deniedPayload, ['Idempotency-Key' => 'grade-d-response-denied', 'If-Match' => '"1"'])->assertForbidden();
        self::assertSame(0, DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->count());

        $managerUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => '65000000-0000-0000-0000-000000000008',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Contractor Site Manager',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000008', 'user_id' => $managerUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000008',
            'customer_account_id' => '65000000-0000-0000-0000-000000000008',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ncr.respond'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($managerUser);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.canRespond', true)->assertJsonPath('data.ncr.responseRef', null);
        $responseId = '86000000-0000-0000-0000-000000000062';
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/evidence/response/'.$responseId, [
            'file' => UploadedFile::fake()->image('repair-proof.jpg'),
        ], ['Idempotency-Key' => 'grade-d-response-evidence-01'])->assertCreated()->json('data.file_version_id');

        $payload = [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1],
            'actionTaken' => 'Replaced the defective reinforcement and attached the work evidence.',
            'completedAt' => now()->subMinute()->format('Y-m-d\\TH:i:sP'),
            'evidenceFileVersionIds' => [$fileVersionId],
        ];
        $headers = ['Idempotency-Key' => 'grade-d-response-01', 'If-Match' => '"1"'];
        $this->withFailingSiteInsert('outbox_messages', 'site_grade_d_ncr_response_outbox_failure', "NEW.aggregate_id = '{$responseId}'", function () use ($ncrId, $payload, $headers): void {
            $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $payload, $headers)->assertServerError();
        });
        self::assertSame(0, DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->count());
        self::assertSame(0, DB::table('site_grade_d_ncr_commands')->where('command_id', 'grade-d-response-01')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.grade-d-ncr.respond')->where('record_id', $responseId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $responseId)->count());
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $payload, $headers)
            ->assertCreated()
            ->assertJsonPath('data.state', 'open')
            ->assertJsonPath('data.responseRef.recordId', $responseId)
            ->assertJsonMissingPath('data.late');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $payload, $headers)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', [...$payload, 'actionTaken' => 'Changed action.'], $headers)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', [...$payload, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => '86000000-0000-0000-0000-000000000063', 'businessVersion' => 1]], ['Idempotency-Key' => 'grade-d-response-second', 'If-Match' => '"1"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $response = DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->first();
        self::assertNotNull($response);
        self::assertSame('65000000-0000-0000-0000-000000000008', $response->submitted_by_customer_account_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $response->submitted_by_company_id);
        $evidence = json_decode((string) $response->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($fileVersionId, $evidence[0]['fileVersionId']);
        self::assertSame('site-grade-d-ncr-response', $evidence[0]['owningBusinessVersion']['recordType']);
        self::assertSame($responseId, $evidence[0]['owningBusinessVersion']['recordId']);
        Passport::actingAs($this->consultantUser);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/responses/'.$responseId.'/evidence/'.$fileVersionId)->assertNotFound();
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        Passport::actingAs($managerUser);
        $downloadedGradeDEvidence = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/responses/'.$responseId.'/evidence/'.$fileVersionId);
        $downloadedGradeDEvidence->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Type', 'application/octet-stream');
        self::assertStringContainsString('private', (string) $downloadedGradeDEvidence->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $downloadedGradeDEvidence->headers->get('Cache-Control'));
        self::assertNotSame('', $downloadedGradeDEvidence->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.completed')->where('record_id', $ncrId)->count());
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/responses/'.$responseId.'/evidence/79000000-0000-0000-0000-000000000002')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_ncrs')->where('id', $ncrId)->count());
        self::assertSame('rejected', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(1, DB::table('site_grade_d_ncr_commands')->where('command_id', 'grade-d-response-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.respond')->where('record_id', $responseId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $responseId)->where('event_type', 'workflow.transition.committed')->count());
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.canRespond', false)->assertJsonPath('data.ncr.responseRef.recordId', $responseId);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-d', 'site.ncr.close'],
        ]);
        Passport::actingAs($this->consultantUser);
        $reviewPayload = [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1],
            'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => '86000000-0000-0000-0000-000000000064', 'businessVersion' => 1],
            'decision' => 'further-instructions',
            'reason' => 'The repair evidence needs one more correction before closure review.',
            'furtherInstructions' => 'Complete the remaining reinforcement repair and submit a new photo.',
        ];
        $reviewHeaders = ['Idempotency-Key' => 'grade-d-review-01', 'If-Match' => '"1"'];
        Passport::actingAs($managerUser);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)->assertForbidden();
        self::assertSame(0, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        Passport::actingAs($this->consultantUser);
        $this->withFailingSiteInsert('outbox_messages', 'site_grade_d_ncr_review_outbox_failure', "NEW.aggregate_id = '86000000-0000-0000-0000-000000000064'", function () use ($ncrId, $reviewPayload, $reviewHeaders): void {
            $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)->assertServerError();
        });
        self::assertSame(0, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        self::assertSame(0, DB::table('site_grade_d_ncr_commands')->where('command_id', 'grade-d-review-01')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.grade-d-ncr.review')->count());
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)
            ->assertCreated()
            ->assertJsonPath('data.state', 'open')
            ->assertJsonPath('data.decisionRef.recordId', '86000000-0000-0000-0000-000000000064')
            ->assertJsonPath('data.acceptedQuantityRef', null);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [...$reviewPayload, 'reason' => 'Changed review'], $reviewHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        Passport::actingAs($managerUser);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.canRespond', true)
            ->assertJsonPath('data.ncr.nextResponseBusinessVersion', 2)
            ->assertJsonPath('data.ncr.latestDecision.decision', 'further-instructions');
        $secondResponseId = '86000000-0000-0000-0000-000000000065';
        $secondFileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/evidence/response/'.$secondResponseId, [
            'file' => UploadedFile::fake()->image('repair-proof-round-two.jpg'),
            'responseBusinessVersion' => 2,
        ], ['Idempotency-Key' => 'grade-d-response-evidence-02'])->assertCreated()->json('data.file_version_id');
        $secondPayload = [...$payload,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2],
            'actionTaken' => 'Completed the remaining correction and attached the second inspection photo.',
            'evidenceFileVersionIds' => [$secondFileVersionId],
        ];
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $secondPayload, [
            'Idempotency-Key' => 'grade-d-response-round-two', 'If-Match' => '"1"',
        ])->assertCreated()->assertJsonPath('data.responseRef.businessVersion', 2);
        self::assertSame(2, DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        Passport::actingAs($this->contractorUser);
        $redoId = '81000000-0000-0000-0000-000000000073';
        $this->seedSubmissionEvidence($redoId, '88000000-0000-0000-0000-000000000073', 'grade-d-close-redo-submission');
        $this->postJson('/api/v1/site/inspection-requests', [
            'target' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000073'],
            'workItemRef' => '85000000-0000-0000-0000-000000000001',
            'locationGrid' => 'Grid A1',
            'activity' => 'Completed repair and request Grade A reinspection',
            'discipline' => 'Structural',
            'inspectionType' => 'standard',
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'ncrRef' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
        ], ['Idempotency-Key' => 'grade-d-close-redo-submit', 'If-Match' => '"1"'])->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [
            ...$reviewPayload,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2],
            'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => '86000000-0000-0000-0000-000000000072', 'businessVersion' => 2],
            'decision' => 'closed',
            'reason' => 'A submitted redo must not close an NCR before Grade A.',
            'furtherInstructions' => '',
            'redoInspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 1],
        ], ['Idempotency-Key' => 'grade-d-close-before-grade-a', 'If-Match' => '"1"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a', 'site.ir.grade-d', 'site.ncr.close'],
        ]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$redoId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000073',
        ])->assertCreated();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000074', '89000000-0000-0000-0000-000000000074', 'image/jpeg', $redoId, 2);
        $gradeAPayload = $this->gradeCPayload('88000000-0000-0000-0000-000000000074', '89000000-0000-0000-0000-000000000074');
        $gradeAPayload['target'] = ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 2];
        $gradeAPayload['grade'] = 'A';
        $gradeAPayload['verifiedQuantity'] = '1';
        unset($gradeAPayload['reason']);
        $gradeA = $this->postJson('/api/v1/site/inspection-requests/'.$redoId.'/grades', $gradeAPayload, [
            'Idempotency-Key' => 'grade-d-close-redo-grade-a', 'If-Match' => '"2"',
        ])->assertCreated()->assertJsonPath('data.grade', 'A');
        $eligibleRedo = app(SiteGradeDNcrRepository::class)
            ->acceptedGradeARedoForNcr($ncrId, $redoId, self::CONTRACT_ID, 1);
        self::assertNotNull($eligibleRedo);
        self::assertSame(3, (int) $eligibleRedo->inspection_business_version);
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.canClose', true)
            ->assertJsonPath('data.ncr.redoInspectionRef.recordId', $redoId);
        $closeResponse = $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [
            ...$reviewPayload,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2],
            'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => '86000000-0000-0000-0000-000000000072', 'businessVersion' => 2],
            'decision' => 'closed',
            'reason' => 'The exact linked reinspection passed Grade A.',
            'furtherInstructions' => '',
            'redoInspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 3],
        ], ['Idempotency-Key' => 'grade-d-close-after-grade-a', 'If-Match' => '"1"']);
        self::assertSame(201, $closeResponse->status(), json_encode($closeResponse->json(), JSON_THROW_ON_ERROR));
        $closeResponse->assertJsonPath('data.state', 'closed')
            ->assertJsonPath('data.redoInspectionRef.recordId', $redoId)
            ->assertJsonPath('data.acceptedQuantityRef.recordId', $gradeA->json('data.accepted_quantity_ref.recordId'));
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.state', 'closed')->assertJsonPath('data.ncr.canClose', false)
            ->assertJsonPath('data.ncr.acceptedQuantityRef.recordId', $gradeA->json('data.accepted_quantity_ref.recordId'));
        self::assertSame(2, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        self::assertSame('closed', DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->orderByDesc('business_version')->value('decision'));
        self::assertSame(1, DB::table('site_accepted_quantities')->count());
        $closeEvent = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', '86000000-0000-0000-0000-000000000072')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.grade-d-ncr.close', $closeEvent['payload']['transition']);
        self::assertSame($gradeA->json('data.accepted_quantity_ref.recordId'), $closeEvent['payload']['acceptedQuantityRef']['recordId']);
        self::assertSame(json_decode((string) DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', $redoId)->value('inspection_photo_evidence_refs'), true, 512, JSON_THROW_ON_ERROR), $closeEvent['payload']['evidenceRefs']);
        $this->expectException(QueryException::class);
        DB::table('site_grade_d_ncr_responses')->where('id', $responseId)->update(['action_taken' => 'Rewritten response.']);
    }

    public function test_contractor_can_submit_a_redo_inspection_explicitly_linked_to_its_grade_d_ncr(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000066', '89000000-0000-0000-0000-000000000066');
        $grade = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000066', '89000000-0000-0000-0000-000000000066'),
            $this->gradeDHeaders('grade-d-redo-setup'),
        )->assertCreated();
        $ncrId = (string) $grade->json('data.linked_ncr_ref.recordId');

        $this->actAsContractorSubmitter();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()->assertJsonPath('data.redoNcrs.0.id', $ncrId);
        $targetId = '81000000-0000-0000-0000-000000000066';
        $this->seedSubmissionEvidence($targetId, '88000000-0000-0000-0000-000000000067', 'site-ir-grade-d-redo-evidence');
        $payload = [
            'target' => ['recordType' => 'inspection-request', 'recordId' => $targetId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000067'],
            'workItemRef' => '85000000-0000-0000-0000-000000000001',
            'locationGrid' => 'Grid A1',
            'activity' => 'Repaired the Grade D defect and request reinspection',
            'discipline' => 'Structural',
            'inspectionType' => 'standard',
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'ncrRef' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
        ];
        $headers = ['Idempotency-Key' => 'grade-d-redo-submit-01', 'If-Match' => '"1"'];
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertCreated()
            ->assertJsonPath('data.linked_ncr_ref.recordId', $ncrId);

        $redo = DB::table('site_inspection_requests')->where('id', $targetId)->first();
        self::assertNotNull($redo);
        self::assertSame($ncrId, $redo->grade_d_ncr_id);
        self::assertSame('81000000-0000-0000-0000-000000000001', $redo->predecessor_inspection_request_id);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()->assertJsonCount(0, 'data.redoNcrs');
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result')->assertJsonPath('data.linked_ncr_ref.recordId', $ncrId);

        $duplicateId = '81000000-0000-0000-0000-000000000068';
        $this->seedSubmissionEvidence($duplicateId, '88000000-0000-0000-0000-000000000068', 'site-ir-grade-d-redo-duplicate-evidence');
        $duplicate = $payload;
        $duplicate['target']['recordId'] = $duplicateId;
        $duplicate['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000068'];
        $this->postJson('/api/v1/site/inspection-requests', $duplicate, ['Idempotency-Key' => 'grade-d-redo-submit-duplicate', 'If-Match' => '"1"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_inspection_requests')->where('id', $duplicateId)->count());
    }

    public function test_grade_c_correction_follow_up_preserves_its_grade_d_ncr_lineage(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000069', '89000000-0000-0000-0000-000000000069');
        $gradeD = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000069', '89000000-0000-0000-0000-000000000069'),
            $this->gradeDHeaders('grade-d-redo-grade-c-setup'),
        )->assertCreated();
        $ncrId = (string) $gradeD->json('data.linked_ncr_ref.recordId');

        $this->actAsContractorSubmitter();
        $redoId = '81000000-0000-0000-0000-000000000070';
        $this->seedSubmissionEvidence($redoId, '88000000-0000-0000-0000-000000000070', 'site-ir-grade-d-redo-c-evidence');
        $this->postJson('/api/v1/site/inspection-requests', [
            'target' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000070'],
            'workItemRef' => '85000000-0000-0000-0000-000000000001',
            'locationGrid' => 'Grid A1',
            'activity' => 'Request inspection after Grade D correction',
            'discipline' => 'Structural',
            'inspectionType' => 'standard',
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'ncrRef' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
        ], ['Idempotency-Key' => 'grade-d-redo-grade-c-submit', 'If-Match' => '"1"'])->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$redoId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000070',
        ])->assertCreated();

        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000071', '89000000-0000-0000-0000-000000000071', 'image/jpeg', $redoId, 2);
        $gradeCPayload = $this->gradeCPayload('88000000-0000-0000-0000-000000000071', '89000000-0000-0000-0000-000000000071');
        $gradeCPayload['target']['recordId'] = $redoId;
        $gradeCPayload['reason'] = 'This repair still needs another correction.';
        $correction = $this->postJson('/api/v1/site/inspection-requests/'.$redoId.'/grades', $gradeCPayload, [
            'Idempotency-Key' => 'grade-d-redo-grade-c', 'If-Match' => '"2"',
        ])->assertCreated();

        $correctionId = (string) $correction->json('data.correction_ir_ref.recordId');
        $correctionInspection = DB::table('site_inspection_requests')->where('id', $correctionId)->first();
        self::assertNotNull($correctionInspection);
        self::assertSame($ncrId, $correctionInspection->grade_d_ncr_id);
        self::assertSame($redoId, $correctionInspection->predecessor_inspection_request_id);
    }

    public function test_grade_c_denies_stale_sources_and_replays_only_the_exact_command(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000041', '89000000-0000-0000-0000-000000000041');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000041', '89000000-0000-0000-0000-000000000041');

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('grade-c-denied-01'))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('site_inspection_grade_c_decisions')->count());

        $this->grantGradeCAuthority();
        DB::table('design_drawing_revisions')->where('id', '87000000-0000-0000-0000-000000000002')->update(['status' => 'draft']);
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('grade-c-stale-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        DB::table('design_drawing_revisions')->where('id', '87000000-0000-0000-0000-000000000002')->update(['status' => 'approved']);
        self::assertSame(0, DB::table('site_inspection_grade_c_decisions')->count());

        $headers = $this->gradeCHeaders('grade-c-replay-01');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)->assertCreated();
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', [...$payload, 'reason' => 'Changed reason'], $headers)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(1, DB::table('site_inspection_grade_c_decisions')->count());
        self::assertSame(1, DB::table('site_inspection_grade_c_commands')->where('command_id', 'grade-c-replay-01')->count());
    }

    public function test_grade_c_rejects_a_consultant_owned_evidence_pin_that_is_not_an_inspection_photo(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043', 'application/pdf');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043'),
            $this->gradeCHeaders('grade-c-not-photo-01'),
        )->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_inspection_grade_c_decisions')->count());
        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
    }

    public function test_grade_c_rolls_back_the_decision_and_correction_when_audit_or_outbox_persistence_fails(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This Grade C regression requires authoritative MySQL triggers.');
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');

        $this->withFailingSiteInsert('site_audits', 'site_grade_c_audit_failure', "NEW.action = 'site.ir.grade-c'", function () use ($payload): void {
            $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('grade-c-rollback-audit'))->assertStatus(500);
        });
        $this->assertNoGradeCState('grade-c-rollback-audit');

        $this->withFailingSiteInsert('outbox_messages', 'site_grade_c_outbox_failure', "NEW.aggregate_type = 'site.inspection-grade'", function () use ($payload): void {
            $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('grade-c-rollback-outbox'))->assertStatus(500);
        });
        $this->assertNoGradeCState('grade-c-rollback-outbox');
    }

    public function test_grade_c_decision_is_database_immutable_after_commit(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044'),
            $this->gradeCHeaders('grade-c-immutable-01'),
        )->assertCreated();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');

        $this->expectException(QueryException::class);
        DB::table('site_inspection_grade_c_decisions')->where('id', $decisionId)->update(['reason' => 'Rewritten reason']);
    }

    public function test_contractor_site_manager_submits_an_immutable_grade_c_dispute_with_exact_drawing_evidence_and_idempotent_receipt(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000145', '89000000-0000-0000-0000-000000000145');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $originalInspection = DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($originalInspection);

        $payload = $this->gradeDisputePayload($decisionId, (int) $originalInspection->business_version);
        $headers = ['Idempotency-Key' => 'grade-dispute-success-01'];
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, $headers)
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.original_decision_ref.recordId', $decisionId);
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');

        $dispute = DB::table('site_grade_disputes')->first();
        self::assertNotNull($dispute);
        self::assertSame($decisionId, $dispute->original_decision_id);
        self::assertSame('C', $dispute->original_grade);
        self::assertSame('65000000-0000-0000-0000-000000000007', $dispute->submitted_by_customer_account_id);
        self::assertSame('submitted', $dispute->status);
        self::assertSame('Grade C disputed because the approved drawing satisfies the work.', $dispute->reason);
        self::assertSame('88000000-0000-0000-0000-000000000002', json_decode($dispute->evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', $originalInspection->id)->value('state'));
        self::assertSame((int) $originalInspection->business_version, (int) DB::table('site_inspection_requests')->where('id', $originalInspection->id)->value('business_version'));
        self::assertSame(1, DB::table('site_inspection_grade_c_decisions')->where('id', $decisionId)->count());
        self::assertSame(1, DB::table('site_grade_dispute_commands')->where('command_id', 'grade-dispute-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $dispute->id)->where('action', 'site.ir.dispute')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $dispute->id)->where('aggregate_type', 'site.grade-dispute')->count());

        $this->expectException(QueryException::class);
        DB::table('site_grade_disputes')->where('id', $dispute->id)->update(['reason' => 'Rewritten dispute reason']);
    }

    public function test_contractor_site_manager_can_submit_a_grade_d_dispute_without_changing_its_ncr_or_rejected_inspection(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000149', '89000000-0000-0000-0000-000000000149');
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000149', '89000000-0000-0000-0000-000000000149'),
            $this->gradeDHeaders('grade-d-for-dispute-01'),
        )->assertCreated();
        $decisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $ncrId = (string) DB::table('site_ncrs')->value('id');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload($decisionId, 3),
            ['Idempotency-Key' => 'grade-d-dispute-success-01'],
        )->assertCreated()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.original_decision_ref.recordId', $decisionId);

        $dispute = DB::table('site_grade_disputes')->first();
        self::assertNotNull($dispute);
        self::assertSame('D', $dispute->original_grade);
        self::assertSame($decisionId, $dispute->original_decision_id);
        self::assertSame('rejected', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame($ncrId, DB::table('site_ncrs')->value('id'));
        self::assertSame(1, DB::table('site_ncrs')->count());

        try {
            DB::table('site_grade_disputes')->where('id', $dispute->id)->update(['original_grade' => 'C']);
            self::fail('A persisted Grade D dispute must reject changes to its original grade.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_grade_disputes')->where('id', $dispute->id)->delete();
            self::fail('A persisted Grade D dispute must reject deletion.');
        } catch (QueryException) {
        }
    }

    public function test_site_grade_dispute_context_grant_reads_only_the_exact_contractor_inspection_decision_and_evidence(): void
    {
        $evidence = [
            'fileVersionId' => '88000000-0000-0000-0000-000000000155',
            'fileId' => '88000000-0000-0000-0000-000000000015',
            'objectVersionId' => 'site-ir-evidence-v1',
            'checksumSha256' => str_repeat('5', 64),
            'scope' => ['projectId' => self::PROJECT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID, 'contractId' => self::CONTRACT_ID],
            'owningBusinessVersion' => ['recordType' => 'inspection-request', 'recordId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => 1],
        ];
        $this->seedSubmissionEvidence('81000000-0000-0000-0000-000000000001', '88000000-0000-0000-0000-000000000155', 'grade-dispute-context-evidence-meta');
        $this->seedClaimableSiteInspection(null, [$evidence]);
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000157', '89000000-0000-0000-0000-000000000157');
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000157', '89000000-0000-0000-0000-000000000157'),
            $this->gradeCHeaders('grade-dispute-context-grade-c-01'),
        )->assertCreated();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $this->actAsContractorSubmitter();
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/dispute-context?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertNotFound();
        $this->grantGradeDisputeAuthority();

        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertNotFound();
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/dispute-context?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.decision.ref.recordId', $decisionId)
            ->assertJsonPath('data.decision.grade', 'C')
            ->assertJsonPath('data.evidenceFileVersionIds.0', '88000000-0000-0000-0000-000000000155')
            ->assertJsonMissingPath('data.ncr')
            ->assertJsonMissingPath('data.correctionHistory')
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_contractor_site_manager_reads_only_its_immutable_grade_dispute_receipt_history(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000158', '89000000-0000-0000-0000-000000000158');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload($decisionId, 3),
            ['Idempotency-Key' => 'grade-dispute-receipt-history-01'],
        )->assertCreated();
        $disputeId = (string) DB::table('site_grade_disputes')->value('id');
        $submittedAt = Carbon::parse((string) DB::table('site_grade_disputes')->where('id', $disputeId)->value('submitted_at'))->toISOString();

        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/dispute-receipts?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.inspectionRef.recordType', 'inspection-request')
            ->assertJsonPath('data.inspectionRef.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.scope.projectId', self::PROJECT_ID)
            ->assertJsonPath('data.scope.contractId', self::CONTRACT_ID)
            ->assertJsonPath('data.items.0.ref.recordType', 'grade-dispute')
            ->assertJsonPath('data.items.0.ref.recordId', $disputeId)
            ->assertJsonPath('data.items.0.status', 'submitted')
            ->assertJsonPath('data.items.0.originalGrade', 'C')
            ->assertJsonPath('data.items.0.submittedAt', $submittedAt)
            ->assertJsonPath('data.items.0.originalDecisionRef.recordType', 'inspection-grade')
            ->assertJsonPath('data.items.0.originalDecisionRef.recordId', $decisionId)
            ->assertJsonMissingPath('data.items.0.reason')
            ->assertJsonMissingPath('data.items.0.evidenceRefs')
            ->assertHeader('Cache-Control', 'no-store, private');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/dispute-receipts?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertNotFound();
    }

    public function test_contractor_site_manager_reads_grade_d_dispute_receipt_history_with_persisted_submission_time(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000159', '89000000-0000-0000-0000-000000000159');
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000159', '89000000-0000-0000-0000-000000000159'),
            $this->gradeDHeaders('grade-d-dispute-receipt-history-01'),
        )->assertCreated();
        $decisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload($decisionId, 3),
            ['Idempotency-Key' => 'grade-d-dispute-receipt-history-01'],
        )->assertCreated();
        $disputeId = (string) DB::table('site_grade_disputes')->value('id');
        $submittedAt = Carbon::parse((string) DB::table('site_grade_disputes')->where('id', $disputeId)->value('submitted_at'))->toISOString();

        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/dispute-receipts?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.scope.projectId', self::PROJECT_ID)
            ->assertJsonPath('data.scope.contractId', self::CONTRACT_ID)
            ->assertJsonPath('data.items.0.ref.recordType', 'grade-dispute')
            ->assertJsonPath('data.items.0.ref.recordId', $disputeId)
            ->assertJsonPath('data.items.0.status', 'submitted')
            ->assertJsonPath('data.items.0.originalGrade', 'D')
            ->assertJsonPath('data.items.0.submittedAt', $submittedAt)
            ->assertJsonPath('data.items.0.originalDecisionRef.recordType', 'inspection-grade')
            ->assertJsonPath('data.items.0.originalDecisionRef.recordId', $decisionId)
            ->assertJsonMissingPath('data.items.0.reason')
            ->assertJsonMissingPath('data.items.0.evidenceRefs')
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_grade_dispute_rejects_foreign_evidence_without_creating_a_receipt_audit_or_outbox_message(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000146', '89000000-0000-0000-0000-000000000146');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);
        $payload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000146'];

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, ['Idempotency-Key' => 'grade-dispute-foreign-evidence-01'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_grade_disputes')->count());
        self::assertSame(0, DB::table('site_grade_dispute_commands')->where('command_id', 'grade-dispute-foreign-evidence-01')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
    }

    public function test_grade_dispute_rejects_an_unpinned_file_version_that_only_shares_the_original_drawing_owner_scope(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000150', '89000000-0000-0000-0000-000000000150');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $unattached = (array) DB::table('controlled_file_versions')->where('file_version_id', '88000000-0000-0000-0000-000000000002')->first();
        $unattached['id'] = 'grade-dispute-unpinned-drawing-meta';
        $unattached['file_version_id'] = '88000000-0000-0000-0000-000000000151';
        $unattached['file_id'] = '88000000-0000-0000-0000-000000000151';
        $unattached['object_version_id'] = 'unattached-drawing-source-v1';
        $unattached['checksum_sha256'] = str_repeat('f', 64);
        DB::table('controlled_file_versions')->insert($unattached);
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);
        $payload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000151'];

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, ['Idempotency-Key' => 'grade-dispute-unpinned-drawing-01'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_grade_disputes')->count());
        self::assertSame(0, DB::table('site_grade_dispute_commands')->where('command_id', 'grade-dispute-unpinned-drawing-01')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
    }

    public function test_grade_dispute_accepts_an_exact_file_version_pinned_to_the_original_inspection_request(): void
    {
        $evidence = [
            'fileVersionId' => '88000000-0000-0000-0000-000000000155',
            'fileId' => '88000000-0000-0000-0000-000000000015',
            'objectVersionId' => 'site-ir-evidence-v1',
            'checksumSha256' => str_repeat('5', 64),
            'scope' => ['projectId' => self::PROJECT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID, 'contractId' => self::CONTRACT_ID],
            'owningBusinessVersion' => ['recordType' => 'inspection-request', 'recordId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => 1],
        ];
        $this->seedSubmissionEvidence('81000000-0000-0000-0000-000000000001', '88000000-0000-0000-0000-000000000155', 'grade-dispute-ir-evidence-meta');
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000156', '89000000-0000-0000-0000-000000000156', [$evidence]);
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);
        $payload['evidenceFileVersionIds'] = ['88000000-0000-0000-0000-000000000155'];

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, ['Idempotency-Key' => 'grade-dispute-original-ir-pin-01'])
            ->assertCreated();

        self::assertEquals($evidence, json_decode((string) DB::table('site_grade_disputes')->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR)[0]);
    }

    public function test_grade_dispute_requires_each_current_contractor_manager_grant_constraint_without_writes(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000152', '89000000-0000-0000-0000-000000000152');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);
        $baseGrant = [
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ir.dispute'],
            'scope_project_id' => self::PROJECT_ID,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'status' => 'active',
            'revoked_at' => null,
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required', 'rejected']],
        ];
        $deniedGrants = [
            'wrong company' => ['company_id' => self::CONSULTANT_COMPANY_ID],
            'wrong role' => ['role_id' => 'contractor-site-engineer'],
            'missing permission' => ['permission_ids' => ['site.ir.submit']],
            'wrong project' => ['scope_project_id' => self::FOREIGN_CONTRACT_ID],
            'wrong contract' => ['scope_contract_id' => self::FOREIGN_CONTRACT_ID],
            'wrong discipline' => ['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['correction-required', 'rejected']]],
            'expired' => ['effective_until' => '2026-10-26 09:59:59'],
        ];

        foreach ($deniedGrants as $label => $changes) {
            ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([...$baseGrant, ...$changes]);
            $this->postJson(
                '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
                $payload,
                ['Idempotency-Key' => 'grade-dispute-denied-'.str_replace(' ', '-', $label)],
            )->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
            self::assertSame(0, DB::table('site_grade_disputes')->count());
            self::assertSame(0, DB::table('site_grade_dispute_commands')->count());
            self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
            self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
        }
    }

    public function test_grade_dispute_rejects_stale_source_and_changed_retry_without_writes(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000153', '89000000-0000-0000-0000-000000000153');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);

        $stale = $payload;
        $stale['originalDecisionRef']['recordId'] = '81000000-0000-0000-0000-000000000099';
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $stale, ['Idempotency-Key' => 'grade-dispute-stale-decision-01'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_grade_disputes')->count());
        self::assertSame(0, DB::table('site_grade_dispute_commands')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());

        $headers = ['Idempotency-Key' => 'grade-dispute-retry-conflict-01'];
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, $headers)->assertCreated();
        $changed = $payload;
        $changed['reason'] = 'Changed reason under the same idempotency key.';
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $changed, $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_grade_disputes')->count());
        self::assertSame(1, DB::table('site_grade_dispute_commands')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
    }

    public function test_grade_dispute_rolls_back_every_write_when_its_audit_or_outbox_insert_fails(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This Grade dispute regression requires authoritative MySQL triggers.');
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000154', '89000000-0000-0000-0000-000000000154');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $payload = $this->gradeDisputePayload($decisionId, 3);

        foreach ([
            ['site_audits', 'site_grade_dispute_audit_failure', "NEW.action = 'site.ir.dispute'", 'grade-dispute-rollback-audit'],
            ['outbox_messages', 'site_grade_dispute_outbox_failure', "NEW.aggregate_type = 'site.grade-dispute'", 'grade-dispute-rollback-outbox'],
        ] as [$table, $trigger, $condition, $commandId]) {
            $this->withFailingSiteInsert($table, $trigger, $condition, function () use ($payload, $commandId): void {
                $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade', $payload, ['Idempotency-Key' => $commandId])->assertStatus(500);
            });
            self::assertSame(0, DB::table('site_grade_disputes')->count());
            self::assertSame(0, DB::table('site_grade_dispute_commands')->count());
            self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
            self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
        }
    }

    public function test_grade_dispute_accepts_the_original_exact_drawing_pin_after_a_later_drawing_revision(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000148', '89000000-0000-0000-0000-000000000148');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        DB::table('site_contractor_drawings')->where('id', '86000000-0000-0000-0000-000000000001')->update([
            'business_version' => 3,
            'record_version' => 3,
            'updated_at' => now(),
        ]);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload($decisionId, 3),
            ['Idempotency-Key' => 'grade-dispute-original-drawing-pin-01'],
        )->assertCreated();

        self::assertSame(1, DB::table('site_grade_disputes')->count());
    }

    public function test_concurrent_exact_grade_dispute_retries_commit_one_immutable_dispute_audit_and_outbox_message(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000147', '89000000-0000-0000-0000-000000000147');
        $contractor = $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $input = [
            'command_id' => 'grade-dispute-race-01',
            'inspection_id' => '81000000-0000-0000-0000-000000000001',
            'inspection_business_version' => 3,
            'contract_id' => self::CONTRACT_ID,
            'original_decision_id' => $decisionId,
            'original_decision_business_version' => 1,
            'reason' => 'The approved drawing is exact supporting evidence.',
            'evidence_file_version_ids' => ['88000000-0000-0000-0000-000000000002'],
        ];

        $this->assertParallelCommandStatuses(
            SubmitSiteGradeDispute::class,
            $contractor->id,
            $input,
            $input,
            'site_inspection_requests',
            '81000000-0000-0000-0000-000000000001',
            ['submitted', 'replayed'],
        );

        self::assertSame(1, DB::table('site_grade_disputes')->count());
        self::assertSame(1, DB::table('site_grade_dispute_commands')->where('command_id', 'grade-dispute-race-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.dispute')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.grade-dispute')->count());
    }

    public function test_contractor_resubmits_the_grade_c_follow_up_with_exact_pins_then_a_fresh_consultant_claims_it(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000050', '89000000-0000-0000-0000-000000000050');
        $this->actAsContractorSubmitter();
        $this->seedCorrectionEvidence($correctionId, '88000000-0000-0000-0000-000000000051', 'site-correction-evidence-meta-1');

        $this->postJson(
            '/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction',
            $this->correctionResubmissionPayload($correctionId, '88000000-0000-0000-0000-000000000051'),
            $this->correctionResubmissionHeaders('correction-resubmit-success-01'),
        )->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', $correctionId)
            ->assertJsonPath('data.record_ref.businessVersion', 2);

        self::assertSame('submitted', DB::table('site_inspection_requests')->where('id', $correctionId)->value('state'));
        self::assertSame(2, (int) DB::table('site_inspection_requests')->where('id', $correctionId)->value('business_version'));
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(3, (int) DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('business_version'));
        self::assertSame('88000000-0000-0000-0000-000000000051', DB::table('site_inspection_correction_evidence')->where('inspection_request_id', $correctionId)->value('file_version_id'));
        $evidence = json_decode((string) DB::table('site_inspection_correction_evidence')->where('inspection_request_id', $correctionId)->value('evidence_ref'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(self::CONTRACT_ID, $evidence['scope']['contractId']);
        self::assertSame($correctionId, $evidence['owningBusinessVersion']['recordId']);
        self::assertSame(2, $evidence['owningBusinessVersion']['businessVersion']);
        self::assertSame(1, DB::table('site_inspection_correction_commands')->where('command_id', 'correction-resubmit-success-01')->count());

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonFragment(['id' => $correctionId, 'state' => 'open']);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$correctionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000060',
        ])->assertCreated();
    }

    public function test_contractor_uploads_correction_evidence_for_the_exact_next_follow_up_version(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000060', '89000000-0000-0000-0000-000000000060');
        $this->actAsContractorSubmitter();
        $headers = ['Idempotency-Key' => 'correction-evidence-upload-01'];
        $file = UploadedFile::fake()->createWithContent('correction.txt', 'corrected work evidence');

        $response = $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', ['file' => $file], $headers)
            ->assertCreated()
            ->assertJsonStructure(['data' => ['file_version_id']]);
        $fileVersionId = $response->json('data.file_version_id');
        self::assertIsString($fileVersionId);
        $version = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($version);
        self::assertSame(self::PROJECT_ID, $version->project_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $version->uploader_company_id);
        self::assertSame($correctionId, $version->owning_record_id);
        self::assertSame(2, (int) $version->owning_business_version);

        $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', ['file' => UploadedFile::fake()->createWithContent('correction.txt', 'corrected work evidence')], $headers)
            ->assertOk()
            ->assertJsonPath('data.file_version_id', $fileVersionId);

        $this->expectException(QueryException::class);
        DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->delete();
    }

    public function test_correction_evidence_upload_denies_foreign_revoked_and_stale_follow_ups(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000061', '89000000-0000-0000-0000-000000000061');
        $headers = ['Idempotency-Key' => 'correction-evidence-denied-01'];
        Passport::actingAs($this->consultantUser);
        $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', ['file' => UploadedFile::fake()->createWithContent('correction.txt', 'foreign')], $headers)
            ->assertForbidden();

        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['permission_ids' => ['site.drawing.submit']]);
        $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', ['file' => UploadedFile::fake()->createWithContent('correction.txt', 'revoked')], ['Idempotency-Key' => 'correction-evidence-denied-02'])
            ->assertForbidden();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['permission_ids' => ['site.ir.submit', 'site.drawing.submit']]);
        DB::table('site_inspection_requests')->where('id', $correctionId)->update(['state' => 'submitted']);
        $this->post('/api/v1/site/inspection-requests/'.$correctionId.'/correction-evidence', ['file' => UploadedFile::fake()->createWithContent('correction.txt', 'stale')], ['Idempotency-Key' => 'correction-evidence-denied-03'])
            ->assertNotFound();
    }

    public function test_grade_c_follow_up_resubmission_denies_wrong_company_or_stale_sources_and_replays_only_the_exact_command(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000052', '89000000-0000-0000-0000-000000000052');
        $this->seedCorrectionEvidence($correctionId, '88000000-0000-0000-0000-000000000053', 'site-correction-evidence-meta-2');
        $payload = $this->correctionResubmissionPayload($correctionId, '88000000-0000-0000-0000-000000000053');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-c', 'site.ir.submit'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required']],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-denied-01'))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->actAsContractorSubmitter();
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['source_file_version_id' => '79000000-0000-0000-0000-000000000099']);
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-stale-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['source_file_version_id' => '79000000-0000-0000-0000-000000000001']);

        $headers = $this->correctionResubmissionHeaders('correction-resubmit-replay-01');
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $headers)->assertCreated();
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', [...$payload, 'contractId' => self::FOREIGN_CONTRACT_ID], $headers)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(1, DB::table('site_inspection_correction_commands')->where('command_id', 'correction-resubmit-replay-01')->count());
        self::assertSame(1, DB::table('site_inspection_correction_evidence')->where('inspection_request_id', $correctionId)->count());
    }

    public function test_grade_c_follow_up_resubmission_rolls_back_state_receipt_and_evidence_when_audit_or_outbox_fails(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This correction-resubmission regression requires authoritative MySQL triggers.');
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000054', '89000000-0000-0000-0000-000000000054');
        $this->actAsContractorSubmitter();
        $this->seedCorrectionEvidence($correctionId, '88000000-0000-0000-0000-000000000055', 'site-correction-evidence-meta-3');
        $payload = $this->correctionResubmissionPayload($correctionId, '88000000-0000-0000-0000-000000000055');

        $this->withFailingSiteInsert('site_audits', 'site_correction_resubmit_audit_failure', "NEW.action = 'site.ir.correction-resubmit'", function () use ($correctionId, $payload): void {
            $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-rollback-audit'))->assertStatus(500);
        });
        $this->assertNoCorrectionResubmissionState($correctionId, 'correction-resubmit-rollback-audit');

        $this->withFailingSiteInsert('outbox_messages', 'site_correction_resubmit_outbox_failure', "NEW.aggregate_type = 'site.inspection-request'", function () use ($correctionId, $payload): void {
            $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-rollback-outbox'))->assertStatus(500);
        });
        $this->assertNoCorrectionResubmissionState($correctionId, 'correction-resubmit-rollback-outbox');
    }

    public function test_grade_c_correction_evidence_pins_are_database_immutable_after_resubmission(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000056', '89000000-0000-0000-0000-000000000056');
        $this->actAsContractorSubmitter();
        $fileVersionId = '88000000-0000-0000-0000-000000000057';
        $this->seedCorrectionEvidence($correctionId, $fileVersionId, 'site-correction-evidence-meta-4');

        $this->postJson(
            '/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction',
            $this->correctionResubmissionPayload($correctionId, $fileVersionId),
            $this->correctionResubmissionHeaders('correction-resubmit-evidence-immutable'),
        )->assertCreated();

        $this->expectException(QueryException::class);
        DB::table('site_inspection_correction_evidence')
            ->where('inspection_request_id', $correctionId)
            ->update(['file_version_id' => '88000000-0000-0000-0000-000000000099']);
    }

    public function test_grade_c_correction_evidence_pins_cannot_be_deleted_after_resubmission(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000058', '89000000-0000-0000-0000-000000000058');
        $this->actAsContractorSubmitter();
        $fileVersionId = '88000000-0000-0000-0000-000000000059';
        $this->seedCorrectionEvidence($correctionId, $fileVersionId, 'site-correction-evidence-meta-5');

        $this->postJson(
            '/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction',
            $this->correctionResubmissionPayload($correctionId, $fileVersionId),
            $this->correctionResubmissionHeaders('correction-resubmit-evidence-no-delete'),
        )->assertCreated();

        $this->expectException(QueryException::class);
        DB::table('site_inspection_correction_evidence')
            ->where('inspection_request_id', $correctionId)
            ->delete();
    }

    public function test_inspection_submission_replays_only_the_same_command_fingerprint(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000012';
        $this->seedSubmissionEvidence($inspectionId);
        $headers = $this->submissionHeaders('submit-replay-01');
        $payload = $this->submissionPayload($inspectionId);

        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)->assertCreated();
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.record_ref.recordId', $inspectionId);
        $this->postJson('/api/v1/site/inspection-requests', [...$payload, 'activity' => 'Changed activity'], $headers)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->count());
    }

    public function test_parallel_site_commands_replay_identical_keys_and_conflict_changed_fingerprints_without_duplicate_writes(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This reliability regression requires authoritative MySQL.');
        $this->seedClaimableSiteInspection();
        $contractor = $this->actAsContractorSubmitter();

        $inspectionId = '81000000-0000-0000-0000-000000000018';
        $this->seedSubmissionEvidence($inspectionId, '88000000-0000-0000-0000-000000000018', 'site-ir-evidence-meta-18');
        $inspection = $this->inspectionCommandInput($inspectionId, 'parallel-ir-identical');
        $this->assertParallelCommandStatuses(
            SubmitSiteInspection::class,
            $contractor->id,
            $inspection,
            $inspection,
            'contracts',
            self::CONTRACT_ID,
            ['submitted', 'replayed'],
        );
        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', 'parallel-ir-identical')->count());

        $conflictInspectionId = '81000000-0000-0000-0000-000000000019';
        $this->seedSubmissionEvidence($conflictInspectionId, '88000000-0000-0000-0000-000000000019', 'site-ir-evidence-meta-19');
        $inspection = $this->inspectionCommandInput($conflictInspectionId, 'parallel-ir-conflict');
        $changedInspection = [...$inspection, 'activity' => 'Changed concurrent activity'];
        $this->assertParallelCommandStatuses(
            SubmitSiteInspection::class,
            $contractor->id,
            $inspection,
            $changedInspection,
            'contracts',
            self::CONTRACT_ID,
            ['retry-conflict', 'submitted'],
        );
        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $conflictInspectionId)->count());
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', 'parallel-ir-conflict')->count());

        $drawingId = '86000000-0000-0000-0000-000000000018';
        $this->seedContractorDrawingEvidence($drawingId, '88000000-0000-0000-0000-000000000028', 'site-drawing-file-meta-18');
        $drawing = $this->drawingCommandInput($drawingId, 'parallel-drawing-identical', '88000000-0000-0000-0000-000000000028');
        $this->assertParallelCommandStatuses(
            SubmitSiteContractorDrawing::class,
            $contractor->id,
            $drawing,
            $drawing,
            'contracts',
            self::CONTRACT_ID,
            ['replayed', 'submitted'],
        );
        self::assertSame(1, DB::table('site_contractor_drawings')->where('id', $drawingId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'parallel-drawing-identical')->count());

        $conflictDrawingId = '86000000-0000-0000-0000-000000000019';
        $this->seedContractorDrawingEvidence($conflictDrawingId, '88000000-0000-0000-0000-000000000029', 'site-drawing-file-meta-19');
        $drawing = $this->drawingCommandInput($conflictDrawingId, 'parallel-drawing-conflict', '88000000-0000-0000-0000-000000000029');
        $drawing['drawing_number'] = 'SD-03';
        $changedDrawing = [...$drawing, 'title' => 'Changed concurrent drawing title'];
        $this->assertParallelCommandStatuses(
            SubmitSiteContractorDrawing::class,
            $contractor->id,
            $drawing,
            $changedDrawing,
            'contracts',
            self::CONTRACT_ID,
            ['retry-conflict', 'submitted'],
        );
        self::assertSame(1, DB::table('site_contractor_drawings')->where('id', $conflictDrawingId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'parallel-drawing-conflict')->count());

        $this->assertParallelReviewIdempotency($drawingId, $conflictDrawingId, 'parallel-review-identical', 'parallel-review-conflict');
    }

    public function test_site_commands_rollback_state_and_receipts_when_audit_or_outbox_persistence_fails(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This rollback regression requires authoritative MySQL triggers.');
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();

        $inspectionAuditId = '81000000-0000-0000-0000-000000000020';
        $this->seedSubmissionEvidence($inspectionAuditId, '88000000-0000-0000-0000-000000000020', 'site-ir-evidence-meta-20');
        $this->withFailingSiteInsert('site_audits', 'site_reliability_ir_audit_failure', "NEW.record_id = '{$inspectionAuditId}' AND NEW.action = 'site.ir.submit'", function () use ($inspectionAuditId): void {
            $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionAuditId, '88000000-0000-0000-0000-000000000020'), $this->submissionHeaders('rollback-ir-audit'))->assertStatus(500);
        });
        $this->assertNoInspectionCommandState($inspectionAuditId, 'rollback-ir-audit');

        $inspectionOutboxId = '81000000-0000-0000-0000-000000000021';
        $this->seedSubmissionEvidence($inspectionOutboxId, '88000000-0000-0000-0000-000000000021', 'site-ir-evidence-meta-21');
        $this->withFailingSiteInsert('outbox_messages', 'site_reliability_ir_outbox_failure', "NEW.aggregate_id = '{$inspectionOutboxId}' AND NEW.aggregate_type = 'site.inspection-request'", function () use ($inspectionOutboxId): void {
            $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionOutboxId, '88000000-0000-0000-0000-000000000021'), $this->submissionHeaders('rollback-ir-outbox'))->assertStatus(500);
        });
        $this->assertNoInspectionCommandState($inspectionOutboxId, 'rollback-ir-outbox');

        $drawingAuditId = '86000000-0000-0000-0000-000000000020';
        $this->seedContractorDrawingEvidence($drawingAuditId, '88000000-0000-0000-0000-000000000030', 'site-drawing-file-meta-20');
        $this->withFailingSiteInsert('site_audits', 'site_reliability_drawing_audit_failure', "NEW.record_id = '{$drawingAuditId}' AND NEW.action = 'site.drawing.submit'", function () use ($drawingAuditId): void {
            $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingAuditId, '88000000-0000-0000-0000-000000000030'), $this->drawingHeaders('rollback-drawing-audit', 1))->assertStatus(500);
        });
        $this->assertNoDrawingSubmitCommandState($drawingAuditId, 'rollback-drawing-audit');

        $drawingOutboxId = '86000000-0000-0000-0000-000000000021';
        $this->seedContractorDrawingEvidence($drawingOutboxId, '88000000-0000-0000-0000-000000000031', 'site-drawing-file-meta-21');
        $this->withFailingSiteInsert('outbox_messages', 'site_reliability_drawing_outbox_failure', "NEW.aggregate_id = '{$drawingOutboxId}' AND NEW.aggregate_type = 'site.contractor-drawing'", function () use ($drawingOutboxId): void {
            $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingOutboxId, '88000000-0000-0000-0000-000000000031'), $this->drawingHeaders('rollback-drawing-outbox', 1))->assertStatus(500);
        });
        $this->assertNoDrawingSubmitCommandState($drawingOutboxId, 'rollback-drawing-outbox');

        $reviewAuditId = '86000000-0000-0000-0000-000000000022';
        $this->seedContractorDrawingEvidence($reviewAuditId, '88000000-0000-0000-0000-000000000032', 'site-drawing-file-meta-22');
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($reviewAuditId, '88000000-0000-0000-0000-000000000032'), $this->drawingHeaders('rollback-review-submit', 1))->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->withFailingSiteInsert('site_audits', 'site_reliability_review_audit_failure', "NEW.record_id = '{$reviewAuditId}' AND NEW.action = 'site.drawing.review'", function () use ($reviewAuditId): void {
            $this->postJson('/api/v1/site/contractor-drawings/'.$reviewAuditId.'/commands:review', $this->reviewPayload($reviewAuditId), $this->drawingHeaders('rollback-review-audit', 1))->assertStatus(500);
        });
        $this->assertNoDrawingReviewCommandState($reviewAuditId, 'rollback-review-audit');

        $reviewOutboxId = '86000000-0000-0000-0000-000000000023';
        Passport::actingAs($this->contractorUser);
        $this->seedContractorDrawingEvidence($reviewOutboxId, '88000000-0000-0000-0000-000000000033', 'site-drawing-file-meta-23');
        $reviewOutboxPayload = $this->contractorDrawingPayloadForEvidence($reviewOutboxId, '88000000-0000-0000-0000-000000000033');
        $reviewOutboxPayload['drawingNumber'] = 'SD-03';
        $this->postJson('/api/v1/site/contractor-drawings', $reviewOutboxPayload, $this->drawingHeaders('rollback-review-submit-2', 1))->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->withFailingSiteInsert('outbox_messages', 'site_reliability_review_outbox_failure', "NEW.aggregate_id = '{$reviewOutboxId}' AND NEW.aggregate_type = 'site.contractor-drawing'", function () use ($reviewOutboxId): void {
            $this->postJson('/api/v1/site/contractor-drawings/'.$reviewOutboxId.'/commands:review', $this->reviewPayload($reviewOutboxId), $this->drawingHeaders('rollback-review-outbox', 1))->assertStatus(500);
        });
        $this->assertNoDrawingReviewCommandState($reviewOutboxId, 'rollback-review-outbox');
    }

    public function test_design_decision_actors_with_site_reviewer_authority_cannot_approve_their_dependent_shop_drawing(): void
    {
        $this->seedClaimableSiteInspection();
        $ownerAccountId = '65000000-0000-0000-0000-000000000004';
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY_ID, $ownerAccountId);
        DB::table('design_revision_signoffs')->insert([
            'id' => '87000000-0000-0000-0000-000000000010',
            'project_id' => self::PROJECT_ID,
            'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'revision_id' => '87000000-0000-0000-0000-000000000002',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'signed_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'source_business_version' => 1,
            'result_business_version' => 2,
            'result_record_version' => 2,
            'command_id' => '87000000-0000-0000-0000-000000000011',
            'command_fingerprint' => str_repeat('a', 64),
            'result' => json_encode([], JSON_THROW_ON_ERROR),
            'recorded_at' => '2026-10-26 09:15:00',
            'created_at' => '2026-10-26 09:15:00',
            'updated_at' => '2026-10-26 09:15:00',
        ]);

        $ownerReviewerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $ownerAccountId,
            'user_id' => $ownerReviewerUser->id,
        ]);
        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000002',
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => '2026-10-26 10:00:00',
            'updated_at' => '2026-10-26 10:00:00',
        ]);

        $unrelatedReviewerAccountId = '65000000-0000-0000-0000-000000000008';
        $unrelatedReviewerUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $unrelatedReviewerAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Independent Site Reviewer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $unrelatedReviewerAccountId,
            'user_id' => $unrelatedReviewerUser->id,
        ]);

        foreach ([
            ['id' => '95000000-0000-0000-0000-000000000008', 'account_id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID],
            ['id' => '95000000-0000-0000-0000-000000000009', 'account_id' => $unrelatedReviewerAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID],
        ] as $reviewerGrant) {
            ScopedAccessGrant::query()->create([
                'id' => $reviewerGrant['id'],
                'customer_account_id' => $reviewerGrant['account_id'],
                'company_id' => $reviewerGrant['company_id'],
                'role_id' => 'execution-site-engineer',
                'permission_ids' => ['site.drawing.review'],
                'context' => [],
                'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted']],
                'scope_kind' => 'contract',
                'scope_company_id' => null,
                'scope_project_id' => self::PROJECT_ID,
                'scope_tender_id' => null,
                'scope_contract_id' => self::CONTRACT_ID,
                'effective_from' => '2026-10-26 10:00:00',
                'effective_until' => '2026-10-26 11:00:00',
                'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
                'grant_version' => 1,
                'record_version' => 1,
                'status' => 'active',
                'revoked_at' => null,
            ]);
        }

        $access = $this->app->make(ScopedAccessPolicy::class);
        foreach ([self::CONSULTANT_ACCOUNT_ID, $ownerAccountId, $unrelatedReviewerAccountId] as $reviewerAccountId) {
            self::assertTrue($access->allows(new ScopedAccessRequest(
                $reviewerAccountId,
                'site.drawing.review',
                ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
                AppointmentRequirement::Execution,
                now(),
                ['execution-site-engineer'],
                phase: 'Execution',
                discipline: 'Structural',
                recordState: 'submitted',
            )));
        }

        $drawingId = '86000000-0000-0000-0000-000000000230';
        $this->seedContractorDrawingEvidence($drawingId, '88000000-0000-0000-0000-000000000230', 'site-drawing-file-meta-230');
        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, '88000000-0000-0000-0000-000000000230'), $this->drawingHeaders('design-actor-shop-submit-01', 1))
            ->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders('design-signer-shop-review-01', 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        $this->assertNoDrawingReviewCommandState($drawingId, 'design-signer-shop-review-01');
        self::assertSame(0, DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->count());

        Passport::actingAs($ownerReviewerUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders('design-ceo-shop-review-01', 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        $this->assertNoDrawingReviewCommandState($drawingId, 'design-ceo-shop-review-01');
        self::assertSame(0, DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->count());

        Passport::actingAs($unrelatedReviewerUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders('independent-shop-review-01', 1))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed');

        $this->assertDatabaseHas('site_contractor_drawing_reviews', [
            'drawing_id' => $drawingId,
            'reviewer_customer_account_id' => $unrelatedReviewerAccountId,
            'decision' => 'approved-for-field',
        ]);
        self::assertSame('approved-for-field', DB::table('site_contractor_drawings')->where('id', $drawingId)->value('status'));
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'independent-shop-review-01')->count());
    }

    public function test_contractor_drawing_submit_is_forbidden_after_grant_revocation_without_side_effects(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000240';
        $fileVersionId = '88000000-0000-0000-0000-000000000240';
        $commandId = 'drawing-submit-revoked-01';
        $this->seedContractorDrawingEvidence($drawingId, $fileVersionId, 'site-drawing-file-meta-240');
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);

        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId), $this->drawingHeaders($commandId, 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertNoDrawingSubmitCommandState($drawingId, $commandId);
    }

    public function test_contractor_submits_and_an_appointed_consultant_approves_the_exact_drawing_consumed_by_inspection_submission(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000011';
        $this->seedContractorDrawingEvidence($drawingId);
        $contractorUser = $this->actAsContractorSubmitter();

        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayload($drawingId), $this->drawingHeaders('drawing-submit-01', 1))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', $drawingId)
            ->assertJsonPath('data.record_ref.businessVersion', 1);

        $this->assertDatabaseHas('site_contractor_drawings', [
            'id' => $drawingId,
            'status' => 'submitted',
            'file_version_id' => '88000000-0000-0000-0000-000000000006',
            'submitted_by_customer_account_id' => '65000000-0000-0000-0000-000000000007',
        ]);
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'approved-for-field',
            'reason' => 'Approved for field execution',
        ], $this->drawingHeaders('drawing-review-01', 1))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.businessVersion', 2);

        $this->assertDatabaseHas('site_contractor_drawings', [
            'id' => $drawingId,
            'status' => 'approved-for-field',
            'reviewed_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'business_version' => 2,
        ]);
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());

        Passport::actingAs($contractorUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.drawing.submit', 'site.ir.submit', 'site.rfi.submit'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'submitted']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonFragment(['id' => $drawingId, 'businessVersion' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')
            ->assertOk()
            ->assertJsonFragment(['id' => $drawingId, 'businessVersion' => 2]);
        $inspectionId = '81000000-0000-0000-0000-000000000017';
        $this->seedSubmissionEvidence($inspectionId);
        $payload = $this->submissionPayload($inspectionId);
        $payload['drawingRef'] = ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 2];

        $this->postJson('/api/v1/site/inspection-requests', $payload, $this->submissionHeaders('submit-approved-drawing-01'))
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordId', $inspectionId);
    }

    public function test_consultant_rejection_records_an_immutable_drawing_decision_without_field_or_financial_effects(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000201';
        $this->seedContractorDrawingEvidence($drawingId, '88000000-0000-0000-0000-000000000201', 'site-drawing-file-meta-201');
        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, '88000000-0000-0000-0000-000000000201'), $this->drawingHeaders('drawing-rejection-submit-01', 1))
            ->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'The reinforcement note does not match the approved Design revision.',
        ], $this->drawingHeaders('drawing-rejection-review-01', 1))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', $drawingId)
            ->assertJsonPath('data.record_ref.businessVersion', 2);

        $this->assertDatabaseHas('site_contractor_drawings', [
            'id' => $drawingId,
            'status' => 'rejected',
            'business_version' => 2,
        ]);
        $this->assertDatabaseHas('site_contractor_drawing_reviews', [
            'drawing_id' => $drawingId,
            'submitted_business_version' => 1,
            'decision' => 'rejected',
            'reason' => 'The reinforcement note does not match the approved Design revision.',
            'reviewer_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
        ]);
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'drawing-rejection-review-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->where('payload', 'like', '%penalt%')->count());

        Passport::actingAs($this->contractorUser);
        $reviewId = (string) DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->value('id');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-options')
            ->assertOk()
            ->assertJsonPath('data.resubmissionOptions.0.parentReviewRef', [
                'recordType' => 'site-contractor-drawing-review',
                'recordId' => $reviewId,
                'businessVersion' => 1,
            ])
            ->assertJsonPath('data.resubmissionOptions.0.decision', 'rejected')
            ->assertJsonPath('data.resubmissionOptions.0.drawingNumber', 'SD-02')
            ->assertJsonPath('data.resubmissionOptions.0.reason', 'The reinforcement note does not match the approved Design revision.');
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.rfi.submit'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'submitted']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-options')
            ->assertOk()
            ->assertJsonPath('data.resubmissionOptions', []);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonMissing(['id' => $drawingId]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')
            ->assertOk()
            ->assertJsonMissing(['id' => $drawingId]);
    }

    public function test_contractor_revision_requires_the_exact_negative_parent_and_cannot_fork_or_revise_an_approved_drawing(): void
    {
        $this->seedClaimableSiteInspection();
        $parentDrawingId = '86000000-0000-0000-0000-000000000202';
        $this->seedContractorDrawingEvidence($parentDrawingId, '88000000-0000-0000-0000-000000000202', 'site-drawing-file-meta-202');
        $this->actAsContractorSubmitter();
        $parentPayload = $this->contractorDrawingPayloadForEvidence($parentDrawingId, '88000000-0000-0000-0000-000000000202');
        $parentPayload['drawingNumber'] = 'SD-04';
        $this->postJson('/api/v1/site/contractor-drawings', $parentPayload, $this->drawingHeaders('drawing-revision-parent-submit-01', 1))
            ->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$parentDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $parentDrawingId, 'businessVersion' => 1],
            'decision' => 'revise-and-resubmit',
            'reason' => 'Revise the reinforcement schedule before resubmission.',
        ], $this->drawingHeaders('drawing-revision-parent-review-01', 1))->assertCreated();
        $parentReviewId = (string) DB::table('site_contractor_drawing_reviews')->where('drawing_id', $parentDrawingId)->value('id');

        Passport::actingAs($this->contractorUser);
        $differentNumberDrawingId = '86000000-0000-0000-0000-000000000208';
        $this->seedContractorDrawingEvidence($differentNumberDrawingId, '88000000-0000-0000-0000-000000000208', 'site-drawing-file-meta-208');
        $differentNumberPayload = $this->contractorDrawingPayloadForEvidence($differentNumberDrawingId, '88000000-0000-0000-0000-000000000208');
        $differentNumberPayload['drawingNumber'] = 'SD-02';
        $this->postJson('/api/v1/site/contractor-drawings', $differentNumberPayload, $this->drawingHeaders('drawing-revision-identity-source-01', 1))
            ->assertCreated();

        $identitySwapChildId = '86000000-0000-0000-0000-000000000209';
        $this->seedContractorDrawingEvidence($identitySwapChildId, '88000000-0000-0000-0000-000000000209', 'site-drawing-file-meta-209');
        $identitySwapPayload = $this->contractorDrawingRevisionPayload($identitySwapChildId, '88000000-0000-0000-0000-000000000209', $parentReviewId);
        $identitySwapPayload['drawingNumber'] = 'SD-02';
        $this->postJson('/api/v1/site/contractor-drawings', $identitySwapPayload, $this->drawingHeaders('drawing-revision-identity-swap-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $identitySwapChildId)->count());

        $revisionDrawingId = '86000000-0000-0000-0000-000000000203';
        $this->seedContractorDrawingEvidence($revisionDrawingId, '88000000-0000-0000-0000-000000000203', 'site-drawing-file-meta-203');
        $revisionPayload = $this->contractorDrawingRevisionPayload($revisionDrawingId, '88000000-0000-0000-0000-000000000203', $parentReviewId);
        $revisionPayload['drawingNumber'] = 'SD-04';
        $this->postJson('/api/v1/site/contractor-drawings', $revisionPayload, $this->drawingHeaders('drawing-revision-submit-01', 1))
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordId', $revisionDrawingId);

        $parent = DB::table('site_contractor_drawings')->where('id', $parentDrawingId)->first();
        $this->assertDatabaseHas('site_contractor_drawings', [
            'id' => $revisionDrawingId,
            'series_id' => $parent->series_id,
            'series_revision' => 2,
            'parent_review_id' => $parentReviewId,
            'status' => 'submitted',
        ]);

        $duplicateChildId = '86000000-0000-0000-0000-000000000204';
        $this->seedContractorDrawingEvidence($duplicateChildId, '88000000-0000-0000-0000-000000000204', 'site-drawing-file-meta-204');
        $duplicateChildPayload = $this->contractorDrawingRevisionPayload($duplicateChildId, '88000000-0000-0000-0000-000000000204', $parentReviewId);
        $duplicateChildPayload['drawingNumber'] = 'SD-04';
        $this->postJson('/api/v1/site/contractor-drawings', $duplicateChildPayload, $this->drawingHeaders('drawing-revision-duplicate-child-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $duplicateChildId)->count());

        $crossContractChildId = '86000000-0000-0000-0000-000000000207';
        $this->seedContractorDrawingEvidence($crossContractChildId, '88000000-0000-0000-0000-000000000207', 'site-drawing-file-meta-207', self::FOREIGN_CONTRACT_ID);
        $crossContractPayload = $this->contractorDrawingRevisionPayload($crossContractChildId, '88000000-0000-0000-0000-000000000207', $parentReviewId);
        $crossContractPayload['contractId'] = self::FOREIGN_CONTRACT_ID;
        $this->postJson('/api/v1/site/contractor-drawings', $crossContractPayload, $this->drawingHeaders('drawing-revision-cross-contract-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $crossContractChildId)->count());

        $this->postJson('/api/v1/site/contractor-drawings/'.$parentDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $parentDrawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'A stale review must not create a second decision.',
        ], $this->drawingHeaders('drawing-revision-stale-review-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $approvedDrawingId = '86000000-0000-0000-0000-000000000205';
        $this->seedContractorDrawingEvidence($approvedDrawingId, '88000000-0000-0000-0000-000000000205', 'site-drawing-file-meta-205');
        $approvedPayload = $this->contractorDrawingPayloadForEvidence($approvedDrawingId, '88000000-0000-0000-0000-000000000205');
        $approvedPayload['drawingNumber'] = 'SD-03';
        $this->postJson('/api/v1/site/contractor-drawings', $approvedPayload, $this->drawingHeaders('drawing-revision-approved-parent-submit-01', 1))->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$approvedDrawingId.'/commands:review', $this->reviewPayload($approvedDrawingId), $this->drawingHeaders('drawing-revision-approved-parent-review-01', 1))->assertCreated();
        $approvedReviewId = (string) DB::table('site_contractor_drawing_reviews')->where('drawing_id', $approvedDrawingId)->value('id');

        Passport::actingAs($this->contractorUser);
        $approvedChildId = '86000000-0000-0000-0000-000000000206';
        $this->seedContractorDrawingEvidence($approvedChildId, '88000000-0000-0000-0000-000000000206', 'site-drawing-file-meta-206');
        $approvedChildPayload = $this->contractorDrawingRevisionPayload($approvedChildId, '88000000-0000-0000-0000-000000000206', $approvedReviewId);
        $approvedChildPayload['drawingNumber'] = 'SD-03';
        $this->postJson('/api/v1/site/contractor-drawings', $approvedChildPayload, $this->drawingHeaders('drawing-revision-approved-parent-child-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $approvedChildId)->count());
    }

    public function test_contractor_drawing_review_requires_a_current_consultant_execution_appointment_and_grant(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000012';
        $this->seedContractorDrawingEvidence($drawingId);
        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayload($drawingId), $this->drawingHeaders('drawing-submit-02', 1))
            ->assertCreated();

        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked']);
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'approved-for-field',
            'reason' => 'This must not be persisted.',
        ], $this->drawingHeaders('drawing-review-02', 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseHas('site_contractor_drawings', ['id' => $drawingId, 'status' => 'submitted', 'business_version' => 1]);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
    }

    public function test_contractor_drawing_review_requires_a_matching_consultant_grant(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000013';
        $this->seedContractorDrawingEvidence($drawingId);
        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayload($drawingId), $this->drawingHeaders('drawing-submit-03', 1))
            ->assertCreated();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['permission_ids' => ['contract.read', 'site.ir.claim']]);
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'approved-for-field',
            'reason' => 'This must not be persisted.',
        ], $this->drawingHeaders('drawing-review-03', 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseHas('site_contractor_drawings', ['id' => $drawingId, 'status' => 'submitted', 'business_version' => 1]);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
    }

    public function test_inspection_submission_requires_the_current_contractor_grant_and_matching_discipline(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000013';
        $this->seedSubmissionEvidence($inspectionId);
        $outsider = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => '65000000-0000-0000-0000-000000000008',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Contractor Without Grant',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000008',
            'user_id' => $outsider->id,
        ]);
        Passport::actingAs($outsider);

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-denied-01'))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->actAsContractorSubmitter();
        $disciplinePayload = [...$this->submissionPayload($inspectionId), 'discipline' => 'Architectural'];
        $this->postJson('/api/v1/site/inspection-requests', $disciplinePayload, $this->submissionHeaders('submit-discipline-01'))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertSame(0, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
    }

    public function test_inspection_submission_requires_available_site_and_a_complete_handover(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000014';
        $this->seedSubmissionEvidence($inspectionId);

        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['site_activation' => 'Locked']);
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-locked-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
            'site_activation' => 'Available',
            'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => '83000000-0000-0000-0000-000000000099', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
        ]);
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-handover-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
    }

    public function test_inspection_submission_rejects_a_handover_reference_with_the_wrong_record_type(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000016';
        $this->seedSubmissionEvidence($inspectionId);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
            'required_handover_ref' => json_encode([
                'recordType' => 'contract',
                'recordId' => '83000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
            ], JSON_THROW_ON_ERROR),
        ]);

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-handover-type-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
    }

    public function test_inspection_submission_rejects_changed_contract_item_superseded_drawing_and_foreign_evidence(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000015';
        $this->seedSubmissionEvidence($inspectionId);

        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['source_file_version_id' => '79000000-0000-0000-0000-000000000099']);
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-item-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['source_file_version_id' => '79000000-0000-0000-0000-000000000001']);

        DB::table('design_drawing_revisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000017', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'discipline' => 'Structural', 'revision_code' => 'B', 'revision_code_normalized' => 'B', 'file_version_id' => '88000000-0000-0000-0000-000000000003',
            'evidence_ref' => json_encode(['fileVersionId' => '88000000-0000-0000-0000-000000000003'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'evidence_uploaded_at' => '2026-10-26 10:40:00', 'status' => 'draft', 'record_version' => 2, 'business_revision' => 1,
            'command_id' => '87000000-0000-0000-0000-000000000018', 'command_fingerprint' => str_repeat('f', 64),
            'recorded_at' => '2026-10-26 10:40:00', 'created_at' => '2026-10-26 10:40:00', 'updated_at' => '2026-10-26 10:40:00',
        ]);
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-design-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        DB::table('design_drawing_revisions')->where('id', '87000000-0000-0000-0000-000000000017')->delete();

        $foreignPayload = [...$this->submissionPayload($inspectionId), 'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000002']];
        $this->postJson('/api/v1/site/inspection-requests', $foreignPayload, $this->submissionHeaders('submit-foreign-evidence-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
    }

    public function test_site_inspection_cannot_be_claimed_without_a_matching_scoped_grant(): void
    {
        $this->seedClaimableSiteInspection();
        $outsider = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => '65000000-0000-0000-0000-000000000006',
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Unassigned Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000006',
            'user_id' => $outsider->id,
        ]);
        Passport::actingAs($outsider);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000003',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertSame(0, DB::table('site_inspection_claims')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
    }

    public function test_site_claim_is_rejected_after_a_newer_design_revision_supersedes_the_pinned_revision(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('design_drawing_revisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000007', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'discipline' => 'Structural', 'revision_code' => 'B', 'revision_code_normalized' => 'B', 'file_version_id' => '88000000-0000-0000-0000-000000000003',
            'evidence_ref' => json_encode(['fileVersionId' => '88000000-0000-0000-0000-000000000003'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'evidence_uploaded_at' => '2026-10-26 10:40:00', 'status' => 'draft', 'record_version' => 2, 'business_revision' => 1,
            'command_id' => '87000000-0000-0000-0000-000000000008', 'command_fingerprint' => str_repeat('f', 64),
            'recorded_at' => '2026-10-26 10:40:00', 'created_at' => '2026-10-26 10:40:00', 'updated_at' => '2026-10-26 10:40:00',
        ]);
        Passport::actingAs($this->consultantUser);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000004',
        ])->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_SOURCE_CHANGED');

        self::assertSame(0, DB::table('site_inspection_claims')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
    }

    public function test_site_queue_hides_an_open_request_after_its_design_revision_is_superseded(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('design_drawing_revisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000007', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'discipline' => 'Structural', 'revision_code' => 'B', 'revision_code_normalized' => 'B', 'file_version_id' => '88000000-0000-0000-0000-000000000003',
            'evidence_ref' => json_encode(['fileVersionId' => '88000000-0000-0000-0000-000000000003'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'evidence_uploaded_at' => '2026-10-26 10:40:00', 'status' => 'draft', 'record_version' => 2, 'business_revision' => 1,
            'command_id' => '87000000-0000-0000-0000-000000000008', 'command_fingerprint' => str_repeat('f', 64),
            'recorded_at' => '2026-10-26 10:40:00', 'created_at' => '2026-10-26 10:40:00', 'updated_at' => '2026-10-26 10:40:00',
        ]);
        Passport::actingAs($this->consultantUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonCount(0, 'data.items');

        self::assertSame('submitted', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(0, DB::table('site_inspection_claims')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
    }

    public function test_scoped_inspection_read_returns_only_assigned_consultant_metadata_and_hides_out_of_scope_requests(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000088', '89000000-0000-0000-0000-000000000088');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $this->gradeCPayload('88000000-0000-0000-0000-000000000088', '89000000-0000-0000-0000-000000000088'), $this->gradeCHeaders('grade-c-read-01'))->assertCreated();

        $query = ['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID];
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?'.http_build_query($query))
            ->assertOk()
            ->assertJsonPath('data.state', 'correction-required')
            ->assertJsonPath('data.ref.businessVersion', 3)
            ->assertJsonPath('data.decision.photoFileVersionIds.0', '88000000-0000-0000-0000-000000000088')
            ->assertJsonPath('data.correctionFollowUp.state', 'correction-required')
            ->assertJsonMissingPath('data.decision.photoFileVersionIds.0.objectVersionId');

        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::FOREIGN_CONTRACT_ID)
            ->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?'.http_build_query($query))
            ->assertNotFound();
    }

    public function test_scoped_inspection_read_projects_the_exact_grade_c_correction_chain_in_both_directions(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000089', '89000000-0000-0000-0000-000000000089');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $this->gradeCPayload('88000000-0000-0000-0000-000000000089', '89000000-0000-0000-0000-000000000089'), $this->gradeCHeaders('grade-c-history-01'))->assertCreated();

        $correction = DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($correction);
        $gradedCorrection = clone $correction;
        $gradedCorrection->state = 'accepted';
        $gradedCorrection->business_version = 2;
        $gradeAB = (object) [
            'id' => '84000000-0000-0000-0000-000000000089',
            'inspection_request_id' => $correction->id,
            'project_id' => $correction->project_id,
            'contract_id' => $correction->contract_id,
            'contract_business_version' => $correction->contract_business_version,
            'contract_work_item_id' => $correction->contract_work_item_id,
            'site_contractor_drawing_id' => $correction->site_contractor_drawing_id,
            'drawing_business_version' => $correction->drawing_business_version,
            'business_version' => 1,
            'grade' => 'B',
            'outcome_state' => 'accepted-with-conditions',
            'condition_description' => 'Seal the edge before handover.',
            'condition_status' => 'open',
        ];
        $acceptedQuantity = (object) [
            'id' => '85000000-0000-0000-0000-000000000089',
            'grade_ab_decision_id' => $gradeAB->id,
            'inspection_request_id' => $correction->id,
            'project_id' => $correction->project_id,
            'contract_id' => $correction->contract_id,
            'contract_business_version' => $correction->contract_business_version,
            'contract_work_item_id' => $correction->contract_work_item_id,
            'business_version' => 1,
            'verified_quantity' => '12.500000000',
            'unit' => 'm3',
        ];
        $realRepository = app(EloquentSiteInspectionRepository::class);
        $repository = \Mockery::mock(SiteInspectionRepository::class)->shouldIgnoreMissing();
        $repository->shouldReceive('inspection')->andReturnUsing(static function (string $id) use ($correction, $gradedCorrection): ?object {
            return $id === $correction->id ? $gradedCorrection : DB::table('site_inspection_requests')->where('id', $id)->first();
        });
        $repository->shouldReceive('claimForRequest')->andReturnUsing(fn (string $id): ?object => $realRepository->claimForRequest($id));
        $repository->shouldReceive('gradeCDecisionForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForInspection($id));
        $repository->shouldReceive('gradeCDecisionForCorrection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForCorrection($id));
        $repository->shouldReceive('correctionEvidenceForInspection')->andReturnUsing(fn (string $id, int $version): array => $realRepository->correctionEvidenceForInspection($id, $version));
        $repository->shouldReceive('gradeABDecisionForInspection')->andReturnUsing(static fn (string $id): ?object => $id === $correction->id ? $gradeAB : null);
        $repository->shouldReceive('acceptedQuantityForInspection')->andReturnUsing(static fn (string $id): ?object => $id === $correction->id ? $acceptedQuantity : null);
        $this->app->instance(SiteInspectionRepository::class, $repository);
        $query = '?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID;
        $original = $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001'.$query)->assertOk();
        $original->assertJsonPath('data.correctionHistory.0.ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.correctionHistory.0.ref.businessVersion', 3)
            ->assertJsonPath('data.correctionHistory.0.gradeCDecision.ref.recordType', 'inspection-grade')
            ->assertJsonPath('data.correctionHistory.0.gradeCDecision.ref.businessVersion', 1)
            ->assertJsonPath('data.correctionHistory.0.gradeCDecision.reason', 'Grade C defect requires correction.')
            ->assertJsonPath('data.correctionHistory.0.gradeCDecision.evidenceFileVersionIds.0', '88000000-0000-0000-0000-000000000089')
            ->assertJsonPath('data.correctionHistory.1.ref.recordId', $correction->id)
            ->assertJsonPath('data.correctionHistory.1.ref.businessVersion', 2)
            ->assertJsonPath('data.correctionHistory.1.state', 'accepted')
            ->assertJsonPath('data.correctionHistory.1.gradeABOutcome.ref.recordId', $gradeAB->id)
            ->assertJsonPath('data.correctionHistory.1.gradeABOutcome.ref.businessVersion', 1)
            ->assertJsonPath('data.correctionHistory.1.gradeABOutcome.grade', 'B')
            ->assertJsonPath('data.correctionHistory.1.gradeABOutcome.acceptedQuantity.ref.recordId', $acceptedQuantity->id);

        $contractorReader = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000005',
            'user_id' => $contractorReader->id,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000089',
            'customer_account_id' => '65000000-0000-0000-0000-000000000005',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['site.ir.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['accepted', 'correction-required', 'rejected']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-27 10:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($contractorReader);
        $this->getJson('/api/v1/site/inspection-requests/'.$correction->id.$query)
            ->assertOk()
            ->assertJsonPath('data.correctionHistory.0.ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.correctionHistory.0.ref.businessVersion', 3)
            ->assertJsonPath('data.correctionHistory.1.ref.recordId', $correction->id)
            ->assertJsonPath('data.correctionHistory.1.ref.businessVersion', 2)
            ->assertJsonPath('data.correctionHistory.1.gradeABOutcome.grade', 'B');

        $gradeDCorrection = clone $correction;
        $gradeDCorrection->state = 'rejected';
        $gradeDCorrection->business_version = 3;
        $gradeD = (object) [
            'id' => '84000000-0000-0000-0000-000000000090',
            'inspection_request_id' => $correction->id,
            'project_id' => $correction->project_id,
            'contract_id' => $correction->contract_id,
            'contract_business_version' => $correction->contract_business_version,
            'site_contractor_drawing_id' => $correction->site_contractor_drawing_id,
            'drawing_business_version' => $correction->drawing_business_version,
            'business_version' => 1,
            'reason' => 'A further defect requires an NCR.',
            'inspection_photo_evidence_refs' => json_encode([['fileVersionId' => '88000000-0000-0000-0000-000000000090']], JSON_THROW_ON_ERROR),
        ];
        $gradeDNcr = (object) [
            'id' => '85000000-0000-0000-0000-000000000090',
            'grade_d_decision_id' => $gradeD->id,
            'inspection_request_id' => $correction->id,
            'project_id' => $correction->project_id,
            'contract_id' => $correction->contract_id,
            'contract_business_version' => $correction->contract_business_version,
            'site_contractor_drawing_id' => $correction->site_contractor_drawing_id,
            'drawing_business_version' => $correction->drawing_business_version,
            'business_version' => 1,
        ];
        $gradeDRepository = \Mockery::mock(SiteInspectionRepository::class)->shouldIgnoreMissing();
        $gradeDRepository->shouldReceive('inspection')->andReturnUsing(static function (string $id) use ($correction, $gradeDCorrection): ?object {
            return $id === $correction->id ? $gradeDCorrection : DB::table('site_inspection_requests')->where('id', $id)->first();
        });
        $gradeDRepository->shouldReceive('claimForRequest')->andReturnUsing(fn (string $id): ?object => $realRepository->claimForRequest($id));
        $gradeDRepository->shouldReceive('gradeCDecisionForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForInspection($id));
        $gradeDRepository->shouldReceive('gradeCDecisionForCorrection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForCorrection($id));
        $gradeDRepository->shouldReceive('correctionEvidenceForInspection')->andReturnUsing(fn (string $id, int $version): array => $realRepository->correctionEvidenceForInspection($id, $version));
        $gradeDRepository->shouldReceive('gradeABDecisionForInspection')->andReturnNull();
        $gradeDRepository->shouldReceive('acceptedQuantityForInspection')->andReturnNull();
        $gradeDRepository->shouldReceive('gradeDDecisionForInspection')->andReturnUsing(static fn (string $id): ?object => $id === $correction->id ? $gradeD : null);
        $gradeDRepository->shouldReceive('ncrForInspection')->andReturnUsing(static fn (string $id): ?object => $id === $correction->id ? $gradeDNcr : null);
        $this->app->instance(SiteInspectionRepository::class, $gradeDRepository);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001'.$query)
            ->assertOk()
            ->assertJsonPath('data.correctionHistory.1.gradeDDecision.ref.recordId', $gradeD->id)
            ->assertJsonPath('data.correctionHistory.1.gradeDDecision.evidenceFileVersionIds.0', '88000000-0000-0000-0000-000000000090')
            ->assertJsonPath('data.correctionHistory.1.gradeDDecision.linkedNcrRef.recordId', $gradeDNcr->id);
    }

    public function test_scoped_inspection_read_fails_closed_when_grade_c_predecessor_link_is_malformed(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000090', '89000000-0000-0000-0000-000000000090');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $this->gradeCPayload('88000000-0000-0000-0000-000000000090', '89000000-0000-0000-0000-000000000090'), $this->gradeCHeaders('grade-c-history-02'))->assertCreated();

        $decision = DB::table('site_inspection_grade_c_decisions')->first();
        $correctionId = $decision->correction_inspection_request_id;
        $repository = \Mockery::mock(SiteInspectionRepository::class)->shouldIgnoreMissing();
        $repository->shouldReceive('inspection')->andReturnUsing(static function (string $id) use ($correctionId): ?object {
            $inspection = DB::table('site_inspection_requests')->where('id', $id)->first();
            if ($inspection !== null && $id === $correctionId) {
                $inspection->predecessor_inspection_request_id = '81000000-0000-0000-0000-000000000099';
            }

            return $inspection;
        });
        $repository->shouldReceive('gradeCDecisionForInspection')->andReturnUsing(static fn (string $id): ?object => $id === $decision->inspection_request_id ? $decision : null);
        $this->app->instance(SiteInspectionRepository::class, $repository);
        $query = '?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID;
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001'.$query)->assertNotFound();
        $this->getJson('/api/v1/site/inspection-requests/'.$correctionId.$query)->assertNotFound();

        $realRepository = app(EloquentSiteInspectionRepository::class);
        $stateRepository = \Mockery::mock(SiteInspectionRepository::class)->shouldIgnoreMissing();
        $stateRepository->shouldReceive('inspection')->andReturnUsing(static function (string $id) use ($decision): ?object {
            $inspection = DB::table('site_inspection_requests')->where('id', $id)->first();
            if ($inspection !== null && $id === $decision->inspection_request_id) {
                $inspection->state = 'claimed';
            }

            return $inspection;
        });
        $stateRepository->shouldReceive('claimForRequest')->andReturnUsing(fn (string $id): ?object => $realRepository->claimForRequest($id));
        $stateRepository->shouldReceive('ncrForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->ncrForInspection($id));
        $stateRepository->shouldReceive('gradeCDecisionForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForInspection($id));
        $stateRepository->shouldReceive('gradeCDecisionForCorrection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeCDecisionForCorrection($id));
        $stateRepository->shouldReceive('gradeABDecisionForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeABDecisionForInspection($id));
        $stateRepository->shouldReceive('acceptedQuantityForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->acceptedQuantityForInspection($id));
        $stateRepository->shouldReceive('gradeDDecisionForInspection')->andReturnUsing(fn (string $id): ?object => $realRepository->gradeDDecisionForInspection($id));
        $stateRepository->shouldReceive('correctionEvidenceForInspection')->andReturnUsing(fn (string $id, int $version): array => $realRepository->correctionEvidenceForInspection($id, $version));
        $this->app->instance(SiteInspectionRepository::class, $stateRepository);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001'.$query)->assertNotFound();
    }

    public function test_contractor_drawing_history_lists_consumed_negative_reviews_with_exact_versions_and_never_mutates(): void
    {
        $this->seedClaimableSiteInspection();
        $parentDrawingId = '86000000-0000-0000-0000-000000000220';
        $childDrawingId = '86000000-0000-0000-0000-000000000221';
        $this->seedContractorDrawingEvidence($parentDrawingId, '88000000-0000-0000-0000-000000000220', 'site-drawing-file-meta-220');
        $this->seedContractorDrawingEvidence($childDrawingId, '88000000-0000-0000-0000-000000000221', 'site-drawing-file-meta-221');
        $this->actAsContractorSubmitter();

        $parentPayload = $this->contractorDrawingPayloadForEvidence($parentDrawingId, '88000000-0000-0000-0000-000000000220');
        $parentPayload['drawingNumber'] = 'SD-220';
        $this->postJson('/api/v1/site/contractor-drawings', $parentPayload, $this->drawingHeaders('drawing-history-parent-submit-01', 1))->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$parentDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $parentDrawingId, 'businessVersion' => 1],
            'decision' => 'revise-and-resubmit',
            'reason' => 'Revise the reinforcement schedule before resubmission.',
        ], $this->drawingHeaders('drawing-history-parent-review-01', 1))->assertCreated();
        $review = DB::table('site_contractor_drawing_reviews')->where('drawing_id', $parentDrawingId)->first();

        Passport::actingAs($this->contractorUser);
        $childPayload = $this->contractorDrawingRevisionPayload($childDrawingId, '88000000-0000-0000-0000-000000000221', (string) $review->id);
        $childPayload['drawingNumber'] = 'SD-220';
        $this->postJson('/api/v1/site/contractor-drawings', $childPayload, $this->drawingHeaders('drawing-history-child-submit-01', 1))->assertCreated();

        $foreignCompanyId = '55000000-0000-0000-0000-000000000004';
        Company::query()->create(['id' => $foreignCompanyId, 'label' => 'Synthetic Other Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $foreignDrawingId = '86000000-0000-0000-0000-000000000222';
        $foreignReviewId = '86100000-0000-0000-0000-000000000222';
        $foreignDrawing = (array) DB::table('site_contractor_drawings')->where('id', $parentDrawingId)->first();
        $foreignDrawing = [...$foreignDrawing, 'id' => $foreignDrawingId, 'series_id' => '86200000-0000-0000-0000-000000000222', 'series_revision' => 1, 'parent_review_id' => null, 'contractor_company_id' => $foreignCompanyId, 'drawing_number' => 'SD-OTHER', 'status' => 'rejected', 'review_reason' => 'Other company reason', 'business_version' => 2, 'record_version' => 2];
        DB::table('site_contractor_drawings')->insert($foreignDrawing);
        DB::table('site_contractor_drawing_reviews')->insert([
            'id' => $foreignReviewId, 'drawing_id' => $foreignDrawingId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'series_id' => $foreignDrawing['series_id'], 'series_revision' => 1, 'submitted_business_version' => 1,
            'decision' => 'rejected', 'reason' => 'Other company reason', 'reviewer_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID, 'execution_appointment_id' => '77000000-0000-0000-0000-000000000001',
            'decided_at' => '2026-10-26 10:30:00', 'business_version' => 1, 'created_at' => '2026-10-26 10:30:00',
        ]);

        $before = [
            'drawings' => DB::table('site_contractor_drawings')->count(),
            'reviews' => DB::table('site_contractor_drawing_reviews')->count(),
            'commands' => DB::table('site_contractor_drawing_commands')->count(),
            'audits' => DB::table('site_audits')->count(),
            'outbox' => DB::table('outbox_messages')->count(),
        ];
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.drawingRef', ['recordType' => 'shop-drawing', 'recordId' => $parentDrawingId, 'businessVersion' => 1])
            ->assertJsonPath('data.items.0.reviewRef', ['recordType' => 'site-contractor-drawing-review', 'recordId' => $review->id, 'businessVersion' => 1])
            ->assertJsonPath('data.items.0.reason', 'Revise the reinforcement schedule before resubmission.')
            ->assertJsonPath('data.items.0.seriesRevision', 1)
            ->assertJsonMissing(['recordId' => $foreignDrawingId])
            ->assertJsonMissing(['recordId' => $foreignReviewId]);
        self::assertSame($before, [
            'drawings' => DB::table('site_contractor_drawings')->count(),
            'reviews' => DB::table('site_contractor_drawing_reviews')->count(),
            'commands' => DB::table('site_contractor_drawing_commands')->count(),
            'audits' => DB::table('site_audits')->count(),
            'outbox' => DB::table('outbox_messages')->count(),
        ]);

        $this->getJson('/api/v1/contracts/'.self::FOREIGN_CONTRACT_ID.'/site/contractor-drawing-history')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['draft', 'correction-required']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-history')
            ->assertOk()
            ->assertJsonPath('data.items', []);
    }

    /** @param list<array<string,mixed>>|null $evidenceRefs */
    private function seedClaimableSiteInspection(?string $contractedQuantity = null, ?array $evidenceRefs = null): void
    {
        $ownerAccountId = '65000000-0000-0000-0000-000000000004';
        $contractorAccountId = '65000000-0000-0000-0000-000000000005';
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner PM', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $contractorAccountId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor SM', 'status' => 'active', 'record_version' => 1]);

        $handoverId = '83000000-0000-0000-0000-000000000001';
        $handoverRevisionId = '83000000-0000-0000-0000-000000000002';
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $handoverRevisionId, 'handover_id' => $handoverId, 'contract_id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID,
            'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => '2026-10-26', 'effective_date' => '2026-10-26',
            'site_conditions' => 'Ready', 'constraints' => 'None', 'observations' => 'Handover complete',
            'designated_owner_project_manager_id' => $ownerAccountId, 'designated_contractor_site_manager_id' => $contractorAccountId,
            'created_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'command_id' => 'handover-create-test-1', 'command_fingerprint' => str_repeat('a', 64),
            'created_at' => '2026-10-26 10:00:00',
        ]);
        foreach ([
            ['owner-project-manager', $ownerAccountId, self::OWNER_COMPANY_ID],
            ['contractor-site-manager', $contractorAccountId, self::CONTRACTOR_COMPANY_ID],
            ['execution-resident-engineer', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID],
        ] as $index => [$role, $accountId, $companyId]) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('84000000-0000-0000-0000-%012d', $index + 1), 'handover_revision_id' => $handoverRevisionId, 'handover_business_version' => 1,
                'actor_customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role, 'recorded_at' => '2026-10-26 10:10:00',
                'command_id' => 'handover-sign-test-'.$index, 'command_fingerprint' => str_repeat('b', 64), 'created_at' => '2026-10-26 10:10:00', 'updated_at' => '2026-10-26 10:10:00',
            ]);
        }
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
            'site_activation' => 'Available',
            'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
        ]);

        DB::table('contract_work_items')->insert([
            'id' => '85000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'source_file_version_id' => '79000000-0000-0000-0000-000000000001', 'source_locator' => 'BOQ 3 / STR-01',
            'item_code' => 'STR-01', 'description' => 'Reinforced concrete column', 'discipline' => 'Structural', 'unit' => 'm3', 'contracted_quantity' => $contractedQuantity, 'location' => 'Grid A1',
            'record_version' => 1, 'created_at' => '2026-10-26 10:15:00', 'updated_at' => '2026-10-26 10:15:00',
        ]);
        DB::table('design_drawings')->insert([
            'id' => '87000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'discipline' => 'Structural', 'drawing_number' => 'S-01',
            'drawing_number_normalized' => 'S-01', 'title' => 'Column design', 'drawing_type' => 'Construction', 'status' => 'draft',
            'command_id' => '87000000-0000-0000-0000-000000000003', 'command_fingerprint' => str_repeat('c', 64),
            'registered_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'record_version' => 1, 'business_revision' => 1,
            'registered_at' => '2026-10-26 09:00:00', 'created_at' => '2026-10-26 09:00:00', 'updated_at' => '2026-10-26 09:00:00',
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000002', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'discipline' => 'Structural', 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => '88000000-0000-0000-0000-000000000001',
            'evidence_ref' => json_encode(['fileVersionId' => '88000000-0000-0000-0000-000000000001'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'evidence_uploaded_at' => '2026-10-26 09:10:00', 'status' => 'approved', 'record_version' => 3, 'business_revision' => 2,
            'command_id' => '87000000-0000-0000-0000-000000000004', 'command_fingerprint' => str_repeat('d', 64),
            'recorded_at' => '2026-10-26 09:10:00', 'created_at' => '2026-10-26 09:10:00', 'updated_at' => '2026-10-26 09:10:00',
        ]);
        DB::table('design_revision_ceo_decisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000005', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'revision_id' => '87000000-0000-0000-0000-000000000002', 'owner_company_id' => self::OWNER_COMPANY_ID,
            'technical_signer_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'decided_by_customer_account_id' => $ownerAccountId,
            'decision' => 'approved', 'source_business_version' => 2, 'result_record_version' => 3, 'command_id' => '87000000-0000-0000-0000-000000000006',
            'command_fingerprint' => str_repeat('e', 64), 'result' => json_encode([], JSON_THROW_ON_ERROR), 'decided_at' => '2026-10-26 09:20:00',
            'created_at' => '2026-10-26 09:20:00', 'updated_at' => '2026-10-26 09:20:00',
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'design-file-meta-1', 'file_version_id' => '88000000-0000-0000-0000-000000000001', 'file_id' => '88000000-0000-0000-0000-000000000011',
            'filename' => 'design.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 09:10:00', 'object_version_id' => 'design-v1', 'checksum_sha256' => str_repeat('1', 64), 'project_id' => self::PROJECT_ID,
            'owning_record_type' => 'design-drawing-revision', 'owning_record_id' => '87000000-0000-0000-0000-000000000002', 'owning_business_version' => 2,
            'lifecycle' => 'original', 'created_at' => '2026-10-26 09:10:00',
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'site-file-meta-1', 'file_version_id' => '88000000-0000-0000-0000-000000000002', 'file_id' => '88000000-0000-0000-0000-000000000012',
            'filename' => 'shop-drawing.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => $contractorAccountId, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:20:00', 'object_version_id' => 'site-v2', 'checksum_sha256' => str_repeat('2', 64), 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'shop-drawing',
            'owning_record_id' => '86000000-0000-0000-0000-000000000001', 'owning_business_version' => 2, 'lifecycle' => 'original',
            'source_design_evidence_ref' => json_encode(['recordType' => 'design.drawing-revision', 'recordId' => '87000000-0000-0000-0000-000000000002', 'businessVersion' => 2], JSON_THROW_ON_ERROR),
            'created_at' => '2026-10-26 10:20:00',
        ]);
        DB::table('site_contractor_drawings')->insert([
            'id' => '86000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'contractor_company_id' => self::CONTRACTOR_COMPANY_ID, 'design_drawing_id' => '87000000-0000-0000-0000-000000000001', 'design_revision_id' => '87000000-0000-0000-0000-000000000002',
            'design_revision_business_version' => 2, 'design_file_version_id' => '88000000-0000-0000-0000-000000000001', 'file_version_id' => '88000000-0000-0000-0000-000000000002',
            'evidence_ref' => json_encode([
                'fileVersionId' => '88000000-0000-0000-0000-000000000002',
                'fileId' => '88000000-0000-0000-0000-000000000012',
                'objectVersionId' => 'site-v2',
                'checksumSha256' => str_repeat('2', 64),
                'scope' => ['projectId' => self::PROJECT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID, 'contractId' => self::CONTRACT_ID],
                'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            ], JSON_THROW_ON_ERROR), 'discipline' => 'Structural', 'drawing_number' => 'SD-01',
            'title' => 'Column reinforcement', 'status' => 'approved-for-field', 'submitted_by_customer_account_id' => $contractorAccountId,
            'reviewed_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'review_reason' => 'Approved for construction', 'submitted_at' => '2026-10-26 10:20:00',
            'reviewed_at' => '2026-10-26 10:25:00', 'business_version' => 2, 'record_version' => 2, 'created_at' => '2026-10-26 10:20:00', 'updated_at' => '2026-10-26 10:25:00',
        ]);
        DB::table('site_inspection_requests')->insert([
            'id' => '81000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => $handoverId, 'handover_revision_id' => $handoverRevisionId, 'handover_business_version' => 1,
            'contract_work_item_id' => '85000000-0000-0000-0000-000000000001', 'site_contractor_drawing_id' => '86000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 2, 'location_grid' => 'A1', 'activity' => 'Column reinforcement before pour', 'discipline' => 'Structural',
            'inspection_type' => 'standard', 'state' => 'submitted', 'submitted_by_customer_account_id' => $contractorAccountId, 'submitted_at' => '2026-10-26 10:30:00',
            'evidence_refs' => $evidenceRefs === null ? null : json_encode($evidenceRefs, JSON_THROW_ON_ERROR),
            'due_at' => '2026-10-27 10:30:00', 'business_version' => 1, 'record_version' => 1, 'created_at' => '2026-10-26 10:30:00', 'updated_at' => '2026-10-26 10:30:00',
        ]);
    }

    private function actAsContractorSubmitter(): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => '65000000-0000-0000-0000-000000000007',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Contractor Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000007',
            'user_id' => $user->id,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000007',
            'customer_account_id' => '65000000-0000-0000-0000-000000000007',
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'correction-required']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->contractorUser = $user;
        Passport::actingAs($user);

        return $user;
    }

    private function claimSeededInspection(string $inspectionId = '81000000-0000-0000-0000-000000000001'): void
    {
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-'.substr($inspectionId, -12),
        ])->assertCreated();
    }

    private function cloneInspectionRequest(string $sourceId, string $newId): void
    {
        $inspection = (array) DB::table('site_inspection_requests')->where('id', $sourceId)->first();
        $inspection['id'] = $newId;
        $inspection['state'] = 'submitted';
        $inspection['submitted_at'] = '2026-10-26 10:30:00';
        $inspection['business_version'] = 1;
        $inspection['record_version'] = 1;
        $inspection['created_at'] = '2026-10-26 10:30:00';
        $inspection['updated_at'] = '2026-10-26 10:30:00';
        DB::table('site_inspection_requests')->insert($inspection);
    }

    private function grantGradeCAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-c'],
        ]);
    }

    private function grantGradeDAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-d'],
        ]);
    }

    private function grantGradeDisputeAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ir.dispute'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required', 'rejected']],
        ]);
    }

    private function grantDailyReportSubmissionAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit', 'site.daily-report.submit', 'site.daily-report.revise'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft', 'issued']],
        ]);
    }

    /** @param list<array<string,mixed>>|null $evidenceRefs */
    private function createGradeCCorrection(string $photoFileVersionId, string $photoEvidenceId, ?array $evidenceRefs = null): string
    {
        $this->seedClaimableSiteInspection(null, $evidenceRefs);
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto($photoFileVersionId, $photoEvidenceId);
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload($photoFileVersionId, $photoEvidenceId),
            $this->gradeCHeaders('grade-c-for-correction-resubmit-'.substr($photoFileVersionId, -2)),
        )->assertCreated();

        return (string) DB::table('site_inspection_requests')
            ->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')
            ->value('id');
    }

    private function seedConsultantInspectionPhoto(string $fileVersionId, string $evidenceId, string $mediaType = 'image/jpeg', string $inspectionId = '81000000-0000-0000-0000-000000000001', int $businessVersion = 2): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'site-grade-c-photo-meta-'.substr($fileVersionId, -2),
            'file_version_id' => $fileVersionId,
            'file_id' => '88000000-0000-0000-0000-'.substr($fileVersionId, -12),
            'filename' => 'consultant-inspection-photo.jpg',
            'media_type' => $mediaType,
            'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:31:00',
            'object_version_id' => 'consultant-inspection-photo-v1',
            'checksum_sha256' => str_repeat('c', 64),
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID,
            'scope_contract_id' => self::CONTRACT_ID,
            'owning_record_type' => 'inspection-evidence',
            'owning_record_id' => $inspectionId,
            'owning_business_version' => $businessVersion,
            'lifecycle' => 'original',
            'created_at' => '2026-10-26 10:31:00',
        ]);
    }

    /** @return array<string,mixed> */
    private function gradeCPayload(string $fileVersionId, string $evidenceId): array
    {
        return [
            'target' => ['recordType' => 'inspection-request', 'recordId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'contractId' => self::CONTRACT_ID,
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'inspectionPhotoFileVersionIds' => [$fileVersionId],
            'grade' => 'C',
            'reason' => 'Grade C defect requires correction.',
        ];
    }

    /** @return array<string,string> */
    private function gradeCHeaders(string $commandId): array
    {
        return ['Idempotency-Key' => $commandId, 'If-Match' => '"2"'];
    }

    /** @return array<string,mixed> */
    private function gradeDPayload(string $fileVersionId, string $evidenceId): array
    {
        return [
            'target' => ['recordType' => 'inspection-request', 'recordId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'contractId' => self::CONTRACT_ID,
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'inspectionPhotoFileVersionIds' => [$fileVersionId],
            'grade' => 'D',
            'reason' => 'Grade D defect requires NCR.',
        ];
    }

    /** @return array<string,string> */
    private function gradeDHeaders(string $commandId): array
    {
        return ['Idempotency-Key' => $commandId, 'If-Match' => '"2"'];
    }

    /** @return array<string,mixed> */
    private function gradeDisputePayload(string $decisionId, int $inspectionBusinessVersion): array
    {
        return [
            'target' => ['recordType' => 'inspection-request', 'recordId' => '81000000-0000-0000-0000-000000000001', 'businessVersion' => $inspectionBusinessVersion],
            'contractId' => self::CONTRACT_ID,
            'originalDecisionRef' => ['recordType' => 'inspection-grade', 'recordId' => $decisionId, 'businessVersion' => 1],
            'reason' => 'Grade C disputed because the approved drawing satisfies the work.',
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000002'],
        ];
    }

    /** @return array<string,mixed> */
    private function correctionResubmissionPayload(string $correctionId, string $fileVersionId): array
    {
        return [
            'target' => ['recordType' => 'inspection-request', 'recordId' => $correctionId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'evidenceFileVersionIds' => [$fileVersionId],
        ];
    }

    /** @return array<string,string> */
    private function correctionResubmissionHeaders(string $commandId): array
    {
        return ['Idempotency-Key' => $commandId, 'If-Match' => '"1"'];
    }

    /** @return array<string, mixed> */
    private function submissionPayload(string $inspectionId): array
    {
        return [
            'target' => ['recordType' => 'inspection-request', 'recordId' => $inspectionId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000005'],
            'workItemRef' => '85000000-0000-0000-0000-000000000001',
            'locationGrid' => 'Grid A1',
            'activity' => 'Completed concrete work',
            'discipline' => 'Structural',
            'inspectionType' => 'standard',
            'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '86000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
        ];
    }

    /** @return array<string, string> */
    private function submissionHeaders(string $commandId): array
    {
        return ['Idempotency-Key' => $commandId, 'If-Match' => '"1"'];
    }

    /** @return array<string, mixed> */
    private function contractorDrawingPayload(string $drawingId): array
    {
        return [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT_ID,
            'designRevisionRef' => [
                'recordType' => 'design-drawing-revision',
                'recordId' => '87000000-0000-0000-0000-000000000002',
                'businessVersion' => 2,
            ],
            'fileVersionId' => '88000000-0000-0000-0000-000000000006',
            'discipline' => 'Structural',
            'drawingNumber' => 'SD-02',
            'title' => 'Column reinforcement shop drawing',
        ];
    }

    /** @return array<string, string> */
    private function drawingHeaders(string $commandId, int $businessVersion): array
    {
        return ['Idempotency-Key' => $commandId, 'If-Match' => '"'.$businessVersion.'"'];
    }

    /** @return array<string,mixed> */
    private function submissionPayloadForEvidence(string $inspectionId, string $fileVersionId): array
    {
        return [...$this->submissionPayload($inspectionId), 'evidenceFileVersionIds' => [$fileVersionId]];
    }

    /** @return array<string,mixed> */
    private function contractorDrawingPayloadForEvidence(string $drawingId, string $fileVersionId): array
    {
        return [...$this->contractorDrawingPayload($drawingId), 'fileVersionId' => $fileVersionId];
    }

    /** @return array<string,mixed> */
    private function contractorDrawingRevisionPayload(string $drawingId, string $fileVersionId, string $parentReviewId): array
    {
        return [
            ...$this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId),
            'parentReviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $parentReviewId, 'businessVersion' => 1],
        ];
    }

    /** @return array<string,mixed> */
    private function reviewPayload(string $drawingId): array
    {
        return [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'approved-for-field',
            'reason' => 'Approved for field execution',
        ];
    }

    private function assertEvidenceDownloadStartedCount(string $inspectionId, int $expected): void
    {
        $count = DB::table('site_audits')
            ->where('action', 'site.ir.evidence.download.started')
            ->where('record_id', $inspectionId)
            ->count();

        self::assertSame($expected, $count);
    }

    private function assertNoInspectionCommandState(string $inspectionId, string $commandId): void
    {
        self::assertSame(0, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(0, DB::table('site_inspection_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $inspectionId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->count());
    }

    private function assertNoGradeCState(string $commandId): void
    {
        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(2, (int) DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('business_version'));
        self::assertSame(0, DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(0, DB::table('site_inspection_grade_c_decisions')->count());
        self::assertSame(0, DB::table('site_inspection_grade_c_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.ir.grade-c')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-grade')->count());
    }

    private function assertNoCorrectionResubmissionState(string $correctionId, string $commandId): void
    {
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', $correctionId)->value('state'));
        self::assertSame(1, (int) DB::table('site_inspection_requests')->where('id', $correctionId)->value('business_version'));
        self::assertSame(0, DB::table('site_inspection_correction_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('site_inspection_correction_evidence')->where('inspection_request_id', $correctionId)->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $correctionId)->where('action', 'site.ir.correction-resubmit')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $correctionId)->where('payload', 'like', '%site.ir.correction-resubmit%')->count());
    }

    private function assertNoDrawingSubmitCommandState(string $drawingId, string $commandId): void
    {
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $drawingId)->count());
        self::assertSame(0, DB::table('site_contractor_drawing_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $drawingId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
    }

    private function assertNoDrawingReviewCommandState(string $drawingId, string $commandId): void
    {
        self::assertSame('submitted', DB::table('site_contractor_drawings')->where('id', $drawingId)->value('status'));
        self::assertSame(1, (int) DB::table('site_contractor_drawings')->where('id', $drawingId)->value('business_version'));
        self::assertSame(0, DB::table('site_contractor_drawing_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
    }

    private function withFailingSiteInsert(string $table, string $trigger, string $condition, callable $command): void
    {
        DB::unprepared("CREATE TRIGGER {$trigger} BEFORE INSERT ON {$table} FOR EACH ROW BEGIN IF {$condition} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic Site persistence failure'; END IF; END");
        try {
            $command();
        } finally {
            DB::unprepared("DROP TRIGGER IF EXISTS {$trigger}");
        }
    }

    private function seedSubmissionEvidence(string $inspectionId, string $fileVersionId = '88000000-0000-0000-0000-000000000005', string $metadataId = 'site-ir-evidence-meta-1'): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => $metadataId, 'file_version_id' => $fileVersionId, 'file_id' => '88000000-0000-0000-0000-000000000015',
            'filename' => 'completed-work.jpg', 'media_type' => 'image/jpeg', 'uploader_actor_id' => '65000000-0000-0000-0000-000000000007', 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:29:00', 'object_version_id' => 'site-ir-evidence-v1', 'checksum_sha256' => str_repeat('5', 64), 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'inspection-request',
            'owning_record_id' => $inspectionId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => '2026-10-26 10:29:00',
        ]);
    }

    private function seedInspectionLinkedRfiAnswer(string $rfiId, string $answerId, string $submitterId = '65000000-0000-0000-0000-000000000007', string $contractId = self::CONTRACT_ID, bool $requiresReinspection = false): void
    {
        DB::table('site_rfis')->insert([
            'id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => $contractId, 'contract_business_version' => 1,
            'subject' => 'Clarify corrected column work', 'question' => 'Confirm the corrected work detail.', 'drawing_refs' => '[]', 'attachment_refs' => '[]',
            'state' => 'answered', 'submitted_by_customer_account_id' => $submitterId, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
            'submitted_at' => '2026-10-26 10:00:00', 'business_version' => 3, 'record_version' => 3,
            'created_at' => '2026-10-26 10:00:00', 'updated_at' => '2026-10-26 10:30:00',
        ]);
        DB::table('site_rfi_answers')->insert([
            'id' => $answerId, 'rfi_id' => $rfiId, 'answer' => 'Correct the reinforcement and offer the work for inspection.', 'requires_reinspection' => $requiresReinspection,
            'design_drawing_id' => '87000000-0000-0000-0000-000000000001', 'design_revision_id' => '87000000-0000-0000-0000-000000000002',
            'design_revision_business_version' => 2, 'design_file_version_id' => '88000000-0000-0000-0000-000000000001', 'attachment_refs' => '[]',
            'responded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'responded_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => '2026-10-26 10:30:00', 'business_version' => 1, 'created_at' => '2026-10-26 10:30:00',
        ]);
    }

    private function seedCorrectionEvidence(string $correctionId, string $fileVersionId, string $metadataId): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => $metadataId, 'file_version_id' => $fileVersionId, 'file_id' => '88000000-0000-0000-0000-'.substr($fileVersionId, -12),
            'filename' => 'corrected-work.jpg', 'media_type' => 'image/jpeg', 'uploader_actor_id' => '65000000-0000-0000-0000-000000000007', 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:45:00', 'object_version_id' => 'site-correction-evidence-v1', 'checksum_sha256' => str_repeat('7', 64), 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'inspection-request',
            'owning_record_id' => $correctionId, 'owning_business_version' => 2, 'lifecycle' => 'original', 'created_at' => '2026-10-26 10:45:00',
        ]);
    }

    private function seedContractorDrawingEvidence(string $drawingId, string $fileVersionId = '88000000-0000-0000-0000-000000000006', string $metadataId = 'site-drawing-file-meta-2', string $contractId = self::CONTRACT_ID): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => $metadataId, 'file_version_id' => $fileVersionId, 'file_id' => '88000000-0000-0000-0000-000000000016',
            'filename' => 'column-reinforcement-shop-drawing.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => '65000000-0000-0000-0000-000000000007', 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:29:00', 'object_version_id' => 'site-drawing-v1', 'checksum_sha256' => str_repeat('6', 64), 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => $contractId, 'owning_record_type' => 'shop-drawing',
            'owning_record_id' => $drawingId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => '2026-10-26 10:29:00',
        ]);
    }

    /** @return array<string,mixed> */
    private function inspectionCommandInput(string $inspectionId, string $commandId): array
    {
        return [
            'command_id' => $commandId,
            'target_id' => $inspectionId,
            'target_business_version' => 1,
            'contract_id' => self::CONTRACT_ID,
            'evidence_file_version_ids' => [str_replace('81000000', '88000000', $inspectionId)],
            'work_item_id' => '85000000-0000-0000-0000-000000000001',
            'location_grid' => 'Grid A1',
            'activity' => 'Completed concrete work',
            'discipline' => 'Structural',
            'inspection_type' => 'standard',
            'drawing_id' => '86000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 2,
            'ncr_id' => null,
            'ncr_business_version' => null,
            'rfi_answer_id' => null,
            'rfi_answer_business_version' => null,
            'rfi_reinspection_follow_up' => false,
        ];
    }

    /** @return array<string,mixed> */
    private function drawingCommandInput(string $drawingId, string $commandId, string $fileVersionId): array
    {
        return [
            'command_id' => $commandId,
            'target_id' => $drawingId,
            'target_business_version' => 1,
            'contract_id' => self::CONTRACT_ID,
            'design_revision_id' => '87000000-0000-0000-0000-000000000002',
            'design_revision_business_version' => 2,
            'file_version_id' => $fileVersionId,
            'discipline' => 'Structural',
            'drawing_number' => 'SD-02',
            'title' => 'Column reinforcement shop drawing',
        ];
    }

    private function assertParallelReviewIdempotency(string $identicalDrawingId, string $conflictDrawingId, string $identicalCommandId, string $conflictCommandId): void
    {
        $review = [
            'command_id' => $identicalCommandId,
            'drawing_id' => $identicalDrawingId,
            'business_version' => 1,
            'decision' => 'approved-for-field',
            'reason' => 'Approved for field execution',
        ];
        $this->assertParallelCommandStatuses(
            ApproveSiteContractorDrawing::class,
            $this->consultantUser->id,
            $review,
            $review,
            'site_contractor_drawings',
            $identicalDrawingId,
            ['approved', 'replayed'],
        );
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $identicalCommandId)->count());

        $review = [
            'command_id' => $conflictCommandId,
            'drawing_id' => $conflictDrawingId,
            'business_version' => 1,
            'decision' => 'approved-for-field',
            'reason' => 'Approved for field execution',
        ];
        $changedReview = [...$review, 'reason' => 'Changed concurrent review reason'];
        $this->assertParallelCommandStatuses(
            ApproveSiteContractorDrawing::class,
            $this->consultantUser->id,
            $review,
            $changedReview,
            'site_contractor_drawings',
            $conflictDrawingId,
            ['approved', 'retry-conflict'],
        );
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $conflictCommandId)->count());
    }

    /**
     * @param  class-string  $serviceClass
     * @param  int|list<int>  $userIds
     * @param  array<string,mixed>  $firstInput
     * @param  array<string,mixed>  $secondInput
     * @param  list<string>  $expectedStatuses
     * @param  list<mixed>  $argumentsBeforeInput
     */
    private function assertParallelCommandStatuses(string $serviceClass, int|array $userIds, array $firstInput, array $secondInput, string $lockedTable, string $lockedId, array $expectedStatuses, array $argumentsBeforeInput = []): void
    {
        $results = $this->runParallelCommandWorkers($serviceClass, $userIds, $firstInput, $secondInput, $lockedTable, $lockedId, $argumentsBeforeInput);
        $statuses = array_column($results, 'status');
        sort($statuses);
        sort($expectedStatuses);

        self::assertSame($expectedStatuses, $statuses, 'Concurrent Site commands must not surface duplicate-key or deadlock failures.');
        self::assertNotSame($results[0]['pid'], $results[1]['pid'], 'The race must use independent worker processes.');
    }

    /**
     * @param  class-string  $serviceClass
     * @param  int|list<int>  $userIds
     * @param  array<string,mixed>  $firstInput
     * @param  array<string,mixed>  $secondInput
     * @param  list<mixed>  $argumentsBeforeInput
     * @return list<array{pid:int,status:string}>
     */
    private function runParallelCommandWorkers(string $serviceClass, int|array $userIds, array $firstInput, array $secondInput, string $lockedTable, string $lockedId, array $argumentsBeforeInput = []): array
    {
        $connectionName = 'site_command_race_blocker';
        config(['database.connections.'.$connectionName => DB::connection()->getConfig()]);
        DB::purge($connectionName);
        $blocker = DB::connection($connectionName);
        $blocker->beginTransaction();
        $locked = $blocker->table($lockedTable)->where('id', $lockedId)->lockForUpdate()->first();
        self::assertNotNull($locked);

        $workers = [];
        try {
            foreach ([$firstInput, $secondInput] as $workerIndex => $input) {
                $userId = is_array($userIds) ? $userIds[$workerIndex] : $userIds;
                $pair = stream_socket_pair(STREAM_PF_UNIX, STREAM_SOCK_STREAM, STREAM_IPPROTO_IP);
                self::assertNotFalse($pair);
                $pid = pcntl_fork();
                self::assertNotSame(-1, $pid, 'pcntl_fork must start an independent Site command worker.');
                if ($pid === 0) {
                    fclose($pair[0]);
                    DB::disconnect();
                    DB::purge();
                    DB::reconnect();
                    fwrite($pair[1], "ready\n");
                    if (fgets($pair[1]) === false) {
                        exit(1);
                    }
                    try {
                        $user = User::query()->findOrFail($userId);
                        $result = app($serviceClass)->execute(...[$user, ...$argumentsBeforeInput, $input]);
                        fwrite($pair[1], json_encode(['pid' => getmypid(), 'status' => $result['status']], JSON_THROW_ON_ERROR)."\n");
                        fclose($pair[1]);
                        exit(0);
                    } catch (\Throwable $exception) {
                        fwrite($pair[1], json_encode(['pid' => getmypid(), 'status' => 'worker-error'], JSON_THROW_ON_ERROR)."\n");
                        fclose($pair[1]);
                        exit(1);
                    }
                }
                fclose($pair[1]);
                $workers[] = ['pid' => $pid, 'socket' => $pair[0]];
            }

            foreach ($workers as $worker) {
                self::assertSame("ready\n", fgets($worker['socket']));
            }
            foreach ($workers as $worker) {
                fwrite($worker['socket'], "go\n");
            }
            usleep(100000);
            $blocker->commit();

            $results = [];
            foreach ($workers as $worker) {
                $line = fgets($worker['socket']);
                fclose($worker['socket']);
                pcntl_waitpid($worker['pid'], $exitStatus);
                self::assertSame(0, pcntl_wexitstatus($exitStatus));
                $result = json_decode((string) $line, true, 512, JSON_THROW_ON_ERROR);
                self::assertIsArray($result);
                $results[] = $result;
            }

            return $results;
        } finally {
            foreach ($workers as $worker) {
                if (is_resource($worker['socket'])) {
                    fclose($worker['socket']);
                }
                $waitedPid = pcntl_waitpid($worker['pid'], $exitStatus, WNOHANG);
                if ($waitedPid === 0) {
                    posix_kill($worker['pid'], SIGTERM);
                    pcntl_waitpid($worker['pid'], $exitStatus);
                }
            }
            if ($blocker->transactionLevel() > 0) {
                $blocker->rollBack();
            }
            DB::purge($connectionName);
        }
    }

    public function test_contractor_daily_report_issue_identifies_missing_facts_and_retains_a_draft(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();

        $this->postJson('/api/v1/site/daily-reports', [
            'reportId' => '81000000-0000-0000-0000-000000000099',
            'contractId' => self::CONTRACT_ID,
            'reportDate' => '2026-10-27',
            'weather' => '',
            'labourCount' => null,
            'equipment' => [],
            'completedActivities' => [],
            'ongoingActivities' => [],
            'issues' => [],
            'delays' => [],
            'photoFileVersionIds' => [],
            'issue' => true,
        ], ['Idempotency-Key' => 'daily-report-incomplete-01'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'DAILY_REPORT_INCOMPLETE')
            ->assertJsonPath('error.missing', ['weather', 'labourCount']);

        $this->assertDatabaseHas('site_daily_reports', ['id' => '81000000-0000-0000-0000-000000000099', 'state' => 'draft']);
        $this->assertDatabaseMissing('site_daily_report_commands', ['command_id' => 'daily-report-incomplete-01']);
    }

    public function test_contractor_issues_a_complete_daily_report_with_server_authorship_idempotency_audit_and_outbox(): void
    {
        $this->seedClaimableSiteInspection();
        $contractor = $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $reportId = '81000000-0000-0000-0000-000000000091';
        $payload = $this->dailyReportPayload($reportId);
        $headers = ['Idempotency-Key' => 'daily-report-issue-01'];

        $this->postJson('/api/v1/site/daily-reports', $payload, $headers)
            ->assertCreated()
            ->assertJsonPath('data.state', 'issued')
            ->assertJsonPath('data.record_ref.recordId', $reportId)
            ->assertJsonPath('data.record_ref.businessVersion', 1);
        $this->postJson('/api/v1/site/daily-reports', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');

        $report = DB::table('site_daily_reports')->where('id', $reportId)->first();
        self::assertNotNull($report);
        self::assertSame('issued', $report->state);
        self::assertSame('65000000-0000-0000-0000-000000000007', $report->author_customer_account_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $report->author_company_id);
        self::assertNotNull($report->submitted_at);
        self::assertSame('Clear and dry', json_decode($report->content, true, 512, JSON_THROW_ON_ERROR)['weather']);
        self::assertSame(1, DB::table('site_daily_report_commands')->where('command_id', 'daily-report-issue-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $reportId)->where('action', 'site.daily-report.issue')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $reportId)->where('aggregate_type', 'site.daily-report')->count());
        self::assertSame($contractor->id, $this->contractorUser->id);
    }

    public function test_daily_report_submission_denies_wrong_company_or_current_grant_without_mutation(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $reportId = '81000000-0000-0000-0000-000000000092';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($reportId), ['Idempotency-Key' => 'daily-report-denied-01'])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        $this->assertDatabaseMissing('site_daily_reports', ['id' => $reportId]);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.daily-report.submit'],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload('81000000-0000-0000-0000-000000000093'), ['Idempotency-Key' => 'daily-report-wrong-company-01'])
            ->assertNotFound();
        self::assertSame(0, DB::table('site_daily_reports')->count());
    }

    public function test_daily_report_correction_creates_a_linked_immutable_issued_version(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000094';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($originalId), ['Idempotency-Key' => 'daily-report-original-01'])->assertCreated();
        $revisionId = '81000000-0000-0000-0000-000000000095';

        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', [
            ...$this->dailyReportPayload($revisionId),
            'correctionReason' => 'Corrected labour count after signed timesheet review.',
        ], ['Idempotency-Key' => 'daily-report-revise-01'])
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordId', $revisionId)
            ->assertJsonPath('data.record_ref.businessVersion', 2);

        $revision = DB::table('site_daily_reports')->where('id', $revisionId)->first();
        self::assertNotNull($revision);
        self::assertSame($originalId, $revision->root_report_id);
        self::assertSame($originalId, $revision->corrects_report_id);
        self::assertSame('issued', $revision->state);
        self::assertSame('Corrected labour count after signed timesheet review.', $revision->correction_reason);
        self::assertSame(2, (int) $revision->business_version);
        $this->expectException(QueryException::class);
        DB::table('site_daily_reports')->where('id', $originalId)->update(['report_date' => '2026-10-28']);
    }

    public function test_daily_report_correction_rejects_a_blank_reason(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000106';
        $replacementId = '81000000-0000-0000-0000-000000000107';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($originalId), ['Idempotency-Key' => 'daily-report-blank-reason-original-01'])
            ->assertCreated();

        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', [
            ...$this->dailyReportPayload($replacementId),
            'correctionReason' => " \t ",
        ], ['Idempotency-Key' => 'daily-report-blank-reason-revise-01'])
            ->assertBadRequest()
            ->assertJsonPath('error.code', 'VALIDATION_FAILED');

        $this->assertDatabaseMissing('site_daily_reports', ['id' => $replacementId]);
    }

    public function test_daily_report_correction_rejects_a_stale_source_version(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000098';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($originalId), ['Idempotency-Key' => 'daily-report-stale-original-01'])->assertCreated();
        $revisionId = '81000000-0000-0000-0000-000000000100';
        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', [
            ...$this->dailyReportPayload($revisionId),
            'correctionReason' => 'First correction.',
        ], ['Idempotency-Key' => 'daily-report-stale-revise-01'])->assertCreated();

        $secondRevisionId = '81000000-0000-0000-0000-000000000101';
        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', [
            ...$this->dailyReportPayload($secondRevisionId),
            'correctionReason' => 'Stale source correction must not create a duplicate version.',
        ], ['Idempotency-Key' => 'daily-report-stale-revise-02'])
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(2, DB::table('site_daily_reports')->count());
    }

    public function test_daily_report_photo_upload_is_contract_scoped_and_issue_accepts_only_the_exact_photo_pin(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $reportId = '81000000-0000-0000-0000-000000000097';
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$reportId.'/photos', [
            'file' => UploadedFile::fake()->image('daily-photo.jpg'),
            'businessVersion' => '1',
        ], ['Idempotency-Key' => 'daily-report-photo-01'])->assertCreated();
        $photoId = $upload->json('data.file_version_id');
        self::assertIsString($photoId);

        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $photoId)->first();
        self::assertNotNull($metadata);
        self::assertSame('daily-report-photo', $metadata->owning_record_type);
        self::assertSame($reportId, $metadata->owning_record_id);
        self::assertSame(1, (int) $metadata->owning_business_version);
        self::assertSame(self::CONTRACT_ID, $metadata->scope_contract_id);

        $this->postJson('/api/v1/site/daily-reports', [...$this->dailyReportPayload($reportId), 'photoFileVersionIds' => [$photoId]], ['Idempotency-Key' => 'daily-report-photo-issue-01'])
            ->assertCreated();
        $this->assertDatabaseHas('site_daily_reports', ['id' => $reportId, 'state' => 'issued']);
    }

    public function test_daily_report_correction_photo_upload_binds_the_fresh_replacement_to_its_next_version_before_revision(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000102';
        $replacementId = '81000000-0000-0000-0000-000000000103';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($originalId), ['Idempotency-Key' => 'daily-rpt-cphoto-orig-1'])->assertCreated();

        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$replacementId.'/photos', [
            'file' => UploadedFile::fake()->image('daily-correction-photo.jpg'),
            'businessVersion' => '2',
        ], ['Idempotency-Key' => 'daily-rpt-cphoto-upload-1'])->assertCreated();
        $photoId = $upload->json('data.file_version_id');
        self::assertIsString($photoId);

        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $photoId)->first();
        self::assertNotNull($metadata);
        self::assertSame('daily-report-photo', $metadata->owning_record_type);
        self::assertSame($replacementId, $metadata->owning_record_id);
        self::assertSame(2, (int) $metadata->owning_business_version);
        self::assertSame(self::CONTRACT_ID, $metadata->scope_contract_id);

        $revision = [
            ...$this->dailyReportPayload($replacementId),
            'photoFileVersionIds' => [$photoId],
            'correctionReason' => 'Corrected progress photograph after the site walk.',
        ];
        $headers = ['Idempotency-Key' => 'daily-rpt-cphoto-revise-1'];
        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', $revision, $headers)
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordId', $replacementId)
            ->assertJsonPath('data.record_ref.businessVersion', 2);
        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', $revision, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(2, DB::table('site_daily_reports')->count());
        self::assertSame([$photoId], json_decode((string) DB::table('site_daily_reports')->where('id', $replacementId)->value('content'), true, 512, JSON_THROW_ON_ERROR)['photoFileVersionIds']);
    }

    public function test_daily_report_correction_rejects_a_photo_pinned_to_a_non_next_business_version(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000104';
        $replacementId = '81000000-0000-0000-0000-000000000105';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($originalId), ['Idempotency-Key' => 'daily-rpt-nnext-orig-1'])->assertCreated();
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$replacementId.'/photos', [
            'file' => UploadedFile::fake()->image('daily-non-next-photo.jpg'),
            'businessVersion' => '3',
        ], ['Idempotency-Key' => 'daily-rpt-nnext-up-1'])->assertCreated();
        $photoId = $upload->json('data.file_version_id');
        self::assertIsString($photoId);

        $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', [
            ...$this->dailyReportPayload($replacementId),
            'photoFileVersionIds' => [$photoId],
            'correctionReason' => 'This photo belongs to a non-next version and must not be accepted.',
        ], ['Idempotency-Key' => 'daily-rpt-nnext-rv-1'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertDatabaseMissing('site_daily_reports', ['id' => $replacementId]);
    }

    public function test_daily_report_read_requires_exact_current_read_grant_and_owner_or_appointed_consultant_company(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $reportId = '81000000-0000-0000-0000-000000000096';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($reportId), ['Idempotency-Key' => 'daily-report-read-source-01'])->assertCreated();

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.daily-report.read'],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $reportId)
            ->assertJsonPath('data.author.companyId', self::CONTRACTOR_COMPANY_ID)
            ->assertJsonPath('data.content.weather', 'Clear and dry');
    }

    /** @return array<string,mixed> */
    private function dailyReportPayload(string $reportId): array
    {
        return [
            'reportId' => $reportId, 'contractId' => self::CONTRACT_ID, 'reportDate' => '2026-10-27', 'weather' => 'Clear and dry', 'labourCount' => 12,
            'equipment' => [], 'completedActivities' => ['Column reinforcement'], 'ongoingActivities' => ['Formwork preparation'], 'issues' => [], 'delays' => [],
            'photoFileVersionIds' => [], 'issue' => true,
        ];
    }

    private function requestAt(string $at): ScopedAccessRequest
    {
        return new ScopedAccessRequest(
            self::CONSULTANT_ACCOUNT_ID,
            'contract.read',
            ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
            AppointmentRequirement::Execution,
            Carbon::parse($at),
        );
    }

    private function insertContract(string $id, string $state): void
    {
        DB::table('contracts')->insert([
            'id' => $id,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => '78000000-0000-0000-0000-000000000001',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000001',
            'state' => $state,
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => '2026-10-26 10:00:00',
            'updated_at' => '2026-10-26 10:00:00',
        ]);
    }
}
