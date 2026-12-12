<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteInspectionRepository;
use App\Modules\Site\Services\ApproveSiteContractorDrawing;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantUnavailable;
use App\Modules\Site\Services\ClaimSiteInspection;
use App\Modules\Site\Services\DownloadGradeCCorrectionEvidence;
use App\Modules\Site\Services\DownloadGradeDSiteNcrResponseEvidence;
use App\Modules\Site\Services\DownloadManualSiteNcrEvidence;
use App\Modules\Site\Services\DownloadSiteInspectionEvidence;
use App\Modules\Site\Services\DownloadSiteRfiAttachment;
use App\Modules\Site\Services\GradeDSiteNcrEvidenceDelivery;
use App\Modules\Site\Services\ListSiteNotifications;
use App\Modules\Site\Services\MaterializeInAppNotification;
use App\Modules\Site\Services\ReassignSiteInspection;
use App\Modules\Site\Services\RecordSiteNotification;
use App\Modules\Site\Services\ScanSiteNotificationDeadlines;
use App\Modules\Site\Services\SiteGradeDisputeReleaseGate;
use App\Modules\Site\Services\SiteInspectionDeadline;
use App\Modules\Site\Services\SiteInspectionEvidenceDelivery;
use App\Modules\Site\Services\SiteManualNcrEvidenceDelivery;
use App\Modules\Site\Services\SiteRfiAttachmentDelivery;
use App\Modules\Site\Services\SubmitSiteContractorDrawing;
use App\Modules\Site\Services\SubmitSiteGradeDispute;
use App\Modules\Site\Services\SubmitSiteInspection;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ExecutionAppointmentLookupTest extends TestCase
{
    use RefreshDatabase;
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
            // A site engineer's role names their disciplines; "all disciplines" no longer brings inspection requests.
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'], 'recordStates' => ['ALL_RECORD_STATES']],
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

    public function test_claim_receipt_replay_denies_after_current_execution_grant_is_revoked(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $commandId = '82000000-0000-0000-0000-000000000011';
        Passport::actingAs($this->consultantUser);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => $commandId,
        ])->assertCreated();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => []]);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => $commandId,
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertSame(1, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.claim')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->where('event_type', 'workflow.transition.committed')->count());
    }

    public function test_claimed_site_inspection_can_be_reassigned_without_changing_its_contract_due_time(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $original = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $this->claimSeededInspection($inspectionId);

        $targetUser = User::factory()->create();
        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create([
            'id' => $targetAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Reassigned Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $targetAccountId, 'user_id' => $targetUser->id]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-8000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        Passport::actingAs($this->residentEngineerUser());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()->assertJsonPath('data.items.0.state', 'claimed')
            ->assertJsonPath('data.items.0.current_assignee.id', self::CONSULTANT_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.assignable_accounts.0.id', $targetAccountId);
        $beforeReassignment = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $protectedTables = [
            'site_inspection_grade_ab_decisions', 'site_inspection_grade_c_decisions', 'site_inspection_grade_d_decisions',
            'site_accepted_quantities', 'payment_ipc_claims', 'payment_ipc_claim_lines',
        ];
        $protectedRowsBefore = [];
        foreach ($protectedTables as $table) {
            $protectedRowsBefore[$table] = DB::table($table)->get()->map(fn (object $row): array => (array) $row)->all();
        }
        $commandId = '82000000-0000-0000-0000-000000000009';
        $payload = ['targetAccountId' => $targetAccountId, 'recordVersion' => 2];
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertCreated()->assertJsonPath('data.assignedTo.accountId', $targetAccountId)
            ->assertJsonPath('data.assignmentRef.recordType', 'inspection-assignment')
            ->assertJsonPath('data.inspectionRef.businessVersion', 3)
            ->assertJsonPath('data.assignmentRef.businessVersion', 1);

        $reassigned = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        self::assertSame($original->submitted_at, $reassigned->submitted_at);
        self::assertSame($original->due_at, $reassigned->due_at);
        self::assertSame($beforeReassignment->state, $reassigned->state);
        self::assertSame($beforeReassignment->evidence_refs, $reassigned->evidence_refs);
        foreach ($protectedTables as $table) {
            self::assertSame($protectedRowsBefore[$table], DB::table($table)->get()->map(fn (object $row): array => (array) $row)->all());
        }
        self::assertSame($targetAccountId, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
        self::assertSame(1, DB::table('site_inspection_reassignments')->where('command_id', $commandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.reassign')->count());
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', $targetAccountId)->where('category', 'assigned')->count());
        $reassignmentNotice = DB::table('site_notifications')->where('recipient_customer_account_id', $targetAccountId)->where('category', 'assigned')->first();
        self::assertNotNull($reassignmentNotice);
        self::assertSame('site.inspection-reassignment', $reassignmentNotice->source_record_type);
        self::assertSame(1, (int) $reassignmentNotice->source_business_version);
        $reassignmentEvent = DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->get()
            ->map(fn (object $row): array => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(fn (array $event): bool => ($event['payload']['transition'] ?? null) === 'site.ir.reassign');
        $reassignmentEventRow = DB::table('outbox_messages')->where('event_id', $reassignmentEvent['eventId'])->first();
        self::assertNotNull($reassignmentEventRow);
        self::assertSame(3, $reassignmentEvent['source']['businessVersion']);
        self::assertSame(3, $reassignmentEvent['payload']['result']['businessVersion']);
        self::assertSame(1, $reassignmentEvent['payload']['assignmentRef']['businessVersion']);
        Passport::actingAs($targetUser);
        self::assertContains($reassignmentNotice->id, array_column(app(ListSiteNotifications::class)->list($targetUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $reassignmentNotice->id)->update(['source_business_version' => 2]);
        self::assertNotContains($reassignmentNotice->id, array_column(app(ListSiteNotifications::class)->list($targetUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $reassignmentNotice->id)->update(['source_business_version' => 1]);

        $targetGrant->restrictions = ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted']];
        $targetGrant->save();
        self::assertNotContains($reassignmentNotice->id, array_column(app(ListSiteNotifications::class)->list($targetUser, self::CONTRACT_ID)['items'], 'id'));

        $targetGrant->restrictions = ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['claimed']];
        $targetGrant->save();
        self::assertContains($reassignmentNotice->id, array_column(app(ListSiteNotifications::class)->list($targetUser, self::CONTRACT_ID)['items'], 'id'));

        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-26 10:30:00']);
        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000009',
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'effective_from' => '2026-10-26 10:30:00',
            'effective_until' => '2026-10-26 11:00:00',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => '2026-10-26 10:30:00',
            'updated_at' => '2026-10-26 10:30:00',
        ]);
        self::assertNotContains($reassignmentNotice->id, array_column(app(ListSiteNotifications::class)->list($targetUser, self::CONTRACT_ID)['items'], 'id'));

        // Only the Resident Engineer who issued the reassignment can replay it.
        Passport::actingAs($this->residentEngineerUser());
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, DB::table('site_inspection_reassignments')->where('command_id', $commandId)->count());
        $mismatchedEvent = $reassignmentEvent;
        $mismatchedEvent['payload']['transition'] = 'site.ir.claim';
        DB::table('outbox_messages')->where('event_id', $reassignmentEventRow->event_id)->update(['payload' => json_encode($mismatchedEvent, JSON_THROW_ON_ERROR)]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertStatus(409)->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');
        DB::table('outbox_messages')->where('event_id', $reassignmentEventRow->event_id)->update(['payload' => $reassignmentEventRow->payload]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => self::CONSULTANT_ACCOUNT_ID, 'recordVersion' => 2,
        ], ['Idempotency-Key' => $commandId])->assertStatus(409)->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000008')->update([
            'scope_kind' => 'company', 'scope_company_id' => self::OWNER_COMPANY_ID, 'scope_project_id' => null, 'scope_contract_id' => null,
        ]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertNotFound();
        self::assertSame(1, DB::table('site_inspection_reassignments')->where('command_id', $commandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.reassign')->count());
    }

    /** Owner decision 11 Dec 2026: the Resident Engineer sends a new request straight to one site engineer. */
    public function test_the_resident_engineer_sends_a_new_inspection_straight_to_one_site_engineer(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $toSend = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/to-send';
        $send = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:send';
        $payload = ['targetAccountId' => self::CONSULTANT_ACCOUNT_ID];

        // A site engineer has nothing to send and may not send.
        Passport::actingAs($this->consultantUser);
        $this->getJson($toSend)->assertOk()->assertJsonCount(0, 'data.items');
        $this->postJson($send, $payload, ['Idempotency-Key' => '82000000-0000-0000-0000-000000000090'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        // The Resident Engineer sees the new request and the engineers who may take it.
        $reUser = $this->residentEngineerUser();
        $reAccountId = '65000000-0000-0000-0000-000000000008';
        Passport::actingAs($reUser);
        $this->getJson($toSend)->assertOk()
            ->assertJsonPath('data.items.0.id', $inspectionId)
            ->assertJsonPath('data.items.0.state', 'open')
            ->assertJsonPath('data.items.0.assignable_accounts.0.id', self::CONSULTANT_ACCOUNT_ID);
        $this->getJson($toSend.'?x=1')->assertNotFound();
        $this->postJson($send, ['targetAccountId' => self::CONSULTANT_ACCOUNT_ID, 'extra' => 1], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000091'])
            ->assertStatus(422);
        $this->postJson($send, ['targetAccountId' => $reAccountId], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000092'])
            ->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');
        self::assertSame('submitted', DB::table('site_inspection_requests')->where('id', $inspectionId)->value('state'));

        $commandId = '82000000-0000-0000-0000-000000000093';
        $this->postJson($send, $payload, ['Idempotency-Key' => $commandId])
            ->assertCreated()->assertJsonPath('data.customer_account_id', self::CONSULTANT_ACCOUNT_ID);
        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', $inspectionId)->value('state'));
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
        $assignment = DB::table('site_inspection_reassignments')->where('command_id', $commandId)->first();
        self::assertNotNull($assignment);
        self::assertNull($assignment->from_customer_account_id);
        self::assertSame($reAccountId, $assignment->actor_customer_account_id);
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, $assignment->to_customer_account_id);
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.send')->where('actor_customer_account_id', $reAccountId)->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.claim')->count());

        // The same command again returns the recorded result; a second send is refused, the request is taken.
        $this->postJson($send, $payload, ['Idempotency-Key' => $commandId])->assertOk()
            ->assertJsonPath('data.customer_account_id', self::CONSULTANT_ACCOUNT_ID);
        $this->postJson($send, $payload, ['Idempotency-Key' => '82000000-0000-0000-0000-000000000094'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_ALREADY_CLAIMED');
        $this->getJson($toSend)->assertOk()->assertJsonCount(0, 'data.items');
        self::assertSame(1, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->count());

        // The engineer is told and holds it in the queue; the Resident Engineer can still move it later.
        $notice = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)->where('category', 'assigned')->first();
        self::assertNotNull($notice);
        self::assertContains($notice->id, array_column(app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID)['items'], 'id'));
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')->assertOk()
            ->assertJsonPath('data.items.0.state', 'claimed')
            ->assertJsonPath('data.items.0.current_assignee.id', self::CONSULTANT_ACCOUNT_ID);
        Passport::actingAs($reUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')->assertOk()
            ->assertJsonPath('data.items.0.current_assignee.id', self::CONSULTANT_ACCOUNT_ID);
    }

    public function test_a_site_engineer_gets_inspection_requests_only_in_a_discipline_named_on_their_role(): void
    {
        // Owner decision 12 Dec 2026: "all disciplines" or another discipline brings nothing; the named one does.
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $toSend = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/to-send';
        $claim = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim';
        $send = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:send';
        $reUser = $this->residentEngineerUser();
        $restrict = static fn (array $disciplines) => ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')
            ->update(['restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => $disciplines, 'recordStates' => ['ALL_RECORD_STATES']]]);

        foreach ([['ALL_DISCIPLINES'], ['Mechanical', 'Electrical', 'Plumbing']] as $index => $disciplines) {
            $restrict($disciplines);
            Passport::actingAs($reUser);
            $this->getJson($toSend)->assertOk()
                ->assertJsonPath('data.items.0.id', $inspectionId)
                ->assertJsonPath('data.items.0.discipline', 'Structural')
                ->assertJsonCount(0, 'data.items.0.assignable_accounts');
            $this->postJson($send, ['targetAccountId' => self::CONSULTANT_ACCOUNT_ID], ['Idempotency-Key' => '82000000-0000-0000-0000-00000000012'.$index])
                ->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');
            Passport::actingAs($this->consultantUser);
            $this->postJson($claim, [], ['Idempotency-Key' => '82000000-0000-0000-0000-00000000013'.$index])->assertForbidden();
            self::assertSame('submitted', DB::table('site_inspection_requests')->where('id', $inspectionId)->value('state'));
        }

        $restrict(['Structural']);
        Passport::actingAs($reUser);
        $this->getJson($toSend)->assertOk()->assertJsonPath('data.items.0.assignable_accounts.0.id', self::CONSULTANT_ACCOUNT_ID);
        Passport::actingAs($this->consultantUser);
        $this->postJson($claim, [], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000139'])->assertCreated();
    }

    public function test_only_an_appointed_resident_engineer_can_reassign_a_claimed_inspection_to_an_eligible_site_engineer(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);

        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-0000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        $reUser = User::factory()->create();
        $reAccountId = '65000000-0000-0000-0000-000000000008';
        CustomerAccount::query()->create(['id' => $reAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $reAccountId, 'user_id' => $reUser->id]);
        $reGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $reGrant->id = '95000000-0000-0000-0000-000000000008';
        $reGrant->customer_account_id = $reAccountId;
        $reGrant->role_id = 'execution-resident-engineer';
        $reGrant->restrictions = ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $reGrant->save();

        $payload = ['targetAccountId' => $targetAccountId, 'recordVersion' => 2];
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000070',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('site_inspection_reassignments')->count());

        Passport::actingAs($reUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.current_assignee.id', self::CONSULTANT_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.assignable_accounts.0.id', $targetAccountId);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000071',
        ])->assertCreated()->assertJsonPath('data.assignedTo.accountId', $targetAccountId);

        self::assertSame(1, DB::table('site_inspection_reassignments')->count());
        self::assertSame($reAccountId, DB::table('site_inspection_reassignments')->value('actor_customer_account_id'));
        self::assertSame($targetAccountId, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));

        $selfTargetGrant = $reGrant->replicate();
        $selfTargetGrant->id = '95000000-0000-0000-8000-000000000008';
        $selfTargetGrant->role_id = 'execution-site-engineer';
        $selfTargetGrant->save();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $reAccountId, 'recordVersion' => 3,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000073'])
            ->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');
        self::assertSame(1, DB::table('site_inspection_reassignments')->count());
        self::assertSame($targetAccountId, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
    }

    public function test_successive_site_inspection_reassignments_append_history_without_rewriting_prior_assignment(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $original = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $this->claimSeededInspection($inspectionId);

        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);

        $targetIds = ['65000000-0000-0000-0000-000000000009', '65000000-0000-0000-0000-000000000010'];
        foreach ($targetIds as $index => $targetId) {
            CustomerAccount::query()->create(['id' => $targetId, 'company_id' => self::CONSULTANT_COMPANY_ID,
                'label' => 'Synthetic Replacement Site Engineer '.($index + 1), 'status' => 'active', 'record_version' => 1]);
            $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
            $grant->id = sprintf('95000000-0000-0000-0000-%012d', $index + 9);
            $grant->customer_account_id = $targetId;
            $grant->effective_until = '2026-10-27 19:00:00';
            $grant->save();
        }

        Passport::actingAs($this->residentEngineerUser());
        $firstCommandId = '82000000-0000-0000-0000-000000000081';
        $secondCommandId = '82000000-0000-0000-0000-000000000082';
        Carbon::setTestNow('2026-10-27 13:00:00');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetIds[0], 'recordVersion' => 2,
        ], ['Idempotency-Key' => $firstCommandId])->assertCreated();
        $firstAssignmentBefore = DB::table('site_inspection_reassignments')->where('command_id', $firstCommandId)->first();
        self::assertNotNull($firstAssignmentBefore);

        Carbon::setTestNow('2026-10-27 14:00:00');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetIds[1], 'recordVersion' => 3,
        ], ['Idempotency-Key' => $secondCommandId])->assertCreated();

        $firstAssignmentAfter = DB::table('site_inspection_reassignments')->where('command_id', $firstCommandId)->first();
        self::assertSame((array) $firstAssignmentBefore, (array) $firstAssignmentAfter);
        self::assertSame(2, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, $firstAssignmentAfter->from_customer_account_id);
        self::assertSame($targetIds[0], $firstAssignmentAfter->to_customer_account_id);
        $secondAssignment = DB::table('site_inspection_reassignments')->where('command_id', $secondCommandId)->first();
        self::assertNotNull($secondAssignment);
        self::assertSame($firstCommandId, $firstAssignmentAfter->command_id);
        self::assertSame($targetIds[0], $secondAssignment->from_customer_account_id);
        self::assertSame($targetIds[1], $secondAssignment->to_customer_account_id);
        self::assertSame($secondCommandId, $secondAssignment->command_id);
        self::assertSame($targetIds[1], DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));

        $audits = DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.reassign')->get();
        self::assertCount(2, $audits);
        $events = DB::table('outbox_messages')->where('aggregate_id', $inspectionId)
            ->where('event_type', 'workflow.transition.committed')->get()
            ->map(fn (object $row): array => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR))
            ->filter(fn (array $event): bool => ($event['payload']['transition'] ?? null) === 'site.ir.reassign');
        self::assertCount(2, $events);

        foreach ([
            [$firstCommandId, $firstAssignmentAfter, self::CONSULTANT_ACCOUNT_ID, $targetIds[0], 3],
            [$secondCommandId, $secondAssignment, $targetIds[0], $targetIds[1], 4],
        ] as [$commandId, $assignment, $fromAccountId, $toAccountId, $businessVersion]) {
            $audit = $audits->first(function (object $row) use ($assignment): bool {
                $metadata = json_decode((string) $row->metadata, true, 512, JSON_THROW_ON_ERROR);

                return ($metadata['assignmentId'] ?? null) === $assignment->id;
            });
            self::assertNotNull($audit);
            $auditMetadata = json_decode((string) $audit->metadata, true, 512, JSON_THROW_ON_ERROR);
            self::assertSame($fromAccountId, $auditMetadata['fromAccountId']);
            self::assertSame($toAccountId, $auditMetadata['toAccountId']);
            self::assertSame((int) $assignment->result_business_version, $auditMetadata['resultBusinessVersion']);

            $event = $events->first(fn (array $value): bool => ($value['causationId'] ?? null) === $commandId);
            self::assertNotNull($event);
            self::assertSame($businessVersion, $event['source']['businessVersion']);
            self::assertSame($businessVersion, $event['payload']['result']['businessVersion']);
            self::assertSame($assignment->id, $event['payload']['assignmentRef']['recordId']);
            self::assertSame($toAccountId, $event['payload']['assignedToAccountId']);
        }

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.current_assignee.id', $targetIds[1])
            ->assertJsonPath('data.items.0.due_at', '2026-10-27T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_started_at', '2026-10-27T14:00:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_ends_at', '2026-10-27T18:00:00.000000Z');
        $reassigned = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        self::assertSame($original->due_at, $reassigned->due_at);
    }

    public function test_reassignment_is_denied_when_resident_engineer_login_mapping_disappears_inside_transaction(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);

        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-0000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        $residentUser = $this->residentEngineerUser();
        $residentAccountId = (string) CustomerAccountLoginIdentity::query()
            ->where('user_id', $residentUser->id)->value('customer_account_id');
        $inspectionBefore = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $claimBefore = DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->first();
        $auditCount = DB::table('site_audits')->where('action', 'site.ir.reassign')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $notificationCount = DB::table('site_notifications')->where('category', 'assigned')->count();

        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $residentUser->getAuthIdentifier())
            ->andReturn($residentAccountId, $residentAccountId, null);
        Passport::actingAs($residentUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetAccountId, 'recordVersion' => (int) $inspectionBefore->record_version,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000072'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $inspectionAfter = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $claimAfter = DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->first();
        self::assertSame($inspectionBefore->record_version, $inspectionAfter->record_version);
        self::assertSame($inspectionBefore->business_version, $inspectionAfter->business_version);
        self::assertSame($claimBefore->customer_account_id, $claimAfter->customer_account_id);
        self::assertSame($claimBefore->record_version, $claimAfter->record_version);
        self::assertSame(0, DB::table('site_inspection_reassignments')->where('command_id', '82000000-0000-0000-0000-000000000072')->count());
        self::assertSame($auditCount, DB::table('site_audits')->where('action', 'site.ir.reassign')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->where('category', 'assigned')->count());
    }

    public function test_reassignment_retry_does_not_replay_after_resident_engineer_login_mapping_disappears(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);

        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-0000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        $residentUser = $this->residentEngineerUser();
        $residentAccountId = (string) CustomerAccountLoginIdentity::query()
            ->where('user_id', $residentUser->id)->value('customer_account_id');
        $commandId = '82000000-0000-0000-0000-000000000073';
        $payload = ['targetAccountId' => $targetAccountId, 'recordVersion' => 2];
        Passport::actingAs($residentUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertCreated();

        $inspectionBefore = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $claimBefore = DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->first();
        $auditCount = DB::table('site_audits')->where('action', 'site.ir.reassign')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $notificationCount = DB::table('site_notifications')->where('category', 'assigned')->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $residentUser->getAuthIdentifier())
            ->andReturn($residentAccountId, $residentAccountId, null);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', $payload, [
            'Idempotency-Key' => $commandId,
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN')->assertJsonMissingPath('data');

        $inspectionAfter = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $claimAfter = DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->first();
        self::assertSame($inspectionBefore->record_version, $inspectionAfter->record_version);
        self::assertSame($inspectionBefore->business_version, $inspectionAfter->business_version);
        self::assertSame($claimBefore->customer_account_id, $claimAfter->customer_account_id);
        self::assertSame($claimBefore->record_version, $claimAfter->record_version);
        self::assertSame(1, DB::table('site_inspection_reassignments')->where('command_id', $commandId)->count());
        self::assertSame($auditCount, DB::table('site_audits')->where('action', 'site.ir.reassign')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->where('category', 'assigned')->count());
    }

    public function test_reassignment_after_a_recorded_breach_is_denied_without_changing_its_identity(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);
        $targetUser = User::factory()->create();
        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Reassigned Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $targetAccountId, 'user_id' => $targetUser->id]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-0000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')->update(['effective_until' => '2026-10-28 00:00:00']);
        ScopedAccessGrant::query()->whereIn('customer_account_id', [self::CONSULTANT_ACCOUNT_ID, $targetAccountId])
            ->update(['effective_until' => '2026-10-28 00:00:00']);
        Carbon::setTestNow('2026-10-27 14:31:00');
        $this->app->make(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        self::assertSame(1, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());

        Passport::actingAs($this->residentEngineerUser());
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetAccountId, 'recordVersion' => 2,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000010'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RESPONSE_WINDOW_EXPIRED');

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.submitted_at', '2026-10-26T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.due_at', '2026-10-27T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_started_at', '2026-10-27T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_ends_at', '2026-10-27T14:30:00.000000Z');

        self::assertSame(1, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
        self::assertSame(0, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->value('responsible_customer_account_id'));
    }

    public function test_reassignment_after_an_expired_window_is_denied_even_before_the_scanner_records_a_breach(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);

        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-8000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->effective_until = '2026-10-27 18:00:00';
        $targetGrant->save();
        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);

        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $inspectionId)
            ->where('event_type', 'workflow.transition.committed')->count();
        Carbon::setTestNow('2026-10-27 14:30:01');
        Passport::actingAs($this->residentEngineerUser());
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetAccountId, 'recordVersion' => 2,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000012'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RESPONSE_WINDOW_EXPIRED');

        self::assertSame(0, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(0, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
        self::assertSame(0, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.reassign')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)
            ->where('event_type', 'workflow.transition.committed')->count());

    }

    public function test_reassignment_fails_closed_when_the_adjusted_deadline_is_unavailable(): void
    {
        $this->seedClaimableSiteInspection(dueAt: null);
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);

        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-8000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->save();

        Passport::actingAs($this->residentEngineerUser());
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetAccountId, 'recordVersion' => 2,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000013'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RESPONSE_WINDOW_UNAVAILABLE');
        self::assertSame(0, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
    }

    public function test_reassignment_at_the_response_window_boundary_gives_the_replacement_a_fresh_four_hours_without_changing_due_time(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $original = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $this->claimSeededInspection($inspectionId);

        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);

        $targetUser = User::factory()->create();
        $targetAccountId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Replacement Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $targetAccountId, 'user_id' => $targetUser->id]);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-27 19:00:00']);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-8000-000000000009';
        $targetGrant->customer_account_id = $targetAccountId;
        $targetGrant->effective_until = '2026-10-27 19:00:00';
        $targetGrant->save();

        Carbon::setTestNow('2026-10-27 14:30:00');
        Passport::actingAs($this->residentEngineerUser());
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign', [
            'targetAccountId' => $targetAccountId, 'recordVersion' => 2,
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000011'])->assertCreated();

        $reassignment = DB::table('site_inspection_reassignments')
            ->where('inspection_request_id', $inspectionId)
            ->where('to_customer_account_id', $targetAccountId)
            ->first();
        self::assertNotNull($reassignment);
        $currentClaim = DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->first();
        self::assertNotSame((int) $currentClaim->record_version, (int) $reassignment->result_record_version);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.submitted_at', '2026-10-26T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.due_at', '2026-10-27T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.current_assignee.id', $targetAccountId)
            ->assertJsonPath('data.items.0.response_window_started_at', '2026-10-27T14:30:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_ends_at', '2026-10-27T18:30:00.000000Z');
        self::assertSame(
            Carbon::parse($reassignment->occurred_at)->format('Y-m-d\TH:i:s.u\Z'),
            '2026-10-27T14:30:00.000000Z',
        );

        $reassigned = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        self::assertSame($original->due_at, $reassigned->due_at);

        $scanner = app(ScanSiteNotificationDeadlines::class);
        Carbon::setTestNow('2026-10-27 14:30:01');
        $scanner->scanContract(self::CONTRACT_ID);
        self::assertSame(0, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());

        Carbon::setTestNow('2026-10-27 18:30:00');
        $scanner->scanContract(self::CONTRACT_ID);
        self::assertSame(0, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());

        Carbon::setTestNow('2026-10-27 18:30:01');
        $scanner->scanContract(self::CONTRACT_ID);
        $breach = DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->first();
        self::assertNotNull($breach);
        self::assertSame($targetAccountId, $breach->responsible_customer_account_id);
        self::assertSame('2026-10-27 18:30:00', Carbon::parse($breach->escalation_due_at)->format('Y-m-d H:i:s'));

        // A later scan must preserve the one breach attributed to the replacement;
        // it must not resurrect the predecessor window or append a duplicate breach.
        Carbon::setTestNow('2026-10-27 18:30:02');
        $scanner->scanContract(self::CONTRACT_ID);
        self::assertSame(1, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame($targetAccountId, DB::table('site_consultant_sla_breaches')
            ->where('inspection_request_id', $inspectionId)
            ->value('responsible_customer_account_id'));
    }

    public function test_concurrent_site_inspection_reassignments_allow_only_one_current_record_version_to_win(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);
        $targetIds = ['65000000-0000-0000-0000-000000000009', '65000000-0000-0000-0000-000000000010'];
        foreach ($targetIds as $index => $targetId) {
            CustomerAccount::query()->create(['id' => $targetId, 'company_id' => self::CONSULTANT_COMPANY_ID,
                'label' => 'Synthetic Concurrent Site Engineer '.($index + 1), 'status' => 'active', 'record_version' => 1]);
            $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
            $grant->id = sprintf('95000000-0000-0000-0000-%012d', $index + 9);
            $grant->customer_account_id = $targetId;
            $grant->save();
        }

        $this->assertParallelCommandStatuses(
            ReassignSiteInspection::class,
            $this->residentEngineerUser()->id,
            ['command_id' => '82000000-0000-0000-0000-000000000011', 'inspection_id' => $inspectionId,
                'target_account_id' => $targetIds[0], 'record_version' => 2],
            ['command_id' => '82000000-0000-0000-0000-000000000012', 'inspection_id' => $inspectionId,
                'target_account_id' => $targetIds[1], 'record_version' => 2],
            'contracts', self::CONTRACT_ID, ['reassigned', 'source-changed'], [self::CONTRACT_ID],
        );

        self::assertSame(1, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.reassign')->count());
        self::assertContains(DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'), $targetIds);
    }

    public function test_site_inspection_reassignment_rejects_revoked_foreign_and_wrong_discipline_targets_and_revoked_actor(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $this->claimSeededInspection($inspectionId);
        $targetId = '65000000-0000-0000-0000-000000000009';
        CustomerAccount::query()->create(['id' => $targetId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Reassignment Target', 'status' => 'active', 'record_version' => 1]);
        $targetGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $targetGrant->id = '95000000-0000-0000-0000-000000000009';
        $targetGrant->customer_account_id = $targetId;
        $targetGrant->save();
        Passport::actingAs($this->residentEngineerUser());

        $command = 20;
        $request = function (string $accountId) use (&$command, $inspectionId): TestResponse {
            $id = sprintf('82000000-0000-0000-0000-%012d', $command++);

            return $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:reassign',
                ['targetAccountId' => $accountId, 'recordVersion' => 2], ['Idempotency-Key' => $id]);
        };

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000009')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $request($targetId)->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000009')->update(['status' => 'active', 'revoked_at' => null,
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Electrical'], 'recordStates' => ['claimed']]]);
        $request($targetId)->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');
        CustomerAccount::query()->whereKey($targetId)->update(['company_id' => self::CONTRACTOR_COMPANY_ID]);
        $request($targetId)->assertStatus(409)->assertJsonPath('error.code', 'ASSIGNEE_NOT_AVAILABLE');

        CustomerAccount::query()->whereKey($targetId)->update(['company_id' => self::CONSULTANT_COMPANY_ID]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000009')->update([
            'status' => 'active', 'revoked_at' => null, 'restrictions' => [],
        ]);
        Carbon::setTestNow('2026-10-29 12:00:00');
        DB::table('execution_appointments')->where('id', '77000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => '2026-10-28 00:00:00']);
        $request($targetId)->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000008')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        $request($targetId)->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('site_inspection_reassignments')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_inspection_claims')->where('inspection_request_id', $inspectionId)->value('customer_account_id'));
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
        self::assertNull(DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('inspection_number'));
        $this->actAsContractorSubmitter();
        $wrongDisciplineAccountId = '65000000-0000-0000-0000-000000000006';
        CustomerAccount::query()->create(['id' => $wrongDisciplineAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Architectural Engineer', 'status' => 'active', 'record_version' => 1]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000002',
            'customer_account_id' => $wrongDisciplineAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-site-engineer',
            'permission_ids' => ['site.ir.claim'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => Carbon::parse('2026-10-26 10:00:00'),
            'effective_until' => Carbon::parse('2026-10-26 11:00:00'),
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $unappointedCompanyId = '55000000-0000-0000-0000-000000000004';
        $unappointedAccountId = '65000000-0000-0000-0000-000000000008';
        Company::query()->create(['id' => $unappointedCompanyId, 'label' => 'Synthetic Unappointed Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $unappointedAccountId, 'company_id' => $unappointedCompanyId, 'label' => 'Synthetic Unappointed Engineer', 'status' => 'active', 'record_version' => 1]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000003',
            'customer_account_id' => $unappointedAccountId,
            'company_id' => $unappointedCompanyId,
            'role_id' => 'execution-site-engineer',
            'permission_ids' => ['site.ir.claim'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => Carbon::parse('2026-10-26 10:00:00'),
            'effective_until' => Carbon::parse('2026-10-26 11:00:00'),
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $inspectionId = '81000000-0000-0000-0000-000000000011';
        $this->seedSubmissionEvidence($inspectionId);

        $payload = $this->submissionPayload($inspectionId);
        $headers = $this->submissionHeaders('submit-success-01');
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record_ref.recordId', $inspectionId)
            ->assertJsonPath('data.record_ref.businessVersion', 1)
            ->assertJsonPath('data.inspection_number', 1);

        $this->assertDatabaseHas('site_inspection_requests', [
            'id' => $inspectionId,
            'inspection_number' => 1,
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

        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)->where('category', 'assigned')->first();
        self::assertNotNull($notification);
        self::assertSame(self::PROJECT_ID, $notification->project_id);
        self::assertSame(self::CONTRACT_ID, $notification->contract_id);
        self::assertSame('site.ir.claim', $notification->required_permission_id);
        self::assertSame(1, (int) $notification->requires_execution_appointment);
        self::assertSame('Structural', $notification->discipline);
        self::assertSame('site.inspection-request', $notification->source_record_type);
        self::assertSame($inspectionId, $notification->source_record_id);
        self::assertSame(1, (int) $notification->source_business_version);
        self::assertSame('/dashboard/site/inspections/'.$inspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID, $notification->target_path);
        self::assertSame(0, DB::table('site_notifications')->where('recipient_customer_account_id', $wrongDisciplineAccountId)->count());
        self::assertSame(0, DB::table('site_notifications')->where('recipient_customer_account_id', $unappointedAccountId)->count());
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.inspection_number', 1);
        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', 'submit-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->where('action', 'site.ir.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $inspectionId)->where('aggregate_type', 'site.inspection-request')->count());
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)->where('category', 'assigned')->count());

        $secondInspectionId = '81000000-0000-0000-0000-000000000012';
        $this->seedSubmissionEvidence($secondInspectionId, '88000000-0000-0000-0000-000000000034', 'site-ir-evidence-meta-34');
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($secondInspectionId, '88000000-0000-0000-0000-000000000034'), $this->submissionHeaders('submit-success-02'))
            ->assertCreated()
            ->assertJsonPath('data.inspection_number', 2);
        self::assertSame(2, (int) DB::table('site_inspection_requests')->where('id', $secondInspectionId)->value('inspection_number'));
        self::assertSame(1, app(SiteInspectionRepository::class)->nextInspectionNumberForContract(self::FOREIGN_CONTRACT_ID));
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/my-inspection-requests')
            ->assertOk()
            ->assertJsonPath('data.items.0.inspectionNumber', 2);
        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.inspectionNumber', 1);
        try {
            DB::table('site_inspection_requests')->where('id', $inspectionId)->update(['inspection_number' => 99]);
            self::fail('The database allowed an inspection number to change after submission.');
        } catch (QueryException) {
            self::assertTrue(true);
        }

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.category', 'assigned')
            ->assertJsonPath('data.items.0.title', 'Completed concrete work');
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 1]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonFragment(['id' => $inspectionId, 'inspection_number' => 1, 'state' => 'open']);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000011',
        ])->assertCreated();
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked',
            'revoked_at' => Carbon::parse('2026-10-26 10:31:00'),
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertNotFound();
    }

    public function test_inspection_submission_rechecks_current_login_identity_before_receipt_replay_or_write(): void
    {
        $this->seedClaimableSiteInspection();
        $user = $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000019';
        $commandId = 'submit-remapped-account-01';
        $payload = $this->submissionPayload($inspectionId);
        $headers = $this->submissionHeaders($commandId);
        $this->seedSubmissionEvidence($inspectionId);
        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)->assertCreated();
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', $commandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->where('aggregate_id', $inspectionId)->count());

        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $user->getAuthIdentifier())
            ->andReturn('65000000-0000-0000-0000-000000000007', '65000000-0000-0000-0000-000000000007', null);

        $this->postJson('/api/v1/site/inspection-requests', $payload, $headers)
            ->assertForbidden();

        self::assertSame(1, DB::table('site_inspection_requests')->where('id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_inspection_commands')->where('command_id', $commandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $inspectionId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-request')->where('aggregate_id', $inspectionId)->count());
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

    /** Owner decision 2026-12-07: one MEP package serves Mechanical, Electrical and Plumbing site work. */
    public function test_an_mep_design_revision_and_boq_line_are_offered_to_mechanical_electrical_and_plumbing_work(): void
    {
        $this->seedClaimableSiteInspection(designDiscipline: 'mep', siteDiscipline: 'Mechanical');
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Mechanical', 'Electrical', 'Plumbing'], 'recordStates' => ['draft', 'correction-required']],
        ]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-options')
            ->assertOk()
            ->assertJsonCount(3, 'data.items')
            ->assertJsonPath('data.items.0.discipline', 'Mechanical')
            ->assertJsonPath('data.items.1.discipline', 'Electrical')
            ->assertJsonPath('data.items.2.discipline', 'Plumbing')
            ->assertJsonPath('data.items.2.designRevisionRef.recordId', '87000000-0000-0000-0000-000000000002');

        // Only Mechanical has a shop drawing approved for field use, so the BOQ line is offered under Mechanical alone.
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.id', '85000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.discipline', 'Mechanical')
            ->assertJsonPath('data.items.0.drawings.0.id', '86000000-0000-0000-0000-000000000001');

        $this->claimSeededInspection();
        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
    }

    /** @return array<string,array{string,string}> */
    public static function mappedDesignPackages(): array
    {
        return [
            'mep as plumbing' => ['mep', 'Plumbing'],
            'low current as electrical' => ['low-current', 'Electrical'],
            'civil as structural' => ['civil', 'Structural'],
        ];
    }

    #[DataProvider('mappedDesignPackages')]
    public function test_each_mapped_design_package_can_be_inspected_under_its_site_trade(string $designCode, string $siteTrade): void
    {
        $this->seedClaimableSiteInspection(designDiscipline: $designCode, siteDiscipline: $siteTrade);
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => [$siteTrade], 'recordStates' => ['draft', 'correction-required']],
        ]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.discipline', $siteTrade);
        $this->claimSeededInspection();
    }

    public function test_a_site_trade_outside_the_mapping_cannot_use_the_design_source(): void
    {
        $this->seedClaimableSiteInspection(designDiscipline: 'low-current', siteDiscipline: 'Mechanical');

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000091',
        ])->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_SOURCE_CHANGED');
        self::assertSame('submitted', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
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
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonPath('data.items.0.sourceFileVersionId', '88000000-0000-0000-0000-000000000006')
            ->assertJsonPath('data.items.0.submittedAt', Carbon::parse('2026-10-26 10:30:00')->toISOString());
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
            ->assertJsonPath('data.ref.recordId', $drawingId)
            ->assertJsonPath('data.sourceFileVersionId', '88000000-0000-0000-0000-000000000006');

        $sourceBytes = '%PDF-1.4 synthetic submitted shop drawing';
        $objectStore = new class($sourceBytes) implements PrivateEvidenceObjectStore
        {
            public int $openCalls = 0;

            public function __construct(private string $bytes) {}

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \RuntimeException('Unexpected evidence upload.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                $this->openCalls++;
                if ($objectVersionId !== 'site-drawing-v1' || ! hash_equals(str_repeat('6', 64), $expectedChecksumSha256)) {
                    return false;
                }
                $stream = fopen('php://temp', 'w+b');
                fwrite($stream, $this->bytes);
                rewind($stream);

                return $stream;
            }

            public function discardUncommitted(string $objectVersionId): void
            {
                throw new \RuntimeException('Unexpected object cleanup.');
            }
        };
        $this->app->instance(PrivateEvidenceObjectStore::class, $objectStore);
        $sourcePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId.'/source/88000000-0000-0000-0000-000000000006/content';
        $this->get($sourcePath)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Length', (string) strlen($sourceBytes))->assertStreamedContent($sourceBytes);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.started')->where('record_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.completed')->where('record_id', $drawingId)->count());
        self::assertSame(1, $objectStore->openCalls);
        $this->assertUnstatableSiteStreamUnavailable(
            $sourcePath, $drawingId, 'site.drawing.submission.preview.started', 'site.drawing.submission.preview.completed',
            'EVIDENCE_UNAVAILABLE', $sourceBytes, 'column-reinforcement-shop-drawing.pdf',
        );
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId.'/source/88000000-0000-0000-0000-000000000999/content')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.started')->where('record_id', $drawingId)->count());
        Passport::actingAs($contractorUser);
        $this->get($sourcePath)->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.started')->where('record_id', $drawingId)->count());
        Passport::actingAs($this->consultantUser);

        $rivalCompanyId = '65000000-0000-0000-0000-000000000071';
        $rivalAccountId = '65000000-0000-0000-0000-000000000072';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000071',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.drawing.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($rivalUser);
        $rivalResponse = $this->get($sourcePath)->assertNotFound();
        self::assertStringNotContainsString($drawingId, $rivalResponse->getContent());
        self::assertStringNotContainsString('88000000-0000-0000-0000-000000000006', $rivalResponse->getContent());
        self::assertStringNotContainsString('site-drawing-v1', $rivalResponse->getContent());
        self::assertStringNotContainsString($sourceBytes, $rivalResponse->getContent());
        self::assertFalse($rivalResponse->headers->has('Content-Disposition'));
        self::assertFalse($rivalResponse->headers->has('Content-Length'));
        self::assertSame(1, $objectStore->openCalls);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.started')->where('record_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.submission.preview.completed')->where('record_id', $drawingId)->count());
        Passport::actingAs($this->consultantUser);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/'.$drawingId)->assertNotFound();
        $this->get($sourcePath)->assertNotFound();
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
        // Inspection numbers are unique per contract (site_ir_contract_number).
        $dueRequest['inspection_number'] = (int) DB::table('site_inspection_requests')->where('contract_id', $dueRequest['contract_id'])->max('inspection_number') + 1;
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
        $consultantDownload->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($expectedBytes));
        self::assertStringContainsString('private', (string) $consultantDownload->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $consultantDownload->headers->get('Cache-Control'));
        self::assertSame($expectedBytes, $consultantDownload->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.evidence.download.started')->where('record_id', $inspectionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.evidence.download.completed')->where('record_id', $inspectionId)->count());

        $consultantPhotoId = '88000000-0000-0000-0000-000000000158';
        $consultantPhoto = UploadedFile::fake()->image('grade-c-consultant-evidence.jpg', 1, 1);
        $consultantPhotoBytes = file_get_contents($consultantPhoto->getRealPath());
        $this->seedConsultantInspectionPhoto($consultantPhotoId, '89000000-0000-0000-0000-000000000158', inspectionId: $inspectionId, checksumSha256: hash('sha256', $consultantPhotoBytes));
        Storage::disk('local')->put('controlled-evidence/originals/consultant-inspection-photo-v1', $consultantPhotoBytes);
        $gradePayload = $this->gradeCPayload($consultantPhotoId, '89000000-0000-0000-0000-000000000158');
        $gradePayload['target']['recordId'] = $inspectionId;
        $this->postJson('/api/v1/site/inspection-requests/'.$inspectionId.'/grades', $gradePayload, $this->gradeCHeaders('site-ir-download-grade-c-01'))->assertCreated();
        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.decision.photoFileVersionIds.0', $consultantPhotoId);
        $gradeCDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$consultantPhotoId);
        $gradeCDownload->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($consultantPhotoBytes));
        self::assertSame($consultantPhotoBytes, $gradeCDownload->streamedContent());
        $unattachedConsultantPhotoId = '88000000-0000-0000-0000-000000000157';
        $this->seedConsultantInspectionPhoto($unattachedConsultantPhotoId, '89000000-0000-0000-0000-000000000157', inspectionId: $inspectionId);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$unattachedConsultantPhotoId)->assertNotFound();

        Passport::actingAs($this->contractorUser);
        $this->grantGradeDisputeAuthority();
        $this->getJson('/api/v1/site/inspection-requests/'.$inspectionId.'/dispute-context?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.evidenceFileVersionIds.0', $fileVersionId);
        $disputeManagerDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId);
        $disputeManagerDownload->assertOk();
        self::assertSame($expectedBytes, $disputeManagerDownload->streamedContent());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/88000000-0000-0000-0000-000000000158')->assertNotFound();
        $this->assertEvidenceDownloadStartedCount($inspectionId, 3);

        Passport::actingAs($this->consultantUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/79000000-0000-0000-0000-000000000002')->assertNotFound();
        $this->assertEvidenceDownloadStartedCount($inspectionId, 3);
    }

    public function test_inspection_evidence_with_an_unstatable_private_stream_returns_unavailable_without_audit(): void
    {
        Storage::fake('local');
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000019';
        $photo = UploadedFile::fake()->image('unstatable-inspection-evidence.jpg', 1, 1);
        $photoBytes = file_get_contents($photo->getRealPath());
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$inspectionId.'/evidence', [
            'workItemId' => '85000000-0000-0000-0000-000000000001',
            'drawingId' => '86000000-0000-0000-0000-000000000001',
            'drawingBusinessVersion' => 2,
            'file' => $photo,
        ], ['Idempotency-Key' => 'site-ir-unstatable-upload-019'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionId, $fileVersionId), $this->submissionHeaders('site-ir-unstatable-submit-019'))
            ->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000019',
        ])->assertCreated();
        $this->grantGradeCAuthority();

        if (! in_array('unstatable-site-inspection-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-inspection-evidence', UnstatableSiteInspectionEvidenceStream::class);
        }
        UnstatableSiteInspectionEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-inspection-evidence://inspection', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId);

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee($photoBytes, false)
            ->assertDontSee('unstatable-inspection-evidence.jpg', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteInspectionEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $inspectionId)->whereIn('action', [
            'site.ir.evidence.download.started',
            'site.ir.evidence.download.completed',
        ])->count());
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
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($expectedBytes));
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($expectedBytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.correction-evidence.download.started')->where('record_id', $correctionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ir.correction-evidence.download.completed')->where('record_id', $correctionId)->count());
        $this->assertUnstatableSiteStreamUnavailable(
            '/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$parentId.'/correction-follow-ups/'.$correctionId.'/evidence/'.$fileVersionId,
            $correctionId, 'site.ir.correction-evidence.download.started', 'site.ir.correction-evidence.download.completed',
            'EVIDENCE_UNAVAILABLE', $expectedBytes, 'corrected-work.jpg',
        );

        $rivalCompanyId = '65000000-0000-0000-0000-000000000075';
        $rivalAccountId = '65000000-0000-0000-0000-000000000076';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000075',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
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
        $fileVersions = \Mockery::mock(FileVersionRepository::class)->shouldIgnoreMissing();
        $fileVersions->shouldNotReceive('findOriginalVersionForOwner');
        $fileVersions->shouldNotReceive('findOriginalVersionForExactOwnerScope');
        $fileVersions->shouldNotReceive('findOriginalVersionForOwnerScope');
        $this->app->instance(FileVersionRepository::class, $fileVersions);
        $privateFiles = \Mockery::mock(PrivateEvidenceDeliveryRepository::class)->shouldIgnoreMissing();
        $privateFiles->shouldNotReceive('findOriginal');
        $this->app->instance(PrivateEvidenceDeliveryRepository::class, $privateFiles);
        $privateObjects = \Mockery::mock(PrivateEvidenceObjectStore::class)->shouldIgnoreMissing();
        $privateObjects->shouldNotReceive('open');
        $this->app->instance(PrivateEvidenceObjectStore::class, $privateObjects);
        Passport::actingAs($rivalUser);
        $rivalCorrectionEvidence = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$parentId.'/correction-follow-ups/'.$correctionId.'/evidence/'.$fileVersionId)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'INSPECTION_EVIDENCE_NOT_FOUND');
        self::assertStringNotContainsString($correctionId, $rivalCorrectionEvidence->getContent());
        self::assertStringNotContainsString($fileVersionId, $rivalCorrectionEvidence->getContent());
        self::assertStringNotContainsString('corrected-work.jpg', $rivalCorrectionEvidence->getContent());
        self::assertFalse($rivalCorrectionEvidence->headers->has('Content-Disposition'));
        self::assertFalse($rivalCorrectionEvidence->headers->has('Content-Length'));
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
            ->assertJsonPath('data.correction_ir_number', 1)
            ->assertJsonMissingPath('data.accepted_quantity_ref')
            ->assertJsonMissingPath('data.linked_ncr_ref');

        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(3, (int) DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('business_version'));
        $decision = DB::table('site_inspection_grade_c_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertSame('Grade C defect requires correction.', $decision->reason);
        self::assertSame('86000000-0000-0000-0000-000000000001', $decision->site_contractor_drawing_id);
        self::assertSame(2, (int) $decision->drawing_business_version);
        $original = DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->first();
        $followUp = DB::table('site_inspection_requests')->where('id', $decision->correction_inspection_request_id)->first();
        self::assertNotNull($original);
        self::assertNotNull($followUp);
        self::assertSame($original->id, $decision->inspection_request_id);
        self::assertSame($original->id, $followUp->predecessor_inspection_request_id);
        self::assertSame($original->site_contractor_drawing_id, $decision->site_contractor_drawing_id);
        self::assertSame((int) $original->drawing_business_version, (int) $decision->drawing_business_version);
        self::assertSame($original->site_contractor_drawing_id, $followUp->site_contractor_drawing_id);
        self::assertSame((int) $original->drawing_business_version, (int) $followUp->drawing_business_version);
        self::assertSame($original->handover_revision_id, $followUp->handover_revision_id);
        self::assertSame((int) $original->handover_business_version, (int) $followUp->handover_business_version);
        self::assertSame($original->contract_work_item_id, $followUp->contract_work_item_id);
        self::assertSame($original->submitted_by_customer_account_id, $followUp->submitted_by_customer_account_id);
        self::assertSame('88000000-0000-0000-0000-000000000040', json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        $notification = DB::table('site_notifications')->where('source_record_id', $decision->id)->first();
        self::assertNotNull($notification);
        self::assertSame('site.inspection-grade-c', $notification->source_record_type);
        self::assertSame(1, (int) $notification->source_business_version);
        self::assertSame('site.ir.submit', $notification->required_permission_id);
        self::assertSame(1, DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->where('state', 'correction-required')->count());
        self::assertSame(1, (int) DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->value('inspection_number'));
        self::assertSame(1, DB::table('site_inspection_grade_c_commands')->where('command_id', 'grade-c-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decision->id)->where('action', 'site.ir.grade-c')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $decision->id)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.ir.grade-c', $event['payload']['transition']);
        self::assertArrayNotHasKey('acceptedQuantityRef', $event['payload']);
        self::assertArrayNotHasKey('linkedNcrRef', $event['payload']);
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'correction-required', 'submitted']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notification->id);
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
        $otherContractorUser = User::factory()->create();
        $otherContractorAccountId = '65000000-0000-0000-0000-000000000010';
        CustomerAccount::query()->create([
            'id' => $otherContractorAccountId,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Other Contractor Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $otherContractorAccountId,
            'user_id' => $otherContractorUser->id,
        ]);
        $otherContractorGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007')->replicate();
        $otherContractorGrant->id = '95000000-0000-0000-0000-000000000010';
        $otherContractorGrant->customer_account_id = $otherContractorAccountId;
        $otherContractorGrant->save();
        DB::table('site_notifications')->where('id', $notification->id)->update([
            'source_business_version' => 1,
            'recipient_customer_account_id' => $otherContractorAccountId,
        ]);
        Passport::actingAs($otherContractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
        self::assertSame(0, DB::table('site_accepted_quantities')->count());
        self::assertSame(0, DB::table('site_ncrs')->count());
    }

    public function test_grade_c_notifies_the_currently_designated_owner_with_current_site_read_authority(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->grantGradeDNoticeReadAuthority();
        $ownerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'user_id' => $ownerUser->id,
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000049', '89000000-0000-0000-0000-000000000049');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000049', '89000000-0000-0000-0000-000000000049'),
            $this->gradeCHeaders('owner-grade-c-notice-01'),
        )->assertCreated();
        $decisionId = DB::table('site_inspection_grade_c_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->value('id');
        $notice = DB::table('site_notifications')->where('source_record_id', $decisionId)
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000004')->first();

        self::assertNotNull($notice);
        self::assertSame('site.inspection-grade-c', $notice->source_record_type);
        self::assertSame('site.ncr.read', $notice->required_permission_id);
        self::assertSame('site-grade-outcome-recorded', $notice->system_notice_code);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notice->id)
            ->assertJsonPath('data.items.0.systemNoticeCode', 'site-grade-outcome-recorded');

        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertOk()->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 1]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000041')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertNotFound();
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

    public function test_grade_ab_command_denies_when_consultant_login_mapping_disappears_inside_transaction(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '60.250000001';
        unset($payload['reason']);

        $inspectionId = '81000000-0000-0000-0000-000000000001';
        $auditCount = DB::table('site_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $notificationCount = DB::table('site_notifications')->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->consultantUser->getAuthIdentifier())
            ->andReturn(self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_ACCOUNT_ID, null);
        Passport::actingAs($this->consultantUser);

        $this->postJson('/api/v1/site/inspection-requests/'.$inspectionId.'/grades', $payload, [
            'Idempotency-Key' => 'grade-ab-identity-loss-01', 'If-Match' => '"2"',
        ])->assertForbidden();

        self::assertSame('claimed', DB::table('site_inspection_requests')->where('id', $inspectionId)->value('state'));
        self::assertSame(0, DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(0, DB::table('site_accepted_quantities')->where('inspection_request_id', $inspectionId)->count());
        self::assertSame(0, DB::table('site_inspection_grade_ab_commands')->where('command_id', 'grade-ab-identity-loss-01')->count());
        self::assertSame($auditCount, DB::table('site_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->count());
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

        $headers = ['Idempotency-Key' => 'grade-a-accepted-quantity-01', 'If-Match' => '"2"'];
        $gradePath = '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades';
        $response = $this->postJson($gradePath, $payload, $headers)->assertCreated()
            ->assertJsonPath('data.grade', 'A')
            ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity');
        $replay = $this->postJson($gradePath, $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        $replay
            ->assertJsonPath('data.operative_decision_ref.recordId', $response->json('data.operative_decision_ref.recordId'))
            ->assertJsonPath('data.operative_decision_ref.businessVersion', $response->json('data.operative_decision_ref.businessVersion'))
            ->assertJsonPath('data.accepted_quantity_ref.recordId', $response->json('data.accepted_quantity_ref.recordId'))
            ->assertJsonPath('data.accepted_quantity_ref.businessVersion', $response->json('data.accepted_quantity_ref.businessVersion'));
        $this->postJson($gradePath, [...$payload, 'verifiedQuantity' => '60.250000002'], $headers)
            ->assertConflict();
        self::assertSame(1, DB::table('site_inspection_grade_ab_commands')->where('command_id', $headers['Idempotency-Key'])->count());
        self::assertSame(1, DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(1, DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());

        self::assertSame('accepted', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        $decision = DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($decision);
        self::assertNull($decision->reason);
        self::assertSame(1, $decision->business_version);
        $notification = DB::table('site_notifications')->where('source_record_id', $decision->id)->first();
        self::assertNotNull($notification);
        self::assertSame('site.inspection-grade-ab', $notification->source_record_type);
        self::assertSame(1, (int) $notification->source_business_version);
        self::assertSame('site.ir.submit', $notification->required_permission_id);
        $this->actAsContractorSubmitter();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft', 'correction-required', 'submitted']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notification->id);
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notification->id)->update([
            'source_business_version' => 1,
            'recipient_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
        ]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.submit'],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
        $otherContractorUser = User::factory()->create();
        $otherContractorAccountId = '65000000-0000-0000-0000-000000000010';
        CustomerAccount::query()->create([
            'id' => $otherContractorAccountId,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Synthetic Other Contractor Site Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $otherContractorAccountId,
            'user_id' => $otherContractorUser->id,
        ]);
        $otherContractorGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007')->replicate();
        $otherContractorGrant->id = '95000000-0000-0000-0000-000000000010';
        $otherContractorGrant->customer_account_id = $otherContractorAccountId;
        $otherContractorGrant->save();
        DB::table('site_notifications')->where('id', $notification->id)->update([
            'recipient_customer_account_id' => $otherContractorAccountId,
        ]);
        Passport::actingAs($otherContractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', []);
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
        try {
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->delete();
            self::fail('A persisted Grade A decision must reject deletion.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->delete();
            self::fail('An accepted Grade A quantity must reject deletion.');
        } catch (QueryException) {
        }
        $this->assertDatabaseHas('site_inspection_grade_ab_decisions', ['id' => $decision->id]);
        $this->assertDatabaseHas('site_accepted_quantities', ['id' => $quantity->id]);
    }

    public function test_grade_a_receipt_replay_denies_after_current_execution_grant_is_revoked(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000043', '89000000-0000-0000-0000-000000000043');
        $payload['grade'] = 'A';
        unset($payload['reason']);
        $headers = ['Idempotency-Key' => 'grade-a-revoked-replay-01', 'If-Match' => '"2"'];

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            $headers,
        )->assertCreated();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            $headers,
        )->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $decisionId = DB::table('site_inspection_grade_ab_decisions')
            ->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')
            ->value('id');
        self::assertNotNull($decisionId);
        self::assertSame(1, DB::table('site_inspection_grade_ab_commands')->count());
        self::assertSame(1, DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decisionId)->where('action', 'site.ir.grade-a')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-grade')->where('aggregate_id', $decisionId)->count());
    }

    public function test_grade_c_receipt_replay_denies_after_current_execution_grant_is_revoked(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000044', '89000000-0000-0000-0000-000000000044');
        $headers = $this->gradeCHeaders('grade-c-revoked-replay-01');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            $headers,
        )->assertCreated();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $payload,
            $headers,
        )->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $decisionId = DB::table('site_inspection_grade_c_decisions')
            ->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')
            ->value('id');
        self::assertNotNull($decisionId);
        self::assertSame(1, DB::table('site_inspection_grade_c_commands')->count());
        self::assertSame(1, DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decisionId)->where('action', 'site.ir.grade-c')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.inspection-grade')->where('aggregate_id', $decisionId)->count());
    }

    public function test_grade_a_notifies_only_the_currently_designated_owner_with_current_site_read_authority(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->grantGradeDNoticeReadAuthority();
        $ownerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'user_id' => $ownerUser->id,
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000048', '89000000-0000-0000-0000-000000000048');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000048', '89000000-0000-0000-0000-000000000048');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '10.000000000';
        unset($payload['reason']);

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('owner-grade-outcome-notice-01'))
            ->assertCreated();
        $decisionId = DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->value('id');
        $notice = DB::table('site_notifications')->where('source_record_id', $decisionId)
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000004')->first();

        self::assertNotNull($notice);
        self::assertSame('site.inspection-grade-ab', $notice->source_record_type);
        self::assertSame('site.ncr.read', $notice->required_permission_id);
        self::assertSame('site-grade-outcome-recorded', $notice->system_notice_code);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notice->id)
            ->assertJsonPath('data.items.0.systemNoticeCode', 'site-grade-outcome-recorded');

        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertOk()->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 1]);
        $otherOwnerAccountId = '65000000-0000-0000-0000-000000000011';
        $otherOwnerUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $otherOwnerAccountId,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Non-designated Owner PM',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $otherOwnerAccountId, 'user_id' => $otherOwnerUser->id]);
        $otherOwnerGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000041')->replicate();
        $otherOwnerGrant->id = '95000000-0000-0000-0000-000000000043';
        $otherOwnerGrant->customer_account_id = $otherOwnerAccountId;
        $otherOwnerGrant->save();
        DB::table('site_notifications')->where('id', $notice->id)->update(['recipient_customer_account_id' => $otherOwnerAccountId]);
        Passport::actingAs($otherOwnerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertOk()->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notice->id)->update(['recipient_customer_account_id' => '65000000-0000-0000-0000-000000000004']);
        Passport::actingAs($ownerUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000041')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertNotFound();
    }

    public function test_grade_b_notifies_the_currently_designated_owner_with_current_site_read_authority(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-b'],
        ]);
        $this->grantGradeDNoticeReadAuthority();
        $ownerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'user_id' => $ownerUser->id,
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000050', '89000000-0000-0000-0000-000000000050');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000050', '89000000-0000-0000-0000-000000000050');
        $payload['grade'] = 'B';
        $payload['verifiedQuantity'] = '10.000000000';

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $this->gradeCHeaders('owner-grade-b-outcome-notice-01'))
            ->assertCreated()
            ->assertJsonPath('data.grade', 'B')
            ->assertJsonPath('data.outcome_state', 'accepted-with-conditions');

        $decisionId = DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->value('id');
        $notice = DB::table('site_notifications')->where('source_record_id', $decisionId)
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000004')->first();

        self::assertNotNull($notice);
        self::assertSame('site.inspection-grade-ab', $notice->source_record_type);
        self::assertSame('site-grade-outcome-recorded', $notice->system_notice_code);
        self::assertSame('A Site inspection outcome was recorded.', $notice->title);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notice->id)
            ->assertJsonPath('data.items.0.systemNoticeCode', 'site-grade-outcome-recorded');

        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertOk()->assertJsonPath('data.items', []);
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

        $headers = ['Idempotency-Key' => 'grade-b-accepted-quantity-01', 'If-Match' => '"2"'];
        $gradePath = '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades';
        $gradeResponse = $this->postJson($gradePath, $payload, $headers)->assertCreated()
            ->assertJsonPath('data.grade', 'B')
            ->assertJsonPath('data.outcome_state', 'accepted-with-conditions')
            ->assertJsonPath('data.warnings.0', 'condition remains visible')
            ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity');
        $gradeReplay = $this->postJson($gradePath, $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame($gradeResponse->json('data.operative_decision_ref.recordId'), $gradeReplay->json('data.operative_decision_ref.recordId'));
        self::assertSame($gradeResponse->json('data.operative_decision_ref.businessVersion'), $gradeReplay->json('data.operative_decision_ref.businessVersion'));
        self::assertSame($gradeResponse->json('data.accepted_quantity_ref.recordId'), $gradeReplay->json('data.accepted_quantity_ref.recordId'));
        self::assertSame($gradeResponse->json('data.accepted_quantity_ref.businessVersion'), $gradeReplay->json('data.accepted_quantity_ref.businessVersion'));
        $this->postJson($gradePath, [...$payload, 'reason' => 'Changed condition is a different command.'], $headers)
            ->assertConflict();
        self::assertSame(1, DB::table('site_inspection_grade_ab_commands')->where('command_id', $headers['Idempotency-Key'])->count());
        self::assertSame(1, DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        self::assertSame(1, DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());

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
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->update(['grade' => 'A']);
            self::fail('A persisted Grade B grade must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->update(['business_version' => 2]);
            self::fail('A persisted Grade B decision business version must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->update(['verified_quantity' => '25.499999999']);
            self::fail('An accepted Grade B quantity must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->update(['business_version' => 2]);
            self::fail('An accepted Grade B quantity business version must reject mutation.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_inspection_grade_ab_decisions')->where('id', $decision->id)->delete();
            self::fail('A persisted Grade B decision must reject deletion.');
        } catch (QueryException) {
        }
        try {
            DB::table('site_accepted_quantities')->where('id', $quantity->id)->delete();
            self::fail('An accepted Grade B quantity must reject deletion.');
        } catch (QueryException) {
        }
        $this->assertDatabaseHas('site_inspection_grade_ab_decisions', ['id' => $decision->id]);
        $this->assertDatabaseHas('site_accepted_quantities', ['id' => $quantity->id]);
    }

    public function test_grade_ab_insert_triggers_reject_invalid_reason_and_zero_business_versions(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-b'],
        ]);
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000047', '89000000-0000-0000-0000-000000000047');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000047', '89000000-0000-0000-0000-000000000047');
        $payload['grade'] = 'B';
        $payload['verifiedQuantity'] = '10';
        $payload['reason'] = 'Minor edge repair remains open';

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, [
            'Idempotency-Key' => 'grade-b-db-invariant-01', 'If-Match' => '"2"',
        ])->assertCreated();

        $decision = (array) DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        $decisionCases = [
            ['id' => '81000000-0000-0000-0000-000000000011', 'reason' => 'Grade A must not have a reason.', 'grade' => 'A', 'outcome_state' => 'accepted', 'condition_description' => null, 'condition_status' => null, 'condition_responsible_company_id' => null],
            ['id' => '81000000-0000-0000-0000-000000000012', 'reason' => 'A different description.', 'condition_description' => 'Minor edge repair remains open'],
            ['reason' => '   ', 'condition_description' => '   '],
            ['business_version' => 0],
        ];

        foreach ($decisionCases as $index => $changes) {
            $inspectionId = sprintf('81000000-0000-0000-0000-%012d', 11 + $index);
            $this->cloneInspectionRequest('81000000-0000-0000-0000-000000000001', $inspectionId);
            $row = array_replace($decision, ['id' => $inspectionId], $changes, ['inspection_request_id' => $inspectionId]);
            try {
                DB::table('site_inspection_grade_ab_decisions')->insert($row);
                self::fail('The Grade A/B decision insert trigger must reject inconsistent immutable facts.');
            } catch (QueryException $exception) {
                self::assertStringContainsString('Site Grade A/B decision facts are inconsistent', $exception->getMessage());
            }
        }

        $inspectionId = '81000000-0000-0000-0000-000000000020';
        $this->cloneInspectionRequest('81000000-0000-0000-0000-000000000001', $inspectionId);
        $validDecisionId = '82000000-0000-0000-0000-000000000020';
        $validDecision = array_replace($decision, [
            'id' => $validDecisionId,
            'inspection_request_id' => $inspectionId,
        ]);
        DB::table('site_inspection_grade_ab_decisions')->insert($validDecision);

        $quantity = (array) DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        $invalidQuantity = array_replace($quantity, [
            'id' => '83000000-0000-0000-0000-000000000020',
            'grade_ab_decision_id' => $validDecisionId,
            'inspection_request_id' => $inspectionId,
            'business_version' => 0,
        ]);
        try {
            DB::table('site_accepted_quantities')->insert($invalidQuantity);
            self::fail('The accepted-quantity insert trigger must reject a zero business version.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('Accepted Site quantity must be positive and at most its signed Contract quantity', $exception->getMessage());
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
        Storage::fake('local');
        $this->seedClaimableSiteInspection(handoverCreatedBy: '65000000-0000-0000-0000-000000000008');
        $this->residentEngineerUser();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->grantGradeDNoticeReadAuthority('65000000-0000-0000-0000-000000000008');
        $consultantPhotoId = '88000000-0000-0000-0000-000000000060';
        $consultantPhoto = UploadedFile::fake()->image('grade-d-consultant-evidence.jpg', 1, 1);
        $consultantPhotoBytes = file_get_contents($consultantPhoto->getRealPath());
        $this->seedConsultantInspectionPhoto($consultantPhotoId, '89000000-0000-0000-0000-000000000060', checksumSha256: hash('sha256', $consultantPhotoBytes));
        Storage::disk('local')->put('controlled-evidence/originals/consultant-inspection-photo-v1', $consultantPhotoBytes);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload($consultantPhotoId),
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
        self::assertSame($consultantPhotoId, json_decode($decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.decision.photoFileVersionIds.0', $consultantPhotoId);
        $gradeDDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/evidence/'.$consultantPhotoId);
        $gradeDDownload->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($consultantPhotoBytes));
        self::assertSame($consultantPhotoBytes, $gradeDDownload->streamedContent());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/81000000-0000-0000-0000-000000000001/evidence/88000000-0000-0000-0000-000000000059')->assertNotFound();
        $ncr = DB::table('site_ncrs')->where('grade_d_decision_id', $decision->id)->first();
        self::assertNotNull($ncr);
        self::assertSame($decision->id, $ncr->grade_d_decision_id);
        self::assertSame('81000000-0000-0000-0000-000000000001', $ncr->inspection_request_id);
        self::assertSame('Grade D defect requires NCR.', $ncr->reason);
        self::assertSame($consultantPhotoId, json_decode($ncr->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0]['fileVersionId']);
        self::assertSame(1, DB::table('site_inspection_grade_d_commands')->where('command_id', 'grade-d-success-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $decision->id)->where('action', 'site.ir.grade-d')->count());
        $workflow = DB::table('outbox_messages')->where('aggregate_id', $decision->id)->where('event_type', 'workflow.transition.committed')->first();
        self::assertNotNull($workflow);
        $event = json_decode((string) $workflow->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.ir.grade-d', $event['payload']['transition']);
        self::assertSame($ncr->id, $event['payload']['linkedNcrRef']['recordId']);
        $noticeIntents = DB::table('outbox_messages')->where('aggregate_id', $decision->id)
            ->where('event_type', 'communications.in-app.requested')->orderBy('id')->get();
        self::assertCount(3, $noticeIntents);
        $notices = $noticeIntents->map(static fn (object $row): array => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification'])->all();
        self::assertSame([
            '65000000-0000-0000-0000-000000000008',
            '65000000-0000-0000-0000-000000000004',
            '65000000-0000-0000-0000-000000000005',
        ], collect($notices)->pluck('recipient_account_id')->sort()->values()->all());
        self::assertNotContains(self::CONSULTANT_ACCOUNT_ID, collect($notices)->pluck('recipient_account_id')->all());
        self::assertSame([$workflow->event_id], collect($notices)->pluck('source_event_key')->unique()->values()->all());
        self::assertSame(3, collect($notices)->pluck('recipient_account_id')->unique()->count());
        foreach ($notices as $notice) {
            self::assertSame(self::PROJECT_ID, $notice['project_id']);
            self::assertSame(self::CONTRACT_ID, $notice['contract_id']);
            self::assertSame(1, $notice['contract_business_version']);
            self::assertSame(['record_type' => 'site.inspection-grade', 'record_id' => $decision->id, 'business_version' => 1], $notice['source']);
            self::assertSame(['record_id' => $ncr->id, 'business_version' => 1], $notice['ncr']);
            self::assertSame('site.ncr.read', $notice['required_permission_id']);
            self::assertSame('open', $notice['record_state']);
            self::assertStringNotContainsString('Grade D defect requires NCR.', json_encode($notice, JSON_THROW_ON_ERROR));
            self::assertStringNotContainsString($consultantPhotoId, json_encode($notice, JSON_THROW_ON_ERROR));
        }
        self::assertSame('execution-resident-engineer', collect($notices)->firstWhere('recipient_account_id', '65000000-0000-0000-0000-000000000008')['recipient_role']);
        self::assertSame('contractor-site-manager', collect($notices)->firstWhere('recipient_account_id', '65000000-0000-0000-0000-000000000005')['recipient_role']);
        self::assertSame('owner-project-manager', collect($notices)->firstWhere('recipient_account_id', '65000000-0000-0000-0000-000000000004')['recipient_role']);
        self::assertSame(0, DB::table('site_accepted_quantities')->count());
    }

    public function test_grade_d_replays_only_the_exact_command_and_keeps_decision_and_ncr_immutable(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000061', '89000000-0000-0000-0000-000000000061');
        $payload = $this->gradeDPayload('88000000-0000-0000-0000-000000000061');
        $headers = $this->gradeDHeaders('grade-d-replay-01');

        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)->assertCreated();
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', [...$payload, 'reason' => 'Changed reason'], $headers)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, $headers)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('site_inspection_grade_d_decisions')->count());
        self::assertSame(1, DB::table('site_ncrs')->count());

        $ncrId = (string) DB::table('site_ncrs')->value('id');
        $this->expectException(QueryException::class);
        DB::table('site_ncrs')->where('id', $ncrId)->update(['reason' => 'Rewritten NCR']);
    }

    public function test_grade_d_notice_materialization_rechecks_revocation_and_deduplicates_each_recipient(): void
    {
        $this->seedClaimableSiteInspection(handoverCreatedBy: '65000000-0000-0000-0000-000000000008');
        $this->residentEngineerUser();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->grantGradeDNoticeReadAuthority('65000000-0000-0000-0000-000000000008');
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000093', '89000000-0000-0000-0000-000000000093');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000093'),
            $this->gradeDHeaders('grade-d-notice-revocation-01'),
        )->assertCreated();

        $decisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $workflowEventId = (string) DB::table('outbox_messages')->where('aggregate_id', $decisionId)
            ->where('event_type', 'workflow.transition.committed')->value('event_id');
        $ownerIntent = DB::table('outbox_messages')->where('aggregate_id', $decisionId)
            ->where('event_type', 'communications.in-app.requested')->get()->first(
                static fn (object $row): bool => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification']['recipient_account_id'] === '65000000-0000-0000-0000-000000000004',
            );
        self::assertNotNull($ownerIntent);
        $ownerIntentEventId = (string) $ownerIntent->event_id;
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000041')->update(['status' => 'revoked', 'revoked_at' => now()]);

        Artisan::call('outbox:relay');

        self::assertSame(2, DB::table('site_notifications')->where('source_record_id', $decisionId)->whereIn('recipient_customer_account_id', [
            '65000000-0000-0000-0000-000000000008', '65000000-0000-0000-0000-000000000005',
        ])->count());
        self::assertSame(0, DB::table('site_notifications')->where('source_record_id', $decisionId)->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000004')->count());
        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $ownerIntentEventId, 'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);

        $recipient = '65000000-0000-0000-0000-000000000008';
        $notice = DB::table('site_notifications')->where('source_record_id', $decisionId)->where('recipient_customer_account_id', $recipient)->first();
        self::assertNotNull($notice);
        app(RecordSiteNotification::class)->record($workflowEventId, $recipient, self::PROJECT_ID, self::CONTRACT_ID,
            'returned', 'A Grade D NCR was recorded.', $notice->target_path, 'site.ncr.read', true, 'Structural', now(),
            ['record_type' => 'site.inspection-grade', 'record_id' => $decisionId, 'business_version' => 1], 'grade-d-ncr-recorded');
        self::assertSame(1, DB::table('site_notifications')->where('source_record_id', $decisionId)->where('recipient_customer_account_id', $recipient)->count());
    }

    public function test_designated_owner_can_read_only_a_current_generic_grade_d_outcome_notice(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->grantGradeDNoticeReadAuthority();
        $ownerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'user_id' => $ownerUser->id,
        ]);
        $photoId = '88000000-0000-0000-0000-000000000096';
        $photoEvidenceId = '89000000-0000-0000-0000-000000000096';
        $this->seedConsultantInspectionPhoto($photoId, $photoEvidenceId);

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload($photoId),
            $this->gradeDHeaders('grade-d-owner-outcome-notice-01'),
        )->assertCreated();

        $decisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $intentRow = DB::table('outbox_messages')->where('aggregate_id', $decisionId)
            ->where('event_type', 'communications.in-app.requested')->get()->first(
                static fn (object $row): bool => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification']['recipient_account_id'] === '65000000-0000-0000-0000-000000000004',
            );
        self::assertNotNull($intentRow);
        $intent = json_decode((string) $intentRow->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification'];
        self::assertSame('owner-project-manager', $intent['recipient_role']);
        self::assertSame('grade-d-ncr-recorded', $intent['system_notice_code']);
        self::assertSame('A Grade D NCR was recorded.', $intent['title']);
        self::assertSame([
            'record_type' => 'site.inspection-grade',
            'record_id' => $decisionId,
            'business_version' => 1,
        ], $intent['source']);
        self::assertSame([
            'source_event_key', 'recipient_account_id', 'recipient_role', 'project_id', 'contract_id',
            'contract_business_version', 'source', 'ncr', 'category', 'title', 'system_notice_code',
            'target_path', 'required_permission_id', 'requires_execution_appointment', 'discipline', 'record_state',
        ], array_keys($intent));
        self::assertSame(['record_id' => DB::table('site_ncrs')->where('grade_d_decision_id', $decisionId)->value('id'), 'business_version' => 1], $intent['ncr']);
        self::assertArrayNotHasKey('reason', $intent);
        self::assertArrayNotHasKey('evidence', $intent);
        self::assertArrayNotHasKey('quantity', $intent);
        self::assertArrayNotHasKey('amount', $intent);
        self::assertArrayNotHasKey('payment', $intent);
        self::assertStringNotContainsString('Grade D defect requires NCR.', json_encode($intent, JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString($photoId, json_encode($intent, JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString($photoEvidenceId, json_encode($intent, JSON_THROW_ON_ERROR));

        Artisan::call('outbox:relay');
        $notice = DB::table('site_notifications')->where('source_record_id', $decisionId)
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000004')->first();
        self::assertNotNull($notice);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notice->id)
            ->assertJsonPath('data.items.0.systemNoticeCode', 'grade-d-ncr-recorded');

        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 2]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 1]);

        $replacementOwnerAccountId = '65000000-0000-0000-0000-000000000044';
        $replacementOwnerUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $replacementOwnerAccountId,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Replacement Owner PM',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $replacementOwnerAccountId,
            'user_id' => $replacementOwnerUser->id,
        ]);
        $replacementOwnerGrant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000041')->replicate();
        $replacementOwnerGrant->id = '95000000-0000-0000-0000-000000000044';
        $replacementOwnerGrant->customer_account_id = $replacementOwnerAccountId;
        $replacementOwnerGrant->save();

        $handoverRevision = DB::table('contract_site_handover_revisions')
            ->where('id', '83000000-0000-0000-0000-000000000002')->first();
        self::assertNotNull($handoverRevision);
        $replacementHandoverRevisionId = '83000000-0000-0000-0000-000000000003';
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $replacementHandoverRevisionId,
            'handover_id' => $handoverRevision->handover_id,
            'contract_id' => $handoverRevision->contract_id,
            'project_id' => $handoverRevision->project_id,
            'business_version' => 2,
            'contract_business_version' => $handoverRevision->contract_business_version,
            'inspection_date' => $handoverRevision->inspection_date,
            'effective_date' => $handoverRevision->effective_date,
            'site_conditions' => $handoverRevision->site_conditions,
            'constraints' => $handoverRevision->constraints,
            'observations' => $handoverRevision->observations,
            'designated_owner_project_manager_id' => $replacementOwnerAccountId,
            'designated_contractor_site_manager_id' => $handoverRevision->designated_contractor_site_manager_id,
            'created_by_customer_account_id' => $handoverRevision->created_by_customer_account_id,
            'attachment_evidence_refs' => $handoverRevision->attachment_evidence_refs,
            'command_id' => 'handover-owner-replacement-test-01',
            'command_fingerprint' => str_repeat('e', 64),
            'created_at' => now(),
        ]);
        foreach (DB::table('contract_site_handover_signatures')
            ->where('handover_revision_id', $handoverRevision->id)->get() as $index => $signature) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('84000000-0000-0000-0000-%012d', $index + 11),
                'handover_revision_id' => $replacementHandoverRevisionId,
                'handover_business_version' => 2,
                'actor_customer_account_id' => $signature->role_id === 'owner-project-manager'
                    ? $replacementOwnerAccountId : $signature->actor_customer_account_id,
                'company_id' => $signature->company_id,
                'role_id' => $signature->role_id,
                'recorded_at' => now(),
                'command_id' => 'handover-owner-replacement-signature-test-'.$index,
                'command_fingerprint' => str_repeat('f', 64),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
            'required_handover_ref' => json_encode([
                'recordType' => 'site-handover',
                'recordId' => $handoverRevision->handover_id,
                'businessVersion' => 2,
            ], JSON_THROW_ON_ERROR),
        ]);

        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        Passport::actingAs($replacementOwnerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.items', []);

        Passport::actingAs($ownerUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000041')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertNotFound();
    }

    public function test_grade_d_notice_is_suppressed_after_closure_and_hidden_from_an_existing_inbox(): void
    {
        $this->seedClaimableSiteInspection(handoverCreatedBy: '65000000-0000-0000-0000-000000000008');
        $residentEngineer = $this->residentEngineerUser();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->grantGradeDNoticeReadAuthority('65000000-0000-0000-0000-000000000008');
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000094', '89000000-0000-0000-0000-000000000094');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000094'),
            $this->gradeDHeaders('grade-d-notice-closed-01'),
        )->assertCreated();

        $gradeDecisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $ncr = DB::table('site_ncrs')->where('grade_d_decision_id', $gradeDecisionId)->first();
        self::assertNotNull($ncr);
        $workflow = DB::table('outbox_messages')->where('aggregate_id', $gradeDecisionId)
            ->where('event_type', 'workflow.transition.committed')->first();
        self::assertNotNull($workflow);
        $residentIntent = DB::table('outbox_messages')->where('aggregate_id', $gradeDecisionId)
            ->where('event_type', 'communications.in-app.requested')->get()->first(
                static fn (object $row): bool => json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification']['recipient_account_id'] === '65000000-0000-0000-0000-000000000008',
            );
        self::assertNotNull($residentIntent);
        $intent = json_decode((string) $residentIntent->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification'];
        self::assertSame('grade-d-ncr-recorded', $intent['system_notice_code']);
        app(RecordSiteNotification::class)->record(
            $intent['source_event_key'], $intent['recipient_account_id'], $intent['project_id'], $intent['contract_id'],
            $intent['category'], $intent['title'], $intent['target_path'], $intent['required_permission_id'],
            $intent['requires_execution_appointment'], $intent['discipline'], now(), $intent['source'], $intent['system_notice_code'],
        );
        $persistedNotice = DB::table('site_notifications')->where('source_record_id', $gradeDecisionId)
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000008')->first();
        self::assertNotNull($persistedNotice);
        self::assertContains($persistedNotice->id, array_column(app(ListSiteNotifications::class)->list($residentEngineer, self::CONTRACT_ID)['items'], 'id'));

        $responseId = '86000000-0000-0000-0000-000000000094';
        DB::table('site_grade_d_ncr_responses')->insert([
            'id' => $responseId, 'ncr_id' => $ncr->id, 'action_taken' => 'Synthetic closure source.',
            'completed_at' => now(), 'submitted_at' => now(), 'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'submitted_by_customer_account_id' => '65000000-0000-0000-0000-000000000005', 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
            'business_version' => 1, 'created_at' => now(),
        ]);
        DB::table('site_grade_d_ncr_decisions')->insert([
            'id' => '86000000-0000-0000-0000-000000000095', 'ncr_id' => $ncr->id, 'response_id' => $responseId,
            'response_business_version' => 1, 'decision' => 'closed', 'reason' => 'Synthetic closure source.',
            'further_instructions' => null, 'redo_inspection_request_id' => null, 'redo_inspection_business_version' => null,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'decided_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'decided_by_company_id' => self::CONSULTANT_COMPANY_ID, 'business_version' => 1, 'decided_at' => now(), 'created_at' => now(),
        ]);

        Artisan::call('outbox:relay');

        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $residentIntent->event_id, 'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);
        $afterClose = app(ListSiteNotifications::class)->list($residentEngineer, self::CONTRACT_ID);
        self::assertNotContains($persistedNotice->id, array_column($afterClose['items'], 'id'));
        self::assertSame(1, DB::table('site_notifications')->where('id', $persistedNotice->id)->count());
    }

    public function test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000062', '89000000-0000-0000-0000-000000000062');
        $grade = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000062'),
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
        $responseNotification = DB::table('site_notifications')
            ->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('required_permission_id', 'site.ir.grade-d')
            ->first();
        self::assertNotNull($responseNotification);
        self::assertSame('approved', $responseNotification->category);
        self::assertSame(1, (int) $responseNotification->requires_execution_appointment);
        self::assertSame('site.ncr-response', $responseNotification->source_record_type);
        self::assertSame($responseId, $responseNotification->source_record_id);
        self::assertSame(1, (int) $responseNotification->source_business_version);
        self::assertSame(
            '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
            $responseNotification->target_path,
        );
        $engineerInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertContains($responseNotification->id, array_column($engineerInbox['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['role_id' => 'execution-resident-engineer']);
        $wrongRoleEngineerInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertNotContains($responseNotification->id, array_column($wrongRoleEngineerInbox['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['role_id' => 'execution-site-engineer']);
        $workflow = DB::table('outbox_messages')->where('event_type', 'workflow.transition.committed')->where('aggregate_id', $responseId)->where('aggregate_type', 'site.ncr-response')->first();
        $notificationIntent = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_id', $responseId)->where('aggregate_type', 'site.ncr-response')->first();
        self::assertNotNull($workflow);
        self::assertNotNull($notificationIntent);
        $intentPayload = json_decode((string) $notificationIntent->payload, true, 512, JSON_THROW_ON_ERROR);
        $intent = $intentPayload['in_app_notification'];
        $intentKeys = array_keys($intent);
        sort($intentKeys);
        self::assertSame(['category', 'contract_business_version', 'contract_id', 'discipline', 'ncr', 'project_id', 'recipient_account_id', 'record_state', 'required_permission_id', 'requires_execution_appointment', 'source', 'source_event_key', 'system_notice_code', 'target_path', 'title'], $intentKeys);
        self::assertSame('grade-d-ncr-response-submitted', $intent['system_notice_code']);
        self::assertSame($workflow->event_id, $intent['source_event_key']);
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, $intent['recipient_account_id']);
        self::assertSame(self::PROJECT_ID, $intent['project_id']);
        self::assertSame(self::CONTRACT_ID, $intent['contract_id']);
        self::assertSame(1, $intent['contract_business_version']);
        self::assertSame(['record_type' => 'site.ncr-response', 'record_id' => $responseId, 'business_version' => 1], $intent['source']);
        self::assertSame(['record_id' => $ncrId, 'business_version' => 1], $intent['ncr']);
        self::assertSame('approved', $intent['category']);
        self::assertSame('A Contractor response was submitted for your Grade D NCR.', $intent['title']);
        self::assertSame($responseNotification->target_path, $intent['target_path']);
        self::assertSame('site.ir.grade-d', $intent['required_permission_id']);
        self::assertTrue($intent['requires_execution_appointment']);
        self::assertSame('Structural', $intent['discipline']);
        self::assertSame('rejected', $intent['record_state']);
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $responseId)->where('aggregate_type', 'site.ncr-response')->count());
        self::assertSame(hash('sha256', implode('|', [$workflow->event_id, self::CONSULTANT_ACCOUNT_ID])), $responseNotification->dedupe_key);
        self::assertStringNotContainsString($payload['actionTaken'], json_encode($intentPayload, JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString($fileVersionId, json_encode($intentPayload, JSON_THROW_ON_ERROR));

        $alternateEngineerId = '65000000-0000-0000-0000-000000000098';
        $alternateEngineerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => $alternateEngineerId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic alternate engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $alternateEngineerId, 'user_id' => $alternateEngineerUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000098', 'customer_account_id' => $alternateEngineerId, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-site-engineer', 'permission_ids' => ['site.ir.grade-d'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['rejected']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => '2026-10-26 10:00:00', 'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('site_notifications')->where('id', $responseNotification->id)->update(['recipient_customer_account_id' => $alternateEngineerId]);
        $alternateInbox = app(ListSiteNotifications::class)->list($alternateEngineerUser, self::CONTRACT_ID);
        self::assertNotContains($responseNotification->id, array_column($alternateInbox['items'], 'id'));

        $misdirectedIntent = $intentPayload;
        $misdirectedIntent['in_app_notification']['recipient_account_id'] = $alternateEngineerId;
        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            (string) $notificationIntent->event_id, (string) $notificationIntent->event_type, (int) $notificationIntent->schema_version,
            (string) $notificationIntent->aggregate_type, (string) $notificationIntent->aggregate_id, $notificationIntent->scope_company_id,
            $notificationIntent->scope_project_id, $misdirectedIntent, now()->toISOString(), 0,
        ));
        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $notificationIntent->event_id, 'recipient_customer_account_id' => $alternateEngineerId,
            'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame(1, DB::table('site_notifications')->where('source_record_id', $responseId)->count());
        DB::table('site_notifications')->where('id', $responseNotification->id)->update(['recipient_customer_account_id' => self::CONSULTANT_ACCOUNT_ID]);

        app(RecordSiteNotification::class)->record(
            $intent['source_event_key'], $intent['recipient_account_id'], $intent['project_id'], $intent['contract_id'],
            $intent['category'], $intent['title'], $intent['target_path'], $intent['required_permission_id'],
            $intent['requires_execution_appointment'], $intent['discipline'], now(), $intent['source'], $intent['system_notice_code'],
        );
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)->where('source_record_id', $responseId)->count());
        $consultantInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertSame('ready', $consultantInbox['status']);
        self::assertSame($responseNotification->id, $consultantInbox['items'][0]['id']);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $payload, $headers)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', [...$payload, 'actionTaken' => 'Changed action.'], $headers)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', [...$payload, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => '86000000-0000-0000-0000-000000000063', 'businessVersion' => 1]], ['Idempotency-Key' => 'grade-d-response-second', 'If-Match' => '"1"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000008')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        Passport::actingAs($managerUser);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:respond', $payload, $headers)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_grade_d_ncr_commands')->where('command_id', 'grade-d-response-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.respond')->where('record_id', $responseId)->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $responseId)->where('aggregate_type', 'site.ncr-response')->count());
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000008')->update([
            'status' => 'active', 'revoked_at' => null, 'permission_ids' => ['site.ncr.respond'],
        ]);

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
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length');
        self::assertStringContainsString('private', (string) $downloadedGradeDEvidence->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $downloadedGradeDEvidence->headers->get('Cache-Control'));
        $gradeDEvidenceBytes = $downloadedGradeDEvidence->streamedContent();
        self::assertNotSame('', $gradeDEvidenceBytes);
        self::assertSame((string) strlen($gradeDEvidenceBytes), $downloadedGradeDEvidence->headers->get('Content-Length'));
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.completed')->where('record_id', $ncrId)->count());
        $this->assertUnstatableSiteStreamUnavailable(
            '/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/responses/'.$responseId.'/evidence/'.$fileVersionId,
            $ncrId, 'site.grade-d-ncr.evidence.download.started', 'site.grade-d-ncr.evidence.download.completed',
            'EVIDENCE_UNAVAILABLE', $gradeDEvidenceBytes, 'repair-proof.jpg',
        );

        $rivalCompanyId = '65000000-0000-0000-0000-000000000076';
        $rivalAccountId = '65000000-0000-0000-0000-000000000077';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000076', 'customer_account_id' => $rivalAccountId, 'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.respond'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($rivalUser);
        $rivalEvidence = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/grade-d-ncrs/'.$ncrId.'/responses/'.$responseId.'/evidence/'.$fileVersionId);
        $rivalEvidence->assertNotFound();
        self::assertNull($rivalEvidence->headers->get('Content-Disposition'));
        self::assertNull($rivalEvidence->headers->get('Content-Length'));
        foreach ([$ncrId, $responseId, $fileVersionId, $gradeDEvidenceBytes] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $rivalEvidence->getContent());
        }
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.evidence.download.completed')->where('record_id', $ncrId)->count());

        Passport::actingAs($managerUser);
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
        $returnedNcrNotification = DB::table('site_notifications')
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000008')
            ->where('category', 'returned')
            ->where('required_permission_id', 'site.ncr.respond')
            ->first();
        self::assertNotNull($returnedNcrNotification);
        self::assertSame(0, (int) $returnedNcrNotification->requires_execution_appointment);
        self::assertSame('site.ncr-decision', $returnedNcrNotification->source_record_type);
        self::assertSame('86000000-0000-0000-0000-000000000064', $returnedNcrNotification->source_record_id);
        self::assertSame(1, (int) $returnedNcrNotification->source_business_version);
        self::assertSame(
            '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
            $returnedNcrNotification->target_path,
        );
        $managerAccount = app(CurrentCustomerAuthority::class)->customerAccountFor($managerUser);
        self::assertSame('65000000-0000-0000-0000-000000000008', $managerAccount?->id);
        self::assertTrue(app(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            '65000000-0000-0000-0000-000000000008', 'site.ncr.respond', ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
            AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: 'Structural', recordState: 'open',
        )));
        $notificationContract = app(SiteContractSourceReader::class)->contractForSite(self::CONTRACT_ID);
        self::assertSame('Active', $notificationContract?->state);
        self::assertSame('Available', $notificationContract?->siteActivation);
        $contractorInbox = app(ListSiteNotifications::class)->list($managerUser, self::CONTRACT_ID);
        self::assertSame('ready', $contractorInbox['status']);
        self::assertContains($returnedNcrNotification->id, array_column($contractorInbox['items'], 'id'));
        $notificationService = app(ListSiteNotifications::class);
        self::assertSame(['status' => 'ready', 'changedCount' => 1], $notificationService->markAllRead($managerUser, self::CONTRACT_ID));
        self::assertSame(0, $notificationService->list($managerUser, self::CONTRACT_ID)['unreadCount']);
        self::assertSame(['status' => 'ready', 'mutedCategories' => ['returned']], $notificationService->updatePreferences($managerUser, self::CONTRACT_ID, ['returned']));
        DB::table('site_notifications')->where('id', $returnedNcrNotification->id)->update(['source_business_version' => 2]);
        self::assertNotContains($returnedNcrNotification->id, array_column($notificationService->list($managerUser, self::CONTRACT_ID)['items'], 'id'));
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [...$reviewPayload, 'reason' => 'Changed review'], $reviewHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $reviewDecisionId = DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->value('id');
        self::assertNotNull($reviewDecisionId);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', $reviewPayload, $reviewHeaders)
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_grade_d_ncr_commands')->where('command_id', 'grade-d-review-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.grade-d-ncr.review')->where('record_id', $reviewDecisionId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr-decision')->where('aggregate_id', $reviewDecisionId)->count());
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'active', 'revoked_at' => null,
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-d', 'site.ncr.close'],
        ]);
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
        $staleResponseClose = $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [
            ...$reviewPayload,
            'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => '86000000-0000-0000-0000-000000000076', 'businessVersion' => 2],
            'decision' => 'closed',
            'reason' => 'A submitted redo must use the latest Contractor response.',
            'furtherInstructions' => '',
            'redoInspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 3],
        ], ['Idempotency-Key' => 'grade-d-close-stale-response', 'If-Match' => '"1"']);
        $staleResponseClose->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        self::assertDatabaseMissing('site_grade_d_ncr_decisions', ['id' => '86000000-0000-0000-0000-000000000076']);
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.canClose', true)
            ->assertJsonPath('data.ncr.redoInspectionRef.recordId', $redoId);
        $this->postJson('/api/v1/site/grade-d-ncrs/'.$ncrId.'/commands:review', [
            ...$reviewPayload,
            'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2],
            'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => '86000000-0000-0000-0000-000000000072', 'businessVersion' => 2],
            'decision' => 'closed',
            'reason' => '   ',
            'furtherInstructions' => '',
            'redoInspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $redoId, 'businessVersion' => 3],
        ], ['Idempotency-Key' => 'grade-d-close-blank-reason', 'If-Match' => '"1"'])->assertStatus(400);
        self::assertSame(1, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        $eligibleQuantitiesBeforeNcrClose = app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1);
        self::assertCount(1, $eligibleQuantitiesBeforeNcrClose, 'The accepted Grade A redo quantity must exist before NCR closure.');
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
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonCount(2, 'data.ncr.responseHistory')
            ->assertJsonPath('data.ncr.responseHistory.0.ref.recordId', $responseId)
            ->assertJsonPath('data.ncr.responseHistory.0.ref.businessVersion', 1)
            ->assertJsonPath('data.ncr.responseHistory.0.evidenceFileVersionIds.0', $fileVersionId)
            ->assertJsonPath('data.ncr.responseHistory.1.ref.recordId', $secondResponseId)
            ->assertJsonPath('data.ncr.responseHistory.1.ref.businessVersion', 2)
            ->assertJsonPath('data.ncr.responseHistory.1.evidenceFileVersionIds.0', $secondFileVersionId)
            ->assertJsonCount(2, 'data.ncr.decisionHistory')
            ->assertJsonPath('data.ncr.decisionHistory.0.responseRef.recordId', $responseId)
            ->assertJsonPath('data.ncr.decisionHistory.0.decision', 'further-instructions')
            ->assertJsonPath('data.ncr.decisionHistory.1.responseRef.recordId', $secondResponseId)
            ->assertJsonPath('data.ncr.decisionHistory.1.decision', 'closed')
            ->assertJsonPath('data.ncr.decisionHistory.1.redoInspectionRef.recordId', $redoId);
        $closedNcrNotification = DB::table('site_notifications')
            ->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000008')
            ->where('category', 'approved')
            ->where('required_permission_id', 'site.ncr.respond')
            ->first();
        self::assertNotNull($closedNcrNotification);
        self::assertSame(
            '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
            $closedNcrNotification->target_path,
        );
        $closedContractorInbox = app(ListSiteNotifications::class)->list($managerUser, self::CONTRACT_ID);
        self::assertSame('ready', $closedContractorInbox['status']);
        self::assertContains($closedNcrNotification->id, array_column($closedContractorInbox['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000008')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $revokedContractorInbox = app(ListSiteNotifications::class)->list($managerUser, self::CONTRACT_ID);
        self::assertSame('inaccessible', $revokedContractorInbox['status']);
        self::assertSame([], $revokedContractorInbox['items']);
        self::assertSame(1, DB::table('site_notifications')->where('id', $closedNcrNotification->id)->count());
        $this->getJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ncr.state', 'closed')->assertJsonPath('data.ncr.canClose', false)
            ->assertJsonPath('data.ncr.acceptedQuantityRef.recordId', $gradeA->json('data.accepted_quantity_ref.recordId'));
        self::assertSame(2, DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->count());
        self::assertSame('closed', DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->orderByDesc('business_version')->value('decision'));
        self::assertSame(1, DB::table('site_accepted_quantities')->count());
        self::assertEquals(
            $eligibleQuantitiesBeforeNcrClose,
            app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1),
            'Grade D NCR closure may reference the accepted Grade A redo quantity but must not change Payment eligibility.',
        );
        $closeEvent = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', '86000000-0000-0000-0000-000000000072')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.grade-d-ncr.close', $closeEvent['payload']['transition']);
        self::assertSame($gradeA->json('data.accepted_quantity_ref.recordId'), $closeEvent['payload']['acceptedQuantityRef']['recordId']);
        self::assertSame(json_decode((string) DB::table('site_inspection_grade_ab_decisions')->where('inspection_request_id', $redoId)->value('inspection_photo_evidence_refs'), true, 512, JSON_THROW_ON_ERROR), $closeEvent['payload']['evidenceRefs']);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $revokedConsultantInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertSame('inaccessible', $revokedConsultantInbox['status']);
        self::assertSame([], $revokedConsultantInbox['items']);
        self::assertSame(1, DB::table('site_notifications')->where('id', $responseNotification->id)->count());
        $closedDecisionId = (string) DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->where('business_version', 2)->value('id');
        foreach ([
            [
                'table' => 'site_grade_d_ncr_responses',
                'id' => $secondResponseId,
                'update' => fn () => DB::table('site_grade_d_ncr_responses')->where('id', $secondResponseId)->update(['action_taken' => 'Replacement Grade D response is prohibited.']),
                'delete' => fn () => DB::table('site_grade_d_ncr_responses')->where('id', $secondResponseId)->delete(),
            ],
            [
                'table' => 'site_grade_d_ncr_decisions',
                'id' => $closedDecisionId,
                'update' => fn () => DB::table('site_grade_d_ncr_decisions')->where('id', $closedDecisionId)->update(['reason' => 'Replacement Grade D closure reason is prohibited.']),
                'delete' => fn () => DB::table('site_grade_d_ncr_decisions')->where('id', $closedDecisionId)->delete(),
            ],
        ] as $historyRecord) {
            foreach (['update', 'delete'] as $mutationType) {
                try {
                    $historyRecord[$mutationType]();
                    self::fail('Grade D NCR response and decision history must reject mutation and deletion.');
                } catch (QueryException $exception) {
                    // Database immutability triggers preserve the exact response and decision versions.
                    self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
                }
            }
            self::assertSame(1, DB::table($historyRecord['table'])->where('id', $historyRecord['id'])->count());
        }
    }

    public function test_contractor_can_submit_a_redo_inspection_explicitly_linked_to_its_grade_d_ncr(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000066', '89000000-0000-0000-0000-000000000066');
        $grade = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000066'),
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
            ->assertJsonPath('data.linked_ncr_ref.recordId', $ncrId)
            ->assertJsonPath('data.inspection_number', 1);

        $redo = DB::table('site_inspection_requests')->where('id', $targetId)->first();
        self::assertSame(1, (int) $redo->inspection_number);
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
            $this->gradeDPayload('88000000-0000-0000-0000-000000000069'),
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

        $staleDrawingPin = $payload;
        $staleDrawingPin['drawingRef']['businessVersion'] = 1;
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $staleDrawingPin, $this->gradeCHeaders('grade-c-stale-drawing-pin-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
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

    public function test_resident_engineer_can_append_an_uphold_decision_to_an_exact_grade_dispute(): void
    {
        $this->createGradeCCorrection('88000000-0000-0000-0000-000000000199', '89000000-0000-0000-0000-000000000199');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $decisionId = (string) DB::table('site_inspection_grade_c_decisions')->value('id');
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload($decisionId, 3), ['Idempotency-Key' => 'grade-dispute-adjudication-intake-01'])->assertCreated();
        $dispute = DB::table('site_grade_disputes')->first();
        self::assertNotNull($dispute);

        Passport::actingAs($this->consultantUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ir.dispute.review'],
        ]);
        $payload = [
            'target' => ['recordType' => 'grade-dispute', 'recordId' => $dispute->id, 'businessVersion' => 1],
            'sourceRef' => ['recordType' => 'inspection-grade', 'recordId' => $decisionId, 'businessVersion' => 1],
            'outcome' => 'upheld', 'reason' => 'The submitted evidence does not change the observed grade.',
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000002'],
        ];
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', [...$payload, 'outcome' => 'rejected'],
            ['Idempotency-Key' => 'grade-dispute-invalid-review-01'])->assertBadRequest();
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', [...$payload, 'evidenceFileVersionIds' => []],
            ['Idempotency-Key' => 'grade-dispute-missing-review-evidence-01'])->assertBadRequest();
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['scope_contract_id' => self::FOREIGN_CONTRACT_ID]);
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', $payload,
            ['Idempotency-Key' => 'grade-dispute-wrong-contract-review-01'])->assertForbidden();
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['scope_contract_id' => self::CONTRACT_ID]);
        $stalePayload = $payload;
        $stalePayload['target']['businessVersion'] = 2;
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', $stalePayload,
            ['Idempotency-Key' => 'grade-dispute-stale-review-01'])->assertStatus(409);
        $review = $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', $payload,
            ['Idempotency-Key' => 'grade-dispute-re-review-01'])->assertCreated()->assertJsonPath('data.outcome', 'committed');
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', $payload,
            ['Idempotency-Key' => 'grade-dispute-re-review-01'])->assertOk()->assertJsonPath('data.outcome', 'historical-result');

        $notice = DB::table('site_notifications')->where('source_record_id', $review->json('data.record_ref.recordId'))->first();
        self::assertNotNull($notice);
        self::assertSame('site.grade-dispute-action', $notice->source_record_type);
        self::assertSame(1, (int) $notice->source_business_version);
        Passport::actingAs($this->contractorUser);
        self::assertContains($notice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 2]);
        self::assertNotContains($notice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $notice->id)->update(['source_business_version' => 1]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['rejected']],
        ]);
        self::assertNotContains($notice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required']],
        ]);
        $reviewAction = (array) DB::table('site_grade_dispute_actions')->where('id', $review->json('data.record_ref.recordId'))->first();
        foreach ([
            ['id' => '86000000-0000-0000-0000-000000000299', 'command' => 'grade-dispute-corrupt-source-type-01', 'sourceType' => 'site-grade-dispute-action', 'sourceId' => $decisionId, 'sourceVersion' => 1, 'sequence' => 2],
            ['id' => '86000000-0000-0000-0000-000000000302', 'command' => 'grade-dispute-corrupt-source-id-01', 'sourceType' => 'inspection-grade', 'sourceId' => '86000000-0000-0000-0000-000000000298', 'sourceVersion' => 1, 'sequence' => 3],
            ['id' => '86000000-0000-0000-0000-000000000303', 'command' => 'grade-dispute-corrupt-source-version-01', 'sourceType' => 'inspection-grade', 'sourceId' => $decisionId, 'sourceVersion' => 99, 'sequence' => 4],
        ] as $variant) {
            $corruptAction = $reviewAction;
            $corruptAction['id'] = $variant['id'];
            $corruptAction['source_record_type'] = $variant['sourceType'];
            $corruptAction['source_record_id'] = $variant['sourceId'];
            $corruptAction['source_business_version'] = $variant['sourceVersion'];
            $corruptAction['timeline_sequence'] = $variant['sequence'];
            $corruptAction['command_id'] = $variant['command'];
            DB::table('site_grade_dispute_actions')->insert($corruptAction);
            app(RecordSiteNotification::class)->record(
                'site-grade-dispute:'.$variant['command'],
                '65000000-0000-0000-0000-000000000007',
                self::PROJECT_ID,
                self::CONTRACT_ID,
                'returned',
                'Grade dispute decision recorded',
                '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
                'site.ir.dispute',
                false,
                'Structural',
                now(),
                ['record_type' => 'site.grade-dispute-action', 'record_id' => $corruptAction['id'], 'business_version' => 1],
            );
            $corruptNotice = DB::table('site_notifications')->where('source_record_id', $corruptAction['id'])->first();
            self::assertNotNull($corruptNotice);
            self::assertNotContains($corruptNotice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        }
        $versionMismatchedDispute = (array) DB::table('site_grade_disputes')->where('id', $dispute->id)->first();
        $versionMismatchedDispute['id'] = '86000000-0000-0000-0000-000000000300';
        $versionMismatchedDispute['original_decision_business_version'] = 2;
        DB::table('site_grade_disputes')->insert($versionMismatchedDispute);
        $versionMismatchedAction = $reviewAction;
        $versionMismatchedAction['id'] = '86000000-0000-0000-0000-000000000301';
        $versionMismatchedAction['grade_dispute_id'] = $versionMismatchedDispute['id'];
        $versionMismatchedAction['source_record_type'] = 'inspection-grade';
        $versionMismatchedAction['source_record_id'] = $decisionId;
        $versionMismatchedAction['source_business_version'] = 2;
        $versionMismatchedAction['command_id'] = 'grade-dispute-corrupt-resolved-version-01';
        DB::table('site_grade_dispute_actions')->insert($versionMismatchedAction);
        app(RecordSiteNotification::class)->record(
            'site-grade-dispute:corrupt-resolved-version-01',
            '65000000-0000-0000-0000-000000000007',
            self::PROJECT_ID,
            self::CONTRACT_ID,
            'returned',
            'Grade dispute decision recorded',
            '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
            'site.ir.dispute',
            false,
            'Structural',
            now(),
            ['record_type' => 'site.grade-dispute-action', 'record_id' => $versionMismatchedAction['id'], 'business_version' => 1],
        );
        $versionMismatchedNotice = DB::table('site_notifications')->where('source_record_id', $versionMismatchedAction['id'])->first();
        self::assertNotNull($versionMismatchedNotice);
        self::assertNotContains($versionMismatchedNotice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));

        self::assertSame(4, DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('decision_level', 're')->count());
        self::assertSame(1, DB::table('site_grade_dispute_actions')->where('command_id', 'grade-dispute-re-review-01')->count());
        self::assertNotNull($review->json('data.record_ref.recordId'));
        self::assertSame($decisionId, DB::table('site_grade_disputes')->value('original_decision_id'));
        self::assertSame('C', DB::table('site_grade_disputes')->value('original_grade'));
    }

    public function test_contractor_escalation_owner_final_decision_and_exact_dependent_release_are_linked_and_idempotent(): void
    {
        $dependentId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000198', '89000000-0000-0000-0000-000000000198');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $this->gradeDisputePayload((string) DB::table('site_inspection_grade_c_decisions')->value('id'), 3),
            ['Idempotency-Key' => 'grade-dispute-escalation-intake-01'])->assertCreated();
        $dispute = DB::table('site_grade_disputes')->first();
        self::assertNotNull($dispute);
        $paymentEligibilityBeforeReview = $this->capturePaymentEligibilitySnapshot();
        self::assertSame([], $paymentEligibilityBeforeReview['siteQuantities']);
        self::assertSame([], $paymentEligibilityBeforeReview['ipcOptions']);

        Passport::actingAs($this->consultantUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ir.dispute.review'],
        ]);
        $reviewPayload = $this->disputeActionPayload($dispute->id, $dispute->original_decision_id, 'inspection-grade', 'upheld', 'review');
        $review = $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review', $reviewPayload, ['Idempotency-Key' => 'grade-dispute-review-esc-01'])
            ->assertCreated()->assertJsonPath('data.operative_decision_ref.recordId', $dispute->original_decision_id);
        $reviewRef = $review->json('data.record_ref');
        self::assertEquals($paymentEligibilityBeforeReview, $this->capturePaymentEligibilitySnapshot());
        $this->getJson('/api/v1/site/grade-disputes/'.$dispute->id.'/history?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.operativeDecisionRef.recordType', 'inspection-grade')
            ->assertJsonPath('data.operativeDecisionRef.recordId', $dispute->original_decision_id);

        Passport::actingAs($this->contractorUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ir.dispute', 'site.ir.dispute.escalate'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required', 'rejected']],
        ]);
        $escalationPayload = $this->disputeActionPayload($dispute->id, $reviewRef['recordId'], 'site-grade-dispute-action', null, 'escalate');
        $escalation = $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:escalate', $escalationPayload,
            ['Idempotency-Key' => 'grade-dispute-escalate-01'])->assertCreated();
        $escalationRef = $escalation->json('data.record_ref');

        $owner = $this->actAsOwnerOutageAdministrator();
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update([
            'role_id' => 'owner-ceo', 'permission_ids' => json_encode(['site.ir.dispute.finalize', 'site.ir.dispute.release'], JSON_THROW_ON_ERROR),
        ]);
        self::assertSame('upheld', DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('decision_level', 're')->value('outcome'));
        self::assertSame(1, DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('action_type', 'escalate')->count());
        Passport::actingAs($owner);
        $finalPayload = $this->disputeActionPayload($dispute->id, $escalationRef['recordId'], 'site-grade-dispute-action', 'overturned', 'decide');
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update(['scope_contract_id' => self::FOREIGN_CONTRACT_ID]);
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:decide', $finalPayload,
            ['Idempotency-Key' => 'grade-dispute-owner-wrong-contract-01'])->assertForbidden();
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update(['scope_contract_id' => self::CONTRACT_ID]);
        $final = $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:decide', $finalPayload,
            ['Idempotency-Key' => 'grade-dispute-owner-final-01']);
        self::assertSame(201, $final->status(), $final->getContent());
        $final->assertJsonPath('data.operative_decision_ref.recordType', 'site-grade-dispute-action');
        $finalRef = $final->json('data.record_ref');
        $reviewAction = DB::table('site_grade_dispute_actions')->where('id', $reviewRef['recordId'])->first();
        self::assertNotNull($reviewAction);
        self::assertSame($dispute->id, $reviewAction->grade_dispute_id);
        self::assertSame('inspection-grade', $reviewAction->source_record_type);
        self::assertSame($dispute->original_decision_id, $reviewAction->source_record_id);
        self::assertSame((int) $dispute->original_decision_business_version, (int) $reviewAction->source_business_version);
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, $reviewAction->actor_customer_account_id);
        self::assertSame(self::CONSULTANT_COMPANY_ID, $reviewAction->actor_company_id);
        $finalAction = DB::table('site_grade_dispute_actions')->where('id', $finalRef['recordId'])->first();
        self::assertNotNull($finalAction);
        self::assertSame($dispute->id, $finalAction->grade_dispute_id);
        self::assertSame('site-grade-dispute-action', $finalAction->source_record_type);
        self::assertSame($escalationRef['recordId'], $finalAction->source_record_id);
        self::assertSame((int) $escalationRef['businessVersion'], (int) $finalAction->source_business_version);
        self::assertSame('65000000-0000-0000-0000-000000000004', $finalAction->actor_customer_account_id);
        self::assertSame(self::OWNER_COMPANY_ID, $finalAction->actor_company_id);
        self::assertEquals($paymentEligibilityBeforeReview, $this->capturePaymentEligibilitySnapshot());
        $escalationId = (string) DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('action_type', 'escalate')->value('id');
        self::assertSame($escalationId, DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('decision_level', 'owner')->value('prior_action_id'));
        $finalNotice = DB::table('site_notifications')->where('source_record_id', $finalRef['recordId'])->first();
        self::assertNotNull($finalNotice);
        self::assertSame('site.grade-dispute-action', $finalNotice->source_record_type);
        self::assertSame('grade-dispute-decision-recorded', $finalNotice->system_notice_code);
        Passport::actingAs($this->contractorUser);
        self::assertContains($finalNotice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $finalNotice->id)->update(['source_business_version' => 2]);
        self::assertNotContains($finalNotice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $finalNotice->id)->update(['source_business_version' => 1]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        self::assertNotContains($finalNotice->id, array_column(app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID)['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'active', 'revoked_at' => null]);

        $this->grantConsultantClaimAuthority();
        Passport::actingAs($this->consultantUser);
        $this->seedCorrectionEvidence($dependentId, '88000000-0000-0000-0000-000000000197', 'grade-dispute-dependent-resubmission');
        Passport::actingAs($this->contractorUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'role_id' => 'contractor-site-engineer', 'permission_ids' => ['site.ir.submit'],
        ]);
        $evidenceVersionCount = DB::table('controlled_file_versions')->where('owning_record_id', $dependentId)->count();
        $this->post('/api/v1/site/inspection-requests/'.$dependentId.'/correction-evidence', [
            'file' => UploadedFile::fake()->image('pre-release-correction.jpg', 1, 1),
        ], ['Idempotency-Key' => 'grade-dispute-dependent-upload-before-release-01'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RELEASE_REQUIRED');
        self::assertSame($evidenceVersionCount, DB::table('controlled_file_versions')->where('owning_record_id', $dependentId)->count());
        $correctionResubmission = $this->correctionResubmissionPayload($dependentId, '88000000-0000-0000-0000-000000000197');
        $this->postJson('/api/v1/site/inspection-requests/'.$dependentId.'/commands:resubmit-correction', $correctionResubmission,
            $this->correctionResubmissionHeaders('grade-dispute-dependent-resubmit-before-release-01'))
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RELEASE_REQUIRED');
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', $dependentId)->value('state'));
        self::assertSame(1, (int) DB::table('site_inspection_requests')->where('id', $dependentId)->value('business_version'));
        self::assertSame(0, DB::table('site_inspection_correction_commands')->where('inspection_request_id', $dependentId)->count());
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$dependentId.'/commands:claim', [],
            ['Idempotency-Key' => '82000000-0000-0000-0000-000000000201'])->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RELEASE_REQUIRED');
        self::assertSame(0, DB::table('site_inspection_claims')->where('inspection_request_id', $dependentId)->count());

        Passport::actingAs($owner);
        $releasePayload = $this->disputeActionPayload($dispute->id, $finalRef['recordId'], 'site-grade-dispute-action', null, 'release');
        $releasePayload['dependentInspectionRef'] = ['recordType' => 'inspection-request', 'recordId' => $dependentId, 'businessVersion' => 1];
        $staleReleasePayload = $releasePayload;
        $staleReleasePayload['dependentInspectionRef']['businessVersion'] = 2;
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:release', $staleReleasePayload,
            ['Idempotency-Key' => 'grade-dispute-release-stale-dependent-01'])->assertStatus(409);
        self::assertSame(0, DB::table('site_grade_dispute_actions')->where('action_type', 'release')->where('dependent_inspection_request_id', $dependentId)->count());
        $waitingChild = DB::table('site_inspection_requests')->where('id', $dependentId)->first();
        self::assertNotNull($waitingChild);
        Carbon::setTestNow(Carbon::now()->addYears(1));
        self::assertFalse(SiteGradeDisputeReleaseGate::allows($waitingChild));
        $futureAuthorityEnd = Carbon::now()->addDay()->format('Y-m-d H:i:s');
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000007')->update(['effective_until' => $futureAuthorityEnd]);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['effective_until' => $futureAuthorityEnd]);
        DB::table('execution_appointments')->where('contract_id', self::CONTRACT_ID)->update(['effective_until' => $futureAuthorityEnd]);
        Passport::actingAs($this->contractorUser);
        $this->postJson('/api/v1/site/inspection-requests/'.$dependentId.'/commands:resubmit-correction', $correctionResubmission,
            $this->correctionResubmissionHeaders('grade-dispute-dependent-resubmit-year-later-01'))
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RELEASE_REQUIRED');
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', $dependentId)->value('state'));
        self::assertSame(0, DB::table('site_inspection_correction_commands')->where('inspection_request_id', $dependentId)->count());
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$dependentId.'/commands:claim', [],
            ['Idempotency-Key' => '82000000-0000-0000-0000-000000000203'])
            ->assertStatus(409)->assertJsonPath('error.code', 'INSPECTION_RELEASE_REQUIRED');
        self::assertSame(0, DB::table('site_inspection_claims')->where('inspection_request_id', $dependentId)->count());
        Carbon::setTestNow();
        $this->postJson('/api/v1/site/grade-disputes/'.$dispute->id.'/commands:release', $releasePayload,
            ['Idempotency-Key' => 'grade-dispute-release-dependent-01'])->assertCreated();
        $releaseAction = DB::table('site_grade_dispute_actions')->where('action_type', 'release')->where('dependent_inspection_request_id', $dependentId)->first();
        self::assertNotNull($releaseAction);
        self::assertSame($dispute->id, $releaseAction->grade_dispute_id);
        self::assertSame('site-grade-dispute-action', $releaseAction->source_record_type);
        self::assertSame($finalRef['recordId'], $releaseAction->prior_action_id);
        self::assertSame($finalRef['recordId'], $releaseAction->source_record_id);
        self::assertSame(1, (int) $releaseAction->source_business_version);
        self::assertSame($dependentId, $releaseAction->dependent_inspection_request_id);
        self::assertSame(1, (int) $releaseAction->dependent_inspection_business_version);
        self::assertSame('65000000-0000-0000-0000-000000000004', $releaseAction->actor_customer_account_id);
        self::assertSame(self::OWNER_COMPANY_ID, $releaseAction->actor_company_id);
        self::assertTrue(SiteGradeDisputeReleaseGate::allows($waitingChild));
        self::assertEquals($paymentEligibilityBeforeReview, $this->capturePaymentEligibilitySnapshot());
        Passport::actingAs($owner);
        $this->getJson('/api/v1/site/grade-disputes/'.$dispute->id.'/history?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.originalDecisionRef.recordId', $dispute->original_decision_id)
            ->assertJsonPath('data.operativeDecisionRef.recordType', 'site-grade-dispute-action')
            ->assertJsonPath('data.operativeDecisionRef.recordId', $finalRef['recordId'])
            ->assertJsonPath('data.items.0.sequence', 1)->assertJsonPath('data.items.3.action', 'release');

        Passport::actingAs($this->contractorUser);
        $this->postJson('/api/v1/site/inspection-requests/'.$dependentId.'/commands:resubmit-correction', $correctionResubmission,
            $this->correctionResubmissionHeaders('grade-dispute-dependent-resubmit-after-release-01'))
            ->assertCreated();
        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$dependentId.'/commands:claim', [],
            ['Idempotency-Key' => '82000000-0000-0000-0000-000000000202'])->assertCreated();
        $releasedChild = DB::table('site_inspection_requests')->where('id', $dependentId)->first();
        self::assertNotNull($releasedChild);
        $releasedChildVersion = (int) $releasedChild->business_version;
        self::assertGreaterThan(2, $releasedChildVersion);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $this->seedConsultantInspectionPhoto(
            '88000000-0000-0000-0000-000000000297',
            '89000000-0000-0000-0000-000000000297',
            inspectionId: $dependentId,
            businessVersion: $releasedChildVersion,
        );
        $followUpGrade = $this->gradeCPayload('88000000-0000-0000-0000-000000000297', '89000000-0000-0000-0000-000000000297');
        $followUpGrade['target'] = ['recordType' => 'inspection-request', 'recordId' => $dependentId, 'businessVersion' => $releasedChildVersion];
        $followUpGrade['grade'] = 'A';
        $followUpGrade['verifiedQuantity'] = '1.000000000';
        unset($followUpGrade['reason']);
        $this->postJson('/api/v1/site/inspection-requests/'.$dependentId.'/grades', $followUpGrade,
            ['Idempotency-Key' => 'grade-dispute-dependent-grade-after-release-01', 'If-Match' => '"'.$releasedChildVersion.'"'])
            ->assertCreated()->assertJsonPath('data.grade', 'A');
        self::assertSame('accepted', DB::table('site_inspection_requests')->where('id', $dependentId)->value('state'));
        self::assertSame(1, DB::table('site_accepted_quantities')->where('inspection_request_id', $dependentId)->count());
        self::assertSame(2, DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('action_type', 'decision')->count());
        self::assertSame('overturned', DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->where('decision_level', 'owner')->value('outcome'));
        self::assertSame((string) $dispute->original_decision_id, (string) DB::table('site_grade_disputes')->value('original_decision_id'));
        self::assertSame('C', DB::table('site_grade_disputes')->value('original_grade'));
        self::assertSame(0, DB::table('site_accepted_quantities')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());
        foreach ([$reviewRef['recordId'], $finalRef['recordId'], $releaseAction->id] as $immutableActionId) {
            try {
                DB::table('site_grade_dispute_actions')->where('id', $immutableActionId)->update(['reason' => 'Rewritten action reason']);
                self::fail('A persisted dispute action was updated.');
            } catch (QueryException) {
                self::assertSame(1, DB::table('site_grade_dispute_actions')->where('id', $immutableActionId)->count());
            }
            try {
                DB::table('site_grade_dispute_actions')->where('id', $immutableActionId)->delete();
                self::fail('A persisted dispute action was deleted.');
            } catch (QueryException) {
                self::assertSame(1, DB::table('site_grade_dispute_actions')->where('id', $immutableActionId)->count());
            }
        }
    }

    public function test_contractor_site_manager_can_submit_a_grade_d_dispute_without_changing_its_ncr_or_rejected_inspection(): void
    {
        $this->seedClaimableSiteInspection();
        $this->claimSeededInspection();
        $this->grantGradeDAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000149', '89000000-0000-0000-0000-000000000149');
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeDPayload('88000000-0000-0000-0000-000000000149'),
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

        Passport::actingAs($this->consultantUser);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.ir.dispute.review'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['rejected']],
        ]);
        $review = $this->postJson(
            '/api/v1/site/grade-disputes/'.$dispute->id.'/commands:review',
            $this->disputeActionPayload($dispute->id, $decisionId, 'inspection-grade', 'upheld', 'review'),
            ['Idempotency-Key' => 'grade-d-dispute-re-review-01'],
        )->assertCreated()->assertJsonPath('data.original_decision_ref.recordId', $decisionId);

        self::assertSame('D', DB::table('site_grade_disputes')->where('id', $dispute->id)->value('original_grade'));
        self::assertSame($decisionId, DB::table('site_grade_disputes')->where('id', $dispute->id)->value('original_decision_id'));
        self::assertSame($ncrId, DB::table('site_ncrs')->value('id'));
        self::assertSame(1, DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $dispute->id)->count());
        self::assertSame($decisionId, $review->json('data.operative_decision_ref.recordId'));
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
            $this->gradeDPayload('88000000-0000-0000-0000-000000000159'),
            $this->gradeDHeaders('grade-d-dispute-receipt-history-01'),
        )->assertCreated();
        $decisionId = (string) DB::table('site_inspection_grade_d_decisions')->value('id');
        $this->actAsContractorSubmitter();
        $this->grantGradeDisputeAuthority();

        $payload = $this->gradeDisputePayload($decisionId, 3);
        $headers = ['Idempotency-Key' => 'grade-d-dispute-receipt-history-01'];
        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $payload,
            $headers,
        )->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.status', 'submitted');
        $disputeId = (string) DB::table('site_grade_disputes')->value('id');
        $persistedSubmittedAt = (string) DB::table('site_grade_disputes')->where('id', $disputeId)->value('submitted_at');
        $submittedAt = Carbon::parse($persistedSubmittedAt)->toISOString();

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/commands:dispute-grade',
            $payload,
            $headers,
        )->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.record_ref.recordId', $disputeId);
        self::assertSame(
            $persistedSubmittedAt,
            (string) DB::table('site_grade_disputes')->where('id', $disputeId)->value('submitted_at'),
            'An idempotent Grade D replay must preserve the original persisted submission timestamp.',
        );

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

        $this->expectException(QueryException::class);
        DB::table('site_grade_disputes')->where('id', $disputeId)->update(['submitted_at' => now()->addSecond()]);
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

    public function test_grade_c_follow_up_requires_its_own_accepted_grade_before_it_can_supply_payment_quantity(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000072', '89000000-0000-0000-0000-000000000072');

        $gradeC = $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000072', '89000000-0000-0000-0000-000000000072'),
            $this->gradeCHeaders('grade-c-payment-lineage-01'),
        )->assertCreated()->assertJsonMissingPath('data.accepted_quantity_ref');

        $followUpId = (string) $gradeC->json('data.correction_ir_ref.recordId');
        self::assertNotSame('81000000-0000-0000-0000-000000000001', $followUpId);
        self::assertSame('81000000-0000-0000-0000-000000000001', DB::table('site_inspection_requests')->where('id', $followUpId)->value('predecessor_inspection_request_id'));
        self::assertSame(0, DB::table('site_accepted_quantities')->count());
        self::assertSame(['siteQuantities' => [], 'ipcOptions' => []], $this->capturePaymentEligibilitySnapshot());

        $this->actAsContractorSubmitter();
        $this->seedCorrectionEvidence($followUpId, '88000000-0000-0000-0000-000000000073', 'site-correction-payment-lineage');
        $this->postJson(
            '/api/v1/site/inspection-requests/'.$followUpId.'/commands:resubmit-correction',
            $this->correctionResubmissionPayload($followUpId, '88000000-0000-0000-0000-000000000073'),
            $this->correctionResubmissionHeaders('correction-payment-lineage-01'),
        )->assertCreated()->assertJsonPath('data.record_ref.businessVersion', 2);

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$followUpId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000072',
        ])->assertCreated();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
        ]);
        $photoId = '88000000-0000-0000-0000-000000000074';
        $this->seedConsultantInspectionPhoto($photoId, '89000000-0000-0000-0000-000000000074', 'image/jpeg', $followUpId, 3);
        $gradeA = $this->gradeCPayload($photoId, '89000000-0000-0000-0000-000000000074');
        $gradeA['target']['recordId'] = $followUpId;
        $gradeA['target']['businessVersion'] = 3;
        $gradeA['grade'] = 'A';
        $gradeA['verifiedQuantity'] = '12.500000000';
        unset($gradeA['reason']);

        $accepted = $this->postJson('/api/v1/site/inspection-requests/'.$followUpId.'/grades', $gradeA, [
            'Idempotency-Key' => 'grade-a-correction-lineage-01', 'If-Match' => '"3"',
        ])->assertCreated()
            ->assertJsonPath('data.grade', 'A')
            ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity');

        $quantityId = (string) $accepted->json('data.accepted_quantity_ref.recordId');
        $quantity = DB::table('site_accepted_quantities')->where('id', $quantityId)->first();
        self::assertNotNull($quantity);
        self::assertSame($followUpId, $quantity->inspection_request_id);
        self::assertSame(1, DB::table('site_accepted_quantities')->count());
        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('state'));
        self::assertSame(1, (int) DB::table('site_inspection_grade_c_decisions')->where('inspection_request_id', '81000000-0000-0000-0000-000000000001')->count());

        $source = app(SiteAcceptedQuantityForPaymentReader::class)->findAcceptedQuantity(self::CONTRACT_ID, $quantityId, 1);
        self::assertNotNull($source);
        self::assertSame($followUpId, $source->inspectionRequestId);
        self::assertSame('A', $source->grade);
        self::assertSame('85000000-0000-0000-0000-000000000001', $source->contractWorkItemId);
        self::assertSame('12.500000000', $source->acceptedQuantity);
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
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-revoked-01'))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'status' => 'active', 'revoked_at' => null, 'permission_ids' => ['site.ir.submit', 'site.drawing.submit'],
        ]);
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

    public function test_grade_c_follow_up_resubmission_fails_closed_when_original_decision_drawing_pin_is_mismatched(): void
    {
        $correctionId = $this->createGradeCCorrection('88000000-0000-0000-0000-000000000058', '89000000-0000-0000-0000-000000000058');
        $this->actAsContractorSubmitter();
        $this->seedCorrectionEvidence($correctionId, '88000000-0000-0000-0000-000000000059', 'site-correction-evidence-meta-5');
        $payload = $this->correctionResubmissionPayload($correctionId, '88000000-0000-0000-0000-000000000059');

        $repository = \Mockery::mock(new EloquentSiteInspectionRepository);
        $repository->shouldReceive('gradeCDecisionForCorrection')->andReturnUsing(static function (string $inspectionId): ?object {
            $decision = DB::table('site_inspection_grade_c_decisions')->where('correction_inspection_request_id', $inspectionId)->first();
            if ($decision !== null) {
                $decision->drawing_business_version++;
            }

            return $decision;
        });
        $this->app->instance(SiteInspectionRepository::class, $repository);

        $this->postJson('/api/v1/site/inspection-requests/'.$correctionId.'/commands:resubmit-correction', $payload, $this->correctionResubmissionHeaders('correction-resubmit-mismatched-pin-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame('correction-required', DB::table('site_inspection_requests')->where('id', $correctionId)->value('state'));
        self::assertSame(0, DB::table('site_inspection_correction_commands')->count());
        self::assertSame(0, DB::table('site_inspection_correction_evidence')->where('inspection_request_id', $correctionId)->count());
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

        $parallelAId = '81000000-0000-0000-0000-000000000023';
        $parallelBId = '81000000-0000-0000-0000-000000000024';
        $this->seedSubmissionEvidence($parallelAId, '88000000-0000-0000-0000-000000000023', 'site-ir-evidence-meta-23');
        $this->seedSubmissionEvidence($parallelBId, '88000000-0000-0000-0000-000000000024', 'site-ir-evidence-meta-24');
        $this->assertParallelCommandStatuses(
            SubmitSiteInspection::class,
            $contractor->id,
            $this->inspectionCommandInput($parallelAId, 'parallel-ir-distinct-a'),
            $this->inspectionCommandInput($parallelBId, 'parallel-ir-distinct-b'),
            'contracts',
            self::CONTRACT_ID,
            ['submitted', 'submitted'],
        );
        $parallelNumbers = DB::table('site_inspection_requests')->whereIn('id', [$parallelAId, $parallelBId])->orderBy('inspection_number')->pluck('inspection_number')->map(static fn ($number): int => (int) $number)->all();
        self::assertCount(2, array_unique($parallelNumbers));
        self::assertSame($parallelNumbers[0] + 1, $parallelNumbers[1]);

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

        $inspectionNotificationId = '81000000-0000-0000-0000-000000000022';
        $this->seedSubmissionEvidence($inspectionNotificationId, '88000000-0000-0000-0000-000000000022', 'site-ir-evidence-meta-22');
        $this->withFailingSiteInsert('site_notifications', 'site_reliability_ir_notification_failure', "NEW.recipient_customer_account_id = '".self::CONSULTANT_ACCOUNT_ID."' AND NEW.category = 'assigned'", function () use ($inspectionNotificationId): void {
            $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionNotificationId, '88000000-0000-0000-0000-000000000022'), $this->submissionHeaders('rollback-ir-notification'))->assertStatus(500);
        });
        $this->assertNoInspectionCommandState($inspectionNotificationId, 'rollback-ir-notification');

        $afterRollbackId = '81000000-0000-0000-0000-000000000025';
        $this->seedSubmissionEvidence($afterRollbackId, '88000000-0000-0000-0000-000000000025', 'site-ir-evidence-meta-25');
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($afterRollbackId, '88000000-0000-0000-0000-000000000025'), $this->submissionHeaders('after-ir-rollback'))
            ->assertCreated()
            ->assertJsonPath('data.inspection_number', 1);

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

    public function test_revoked_drawing_authority_denies_identical_submit_and_review_replays_without_new_effects(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000241';
        $fileVersionId = '88000000-0000-0000-0000-000000000241';
        $submitCommandId = 'drawing-submit-replay-revoked-01';
        $reviewCommandId = 'drawing-review-replay-revoked-01';
        $this->seedContractorDrawingEvidence($drawingId, $fileVersionId, 'site-drawing-file-meta-241');

        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId), $this->drawingHeaders($submitCommandId, 1))
            ->assertCreated();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId), $this->drawingHeaders($submitCommandId, 1))
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $submitCommandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());

        DB::table('site_contractor_drawing_commands')->where('command_id', $submitCommandId)->update([
            'drawing_id' => '86000000-0000-0000-0000-000000000001',
        ]);
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId), $this->drawingHeaders($submitCommandId, 1))
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_contractor_drawings')->where('id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayloadForEvidence($drawingId, $fileVersionId), $this->drawingHeaders($submitCommandId, 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $submitCommandId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders($reviewCommandId, 1))
            ->assertCreated();
        $notificationCount = DB::table('site_notifications')->count();
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders($reviewCommandId, 1))
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $reviewCommandId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->count());

        DB::table('site_contractor_drawings')->where('id', $drawingId)->update([
            'status' => 'submitted', 'business_version' => 3, 'record_version' => 3,
        ]);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders($reviewCommandId, 1))
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $reviewCommandId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->count());

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $this->reviewPayload($drawingId), $this->drawingHeaders($reviewCommandId, 1))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', $reviewCommandId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
        self::assertSame($notificationCount, DB::table('site_notifications')->count());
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

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'The reinforcement note does not match the approved Design revision.',
        ], $this->drawingHeaders('drawing-rejection-review-01', 1));
        self::assertSame(1, DB::table('site_notifications')->where('source_record_id', DB::table('site_contractor_drawing_reviews')->where('drawing_id', $drawingId)->value('id'))->where('system_notice_code', 'shop-drawing-first-rejection-warning')->count());

        Passport::actingAs($this->contractorUser);
        $this->assertDatabaseHas('site_notifications', [
            'recipient_customer_account_id' => '65000000-0000-0000-0000-000000000007',
            'source_record_type' => 'site.contractor-drawing-review',
            'source_business_version' => 1,
            'system_notice_code' => 'shop-drawing-first-rejection-warning',
        ]);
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
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('site_contractor_drawings')->where('id', $crossContractChildId)->count());

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$parentDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $parentDrawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'A stale review must not create a second decision.',
        ], $this->drawingHeaders('drawing-revision-stale-review-01', 1))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        Passport::actingAs($this->contractorUser);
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

    public function test_contractor_drawing_submission_rechecks_login_identity_before_receipt_replay(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000041';
        $this->seedContractorDrawingEvidence($drawingId);
        $user = $this->actAsContractorSubmitter();
        $payload = $this->contractorDrawingPayload($drawingId);
        $headers = $this->drawingHeaders('drawing-identity-replay-041', 1);
        $this->postJson('/api/v1/site/contractor-drawings', $payload, $headers)->assertCreated();

        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $user->getAuthIdentifier())
            ->andReturn('65000000-0000-0000-0000-000000000007', '65000000-0000-0000-0000-000000000007', null);
        $this->postJson('/api/v1/site/contractor-drawings', $payload, $headers)->assertForbidden();
        self::assertSame(1, DB::table('site_contractor_drawings')->where('id', $drawingId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'drawing-identity-replay-041')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
    }

    public function test_consultant_drawing_review_rechecks_login_identity_before_receipt_replay(): void
    {
        $this->seedClaimableSiteInspection();
        $drawingId = '86000000-0000-0000-0000-000000000042';
        $this->seedContractorDrawingEvidence($drawingId);
        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/site/contractor-drawings', $this->contractorDrawingPayload($drawingId), $this->drawingHeaders('drawing-identity-submit-042', 1))->assertCreated();

        Passport::actingAs($this->consultantUser);
        $payload = $this->reviewPayload($drawingId);
        $headers = $this->drawingHeaders('drawing-identity-review-042', 1);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $payload, $headers)->assertCreated();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->consultantUser->getAuthIdentifier())
            ->andReturn(self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_ACCOUNT_ID, null);
        $this->postJson('/api/v1/site/contractor-drawings/'.$drawingId.'/commands:review', $payload, $headers)->assertForbidden();
        self::assertSame(1, DB::table('site_contractor_drawings')->where('id', $drawingId)->count());
        self::assertSame(1, DB::table('site_contractor_drawing_commands')->where('command_id', 'drawing-identity-review-042')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $drawingId)->where('action', 'site.drawing.review')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $drawingId)->count());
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

        $foreignPayload = [...$this->submissionPayload($inspectionId), 'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000002']];
        $this->postJson('/api/v1/site/inspection-requests', $foreignPayload, $this->submissionHeaders('submit-foreign-evidence-01'))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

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

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$childDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $childDrawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'The revised reinforcement schedule still conflicts with the approved detail.',
        ], $this->drawingHeaders('drawing-history-child-review-01', 1))->assertCreated();
        $secondReview = DB::table('site_contractor_drawing_reviews')->where('drawing_id', $childDrawingId)->first();

        Passport::actingAs($this->contractorUser);
        $thirdDrawingId = '86000000-0000-0000-0000-000000000223';
        $this->seedContractorDrawingEvidence($thirdDrawingId, '88000000-0000-0000-0000-000000000223', 'site-drawing-file-meta-223');
        $thirdPayload = $this->contractorDrawingRevisionPayload($thirdDrawingId, '88000000-0000-0000-0000-000000000223', (string) $secondReview->id);
        $thirdPayload['drawingNumber'] = 'SD-220';
        $this->postJson('/api/v1/site/contractor-drawings', $thirdPayload, $this->drawingHeaders('drawing-history-third-submit-01', 1))->assertCreated();

        Passport::actingAs($this->consultantUser);
        $this->postJson('/api/v1/site/contractor-drawings/'.$thirdDrawingId.'/commands:review', [
            'target' => ['recordType' => 'shop-drawing', 'recordId' => $thirdDrawingId, 'businessVersion' => 1],
            'decision' => 'rejected',
            'reason' => 'The third revision still does not satisfy the approved detail.',
        ], $this->drawingHeaders('drawing-history-third-review-01', 1))->assertCreated();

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
            ->assertJsonPath('data.items.0.rejectionNumber', 1)
            ->assertJsonPath('data.items.0.warningIssued', true)
            ->assertJsonPath('data.items.1.rejectionNumber', 2)
            ->assertJsonPath('data.items.1.warningIssued', true)
            ->assertJsonPath('data.items.2.rejectionNumber', 3)
            ->assertJsonPath('data.items.2.warningIssued', false)
            ->assertJsonMissing(['recordId' => $foreignDrawingId])
            ->assertJsonMissing(['recordId' => $foreignReviewId]);
        $this->assertDatabaseHas('site_notifications', [
            'source_record_id' => $secondReview->id,
            'system_notice_code' => 'shop-drawing-second-rejection-warning',
        ]);
        $thirdReviewId = DB::table('site_contractor_drawing_reviews')->where('drawing_id', $thirdDrawingId)->value('id');
        $candidateSourceEvent = DB::table('outbox_messages')
            ->where('event_type', 'site.drawing.negative-review-candidate.recorded')
            ->where('aggregate_id', $thirdReviewId)
            ->first();
        self::assertNotNull($candidateSourceEvent);
        self::assertSame(1, (int) $candidateSourceEvent->schema_version);
        $candidateSourceEnvelope = json_decode($candidateSourceEvent->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site-contractor-drawing-review', $candidateSourceEnvelope['source']['recordType']);
        self::assertSame($thirdReviewId, $candidateSourceEnvelope['source']['recordId']);
        self::assertSame($thirdDrawingId, $candidateSourceEnvelope['payload']['drawingRef']['recordId']);
        self::assertSame(3, $candidateSourceEnvelope['payload']['rejectionNumber']);
        self::assertSame('rejected', $candidateSourceEnvelope['payload']['decision']);
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('source_record_id', $thirdReviewId)->where('system_notice_code', 'shop-drawing-third-rejection-escalation')->count());
        $thirdEscalation = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('source_record_id', $thirdReviewId)->where('system_notice_code', 'shop-drawing-third-rejection-escalation')->first();
        self::assertSame('site.contractor-drawing-review', $thirdEscalation->source_record_type);
        self::assertSame('site.drawing.review', $thirdEscalation->required_permission_id);
        self::assertSame(1, (int) $thirdEscalation->requires_execution_appointment);
        $consultantInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertContains($thirdEscalation->id, array_column($consultantInbox['items'], 'id'));
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-escalations')
            ->assertOk()
            ->assertJsonPath('data.items.0.drawingRef.recordId', $thirdDrawingId)
            ->assertJsonPath('data.items.0.reviewRef.recordId', $thirdReviewId)
            ->assertJsonPath('data.items.0.rejectionNumber', 3)
            ->assertJsonPath('data.items.0.warningIssued', false)
            ->assertJsonPath('data.items.0.history.0.reason', 'Revise the reinforcement schedule before resubmission.')
            ->assertJsonPath('data.items.0.history.2.reason', 'The third revision still does not satisfy the approved detail.');
        $ownerAccountId = '65000000-0000-0000-0000-000000000004';
        $ownerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Administrator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerAccountId, 'user_id' => $ownerUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000004',
            'customer_account_id' => $ownerAccountId,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-administrator',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['rejected']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-escalations')
            ->assertOk()
            ->assertJsonPath('data.items.0.reviewRef.recordId', $thirdReviewId);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/shop-drawing-rejection-candidates')
            ->assertOk()
            ->assertJsonPath('data.items.0.source_ref.recordId', $thirdReviewId)
            ->assertJsonPath('data.items.0.drawing_ref.recordId', $thirdDrawingId)
            ->assertJsonPath('data.items.0.rejection_number', 3)
            ->assertJsonPath('data.items.0.status', 'source-only-no-penalty-event')
            ->assertJsonPath('data.items.0.issued_penalty_rules_ref', null)
            ->assertJsonPath('data.items.0.history.0.rejection_number', 1)
            ->assertJsonPath('data.items.0.history.2.reason', 'The third revision still does not satisfy the approved detail.')
            ->assertJsonMissingPath('data.items.0.amount')
            ->assertJsonMissingPath('data.items.0.currency')
            ->assertJsonMissingPath('data.items.0.deduction');
        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/shop-drawing-rejection-candidates')->assertNotFound();
        Passport::actingAs($this->consultantUser);
        self::assertSame(0, DB::table('outbox_messages')->whereIn('aggregate_id', [$parentDrawingId, $childDrawingId, $thirdDrawingId])->where('payload', 'like', '%penalt%')->count());
        self::assertSame($before, [
            'drawings' => DB::table('site_contractor_drawings')->count(),
            'reviews' => DB::table('site_contractor_drawing_reviews')->count(),
            'commands' => DB::table('site_contractor_drawing_commands')->count(),
            'audits' => DB::table('site_audits')->count(),
            'outbox' => DB::table('outbox_messages')->count(),
        ]);

        Passport::actingAs($this->contractorUser);
        $drawingPreviewBytes = '%PDF-1.4 synthetic shop drawing';
        $drawingObjectStore = new class($drawingPreviewBytes) implements PrivateEvidenceObjectStore
        {
            public int $openCalls = 0;

            public function __construct(private string $bytes) {}

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \RuntimeException('Unexpected evidence upload.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                $this->openCalls++;
                if ($objectVersionId !== 'site-drawing-v1' || ! hash_equals(str_repeat('6', 64), $expectedChecksumSha256)) {
                    return false;
                }
                $stream = fopen('php://temp', 'w+b');
                fwrite($stream, $this->bytes);
                rewind($stream);

                return $stream;
            }

            public function discardUncommitted(string $objectVersionId): void
            {
                throw new \RuntimeException('Unexpected object cleanup.');
            }
        };
        $this->app->instance(PrivateEvidenceObjectStore::class, $drawingObjectStore);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-reviews/'.$thirdReviewId.'/evidence/88000000-0000-0000-0000-000000000223/content')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Length', (string) strlen($drawingPreviewBytes))
            ->assertStreamedContent($drawingPreviewBytes);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.evidence.preview.started')->where('record_id', $thirdReviewId)->count());
        $this->assertUnstatableSiteStreamUnavailable(
            '/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-reviews/'.$thirdReviewId.'/evidence/88000000-0000-0000-0000-000000000223/content',
            $thirdReviewId, 'site.drawing.evidence.preview.started', 'site.drawing.evidence.preview.completed',
            'EVIDENCE_UNAVAILABLE', $drawingPreviewBytes, 'column-reinforcement-shop-drawing.pdf',
        );
        $this->app->instance(PrivateEvidenceObjectStore::class, $drawingObjectStore);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-reviews/'.$review->id.'/evidence/88000000-0000-0000-0000-000000000223/content')
            ->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.evidence.preview.started')->where('record_id', $thirdReviewId)->count());

        $rivalCompanyId = '65000000-0000-0000-0000-000000000073';
        $rivalAccountId = '65000000-0000-0000-0000-000000000074';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000073',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['site.drawing.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['draft']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-26 11:00:00',
            'grantor_customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($rivalUser);
        $rivalEvidenceResponse = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-reviews/'.$thirdReviewId.'/evidence/88000000-0000-0000-0000-000000000223/content')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_EVIDENCE_NOT_FOUND');
        self::assertStringNotContainsString($thirdReviewId, $rivalEvidenceResponse->getContent());
        self::assertStringNotContainsString('88000000-0000-0000-0000-000000000223', $rivalEvidenceResponse->getContent());
        self::assertStringNotContainsString('site-drawing-v1', $rivalEvidenceResponse->getContent());
        self::assertStringNotContainsString($drawingPreviewBytes, $rivalEvidenceResponse->getContent());
        self::assertFalse($rivalEvidenceResponse->headers->has('Content-Disposition'));
        self::assertFalse($rivalEvidenceResponse->headers->has('Content-Length'));
        self::assertSame(1, $drawingObjectStore->openCalls);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.evidence.preview.started')->where('record_id', $thirdReviewId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.evidence.preview.completed')->where('record_id', $thirdReviewId)->count());

        $disputePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-reviews/'.$thirdReviewId.'/disputes';
        $disputePayload = [
            'reason' => 'The submitted drawing follows the issued detail and the review may have referenced an older revision.',
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000223'],
        ];
        $disputeHeaders = $this->drawingHeaders('drawing-dispute-third-review-01', 1);
        $this->postJson($disputePath, [
            ...$disputePayload,
            'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000999'],
        ], $this->drawingHeaders('drawing-dispute-wrong-evidence-01', 1))->assertStatus(409);
        $this->assertDatabaseMissing('site_contractor_drawing_disputes', ['review_id' => $thirdReviewId]);
        $this->postJson('/api/v1/contracts/'.self::FOREIGN_CONTRACT_ID.'/site/contractor-drawing-reviews/'.$thirdReviewId.'/disputes', $disputePayload, $disputeHeaders)->assertNotFound();
        $this->postJson($disputePath, $disputePayload, $disputeHeaders)
            ->assertCreated()
            ->assertJsonPath('data.status', 'submitted');
        $disputeId = DB::table('site_contractor_drawing_disputes')->where('review_id', $thirdReviewId)->value('id');
        self::assertNotNull($disputeId);
        $this->postJson($disputePath, $disputePayload, $disputeHeaders)->assertOk()->assertJsonPath('data.result_id', $disputeId);
        $this->postJson($disputePath, $disputePayload, $this->drawingHeaders('drawing-dispute-third-review-02', 1))->assertStatus(409);
        $this->assertDatabaseHas('site_contractor_drawing_disputes', [
            'id' => $disputeId,
            'review_id' => $thirdReviewId,
            'drawing_id' => $thirdDrawingId,
            'status' => 'submitted',
            'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
        ]);
        $updateRejected = false;
        try {
            DB::table('site_contractor_drawing_disputes')->where('id', $disputeId)->update(['reason' => 'Changed after submission']);
        } catch (QueryException) {
            $updateRejected = true;
        }
        self::assertTrue($updateRejected);
        $deleteRejected = false;
        try {
            DB::table('site_contractor_drawing_disputes')->where('id', $disputeId)->delete();
        } catch (QueryException) {
            $deleteRejected = true;
        }
        self::assertTrue($deleteRejected);
        $this->assertDatabaseHas('site_contractor_drawing_disputes', ['id' => $disputeId, 'reason' => $disputePayload['reason']]);
        self::assertSame(1, DB::table('site_contractor_drawing_dispute_commands')->where('command_id', 'drawing-dispute-third-review-01')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $disputeId)->where('aggregate_type', 'site.contractor-drawing-dispute')->count());
        self::assertSame(0, DB::table('site_notifications')->where('source_record_id', $disputeId)->whereIn('system_notice_code', ['site-penalty', 'site-payment'])->count());
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson($disputePath, $disputePayload, $disputeHeaders)->assertForbidden();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update(['status' => 'active', 'revoked_at' => null]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-history')
            ->assertOk()
            ->assertJsonPath('data.items.2.disputeRef', ['recordType' => 'site-contractor-drawing-dispute', 'recordId' => $disputeId, 'businessVersion' => 1])
            ->assertJsonPath('data.items.2.disputeStatus', 'submitted');

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')
            ->assertOk()
            ->assertJsonPath('data.submittedDisputes.0.disputeRef', ['recordType' => 'site-contractor-drawing-dispute', 'recordId' => $disputeId, 'businessVersion' => 1])
            ->assertJsonPath('data.submittedDisputes.0.drawingRef.recordId', $thirdDrawingId)
            ->assertJsonPath('data.submittedDisputes.0.reviewRef.recordId', $thirdReviewId)
            ->assertJsonPath('data.submittedDisputes.0.reason', $disputePayload['reason'])
            ->assertJsonPath('data.submittedDisputes.0.status', 'submitted')
            ->assertJsonPath('data.submittedDisputes.0.evidenceFileVersionIds', ['88000000-0000-0000-0000-000000000223'])
            ->assertJsonMissingPath('data.submittedDisputes.0.adjudication');
        $disputeEvidencePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-disputes/'.$disputeId.'/evidence/88000000-0000-0000-0000-000000000223/content';
        $this->get($disputeEvidencePath)
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertStreamedContent($drawingPreviewBytes);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.dispute-evidence.preview.started')->where('record_id', $disputeId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.dispute-evidence.preview.completed')->where('record_id', $disputeId)->count());
        $this->assertUnstatableSiteStreamUnavailable(
            $disputeEvidencePath, $disputeId, 'site.drawing.dispute-evidence.preview.started', 'site.drawing.dispute-evidence.preview.completed',
            'EVIDENCE_UNAVAILABLE', $drawingPreviewBytes, 'column-reinforcement-shop-drawing.pdf',
        );
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-disputes/'.$disputeId.'/evidence/88000000-0000-0000-0000-000000000999/content')->assertNotFound();
        $this->get('/api/v1/contracts/'.self::FOREIGN_CONTRACT_ID.'/site/contractor-drawing-disputes/'.$disputeId.'/evidence/88000000-0000-0000-0000-000000000223/content')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.dispute-evidence.preview.started')->where('record_id', $disputeId)->count());
        Passport::actingAs($rivalUser);
        $rivalDisputeEvidenceResponse = $this->getJson($disputeEvidencePath)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_DISPUTE_EVIDENCE_NOT_FOUND');
        self::assertStringNotContainsString((string) $disputeId, $rivalDisputeEvidenceResponse->getContent());
        self::assertStringNotContainsString('88000000-0000-0000-0000-000000000223', $rivalDisputeEvidenceResponse->getContent());
        self::assertStringNotContainsString('site-drawing-v1', $rivalDisputeEvidenceResponse->getContent());
        self::assertStringNotContainsString($drawingPreviewBytes, $rivalDisputeEvidenceResponse->getContent());
        self::assertFalse($rivalDisputeEvidenceResponse->headers->has('Content-Disposition'));
        self::assertFalse($rivalDisputeEvidenceResponse->headers->has('Content-Length'));
        self::assertSame(2, $drawingObjectStore->openCalls);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.dispute-evidence.preview.started')->where('record_id', $disputeId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.drawing.dispute-evidence.preview.completed')->where('record_id', $disputeId)->count());
        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::FOREIGN_CONTRACT_ID.'/site/contractor-drawing-history')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['rejected']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
        ]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['contract.read']]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawings/review-queue')->assertNotFound();
        $this->get($disputeEvidencePath)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-escalations')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['draft', 'correction-required']],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/contractor-drawing-history')
            ->assertOk()
            ->assertJsonPath('data.items', []);
    }

    public function test_site_submission_rejects_incomplete_or_reversed_proposed_windows_before_writes(): void
    {
        $this->actAsContractorSubmitter();
        foreach ([
            ['startDate' => '2026-11-14'],
            ['startDate' => '2026-11-16', 'endDate' => '2026-11-14'],
        ] as $index => $window) {
            $inspectionId = sprintf('81000000-0000-0000-0000-%012d', 254 + $index);
            $payload = $this->submissionPayload($inspectionId);
            $payload['inspectionWindow'] = $window;
            $this->postJson('/api/v1/site/inspection-requests', $payload, $this->submissionHeaders('submit-invalid-window-0'.$index))
                ->assertBadRequest();
            $this->assertDatabaseMissing('site_inspection_requests', ['id' => $inspectionId]);
        }
    }

    public function test_site_submission_records_optional_proposed_window_as_immutable_source_data(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000253';
        $this->seedSubmissionEvidence($inspectionId);
        $payload = $this->submissionPayload($inspectionId);
        $payload['inspectionWindow'] = ['startDate' => '2026-11-14', 'endDate' => '2026-11-16'];

        $this->postJson('/api/v1/site/inspection-requests', $payload, $this->submissionHeaders('submit-window-source-01'))
            ->assertCreated();

        $this->postJson('/api/v1/site/inspection-requests', $payload, $this->submissionHeaders('submit-window-source-01'))
            ->assertOk();
        $changedWindow = $payload;
        $changedWindow['inspectionWindow']['endDate'] = '2026-11-17';
        $this->postJson('/api/v1/site/inspection-requests', $changedWindow, $this->submissionHeaders('submit-window-source-01'))
            ->assertConflict();

        $inspection = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        self::assertSame('2026-11-14', Carbon::parse($inspection->inspection_window_start_date)->toDateString());
        self::assertSame('2026-11-16', Carbon::parse($inspection->inspection_window_end_date)->toDateString());

        try {
            DB::table('site_inspection_requests')->where('id', $inspectionId)->update([
                'inspection_window_start_date' => '2026-11-15',
            ]);
            self::fail('Submitted inspection window source data must be immutable.');
        } catch (QueryException) {
            self::assertTrue(true);
        }
    }

    /** @param list<array<string,mixed>>|null $evidenceRefs */
    public function test_site_submission_uses_versioned_contract_sla_and_work_item_classification(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['inspection_class' => 'standard']);
        DB::table('contract_site_inspection_sla_terms')->insert([
            'id' => '86000000-0000-0000-0000-000000000251',
            'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1,
            'terms_version' => 1,
            'standard_hours' => 2.500,
            'complex_hours' => 9.000,
            'created_at' => '2026-10-26 10:00:00',
        ]);
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000251';
        $this->seedSubmissionEvidence($inspectionId);
        $payload = $this->submissionPayload($inspectionId);
        $payload['inspectionType'] = 'complex';

        $this->postJson('/api/v1/site/inspection-requests', $payload, $this->submissionHeaders('submit-contract-sla-01'))
            ->assertCreated();

        $inspection = DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        self::assertSame('standard', $inspection->inspection_type);
        self::assertSame('2026-10-26 13:00:00', Carbon::parse($inspection->due_at)->toDateTimeString());
    }

    public function test_contract_site_inspection_sla_hours_must_be_positive_in_the_database(): void
    {
        $invalidTerms = [
            ['standard_hours' => 0, 'complex_hours' => 9.000],
            ['standard_hours' => -0.001, 'complex_hours' => 9.000],
            ['standard_hours' => 2.500, 'complex_hours' => 0],
            ['standard_hours' => 2.500, 'complex_hours' => -0.001],
        ];

        foreach ($invalidTerms as $index => $hours) {
            try {
                DB::table('contract_site_inspection_sla_terms')->insert([
                    'id' => sprintf('86000000-0000-0000-0000-%012d', 260 + $index),
                    'contract_id' => self::CONTRACT_ID,
                    'contract_business_version' => 1,
                    'terms_version' => $index + 1,
                    ...$hours,
                    'created_at' => '2026-10-26 10:00:00',
                ]);
                self::fail('The database accepted nonpositive contract inspection SLA hours.');
            } catch (QueryException) {
                self::assertTrue(true);
            }
        }
    }

    public function test_grade_c_follow_up_deadline_uses_the_contract_sla_for_the_work_item_classification(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['inspection_class' => 'complex']);
        DB::table('contract_site_inspection_sla_terms')->insert([
            'id' => '86000000-0000-0000-0000-000000000252', 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'terms_version' => 1, 'standard_hours' => 2.500,
            'complex_hours' => 9.000, 'created_at' => '2026-10-26 10:00:00',
        ]);
        $this->claimSeededInspection();
        $this->grantGradeCAuthority();
        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000052', '89000000-0000-0000-0000-000000000052');

        $this->postJson(
            '/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades',
            $this->gradeCPayload('88000000-0000-0000-0000-000000000052', '89000000-0000-0000-0000-000000000052'),
            $this->gradeCHeaders('grade-c-contract-sla-01'),
        )->assertCreated();

        $correction = DB::table('site_inspection_requests')->where('predecessor_inspection_request_id', '81000000-0000-0000-0000-000000000001')->first();
        self::assertNotNull($correction);
        self::assertSame(
            Carbon::parse($correction->submitted_at)->addHours(9)->toDateTimeString(),
            Carbon::parse($correction->due_at)->toDateTimeString(),
        );
    }

    public function test_site_submission_has_no_deadline_when_contract_sla_terms_are_missing(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('contract_work_items')->where('id', '85000000-0000-0000-0000-000000000001')->update(['inspection_class' => 'standard']);
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000253';
        $this->seedSubmissionEvidence($inspectionId);

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-no-contract-sla-01'))
            ->assertCreated();

        self::assertNull(DB::table('site_inspection_requests')->where('id', $inspectionId)->value('due_at'));
    }

    public function test_site_submission_has_no_deadline_when_work_item_classification_is_missing(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('contract_site_inspection_sla_terms')->insert([
            'id' => '86000000-0000-0000-0000-000000000254', 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'terms_version' => 1, 'standard_hours' => 2.500,
            'complex_hours' => 9.000, 'created_at' => '2026-10-26 10:00:00',
        ]);
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000254';
        $this->seedSubmissionEvidence($inspectionId);

        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayload($inspectionId), $this->submissionHeaders('submit-no-class-sla-01'))
            ->assertCreated();

        self::assertNull(DB::table('site_inspection_requests')->where('id', $inspectionId)->value('due_at'));
    }

    public function test_owner_verified_overlapping_outages_extend_only_the_adjusted_inspection_clock(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsOwnerOutageAdministrator();
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update(['effective_until' => '2026-10-28 13:00:00']);
        Carbon::setTestNow('2026-10-27 11:40:00');
        $storedDueAt = DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('due_at');

        $firstOutageId = '81200000-0000-0000-0000-000000000001';
        $secondOutageId = '81200000-0000-0000-0000-000000000002';
        $this->seedOwnerOutageEvidence($firstOutageId, '88200000-0000-0000-0000-000000000001');
        $this->seedOwnerOutageEvidence($secondOutageId, '88200000-0000-0000-0000-000000000002');

        $firstPayload = [
            'endAt' => '2026-10-27T11:15:00Z',
            'evidenceFileVersionId' => '88200000-0000-0000-0000-000000000001',
            'startAt' => '2026-10-27T10:15:00Z',
            'target' => ['recordType' => 'system-outage', 'recordId' => $firstOutageId, 'businessVersion' => 1],
        ];
        $firstHeaders = ['Idempotency-Key' => 'verify-outage-01', 'If-Match' => '"1"'];
        $firstResult = $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $firstPayload, $firstHeaders)
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordType', 'system-outage');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $firstPayload, $firstHeaders)
            ->assertOk()
            ->assertExactJson(['data' => $firstResult->json('data')]);
        self::assertSame(1, DB::table('site_verified_outages')->where('id', $firstOutageId)->count());
        self::assertSame(1, DB::table('site_verified_outage_commands')->where('command_id', 'verify-outage-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.outage.verify')->where('record_id', $firstOutageId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.system-outage')->where('aggregate_id', $firstOutageId)->count());
        $changedRetry = $firstPayload;
        $changedRetry['endAt'] = '2026-10-27T11:16:00Z';
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $changedRetry, $firstHeaders)
            ->assertStatus(409);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', [
            'target' => ['recordType' => 'system-outage', 'recordId' => $secondOutageId, 'businessVersion' => 1],
            'startAt' => '2026-10-27T11:00:00Z',
            'endAt' => '2026-10-27T11:30:00Z',
            'evidenceFileVersionId' => '88200000-0000-0000-0000-000000000002',
        ], ['Idempotency-Key' => 'verify-outage-02', 'If-Match' => '"1"'])->assertCreated();

        self::assertSame(2, DB::table('site_verified_outages')->count());
        self::assertSame(2, DB::table('site_verified_outage_commands')->count());
        self::assertSame(2, DB::table('site_audits')->where('action', 'site.outage.verify')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_type', 'site.system-outage')->count());
        self::assertSame($storedDueAt, DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->value('due_at'));
        $evidenceRef = json_decode((string) DB::table('site_verified_outages')->where('id', $firstOutageId)->value('evidence_ref'), true, flags: JSON_THROW_ON_ERROR);
        self::assertSame('88200000-0000-0000-0000-000000000001', $evidenceRef['fileVersionId']);

        try {
            DB::table('site_verified_outages')->where('id', $firstOutageId)->update(['ended_at' => '2026-10-27 11:16:00']);
            self::fail('A verified outage must reject mutation.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertSame('2026-10-27T11:15:00.000000Z', Carbon::parse(DB::table('site_verified_outages')->where('id', $firstOutageId)->value('ended_at'))->toISOString());

        $clock = app(SiteInspectionDeadline::class)->forInspection(
            DB::table('site_inspection_requests')->where('id', '81000000-0000-0000-0000-000000000001')->first(),
        );
        self::assertSame('2026-10-27T10:30:00.000000Z', $clock['originalDueAt']?->toISOString());
        self::assertSame('2026-10-27T11:45:00.000000Z', $clock['adjustedDueAt']?->toISOString());

        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        self::assertSame(0, DB::table('site_notifications')->where('category', 'overdue')->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000005')->count());
        Carbon::setTestNow('2026-10-27 11:46:00');
        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        self::assertSame(1, DB::table('site_notifications')->where('category', 'overdue')->where('recipient_customer_account_id', '65000000-0000-0000-0000-000000000005')->count());
    }

    public function test_verified_outage_retry_rechecks_current_owner_login_identity_before_replay(): void
    {
        $this->seedClaimableSiteInspection();
        $owner = $this->actAsOwnerOutageAdministrator();
        Carbon::setTestNow('2026-10-27 11:40:00');
        $outageId = '81200000-0000-0000-0000-000000000021';
        $fileVersionId = '88200000-0000-0000-0000-000000000021';
        $this->seedOwnerOutageEvidence($outageId, $fileVersionId);
        $payload = [
            'endAt' => '2026-10-27T11:15:00Z',
            'evidenceFileVersionId' => $fileVersionId,
            'startAt' => '2026-10-27T10:15:00Z',
            'target' => ['recordType' => 'system-outage', 'recordId' => $outageId, 'businessVersion' => 1],
        ];
        $headers = ['Idempotency-Key' => 'verify-outage-remapped-account-01', 'If-Match' => '"1"'];
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $payload, $headers)->assertCreated();

        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $owner->getAuthIdentifier())
            ->andReturn('65000000-0000-0000-0000-000000000004', '65000000-0000-0000-0000-000000000004', null);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $payload, $headers)->assertForbidden();

        self::assertSame(1, DB::table('site_verified_outages')->where('id', $outageId)->count());
        self::assertSame(1, DB::table('site_verified_outage_commands')->where('command_id', 'verify-outage-remapped-account-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.outage.verify')->where('record_id', $outageId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.system-outage')->where('aggregate_id', $outageId)->count());
    }

    public function test_overdue_inspection_notifies_only_a_current_scoped_consultant_engineer(): void
    {
        $this->seedClaimableSiteInspection();
        $wrongDisciplineAccountId = '65000000-0000-0000-0000-000000000006';
        CustomerAccount::query()->create(['id' => $wrongDisciplineAccountId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Out-of-Discipline Engineer', 'status' => 'active', 'record_version' => 1]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000002',
            'customer_account_id' => $wrongDisciplineAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-site-engineer',
            'permission_ids' => ['site.ir.claim'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Architectural'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00',
            'effective_until' => '2026-10-28 16:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DB::table('execution_appointments')->where('contract_id', self::CONTRACT_ID)->update(['effective_until' => '2026-10-28 16:00:00']);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['effective_until' => '2026-10-28 16:00:00']);
        Carbon::setTestNow('2026-10-27 10:31:00');

        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);

        $notification = DB::table('site_notifications')
            ->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('category', 'overdue')
            ->first();
        self::assertNotNull($notification);
        self::assertSame('site.ir.claim', $notification->required_permission_id);
        self::assertSame(1, (int) $notification->requires_execution_appointment);
        self::assertSame('Structural', $notification->discipline);
        self::assertSame('site.inspection-request', $notification->source_record_type);
        self::assertSame('81000000-0000-0000-0000-000000000001', $notification->source_record_id);
        self::assertSame(1, (int) $notification->source_business_version);
        $inbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertSame('ready', $inbox['status']);
        self::assertTrue(collect($inbox['items'])->contains('id', $notification->id));
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['role_id' => 'execution-resident-engineer']);
        $wrongRoleInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertFalse(collect($wrongRoleInbox['items'])->contains('id', $notification->id));
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['role_id' => 'execution-site-engineer']);
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 2]);
        $staleInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertFalse(collect($staleInbox['items'])->contains('id', $notification->id));
        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 1]);
        self::assertSame(0, DB::table('site_notifications')->where('recipient_customer_account_id', $wrongDisciplineAccountId)->count());
    }

    public function test_site_inspection_consultant_breach_is_persisted_once_after_the_four_hour_window(): void
    {
        $this->seedClaimableSiteInspection();
        DB::table('execution_appointments')->where('contract_id', self::CONTRACT_ID)->update(['effective_until' => '2026-10-28 16:00:00']);
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['effective_until' => '2026-10-28 16:00:00']);
        Carbon::setTestNow('2026-10-27 14:30:00');

        $scanner = app(ScanSiteNotificationDeadlines::class);
        $scanner->scanContract(self::CONTRACT_ID);
        self::assertSame(0, DB::table('site_consultant_sla_breaches')->count());

        Carbon::setTestNow('2026-10-27 14:30:01');
        $scanner->scanContract(self::CONTRACT_ID);
        $scanner->scanContract(self::CONTRACT_ID);

        $breach = DB::table('site_consultant_sla_breaches')->first();
        self::assertNotNull($breach);
        self::assertSame('81000000-0000-0000-0000-000000000001', $breach->inspection_request_id);
        self::assertSame(self::CONSULTANT_COMPANY_ID, $breach->responsible_company_id);
        self::assertNull($breach->responsible_customer_account_id);
        self::assertSame('2026-10-27 10:30:00', Carbon::parse($breach->adjusted_due_at)->format('Y-m-d H:i:s'));
        self::assertSame('2026-10-27 14:30:00', Carbon::parse($breach->escalation_due_at)->format('Y-m-d H:i:s'));
        self::assertSame(1, DB::table('site_consultant_sla_breaches')->count());

        $event = DB::table('outbox_messages')->where('event_type', 'site.inspection.consultant-breach.recorded')->first();
        self::assertNotNull($event);
        self::assertSame(1, (int) $event->schema_version);
        $payload = json_decode((string) $event->payload, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame('consultant-sla-breach', $payload['source']['recordType']);
        self::assertSame($breach->id, $payload['source']['recordId']);
        self::assertSame('Consultant', $payload['payload']['responsibility']);
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'site.inspection.consultant-breach.recorded')->count());

        $breachNotice = DB::table('site_notifications')
            ->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('source_record_type', 'site.consultant-sla-breach')
            ->where('source_record_id', $breach->id)
            ->first();
        self::assertNotNull($breachNotice);
        self::assertSame('site.ir.claim', $breachNotice->required_permission_id);
        self::assertSame('site-inspection-sla-breach-recorded', $breachNotice->system_notice_code);
        $consultantInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertSame('ready', $consultantInbox['status']);
        self::assertContains($breachNotice->id, array_column($consultantInbox['items'], 'id'));
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $revokedInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertNotContains($breachNotice->id, array_column($revokedInbox['items'], 'id'));

        try {
            DB::table('site_consultant_sla_breaches')->where('id', $breach->id)->update(['recorded_at' => now()]);
            self::fail('A consultant SLA breach record must be immutable.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
    }

    public function test_initial_assignment_after_the_adjusted_due_time_starts_its_own_four_hour_window(): void
    {
        $this->seedClaimableSiteInspection();
        $inspectionId = '81000000-0000-0000-0000-000000000001';
        Carbon::setTestNow('2026-10-27 13:00:00');
        $this->claimSeededInspection($inspectionId);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/queue')
            ->assertOk()
            ->assertJsonPath('data.items.0.due_at', '2026-10-27T10:30:00.000000Z')
            ->assertJsonPath('data.items.0.current_assignee.id', self::CONSULTANT_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.response_window_started_at', '2026-10-27T13:00:00.000000Z')
            ->assertJsonPath('data.items.0.response_window_ends_at', '2026-10-27T17:00:00.000000Z');

        $scanner = app(ScanSiteNotificationDeadlines::class);
        Carbon::setTestNow('2026-10-27 17:00:00');
        $scanner->scanContract(self::CONTRACT_ID);
        self::assertSame(0, DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->count());

        Carbon::setTestNow('2026-10-27 17:00:01');
        $scanner->scanContract(self::CONTRACT_ID);
        $breach = DB::table('site_consultant_sla_breaches')->where('inspection_request_id', $inspectionId)->first();
        self::assertNotNull($breach);
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, $breach->responsible_customer_account_id);
        self::assertSame('2026-10-27 17:00:00', Carbon::parse($breach->escalation_due_at)->format('Y-m-d H:i:s'));
    }

    public function test_site_notification_rejects_partial_or_invalid_immutable_source_tuples(): void
    {
        foreach ([
            ['record_type' => 'site.consultant-sla-breach', 'record_id' => '81000000-0000-0000-0000-000000000001'],
            ['record_type' => 'site.consultant-sla-breach', 'record_id' => 'not-a-uuid', 'business_version' => 1],
            ['record_type' => 'site.consultant-sla-breach', 'record_id' => '81000000-0000-0000-0000-000000000001', 'business_version' => 0],
            ['record_type' => 'site.consultant-sla-breach', 'record_id' => '81000000-0000-0000-0000-000000000001', 'business_version' => 4_294_967_296],
            ['record_type' => 'site.consultant-sla-breach', 'record_id' => '81000000-0000-0000-0000-000000000001', 'business_version' => '1'],
            ['record_type' => 'Site Consultant breach', 'record_id' => '81000000-0000-0000-0000-000000000001', 'business_version' => 1],
        ] as $source) {
            try {
                app(RecordSiteNotification::class)->record(
                    'site-source-validation', self::CONSULTANT_ACCOUNT_ID, self::PROJECT_ID, self::CONTRACT_ID,
                    'overdue', 'A Site inspection response exceeded its four-hour window.',
                    '/dashboard/site/inspections/81000000-0000-0000-0000-000000000001?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID,
                    'site.ir.claim', true, 'Structural', now(), $source, 'site-inspection-sla-breach-recorded',
                );
                self::fail('An invalid immutable source tuple must be rejected before persistence.');
            } catch (\InvalidArgumentException $exception) {
                self::assertSame('Site notification data is invalid.', $exception->getMessage());
            }
        }

        self::assertSame(0, DB::table('site_notifications')->count());
    }

    public function test_owner_sla_history_keeps_the_original_breach_visible_after_a_later_grade(): void
    {
        $this->seedClaimableSiteInspection('100.000000000');
        $this->claimSeededInspection();
        DB::table('execution_appointments')->where('contract_id', self::CONTRACT_ID)->update(['effective_until' => '2026-10-28 16:00:00']);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a'],
            'effective_until' => '2026-10-28 16:00:00',
        ]);

        Carbon::setTestNow('2026-10-27 14:30:01');
        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        self::assertSame(1, DB::table('site_consultant_sla_breaches')->count());
        self::assertSame(self::CONSULTANT_ACCOUNT_ID, DB::table('site_consultant_sla_breaches')->value('responsible_customer_account_id'));
        $assignedBreach = DB::table('site_consultant_sla_breaches')->first();
        self::assertNotNull($assignedBreach);
        $assignedNotice = DB::table('site_notifications')
            ->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('source_record_type', 'site.consultant-sla-breach')
            ->where('source_record_id', $assignedBreach->id)
            ->first();
        self::assertNotNull($assignedNotice);
        $assignedInbox = app(ListSiteNotifications::class)->list($this->consultantUser, self::CONTRACT_ID);
        self::assertContains($assignedNotice->id, array_column($assignedInbox['items'], 'id'));

        $this->seedConsultantInspectionPhoto('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');
        $payload = $this->gradeCPayload('88000000-0000-0000-0000-000000000042', '89000000-0000-0000-0000-000000000042');
        $payload['grade'] = 'A';
        $payload['verifiedQuantity'] = '60.250000001';
        unset($payload['reason']);
        $this->postJson('/api/v1/site/inspection-requests/81000000-0000-0000-0000-000000000001/grades', $payload, [
            'Idempotency-Key' => 'sla-history-grade-after-breach-01', 'If-Match' => '"2"',
        ])->assertCreated();

        $owner = $this->actAsOwnerOutageAdministrator();
        ScopedAccessGrant::query()->create([
            'id' => '95200000-0000-0000-0000-000000000002',
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-administrator',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00', 'effective_until' => '2026-10-28 16:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1,
            'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Storage::fake('local');
        $rulesFileVersionId = '96000000-0000-0000-0000-000000000201';
        $rulesFileId = '97000000-0000-0000-0000-000000000201';
        $rulesDocumentId = '97000000-0000-0000-0000-000000000202';
        $rulesRecordId = '98000000-0000-0000-0000-000000000201';
        $rulesBytes = "%PDF-1.7\nSynthetic issued penalty rules\n";
        $rulesObjectVersionId = 'penalty-rules-source-object-v1';
        $rulesChecksum = hash('sha256', $rulesBytes);
        Storage::disk('local')->put('controlled-evidence/originals/'.$rulesObjectVersionId, $rulesBytes);
        DB::table('tender_packages')->insert([
            'id' => '78000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID, 'package_number' => 'SYN-001', 'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR), 'state' => 'published', 'business_version' => 1,
            'record_version' => 1, 'published_by_customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'penalty-rule-source-package-001',
            'command_fingerprint' => str_repeat('c', 64), 'issued_at' => '2026-10-26 10:00:00',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'controlled:'.$rulesFileVersionId, 'file_version_id' => $rulesFileVersionId, 'file_id' => $rulesFileId,
            'filename' => 'issued-penalty-rules.pdf', 'media_type' => 'application/pdf',
            'uploader_actor_id' => '65000000-0000-0000-0000-000000000004', 'uploader_company_id' => self::OWNER_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => $rulesObjectVersionId, 'checksum_sha256' => $rulesChecksum,
            'project_id' => self::PROJECT_ID, 'scope_company_id' => null, 'scope_contract_id' => null, 'scope_tender_id' => null,
            'owning_record_type' => 'project-document', 'owning_record_id' => $rulesDocumentId, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null,
            'correction' => null, 'created_at' => now(),
        ]);
        DB::table('tender_package_file_versions')->insert([
            'id' => '79000000-0000-0000-0000-000000000201', 'tender_package_id' => '78000000-0000-0000-0000-000000000001',
            'file_version_id' => $rulesFileVersionId, 'kind' => 'penaltyRules',
            'source_ref' => json_encode(['recordType' => 'project-document', 'recordId' => $rulesDocumentId, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        DB::table('penalty_rule_version_provenance_sources')->insert([
            'id' => '99000000-0000-0000-0000-000000000201', 'project_id' => self::PROJECT_ID,
            'tender_package_id' => '78000000-0000-0000-0000-000000000001', 'package_business_version' => 1,
            'rules_record_type' => 'penalty-rules', 'rules_record_id' => $rulesRecordId, 'rules_business_version' => 1,
            'issued_file_version_id' => $rulesFileVersionId, 'issued_file_id' => $rulesFileId,
            'issued_object_version_id' => $rulesObjectVersionId, 'issued_checksum_sha256' => $rulesChecksum,
            'owning_record_type' => 'project-document', 'owning_record_id' => $rulesDocumentId,
            'owning_business_version' => 1, 'created_at' => now(),
        ]);
        Passport::actingAs($owner);
        $path = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/consultant-sla/breaches';
        $response = $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.inspection_ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.responsible_company_id', self::CONSULTANT_COMPANY_ID)
            ->assertJsonPath('data.items.0.responsible_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.grade_outcome.grade', 'A')
            ->assertJsonPath('meta.page', 1)
            ->assertJsonPath('meta.has_more', false);

        $breachCount = DB::table('site_consultant_sla_breaches')->count();
        $auditCount = DB::table('site_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $fileDownloadCount = DB::table('controlled_file_download_audits')->count();
        $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.breach_ref.recordId', $response->json('data.items.0.breach_ref.recordId'))
            ->assertJsonPath('data.items.0.grade_outcome.grade', 'A');
        $candidatePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/consultant-sla-candidates';
        $candidateResponse = $this->getJson($candidatePath)
            ->assertOk()
            ->assertJsonPath('data.items.0.source_ref.recordId', $response->json('data.items.0.breach_ref.recordId'))
            ->assertJsonPath('data.items.0.inspection_ref.recordId', '81000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.status', 'pending-review')
            ->assertJsonPath('data.items.0.penalty_rules_ref.fileVersionId', $rulesFileVersionId)
            ->assertJsonPath('data.items.0.response_grade', 'A')
            ->assertJsonMissingPath('data.items.0.amount')
            ->assertJsonMissingPath('data.items.0.currency')
            ->assertJsonMissingPath('data.items.0.formula')
            ->assertJsonMissingPath('data.items.0.payment_status')
            ->assertJsonMissingPath('data.items.0.deduction');
        self::assertGreaterThanOrEqual(4, $candidateResponse->json('data.items.0.elapsed_hours_at_breach'));
        self::assertSame(0.0, $candidateResponse->json('data.items.0.verified_outage_hours'));
        self::assertSame($response->json('data.items.0.grade_outcome.graded_at'), $candidateResponse->json('data.items.0.response_at'));
        self::assertGreaterThanOrEqual(4, $candidateResponse->json('data.items.0.elapsed_hours_until_response'));
        self::assertCount(1, $candidateResponse->json('data.items'));
        $rulesDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/'.$rulesFileVersionId.'/content');
        $rulesDownload->assertOk()->assertHeader('Content-Length', (string) strlen($rulesBytes))
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame($rulesBytes, $rulesDownload->streamedContent());
        self::assertStringContainsString('private', (string) $rulesDownload->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $rulesDownload->headers->get('Cache-Control'));
        self::assertSame(1, DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'started')->count());
        self::assertSame(1, DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'completed')->count());
        $startedDownloadsBeforeUnstatable = DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'started')->count();
        $completedDownloadsBeforeUnstatable = DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'completed')->count();
        $this->installUnstatablePenaltyRulesObjectStore();
        UnstatablePenaltyRulesSourceStream::$closeCount = 0;

        $unavailableRulesResponse = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/'.$rulesFileVersionId.'/content')
            ->assertStatus(503);
        self::assertEqualsCanonicalizing(['error', 'meta'], array_keys($unavailableRulesResponse->json()));
        self::assertEqualsCanonicalizing(['code', 'message', 'retryable'], array_keys($unavailableRulesResponse->json('error')));
        $unavailableRulesResponse->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.message', 'Required source is unavailable.')
            ->assertJsonPath('error.retryable', true)
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id', 'data_as_of']])
            ->assertDontSee($rulesBytes, false)
            ->assertDontSee('Private unstatable penalty rules source', false)
            ->assertDontSee('issued-penalty-rules.pdf', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');

        self::assertSame(1, UnstatablePenaltyRulesSourceStream::$closeCount);
        self::assertSame($startedDownloadsBeforeUnstatable, DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'started')->count());
        self::assertSame($completedDownloadsBeforeUnstatable, DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'completed')->count());
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['tender_business_version' => 2]);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/'.$rulesFileVersionId.'/content')
            ->assertNotFound()->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.message', 'Required source is unavailable.')->assertJsonPath('error.retryable', false);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['tender_business_version' => 1]);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/96000000-0000-0000-0000-000000000299/content')
            ->assertNotFound()->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.message', 'Required source is unavailable.')->assertJsonPath('error.retryable', false);
        self::assertSame(1, DB::table('controlled_file_download_audits')->where('file_version_id', $rulesFileVersionId)->where('event_type', 'started')->count());
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/95000000-0000-0000-0000-000000000091/content')
            ->assertNotFound();
        self::assertSame($breachCount, DB::table('site_consultant_sla_breaches')->count());
        self::assertSame($fileDownloadCount + 2, DB::table('controlled_file_download_audits')->count());

        $contractBusinessVersion = (int) DB::table('contracts')->where('id', self::CONTRACT_ID)->value('business_version');
        $overdueNcrId = '91000000-0000-0000-0000-000000000001';
        $timelyNcrId = '91000000-0000-0000-0000-000000000002';
        foreach ([[$overdueNcrId, 'open'], [$timelyNcrId, 'closed']] as [$ncrId, $state]) {
            DB::table('site_manual_ncrs')->insert([
                'id' => $ncrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
                'contract_business_version' => $contractBusinessVersion, 'discipline' => 'Structural', 'location' => 'Grid A1',
                'description' => 'Synthetic corrective action deadline', 'severity' => 'major',
                'required_corrective_action' => 'Complete the recorded corrective action.', 'deadline_at' => '2026-10-27 10:00:00',
                'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'origin' => 'manual', 'state' => $state,
                'issued_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
                'issued_at' => '2026-10-26 10:30:00', 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        ScopedAccessGrant::query()->create([
            'id' => '95200000-0000-0000-0000-000000000003',
            'customer_account_id' => self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ncr.respond'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00', 'effective_until' => '2026-10-28 16:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1,
            'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        $initialDeadlineCandidateEvents = DB::table('outbox_messages')
            ->where('event_type', 'site.ncr.response-deadline-candidate.recorded')
            ->where('aggregate_id', $overdueNcrId);
        self::assertSame(1, (clone $initialDeadlineCandidateEvents)->count());
        $initialDeadlineCandidate = (clone $initialDeadlineCandidateEvents)->first();
        $initialDeadlineCandidateEnvelope = json_decode($initialDeadlineCandidate->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('ncr-deadline', $initialDeadlineCandidateEnvelope['source']['recordType']);
        self::assertSame($overdueNcrId, $initialDeadlineCandidateEnvelope['payload']['ncrRef']['recordId']);
        $initialNcrNotice = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID)
            ->where('source_record_type', 'site.manual-ncr-deadline')->where('source_record_id', $overdueNcrId)->first();
        self::assertNotNull($initialNcrNotice);
        self::assertSame(1, (int) $initialNcrNotice->source_business_version);
        $initialContractorInbox = app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID);
        self::assertContains($initialNcrNotice->id, array_column($initialContractorInbox['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95200000-0000-0000-0000-000000000003')->update(['role_id' => 'contractor-site-engineer']);
        $wrongRoleContractorInbox = app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID);
        self::assertNotContains($initialNcrNotice->id, array_column($wrongRoleContractorInbox['items'], 'id'));
        ScopedAccessGrant::query()->whereKey('95200000-0000-0000-0000-000000000003')->update(['role_id' => 'contractor-site-manager']);
        DB::table('site_manual_ncr_responses')->insert([
            'id' => '92000000-0000-0000-0000-000000000002', 'ncr_id' => $timelyNcrId,
            'action_taken' => 'Synthetic timely response', 'completed_at' => '2026-10-27 09:50:00',
            'submitted_at' => '2026-10-27 09:55:00', 'late' => false, 'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'linked_inspection_request_id' => null, 'submitted_by_customer_account_id' => self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID,
            'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'business_version' => 1, 'created_at' => now(),
        ]);
        DB::table('site_manual_ncr_decisions')->insert([
            'id' => '92000000-0000-0000-0000-000000000003', 'ncr_id' => $timelyNcrId,
            'response_id' => '92000000-0000-0000-0000-000000000002', 'decision' => 'closed',
            'reason' => 'Synthetic later review of the timely response.', 'further_instructions' => null,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'decided_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'decided_by_company_id' => self::CONSULTANT_COMPANY_ID,
            'decided_at' => '2026-10-28 11:00:00', 'business_version' => 1, 'created_at' => now(),
        ]);
        self::assertGreaterThan(
            strtotime((string) DB::table('site_manual_ncr_responses')->where('id', '92000000-0000-0000-0000-000000000002')->value('submitted_at')),
            strtotime((string) DB::table('site_manual_ncr_decisions')->where('id', '92000000-0000-0000-0000-000000000003')->value('decided_at')),
        );
        $ncrCandidateResponse = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/ncr-response-deadline-candidates')
            ->assertOk()
            ->assertJsonPath('data.items.0.ncr_ref.recordId', $overdueNcrId)
            ->assertJsonPath('data.items.0.first_response_ref', null)
            ->assertJsonPath('data.items.0.response_was_timely', false)
            ->assertJsonPath('data.items.0.event_status', 'awaiting-active-contract-rule')
            ->assertJsonPath('data.items.0.issued_penalty_rules_ref.fileVersionId', $rulesFileVersionId)
            ->assertJsonPath('data.items.1.ncr_ref.recordId', $timelyNcrId)
            ->assertJsonPath('data.items.1.response_was_timely', true)
            ->assertJsonPath('data.items.1.event_status', 'no-missed-response')
            ->assertJsonMissingPath('data.items.0.amount')
            ->assertJsonMissingPath('data.items.0.currency')
            ->assertJsonMissingPath('data.items.0.financial_amount');
        self::assertCount(2, $ncrCandidateResponse->json('data.items'));

        $deadlineChangePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$overdueNcrId.'/commands:change-deadline';
        $deadlineChangePayload = [
            'target' => ['recordType' => 'ncr', 'recordId' => $overdueNcrId, 'businessVersion' => 1],
            'revisionRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => '93000000-0000-0000-0000-000000000001', 'businessVersion' => 2],
            'deadlineAt' => '2026-10-27T13:00:00+00:00',
            'reason' => 'Synthetic recorded extension after review.',
        ];
        $deadlineChangeHeaders = ['Idempotency-Key' => 'ncr-deadline-change-01', 'If-Match' => '"1"'];
        $this->postJson($deadlineChangePath, $deadlineChangePayload, $deadlineChangeHeaders)->assertForbidden();
        ScopedAccessGrant::query()->whereKey('95200000-0000-0000-0000-000000000002')->update([
            'permission_ids' => ['contract.read', 'site.ncr.deadline.change'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
        ]);
        $deadlineChange = $this->postJson($deadlineChangePath, $deadlineChangePayload, $deadlineChangeHeaders)
            ->assertCreated()
            ->assertJsonPath('data.deadlineRevisionRef.recordId', '93000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.previousDeadlineAt', '2026-10-27T10:00:00.000000Z')
            ->assertJsonPath('data.revisedDeadlineAt', '2026-10-27T13:00:00.000000Z')
            ->assertJsonPath('data.penaltyEffect', 'unavailable-until-active-contract-rule')
            ->assertJsonMissingPath('data.amount')
            ->assertJsonMissingPath('data.currency');
        $this->postJson($deadlineChangePath, $deadlineChangePayload, $deadlineChangeHeaders)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.deadlineRevisionRef.recordId', $deadlineChange->json('data.deadlineRevisionRef.recordId'));
        self::assertSame('2026-10-27 10:00:00', DB::table('site_manual_ncrs')->where('id', $overdueNcrId)->value('deadline_at'));
        self::assertSame(1, DB::table('site_manual_ncr_deadline_revisions')->where('ncr_id', $overdueNcrId)->count());
        app(ScanSiteNotificationDeadlines::class)->scanContract(self::CONTRACT_ID);
        $revisedNcrNotice = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ENTITLEMENT_ACCOUNT_ID)
            ->where('source_record_type', 'site.manual-ncr-deadline')->where('source_record_id', $overdueNcrId)
            ->where('source_business_version', 2)->first();
        self::assertNotNull($revisedNcrNotice);
        $revisedContractorInbox = app(ListSiteNotifications::class)->list($this->contractorUser, self::CONTRACT_ID);
        $visibleNcrNotices = array_column($revisedContractorInbox['items'], 'id');
        self::assertNotContains($initialNcrNotice->id, $visibleNcrNotices);
        self::assertContains($revisedNcrNotice->id, $visibleNcrNotices);
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.deadline.change')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $overdueNcrId)->where('event_type', 'workflow.transition.committed')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $overdueNcrId)->where('event_type', 'site.ncr.response-deadline-candidate.recorded')->count());
        $revisedDeadlineCandidate = DB::table('outbox_messages')
            ->where('aggregate_id', $overdueNcrId)
            ->where('event_type', 'site.ncr.response-deadline-candidate.recorded')
            ->where('event_id', '!=', $initialDeadlineCandidate->event_id)
            ->first();
        $revisedDeadlineCandidateEnvelope = json_decode($revisedDeadlineCandidate->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('ncr-deadline-revision', $revisedDeadlineCandidateEnvelope['source']['recordType']);
        self::assertSame('93000000-0000-0000-0000-000000000001', $revisedDeadlineCandidateEnvelope['source']['recordId']);
        self::assertSame(2, $revisedDeadlineCandidateEnvelope['source']['businessVersion']);
        $this->postJson($deadlineChangePath, [
            'target' => ['recordType' => 'ncr', 'recordId' => $overdueNcrId, 'businessVersion' => 1],
            'revisionRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => '93000000-0000-0000-0000-000000000002', 'businessVersion' => 2],
            'deadlineAt' => '2026-10-30T10:00:00+00:00',
            'reason' => 'Synthetic conflicting revision.',
        ], ['Idempotency-Key' => 'ncr-deadline-change-02', 'If-Match' => '"1"'])->assertStatus(409);
        $afterRevision = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/ncr-response-deadline-candidates')
            ->assertOk()
            ->assertJsonPath('data.items.0.ncr_ref.recordId', $timelyNcrId)
            ->assertJsonPath('data.items.0.response_history.0.response_was_timely', true)
            ->assertJsonPath('data.items.1.ncr_ref.recordId', $overdueNcrId)
            ->assertJsonPath('data.items.1.deadline_at', '2026-10-27T10:00:00.000000Z')
            ->assertJsonPath('data.items.1.current_deadline_at', '2026-10-27T13:00:00.000000Z')
            ->assertJsonPath('data.items.1.deadline_revisions.0.revision_ref.recordId', '93000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.1.response_history', [])
            ->assertJsonMissingPath('data.items.1.financial_amount');
        self::assertCount(2, $afterRevision->json('data.items'));
        $this->getJson('/api/v1/contracts/'.self::FOREIGN_CONTRACT_ID.'/penalties/consultant-sla-candidates')->assertNotFound();
        Passport::actingAs($this->consultantUser);
        $this->getJson($candidatePath)->assertNotFound();
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/penalties/rules/95000000-0000-0000-0000-000000000091/content')->assertNotFound();
        self::assertSame($breachCount, DB::table('site_consultant_sla_breaches')->count());
        self::assertSame($auditCount, DB::table('site_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_owner_uploads_private_outage_evidence_bound_to_exact_contract_and_replays_safely(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsOwnerOutageAdministrator();
        $outageId = '81200000-0000-0000-0000-000000000020';
        $path = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/outages/'.$outageId.'/evidence';
        $headers = ['Idempotency-Key' => 'owner-outage-upload-020'];
        $file = UploadedFile::fake()->createWithContent('utility-outage-report.pdf', '%PDF-1.7 synthetic outage evidence');

        $response = $this->post($path, ['file' => $file], $headers)->assertCreated();
        $fileVersionId = $response->json('data.file_version_id');
        self::assertIsString($fileVersionId);
        self::assertSame(['data' => ['file_version_id' => $fileVersionId]], $response->json());

        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($metadata);
        self::assertSame(self::PROJECT_ID, $metadata->project_id);
        self::assertSame(self::OWNER_COMPANY_ID, $metadata->uploader_company_id);
        self::assertSame(self::OWNER_COMPANY_ID, $metadata->scope_company_id);
        self::assertSame(self::CONTRACT_ID, $metadata->scope_contract_id);
        self::assertSame('system-outage', $metadata->owning_record_type);
        self::assertSame($outageId, $metadata->owning_record_id);
        self::assertSame(1, (int) $metadata->owning_business_version);
        self::assertSame('system-outage', $metadata->evidence_kind);

        $this->post($path, ['file' => $file], $headers)->assertOk()->assertJsonPath('data.file_version_id', $fileVersionId);
        $this->post($path, ['file' => UploadedFile::fake()->createWithContent('changed.pdf', '%PDF-1.7 changed bytes')], $headers)
            ->assertStatus(409)->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', [
            'target' => ['recordType' => 'system-outage', 'recordId' => $outageId, 'businessVersion' => 1],
            'startAt' => '2026-10-26T10:15:00Z',
            'endAt' => '2026-10-26T10:20:00Z',
            'evidenceFileVersionId' => $fileVersionId,
        ], ['Idempotency-Key' => 'verify-uploaded-outage-020', 'If-Match' => '"1"'])->assertCreated();
        $evidenceRef = json_decode((string) DB::table('site_verified_outages')->where('id', $outageId)->value('evidence_ref'), true, flags: JSON_THROW_ON_ERROR);
        self::assertSame($fileVersionId, $evidenceRef['fileVersionId']);

        ScopedAccessGrant::query()->whereKey('95200000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/outages/81200000-0000-0000-0000-000000000021/evidence', [
            'file' => UploadedFile::fake()->createWithContent('revoked.pdf', '%PDF-1.7 revoked'),
        ], ['Idempotency-Key' => 'owner-outage-upload-revoked'])->assertNotFound();
    }

    public function test_outage_evidence_upload_requires_owner_grant_and_available_contract(): void
    {
        $this->seedClaimableSiteInspection();
        $path = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/outages/81200000-0000-0000-0000-000000000022/evidence';
        $file = fn () => UploadedFile::fake()->createWithContent('outage.pdf', '%PDF-1.7 synthetic');

        $this->actAsContractorSubmitter();
        $this->post($path, ['file' => $file()], ['Idempotency-Key' => 'outage-upload-contractor'])->assertNotFound();

        $owner = $this->actAsOwnerOutageAdministrator();
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['site_activation' => 'Locked']);
        $this->post($path, ['file' => $file()], ['Idempotency-Key' => 'outage-upload-locked'])->assertNotFound();

        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['site_activation' => 'Available']);
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update(['scope_contract_id' => self::FOREIGN_CONTRACT_ID]);
        Passport::actingAs($owner);
        $this->post($path, ['file' => $file()], ['Idempotency-Key' => 'outage-upload-foreign-grant'])->assertNotFound();

        self::assertSame(0, DB::table('controlled_file_versions')->where('owning_record_type', 'system-outage')->count());
    }

    public function test_site_outage_verification_denies_non_owner_and_owner_with_wrong_contract_grant(): void
    {
        $this->seedClaimableSiteInspection();
        $outageId = '81200000-0000-0000-0000-000000000010';
        $this->seedOwnerOutageEvidence($outageId, '88200000-0000-0000-0000-000000000010');
        $payload = [
            'target' => ['recordType' => 'system-outage', 'recordId' => $outageId, 'businessVersion' => 1],
            'startAt' => '2026-10-27T10:15:00Z',
            'endAt' => '2026-10-27T11:15:00Z',
            'evidenceFileVersionId' => '88200000-0000-0000-0000-000000000010',
        ];

        $this->actAsContractorSubmitter();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $payload, ['Idempotency-Key' => 'outage-denied-contractor', 'If-Match' => '"1"'])
            ->assertForbidden();

        $ownerUser = $this->actAsOwnerOutageAdministrator();
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')
            ->update(['scope_contract_id' => self::FOREIGN_CONTRACT_ID]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $payload, ['Idempotency-Key' => 'outage-denied-wrong-contract', 'If-Match' => '"1"'])
            ->assertForbidden();

        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')
            ->update(['scope_contract_id' => self::CONTRACT_ID, 'permission_ids' => json_encode(['site.notifications.read'], JSON_THROW_ON_ERROR)]);
        Passport::actingAs($ownerUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', $payload, ['Idempotency-Key' => 'outage-denied-wrong-permission', 'If-Match' => '"1"'])
            ->assertForbidden();

        self::assertSame(0, DB::table('site_verified_outages')->count());
        self::assertSame(0, DB::table('site_verified_outage_commands')->count());
        self::assertSame(0, DB::table('site_audits')->where('action', 'site.outage.verify')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.system-outage')->count());
    }

    public function test_site_outage_verification_rolls_back_when_outbox_persistence_fails(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsOwnerOutageAdministrator();
        DB::table('scoped_access_grants')->where('id', '95200000-0000-0000-0000-000000000001')->update(['effective_until' => '2026-10-28 13:00:00']);
        Carbon::setTestNow('2026-10-27 10:30:00');
        $outageId = '81200000-0000-0000-0000-000000000011';
        $this->seedOwnerOutageEvidence($outageId, '88200000-0000-0000-0000-000000000011');

        $this->withFailingSiteInsert(
            'outbox_messages',
            'site_outage_outbox_failure',
            "NEW.aggregate_type = 'site.system-outage' AND NEW.aggregate_id = '{$outageId}'",
            function () use ($outageId): void {
                $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/commands:verify-outage', [
                    'target' => ['recordType' => 'system-outage', 'recordId' => $outageId, 'businessVersion' => 1],
                    'startAt' => '2026-10-27T10:15:00Z',
                    'endAt' => '2026-10-27T10:20:00Z',
                    'evidenceFileVersionId' => '88200000-0000-0000-0000-000000000011',
                ], ['Idempotency-Key' => 'verify-outage-rollback-01', 'If-Match' => '"1"'])->assertStatus(500);
            },
        );

        self::assertSame(0, DB::table('site_verified_outages')->where('id', $outageId)->count());
        self::assertSame(0, DB::table('site_verified_outage_commands')->where('command_id', 'verify-outage-rollback-01')->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $outageId)->where('action', 'site.outage.verify')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'site.system-outage')->where('aggregate_id', $outageId)->count());
    }

    private function actAsOwnerOutageAdministrator(): User
    {
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'user_id' => $user->id,
        ]);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY_ID, '65000000-0000-0000-0000-000000000004');
        ScopedAccessGrant::query()->create([
            'id' => '95200000-0000-0000-0000-000000000001',
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-administrator',
            'permission_ids' => ['site.outage.verify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-10-26 10:00:00', 'effective_until' => '2026-10-26 13:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1,
            'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($user);

        return $user;
    }

    private function seedOwnerOutageEvidence(string $outageId, string $fileVersionId): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'outage-evidence-meta-'.substr($outageId, -1), 'file_version_id' => $fileVersionId,
            'file_id' => '89200000-0000-0000-0000-'.substr($outageId, -12), 'filename' => 'outage-evidence.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => '65000000-0000-0000-0000-000000000004',
            'uploader_company_id' => self::OWNER_COMPANY_ID, 'server_recorded_at' => '2026-10-26 11:59:00',
            'object_version_id' => 'outage-evidence-v'.substr($outageId, -1), 'checksum_sha256' => str_repeat('d', 64),
            'project_id' => self::PROJECT_ID, 'scope_company_id' => self::OWNER_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID,
            'owning_record_type' => 'system-outage', 'owning_record_id' => $outageId, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'evidence_kind' => 'system-outage', 'created_at' => '2026-10-26 11:59:00',
        ]);
    }

    /** Spec 301: the Site Assistant is off until the owner enables it; nothing is sent and nothing is offered. */
    public function test_site_assistant_is_off_by_default_and_sends_nothing(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $fake = $this->fakeSiteAssistantModel(configured: false);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant')
            ->assertOk()
            ->assertJsonPath('data.available', false)
            ->assertJsonPath('data.remainingThisMonth', 0);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Column ready'], ['Accept' => 'application/json'])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'ASSISTANT_DISABLED');
        self::assertSame([], $fake->calls);
        self::assertSame(0, DB::table('site_assistant_uses')->count());
    }

    /** Spec 301: choices are mapped from short refs to the engineer's own options; anything else is dropped. */
    public function test_site_assistant_drafts_only_from_the_engineers_own_options_and_records_use(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $fake = $this->fakeSiteAssistantModel(output: [
            'reply' => 'Filled in. Check the photo note.',
            'workItemRef' => 'W1', 'drawingRef' => 'D1',
            'locationGrid' => 'Level 3, grid A1-B2', 'activity' => 'Column reinforcement ready for pour',
            'inspectionType' => 'standard', 'windowStart' => now('UTC')->addDay()->toDateString(), 'windowEnd' => now('UTC')->addDay()->toDateString(),
            'observations' => ['Spacers may be missing near the base.'],
        ]);

        $response = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', [
            'message' => 'العمود A1 جاهز للاستلام بكرة',
            'history' => json_encode([['role' => 'engineer', 'text' => 'Column A1'], ['role' => 'assistant', 'text' => 'Which level?']]),
            'locale' => 'ar',
            'photo' => UploadedFile::fake()->image('column.jpg', 40, 40),
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.reply', 'Filled in. Check the photo note.')
            ->assertJsonPath('data.draft.workItem.workItemId', '85000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.draft.workItem.discipline', 'Structural')
            ->assertJsonPath('data.draft.drawing.id', '86000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.draft.locationGrid', 'Level 3, grid A1-B2')
            ->assertJsonPath('data.draft.inspectionType', 'standard')
            ->assertJsonPath('data.observations.0', 'Spacers may be missing near the base.')
            ->assertJsonPath('data.remainingThisMonth', 4);
        self::assertNotNull($response->json('data.draft.inspectionWindow.startDate'));

        self::assertCount(1, $fake->calls);
        [$system, $messages] = $fake->calls[0];
        self::assertStringContainsString('W1 | STR-01 | Reinforced concrete column', $system);
        self::assertStringNotContainsString('85000000-0000-0000-0000-000000000001', $system, 'Record ids never reach the model.');
        self::assertSame('user', $messages[0]['role']);
        $last = $messages[array_key_last($messages)];
        self::assertSame('image', $last['content'][0]['type']);
        self::assertSame('العمود A1 جاهز للاستلام بكرة', $last['content'][1]['text']);
        self::assertSame(1, DB::table('site_assistant_uses')->where('company_id', self::CONTRACTOR_COMPANY_ID)->where('outcome', 'answered')->count());
        self::assertSame(0, DB::table('site_inspection_requests')->where('activity', 'Column reinforcement ready for pour')->count(), 'The assistant never submits.');

        // A ref that is not in the engineer's list, or a drawing from another line, is dropped rather than trusted.
        $fake->output = ['reply' => 'Done', 'workItemRef' => 'W9', 'drawingRef' => 'D7', 'locationGrid' => null, 'activity' => null,
            'inspectionType' => 'urgent', 'windowStart' => '2020-01-01', 'windowEnd' => '2020-01-02', 'observations' => []];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Use W9'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.draft.workItem', null)
            ->assertJsonPath('data.draft.drawing', null)
            ->assertJsonPath('data.draft.inspectionType', null)
            ->assertJsonPath('data.draft.inspectionWindow', null);
    }

    public function test_site_assistant_is_hidden_from_people_outside_the_contractor_submitter_role(): void
    {
        $this->seedClaimableSiteInspection();
        $fake = $this->fakeSiteAssistantModel();
        Passport::actingAs($this->consultantUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'INSPECTION_ASSISTANT_NOT_FOUND');
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Show me the BOQ'], ['Accept' => 'application/json'])
            ->assertNotFound();
        self::assertSame([], $fake->calls);
    }

    public function test_site_assistant_stops_at_the_company_monthly_cap(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        config(['services.site_assistant.monthly_drafts_per_company' => 1]);
        $fake = $this->fakeSiteAssistantModel();

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Column ready'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.remainingThisMonth', 0);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant')
            ->assertOk()
            ->assertJsonPath('data.available', false);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Again'], ['Accept' => 'application/json'])
            ->assertStatus(429)
            ->assertJsonPath('error.code', 'ASSISTANT_LIMIT_REACHED');
        self::assertCount(1, $fake->calls);
    }

    public function test_site_assistant_reports_a_model_failure_without_a_draft(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $fake = $this->fakeSiteAssistantModel();
        $fake->fail = true;

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-assistant/drafts', ['message' => 'Column ready'], ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'ASSISTANT_UNAVAILABLE')
            ->assertJsonPath('error.retryable', true);
        self::assertSame(1, DB::table('site_assistant_uses')->where('outcome', 'failed')->count());
    }

    /** Spec 350: the daily report assistant shares the spec 301 switch; off means nothing offered and nothing sent. */
    public function test_daily_report_assistant_is_off_by_default_and_sends_nothing(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $fake = $this->fakeSiteAssistantModel(configured: false);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant')
            ->assertOk()
            ->assertJsonPath('data.available', false)
            ->assertJsonPath('data.remainingThisMonth', 0);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant/drafts', ['message' => 'Sunny, 40 workers'], ['Accept' => 'application/json'])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'ASSISTANT_DISABLED');
        self::assertSame([], $fake->calls);
        self::assertSame(0, DB::table('site_assistant_uses')->count());
    }

    /** Spec 350: only people who may write daily reports on the contract can use it. */
    public function test_daily_report_assistant_is_hidden_from_people_who_cannot_write_daily_reports(): void
    {
        $this->seedClaimableSiteInspection();
        $fake = $this->fakeSiteAssistantModel();

        // The inspection submitter without the daily report permission.
        $this->actAsContractorSubmitter();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DAILY_REPORT_ASSISTANT_NOT_FOUND');

        Passport::actingAs($this->consultantUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant')->assertNotFound();
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant/drafts', ['message' => 'Show me the BOQ'], ['Accept' => 'application/json'])
            ->assertNotFound();
        self::assertSame([], $fake->calls);
    }

    /** Spec 350: the whole report comes back checked against the report's own limits; nothing is issued. */
    public function test_daily_report_assistant_drafts_a_checked_report_from_the_current_form_and_records_use(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $today = now('UTC')->toDateString();
        $fake = $this->fakeSiteAssistantModel(output: [
            'reply' => 'Filled in. How many hours did the pour take?',
            'report' => [
                'reportDate' => $today,
                'weather' => "Sunny,\n 32°C",
                'labourCount' => 45,
                'equipment' => ['Tower crane x1', '', 'Concrete pump x1'],
                'completedActivities' => ['Level 3 slab rebar, grid B-C', str_repeat('x', 400)],
                'ongoingActivities' => ['Formwork level 4'],
                'issues' => [],
                'delays' => ['Concrete arrived 2 hours late'],
                'sheet' => [
                    'weatherCondition' => 'good', 'temperature' => '32°C', 'humidity' => null, 'notes' => null,
                    'activities' => [['activity' => 'Slab rebar', 'location' => 'Level 3', 'hours' => '8', 'quantityDone' => 12.5, 'unit' => 't', 'crews' => 2, 'rateItemId' => '11111111-1111-1111-1111-111111111111']],
                    'materials' => [['material' => 'Ready-mix C30', 'quantity' => '30 m3', 'notes' => null]],
                    'staff' => [['role' => 'Site engineer', 'count' => 2]],
                    'workers' => [['trade' => 'Steel fixers', 'count' => 20, 'notes' => null], ['trade' => null, 'count' => null, 'notes' => null]],
                    'equipment' => [['name' => 'Tower crane', 'count' => 1, 'location' => 'North side', 'notes' => null]],
                ],
            ],
            'observations' => ['Two workers may be without helmets.'],
        ]);

        $current = ['reportDate' => $today, 'weather' => 'Hot', 'labourCount' => 40, 'equipment' => [], 'completedActivities' => [],
            'ongoingActivities' => [], 'issues' => [], 'delays' => [], 'sheet' => ['weatherCondition' => null]];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant/drafts', [
            'message' => 'الجو مشمس ٣٢ درجة، ٤٥ عامل، خلصنا حديد سقف الدور التالت',
            'current' => json_encode($current),
            'locale' => 'ar',
            'photo' => UploadedFile::fake()->image('site.jpg', 40, 40),
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.reply', 'Filled in. How many hours did the pour take?')
            ->assertJsonPath('data.draft.reportDate', $today)
            ->assertJsonPath('data.draft.weather', 'Sunny, 32°C')
            ->assertJsonPath('data.draft.labourCount', 45)
            ->assertJsonPath('data.draft.equipment', ['Tower crane x1', 'Concrete pump x1'])
            ->assertJsonPath('data.draft.completedActivities.0', 'Level 3 slab rebar, grid B-C')
            ->assertJsonPath('data.draft.delays.0', 'Concrete arrived 2 hours late')
            ->assertJsonPath('data.draft.sheet.weatherCondition', 'good')
            ->assertJsonPath('data.draft.sheet.activities.0.quantityDone', 12.5)
            ->assertJsonPath('data.draft.sheet.activities.0.crews', 2)
            ->assertJsonMissingPath('data.draft.sheet.activities.0.rateItemId')
            ->assertJsonCount(1, 'data.draft.sheet.workers')
            ->assertJsonPath('data.observations.0', 'Two workers may be without helmets.')
            ->assertJsonPath('data.remainingThisMonth', 4);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant')->assertOk()
            ->assertJsonPath('data.available', true)->assertJsonPath('data.remainingThisMonth', 4);
        self::assertCount(1, $fake->calls);
        [$system, $messages] = $fake->calls[0];
        self::assertStringContainsString('daily progress report', $system);
        $last = $messages[array_key_last($messages)];
        self::assertSame('image', $last['content'][0]['type']);
        self::assertStringContainsString('"weather":"Hot"', $last['content'][1]['text'], 'The model sees the form as it stands.');
        self::assertStringContainsString('٤٥ عامل', $last['content'][2]['text']);
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'daily-report')->where('outcome', 'answered')->count());
        self::assertSame(0, DB::table('site_daily_reports')->count(), 'The assistant never creates or issues a report.');

        // Values outside the report's limits are dropped rather than trusted.
        $fake->output = ['reply' => 'Done', 'observations' => [], 'report' => [
            'reportDate' => now('UTC')->addDays(3)->toDateString(), 'weather' => null, 'labourCount' => -4,
            'equipment' => 'crane', 'completedActivities' => [], 'ongoingActivities' => [], 'issues' => [], 'delays' => [],
            'sheet' => ['weatherCondition' => 'stormy', 'temperature' => str_repeat('9', 30), 'humidity' => null, 'notes' => null,
                'activities' => [], 'materials' => [], 'staff' => [['role' => 'Foreman', 'count' => 1.5]], 'workers' => [], 'equipment' => []],
        ]];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant/drafts', ['message' => 'Change it'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.draft.reportDate', null)
            ->assertJsonPath('data.draft.labourCount', null)
            ->assertJsonPath('data.draft.equipment', [])
            ->assertJsonPath('data.draft.sheet.weatherCondition', null)
            ->assertJsonPath('data.draft.sheet.temperature', str_repeat('9', 20))
            ->assertJsonPath('data.draft.sheet.staff.0.count', null);

        // A malformed form is refused before anything is sent.
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-report-assistant/drafts', ['message' => 'Hi', 'current' => '[1,2]'], ['Accept' => 'application/json'])
            ->assertStatus(422)->assertJsonPath('error.code', 'INVALID_REQUEST');
        self::assertCount(2, $fake->calls);
    }

    /** @param array<string,mixed>|null $output */
    private function fakeSiteAssistantModel(bool $configured = true, ?array $output = null): object
    {
        $fake = new class($configured, $output) implements SiteAssistantModel
        {
            /** @var list<array{string,array<int,mixed>}> */
            public array $calls = [];

            public bool $fail = false;

            /** @param array<string,mixed>|null $output */
            public function __construct(public bool $configured, public ?array $output) {}

            public function isConfigured(): bool
            {
                return $this->configured;
            }

            public function modelName(): string
            {
                return 'fake-model';
            }

            public function complete(string $system, array $messages, array $schema): array
            {
                $this->calls[] = [$system, $messages];
                if ($this->fail) {
                    throw new SiteAssistantUnavailable('fake failure');
                }

                return ['outcome' => 'answered', 'output' => $this->output ?? ['reply' => 'Which drawing?', 'workItemRef' => null, 'drawingRef' => null,
                    'locationGrid' => null, 'activity' => null, 'inspectionType' => null, 'windowStart' => null, 'windowEnd' => null, 'observations' => []],
                    'inputTokens' => 1200, 'outputTokens' => 150, 'cacheReadTokens' => 0];
            }
        };
        $this->app->instance(SiteAssistantModel::class, $fake);

        return $fake;
    }

    public function test_site_voice_notes_attach_only_before_an_inspection_request_is_sent_and_play_for_its_readers(): void
    {
        Storage::fake('local');
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $inspectionId = '81000000-0000-0000-0000-000000000301';
        $notesUrl = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/voice-notes/inspection-request/'.$inspectionId;
        $voice = $this->fakeVoiceNote();
        $expectedBytes = file_get_contents($voice->getRealPath());

        $this->post($notesUrl, ['file' => UploadedFile::fake()->image('not-audio.jpg')], ['Idempotency-Key' => 'voice-ir-image-01'])
            ->assertStatus(422);
        $noteId = $this->post($notesUrl, ['file' => $voice], ['Idempotency-Key' => 'voice-ir-01'])
            ->assertCreated()->json('data.file_version_id');
        self::assertIsString($noteId);
        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $noteId)->first();
        self::assertNotNull($metadata);
        self::assertSame('ir-voice-note', $metadata->owning_record_type);
        self::assertSame($inspectionId, $metadata->owning_record_id);
        self::assertSame(self::CONTRACT_ID, $metadata->scope_contract_id);
        // Nobody can listen before the request is sent.
        $this->getJson($notesUrl)->assertNotFound();

        $photoId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspection-requests/'.$inspectionId.'/evidence', [
            'workItemId' => '85000000-0000-0000-0000-000000000001',
            'drawingId' => '86000000-0000-0000-0000-000000000001',
            'drawingBusinessVersion' => 2,
            'file' => UploadedFile::fake()->image('completed-work.jpg', 1, 1),
        ], ['Idempotency-Key' => 'voice-ir-photo-01'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/inspection-requests', $this->submissionPayloadForEvidence($inspectionId, $photoId), $this->submissionHeaders('voice-ir-submit-01'))
            ->assertCreated();

        // Once sent, no note can be added.
        $this->post($notesUrl, ['file' => $this->fakeVoiceNote()], ['Idempotency-Key' => 'voice-ir-late-01'])->assertNotFound();
        $this->getJson($notesUrl)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.fileVersionId', $noteId);
        $own = $this->get($notesUrl.'/'.$noteId)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertStringStartsWith('audio/', (string) $own->headers->get('Content-Type'));
        self::assertSame($expectedBytes, $own->streamedContent());

        // The consultant hears it only after claiming the request.
        Passport::actingAs($this->consultantUser);
        $this->getJson($notesUrl)->assertNotFound();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/commands:claim', [], [
            'Idempotency-Key' => '82000000-0000-0000-0000-000000000301',
        ])->assertCreated();
        $this->grantGradeCAuthority();
        $this->getJson($notesUrl)->assertOk()->assertJsonCount(1, 'data');
        self::assertSame($expectedBytes, $this->get($notesUrl.'/'.$noteId)->assertOk()->streamedContent());
        $this->get($notesUrl.'/'.$photoId)->assertNotFound();
    }

    public function test_site_voice_notes_on_daily_reports_are_capped_locked_on_issue_and_follow_report_access(): void
    {
        Storage::fake('local');
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $reportId = '81000000-0000-0000-0000-000000000302';
        $notesUrl = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/voice-notes/daily-report/'.$reportId;

        $noteIds = [];
        foreach ([1, 2, 3] as $index) {
            $noteIds[] = $this->post($notesUrl, ['file' => $this->fakeVoiceNote($index)], ['Idempotency-Key' => 'voice-daily-0'.$index])
                ->assertCreated()->json('data.file_version_id');
        }
        $this->post($notesUrl, ['file' => $this->fakeVoiceNote()], ['Idempotency-Key' => 'voice-daily-04'])
            ->assertStatus(422)->assertJsonPath('error.code', 'VOICE_NOTE_LIMIT_REACHED');

        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($reportId), ['Idempotency-Key' => 'voice-daily-issue-01'])
            ->assertCreated();
        $this->assertDatabaseHas('site_daily_reports', ['id' => $reportId, 'state' => 'issued']);
        $this->post($notesUrl, ['file' => $this->fakeVoiceNote()], ['Idempotency-Key' => 'voice-daily-late-01'])->assertNotFound();

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.daily-report.read'],
        ]);
        Passport::actingAs($this->consultantUser);
        $this->getJson($notesUrl)->assertOk()->assertJsonCount(3, 'data')->assertJsonPath('data.0.fileVersionId', $noteIds[0]);
        $this->get($notesUrl.'/'.$noteIds[2])->assertOk()->assertHeader('Cache-Control');
        // A note id from another record type never plays through this report.
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/voice-notes/inspection-request/'.$reportId.'/'.$noteIds[0])->assertNotFound();
    }

    /** A real, tiny WAV file so the server's content sniffing sees audio. */
    private function fakeVoiceNote(int $number = 1): UploadedFile
    {
        $samples = str_repeat(pack('v', 0), 800);
        $wav = 'RIFF'.pack('V', 36 + strlen($samples)).'WAVE'
            .'fmt '.pack('VvvVVvv', 16, 1, 1, 8000, 16000, 2, 16)
            .'data'.pack('V', strlen($samples)).$samples;

        return UploadedFile::fake()->createWithContent('voice-note-'.$number.'.wav', $wav);
    }

    private function seedClaimableSiteInspection(
        ?string $contractedQuantity = null,
        ?array $evidenceRefs = null,
        ?string $dueAt = '2026-10-27 10:30:00',
        string $handoverCreatedBy = self::CONSULTANT_ACCOUNT_ID,
        string $designDiscipline = 'Structural',
        string $siteDiscipline = 'Structural',
    ): void {
        $ownerAccountId = '65000000-0000-0000-0000-000000000004';
        $contractorAccountId = '65000000-0000-0000-0000-000000000005';
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner PM', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $contractorAccountId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor SM', 'status' => 'active', 'record_version' => 1]);

        $handoverId = '83000000-0000-0000-0000-000000000001';
        $handoverRevisionId = '83000000-0000-0000-0000-000000000002';
        if ($handoverCreatedBy !== self::CONSULTANT_ACCOUNT_ID) {
            CustomerAccount::query()->firstOrCreate(['id' => $handoverCreatedBy], ['company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic handover creator', 'status' => 'active', 'record_version' => 1]);
        }
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $handoverRevisionId, 'handover_id' => $handoverId, 'contract_id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID,
            'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => '2026-10-26', 'effective_date' => '2026-10-26',
            'site_conditions' => 'Ready', 'constraints' => 'None', 'observations' => 'Handover complete',
            'designated_owner_project_manager_id' => $ownerAccountId, 'designated_contractor_site_manager_id' => $contractorAccountId,
            'created_by_customer_account_id' => $handoverCreatedBy, 'command_id' => 'handover-create-test-1', 'command_fingerprint' => str_repeat('a', 64),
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
            'item_code' => 'STR-01', 'description' => 'Reinforced concrete column', 'discipline' => $designDiscipline, 'unit' => 'm3', 'contracted_quantity' => $contractedQuantity, 'location' => 'Grid A1',
            'record_version' => 1, 'created_at' => '2026-10-26 10:15:00', 'updated_at' => '2026-10-26 10:15:00',
        ]);
        DB::table('design_drawings')->insert([
            'id' => '87000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'discipline' => $designDiscipline, 'drawing_number' => 'S-01',
            'drawing_number_normalized' => 'S-01', 'title' => 'Column design', 'drawing_type' => 'Construction', 'status' => 'draft',
            'command_id' => '87000000-0000-0000-0000-000000000003', 'command_fingerprint' => str_repeat('c', 64),
            'registered_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'record_version' => 1, 'business_revision' => 1,
            'registered_at' => '2026-10-26 09:00:00', 'created_at' => '2026-10-26 09:00:00', 'updated_at' => '2026-10-26 09:00:00',
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => '87000000-0000-0000-0000-000000000002', 'project_id' => self::PROJECT_ID, 'drawing_id' => '87000000-0000-0000-0000-000000000001',
            'discipline' => $designDiscipline, 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => '88000000-0000-0000-0000-000000000001',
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
            ], JSON_THROW_ON_ERROR), 'discipline' => $siteDiscipline, 'drawing_number' => 'SD-01',
            'title' => 'Column reinforcement', 'status' => 'approved-for-field', 'submitted_by_customer_account_id' => $contractorAccountId,
            'reviewed_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'review_reason' => 'Approved for construction', 'submitted_at' => '2026-10-26 10:20:00',
            'reviewed_at' => '2026-10-26 10:25:00', 'business_version' => 2, 'record_version' => 2, 'created_at' => '2026-10-26 10:20:00', 'updated_at' => '2026-10-26 10:25:00',
        ]);
        DB::table('site_inspection_requests')->insert([
            'id' => '81000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => $handoverId, 'handover_revision_id' => $handoverRevisionId, 'handover_business_version' => 1,
            'contract_work_item_id' => '85000000-0000-0000-0000-000000000001', 'site_contractor_drawing_id' => '86000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 2, 'location_grid' => 'A1', 'activity' => 'Column reinforcement before pour', 'discipline' => $siteDiscipline,
            'inspection_type' => 'standard', 'state' => 'submitted', 'submitted_by_customer_account_id' => $contractorAccountId, 'submitted_at' => '2026-10-26 10:30:00',
            'evidence_refs' => $evidenceRefs === null ? null : json_encode($evidenceRefs, JSON_THROW_ON_ERROR),
            'due_at' => $dueAt, 'business_version' => 1, 'record_version' => 1, 'created_at' => '2026-10-26 10:30:00', 'updated_at' => '2026-10-26 10:30:00',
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

    private function residentEngineerUser(): User
    {
        $accountId = '65000000-0000-0000-0000-000000000008';
        $existingUserId = CustomerAccountLoginIdentity::query()->where('customer_account_id', $accountId)->value('user_id');
        if ($existingUserId !== null) {
            return User::query()->findOrFail((int) $existingUserId);
        }

        $user = User::factory()->create();
        CustomerAccount::query()->firstOrCreate(['id' => $accountId], [
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Resident Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000001')->replicate();
        $grant->id = '95000000-0000-0000-0000-000000000008';
        $grant->customer_account_id = $accountId;
        $grant->role_id = 'execution-resident-engineer';
        $grant->restrictions = ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $grant->effective_until = '2026-10-28 00:00:00';
        $grant->save();

        return $user;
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

    private function grantGradeDNoticeReadAuthority(string $residentEngineerAccountId = self::CONSULTANT_ACCOUNT_ID): void
    {
        foreach ([
            ['95000000-0000-0000-0000-000000000040', $residentEngineerAccountId, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer'],
            ['95000000-0000-0000-0000-000000000041', '65000000-0000-0000-0000-000000000004', self::OWNER_COMPANY_ID, 'owner-project-manager'],
            ['95000000-0000-0000-0000-000000000042', '65000000-0000-0000-0000-000000000005', self::CONTRACTOR_COMPANY_ID, 'contractor-site-manager'],
        ] as [$id, $accountId, $companyId, $role]) {
            ScopedAccessGrant::query()->create([
                'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
                'permission_ids' => ['site.ncr.read'], 'context' => [],
                'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
                'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
                'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
                'effective_from' => '2026-10-26 10:00:00', 'effective_until' => '2026-10-26 11:00:00',
                'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'grant_version' => 1,
                'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            ]);
        }
    }

    private function grantGradeDisputeAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ir.dispute'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['correction-required', 'rejected']],
        ]);
    }

    private function grantConsultantClaimAuthority(): void
    {
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'role_id' => 'execution-site-engineer', 'permission_ids' => ['contract.read', 'site.ir.claim'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
        ]);
    }

    /** @return array{siteQuantities:array,ipcOptions:array} */
    private function capturePaymentEligibilitySnapshot(): array
    {
        $grant = ScopedAccessGrant::query()->findOrFail('95000000-0000-0000-0000-000000000007');
        $previousAuthority = [
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'restrictions' => $grant->restrictions,
        ];
        $grant->update([
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['payments.ipc.submit'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
        ]);

        try {
            Passport::actingAs($this->contractorUser);
            $ipcOptions = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claim-options')
                ->assertOk()
                ->json('data.items');

            return [
                'siteQuantities' => app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1),
                'ipcOptions' => $ipcOptions,
            ];
        } finally {
            $grant->update($previousAuthority);
        }
    }

    private function assertUnstatableSiteStreamUnavailable(string $path, string $recordId, string $startedAction, string $completedAction, string $errorCode, string $privateBytes, string $privateFilename): void
    {
        if (! in_array('unstatable-site-inspection-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-inspection-evidence', UnstatableSiteInspectionEvidenceStream::class);
        }
        UnstatableSiteInspectionEvidenceStream::$closeCount = 0;
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-inspection-evidence://site-private-file', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        $startedBefore = DB::table('site_audits')->where('record_id', $recordId)->where('action', $startedAction)->count();
        $completedBefore = DB::table('site_audits')->where('record_id', $recordId)->where('action', $completedAction)->count();

        $response = $this->get($path);

        $response->assertStatus(503)->assertJsonPath('error.code', $errorCode)->assertJsonPath('error.retryable', true)
            ->assertDontSee($privateBytes, false)
            ->assertDontSee($privateFilename, false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteInspectionEvidenceStream::$closeCount);
        self::assertSame($startedBefore, DB::table('site_audits')->where('record_id', $recordId)->where('action', $startedAction)->count());
        self::assertSame($completedBefore, DB::table('site_audits')->where('record_id', $recordId)->where('action', $completedAction)->count());
    }

    /** @return array<string,mixed> */
    private function disputeActionPayload(string $disputeId, string $sourceId, string $sourceType, ?string $outcome, string $action): array
    {
        $payload = [
            'target' => ['recordType' => 'grade-dispute', 'recordId' => $disputeId, 'businessVersion' => 1],
            'sourceRef' => ['recordType' => $sourceType, 'recordId' => $sourceId, 'businessVersion' => 1],
            'reason' => 'Recorded reason for the '.$action.' action.', 'evidenceFileVersionIds' => ['88000000-0000-0000-0000-000000000002'],
        ];
        if ($outcome !== null) {
            $payload['outcome'] = $outcome;
        }

        return $payload;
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

    private function seedConsultantInspectionPhoto(string $fileVersionId, string $evidenceId, string $mediaType = 'image/jpeg', string $inspectionId = '81000000-0000-0000-0000-000000000001', int $businessVersion = 2, ?string $checksumSha256 = null): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => $evidenceId,
            'file_version_id' => $fileVersionId,
            'file_id' => '88000000-0000-0000-0000-'.substr($fileVersionId, -12),
            'filename' => 'consultant-inspection-photo.jpg',
            'media_type' => $mediaType,
            'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => '2026-10-26 10:31:00',
            'object_version_id' => 'consultant-inspection-photo-v1',
            'checksum_sha256' => $checksumSha256 ?? str_repeat('c', 64),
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
    private function gradeDPayload(string $fileVersionId): array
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
        self::assertSame(0, DB::table('site_notifications')
            ->where('recipient_customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('project_id', self::PROJECT_ID)
            ->where('contract_id', self::CONTRACT_ID)
            ->count());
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
        // Publish the synthetic setup rows before independent worker connections start.
        // RefreshDatabase notices the committed connection at teardown and refreshes the
        // schema before the next test, preserving the DatabaseMigrations isolation boundary.
        if (DB::connection()->transactionLevel() > 0) {
            DB::connection()->commit();
            RefreshDatabaseState::$migrated = false;
        }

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

        $originalReport = $this->dailyReportPayload($originalId);
        $correctionPayload = [
            ...$this->dailyReportPayload($revisionId),
            'correctionReason' => 'Corrected labour count after signed timesheet review.',
        ];
        $correctionHeaders = ['Idempotency-Key' => 'daily-report-revise-01'];
        $correctionResponse = $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', $correctionPayload, $correctionHeaders)
            ->assertCreated()
            ->assertJsonPath('data.record_ref.recordId', $revisionId)
            ->assertJsonPath('data.record_ref.businessVersion', 2);
        $correctionReplay = $this->postJson('/api/v1/site/daily-reports/'.$originalId.'/commands:revise', $correctionPayload, $correctionHeaders)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame($correctionResponse->json('data.record_ref'), $correctionReplay->json('data.record_ref'));

        $revision = DB::table('site_daily_reports')->where('id', $revisionId)->first();
        self::assertNotNull($revision);
        self::assertSame($originalId, $revision->root_report_id);
        self::assertSame($originalId, $revision->corrects_report_id);
        self::assertSame('issued', $revision->state);
        self::assertSame('Corrected labour count after signed timesheet review.', $revision->correction_reason);
        self::assertSame(2, (int) $revision->business_version);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit', 'site.daily-report.submit', 'site.daily-report.revise', 'site.daily-report.read'],
        ]);
        $this->getJson('/api/v1/site/daily-reports/'.$originalId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $originalId)
            ->assertJsonPath('data.ref.businessVersion', 1)
            ->assertJsonPath('data.correctsReportId', null)
            ->assertJsonPath('data.content.completedActivities', $originalReport['completedActivities']);
        $this->getJson('/api/v1/site/daily-reports/'.$revisionId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $revisionId)
            ->assertJsonPath('data.ref.businessVersion', 2)
            ->assertJsonPath('data.correctsReportId', $originalId)
            ->assertJsonPath('data.rootReportId', $originalId)
            ->assertJsonPath('data.correctionReason', 'Corrected labour count after signed timesheet review.');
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

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000001')->update([
            'permission_ids' => ['contract.read', 'site.daily-report.read'],
        ]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit', 'site.daily-report.submit', 'site.daily-report.revise', 'site.daily-report.read'],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['draft', 'issued']],
        ]);
        Passport::actingAs($this->contractorUser);
        $contractorDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$reportId.'/photos/'.$photoId)
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Length');
        self::assertNotSame('', $contractorDownload->streamedContent());

        Passport::actingAs($this->consultantUser);
        $download = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$reportId.'/photos/'.$photoId)
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Length');
        $downloadedBytes = $download->streamedContent();
        self::assertNotSame('', $downloadedBytes);
        $completedAudit = DB::table('site_audits')
            ->where('action', 'site.daily-report.photo.download.completed')
            ->where('record_id', $reportId)
            ->first();
        self::assertNotNull($completedAudit);
        $completedMetadata = json_decode($completedAudit->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame($photoId, $completedMetadata['fileVersionId']);
        self::assertSame(strlen($downloadedBytes), $completedMetadata['bytesSent']);
    }

    public function test_daily_report_correction_photo_upload_binds_the_fresh_replacement_to_its_next_version_before_revision(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $originalId = '81000000-0000-0000-0000-000000000102';
        $replacementId = '81000000-0000-0000-0000-000000000103';
        $originalUpload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports/'.$originalId.'/photos', [
            'file' => UploadedFile::fake()->image('daily-original-photo.jpg'),
            'businessVersion' => '1',
        ], ['Idempotency-Key' => 'daily-rpt-cphoto-original-upload-1'])->assertCreated();
        $originalPhotoId = $originalUpload->json('data.file_version_id');
        self::assertIsString($originalPhotoId);
        $this->postJson('/api/v1/site/daily-reports', [
            ...$this->dailyReportPayload($originalId), 'photoFileVersionIds' => [$originalPhotoId],
        ], ['Idempotency-Key' => 'daily-rpt-cphoto-orig-1'])->assertCreated();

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
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit', 'site.daily-report.submit', 'site.daily-report.revise', 'site.daily-report.read'],
        ]);
        $this->getJson('/api/v1/site/daily-reports/'.$originalId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $originalId)
            ->assertJsonPath('data.ref.businessVersion', 1)
            ->assertJsonPath('data.correctsReportId', null)
            ->assertJsonPath('data.content.photoFileVersionIds', [$originalPhotoId]);
        $this->getJson('/api/v1/site/daily-reports/'.$replacementId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $replacementId)
            ->assertJsonPath('data.ref.businessVersion', 2)
            ->assertJsonPath('data.correctsReportId', $originalId)
            ->assertJsonPath('data.rootReportId', $originalId)
            ->assertJsonPath('data.correctionReason', 'Corrected progress photograph after the site walk.')
            ->assertJsonPath('data.content.photoFileVersionIds', [$photoId]);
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

    public function test_awarded_contractor_reads_only_its_own_issued_daily_reports_with_current_read_grant(): void
    {
        $this->seedClaimableSiteInspection();
        $this->actAsContractorSubmitter();
        $this->grantDailyReportSubmissionAuthority();
        $reportId = '81000000-0000-0000-0000-000000000096';
        $this->postJson('/api/v1/site/daily-reports', $this->dailyReportPayload($reportId), ['Idempotency-Key' => 'daily-report-read-source-01'])->assertCreated();

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000007')->update([
            'permission_ids' => ['site.ir.submit', 'site.drawing.submit', 'site.daily-report.submit', 'site.daily-report.revise', 'site.daily-report.read'],
        ]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', $reportId)
            ->assertJsonPath('data.items.0.state', 'issued');
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $reportId)
            ->assertJsonPath('data.author.companyId', self::CONTRACTOR_COMPANY_ID)
            ->assertJsonPath('data.content.weather', 'Clear and dry');

        $rivalCompanyId = '65000000-0000-0000-0000-000000000061';
        $rivalAccountId = '65000000-0000-0000-0000-000000000062';
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $rival = User::factory()->create();
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic Rival Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rival->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000061',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($rival);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports')->assertNotFound();
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();

        $ownerUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000004', 'user_id' => $ownerUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000063',
            'customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-project-manager',
            'permission_ids' => ['site.daily-report.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['issued']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => '65000000-0000-0000-0000-000000000004',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/daily-reports')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', $reportId);
        $this->getJson('/api/v1/site/daily-reports/'.$reportId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.ref.recordId', $reportId);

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

    private function installUnstatablePenaltyRulesObjectStore(): void
    {
        if (! in_array('unstatable-penalty-rules-source', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-penalty-rules-source', UnstatablePenaltyRulesSourceStream::class);
        }

        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-penalty-rules-source://private', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
    }
}

final class UnstatableSiteInspectionEvidenceStream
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

final class UnstatablePenaltyRulesSourceStream
{
    public mixed $context;

    public static int $closeCount = 0;

    private int $position = 0;

    private string $bytes = "%PDF-1.7\nPrivate unstatable penalty rules source\n";

    public function stream_open(string $path, string $mode, int $options, ?string &$openedPath): bool
    {
        return true;
    }

    public function stream_read(int $count): string
    {
        $chunk = substr($this->bytes, $this->position, $count);
        $this->position += strlen($chunk);

        return $chunk;
    }

    public function stream_eof(): bool
    {
        return $this->position >= strlen($this->bytes);
    }

    public function stream_tell(): int
    {
        return $this->position;
    }

    public function stream_stat(): array|false
    {
        return false;
    }

    public function url_stat(string $path, int $flags): array|false
    {
        return false;
    }

    public function stream_close(): void
    {
        self::$closeCount++;
    }
}
