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
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Services\CompleteSiteMeetingAction;
use App\Modules\Site\Services\ListSiteNotifications;
use App\Modules\Site\Services\MaterializeInAppNotification;
use App\Modules\Site\Services\MaterializeSiteMeetingActionProjectNotification;
use App\Modules\Site\Services\ReadScopedSiteMeetingMinutes;
use App\Modules\Site\Services\RecordSiteNotification;
use App\Support\Json;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Symfony\Component\HttpFoundation\Response;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class MeetingMinutesWorkflowTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = '55000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_COMPANY = '55000000-0000-0000-0000-000000000012';

    private const CONSULTANT_COMPANY = '55000000-0000-0000-0000-000000000013';

    private const PROJECT = '75000000-0000-0000-0000-000000000011';

    private const CONTRACT = '76000000-0000-0000-0000-000000000011';

    private const OWNER_ACCOUNT = '65000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_ACCOUNT = '65000000-0000-0000-0000-000000000012';

    private const RE_ACCOUNT = '65000000-0000-0000-0000-000000000013';

    private const EXPIRED_READ_TEST = 'test_expired_subscription_keeps_scoped_reads_but_blocks_site_mutations';

    private User $engineer;

    private User $contractorUser;

    private string $passportTestKeyPath;

    protected function setUp(): void
    {
        parent::setUp();
        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-site-meeting-'.bin2hex(random_bytes(16));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        Carbon::setTestNow('2026-10-27 10:30:00.250000');
        foreach ([
            [self::OWNER_COMPANY, 'Owner', ['Client']],
            [self::CONTRACTOR_COMPANY, 'Contractor', ['Contractor']],
            [self::CONSULTANT_COMPANY, 'Consultant', ['Consultant']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }
        $this->engineer = User::factory()->create();
        foreach ([
            [self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'Owner Project Manager'],
            [self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY, 'Contractor Site Manager'],
            [self::RE_ACCOUNT, self::CONSULTANT_COMPANY, 'Resident Engineer'],
        ] as [$id, $companyId, $label]) {
            CustomerAccount::query()->create(['id' => $id, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        }
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::OWNER_ACCOUNT);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::CONTRACTOR_ACCOUNT);
        $expiredReadScenario = $this->name() === self::EXPIRED_READ_TEST;
        $this->seedCompanyOperationalSubscription(
            self::CONSULTANT_COMPANY,
            self::RE_ACCOUNT,
            $expiredReadScenario ? -8 : 30,
            $expiredReadScenario ? 'expired' : 'active',
        );
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::RE_ACCOUNT, 'user_id' => $this->engineer->id]);
        $this->contractorUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT, 'user_id' => $this->contractorUser->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Meeting minutes project', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->engineer->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:site-meeting:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY, 'tender_package_id' => '78000000-0000-0000-0000-000000000011',
            'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000012', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000011', 'state' => 'Active',
            'programme_status' => 'PendingApproval', 'site_activation' => 'Available',
            'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => '83000000-0000-0000-0000-000000000011', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000011', 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY, 'effective_from' => '2026-10-27 10:00:00', 'effective_until' => '2026-10-27 11:00:00',
            'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $handoverRevision = '83000000-0000-0000-0000-000000000012';
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $handoverRevision, 'handover_id' => '83000000-0000-0000-0000-000000000011', 'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT, 'business_version' => 1, 'contract_business_version' => 1,
            'inspection_date' => '2026-10-27', 'effective_date' => '2026-10-27', 'site_conditions' => 'Ready',
            'constraints' => 'None', 'observations' => 'Three-party handover complete',
            'designated_owner_project_manager_id' => self::OWNER_ACCOUNT, 'designated_contractor_site_manager_id' => self::CONTRACTOR_ACCOUNT,
            'created_by_customer_account_id' => self::RE_ACCOUNT, 'command_id' => 'meeting-handover-issue',
            'command_fingerprint' => str_repeat('a', 64), 'created_at' => now(),
        ]);
        foreach ([
            ['owner-project-manager', self::OWNER_ACCOUNT, self::OWNER_COMPANY],
            ['contractor-site-manager', self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY],
            ['execution-resident-engineer', self::RE_ACCOUNT, self::CONSULTANT_COMPANY],
        ] as $index => [$role, $accountId, $companyId]) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('84000000-0000-0000-0000-%012d', $index + 11), 'handover_revision_id' => $handoverRevision,
                'handover_business_version' => 1, 'actor_customer_account_id' => $accountId, 'company_id' => $companyId,
                'role_id' => $role, 'recorded_at' => now(), 'command_id' => 'meeting-handover-sign-'.$index,
                'command_fingerprint' => str_repeat('b', 64), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000011', 'customer_account_id' => self::RE_ACCOUNT,
            'company_id' => self::CONSULTANT_COMPANY, 'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.meeting.issue', 'site.meeting.read'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT, 'effective_from' => '2026-10-27 10:00:00',
            'effective_until' => '2026-10-27 11:00:00', 'grantor_customer_account_id' => self::RE_ACCOUNT,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000012', 'customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'company_id' => self::CONTRACTOR_COMPANY, 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.meeting.read', 'site.meeting.action.complete'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT, 'effective_from' => '2026-10-27 10:00:00',
            'effective_until' => '2026-10-27 11:00:00', 'grantor_customer_account_id' => self::RE_ACCOUNT,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($this->engineer);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);
        parent::tearDown();
    }

    public function test_resident_engineer_issues_immutable_minutes_with_open_action_audit_and_outbox(): void
    {
        [$minutesId, $actionId, $response, $command] = $this->issueMinutes();

        $response
            ->assertJsonPath('data.ref.recordId', $minutesId)
            ->assertJsonPath('data.issuedByAccountId', self::RE_ACCOUNT)
            ->assertJsonPath('data.actions.0.state', 'open')
            ->assertJsonPath('data.actions.0.completedAt', null)
            ->assertJsonPath('data.actions.0.completionEvidenceFileVersionIds', []);
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)
            ->assertOk()
            ->assertJsonPath('data.item.actions.0.state', 'open')
            ->assertJsonPath('data.item.actions.0.completedAt', null);

        $this->assertDatabaseHas('site_meeting_minutes', ['id' => $minutesId, 'contract_id' => self::CONTRACT, 'business_version' => 1]);
        $this->assertDatabaseHas('site_meeting_actions', ['id' => $actionId, 'meeting_minutes_id' => $minutesId]);
        self::assertSame(1, DB::table('site_audits')->where('record_id', $minutesId)->where('action', 'site.meeting.issue')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $minutesId)->where('aggregate_type', 'site.meeting-minutes')->count());
        $this->postJson('/api/v1/site/meeting-minutes', $command, ['Idempotency-Key' => $command['commandId']])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.ref.recordId', $minutesId);
        self::assertSame(1, DB::table('site_meeting_minutes')->where('id', $minutesId)->count());
        self::assertSame(1, DB::table('site_meeting_actions')->where('meeting_minutes_id', $minutesId)->count());
        self::assertSame(1, DB::table('site_meeting_commands')->where('command_id', $command['commandId'])->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $minutesId)->where('action', 'site.meeting.issue')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $minutesId)->where('aggregate_type', 'site.meeting-minutes')->count());
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->engineer->getAuthIdentifier())
            ->andReturn(self::RE_ACCOUNT, self::RE_ACCOUNT, null);
        $this->postJson('/api/v1/site/meeting-minutes', $command, ['Idempotency-Key' => $command['commandId']])->assertForbidden();
        self::assertSame(1, DB::table('site_meeting_minutes')->where('id', $minutesId)->count());
        self::assertSame(1, DB::table('site_meeting_commands')->where('command_id', $command['commandId'])->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $minutesId)->where('action', 'site.meeting.issue')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $minutesId)->where('aggregate_type', 'site.meeting-minutes')->count());
        $this->expectException(QueryException::class);
        DB::table('site_meeting_minutes')->where('id', $minutesId)->update(['agenda' => 'Changed after issue']);
    }

    public function test_notification_preferences_are_not_mutated_after_the_login_mapping_is_removed(): void
    {
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(6)
            ->with((int) $this->engineer->getAuthIdentifier())
            ->andReturn(self::RE_ACCOUNT, null, self::RE_ACCOUNT, null, self::RE_ACCOUNT, null);

        $notifications = app(ListSiteNotifications::class);
        $preferenceResult = $notifications->updatePreferences($this->engineer, self::CONTRACT, ['approved']);
        $readOneResult = $notifications->markRead($this->engineer, self::CONTRACT, '81000000-0000-0000-0000-000000000099');
        $readAllResult = $notifications->markAllRead($this->engineer, self::CONTRACT);

        self::assertSame('inaccessible', $preferenceResult['status']);
        self::assertSame('inaccessible', $readOneResult['status']);
        self::assertSame('inaccessible', $readAllResult['status']);
        self::assertSame(0, DB::table('site_notification_preferences')->where('customer_account_id', self::RE_ACCOUNT)->count());
        self::assertSame(0, DB::table('site_notifications')->where('recipient_customer_account_id', self::RE_ACCOUNT)->whereNotNull('read_at')->count());
    }

    public function test_daily_report_command_center_list_is_scoped_to_authorized_issued_contract_reports(): void
    {
        DB::table('scoped_access_grants')->where('id', '95000000-0000-0000-0000-000000000011')->update([
            'permission_ids' => json_encode(['site.meeting.issue', 'site.meeting.read', 'site.daily-report.read'], JSON_THROW_ON_ERROR),
        ]);
        DB::table('site_daily_reports')->insert([
            [
                'id' => '86000000-0000-0000-0000-000000000011', 'root_report_id' => null, 'corrects_report_id' => null,
                'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
                'author_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'author_company_id' => self::CONTRACTOR_COMPANY,
                'report_date' => '2026-10-27', 'content' => json_encode(['completedActivities' => ['Synthetic work'], 'privateNotes' => 'not listed'], JSON_THROW_ON_ERROR),
                'state' => 'issued', 'correction_reason' => null, 'submitted_at' => now()->subHour(), 'business_version' => 1,
                'record_version' => 1, 'created_at' => now()->subHour(), 'updated_at' => now()->subHour(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000012', 'root_report_id' => null, 'corrects_report_id' => null,
                'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
                'author_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'author_company_id' => self::CONTRACTOR_COMPANY,
                'report_date' => '2026-10-28', 'content' => json_encode(['completedActivities' => ['Draft work']], JSON_THROW_ON_ERROR),
                'state' => 'draft', 'correction_reason' => null, 'submitted_at' => null, 'business_version' => 1,
                'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000013', 'root_report_id' => null, 'corrects_report_id' => null,
                'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 0,
                'author_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'author_company_id' => self::CONTRACTOR_COMPANY,
                'report_date' => '2026-10-26', 'content' => json_encode(['completedActivities' => ['Old contract version']], JSON_THROW_ON_ERROR),
                'state' => 'issued', 'correction_reason' => null, 'submitted_at' => now()->subDay(), 'business_version' => 1,
                'record_version' => 1, 'created_at' => now()->subDay(), 'updated_at' => now()->subDay(),
            ],
        ]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/daily-reports')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordId', '86000000-0000-0000-0000-000000000011')
            ->assertJsonPath('data.items.0.state', 'issued')
            ->assertJsonMissingPath('data.items.0.content');

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/daily-reports')->assertNotFound();
    }

    public function test_expired_subscription_keeps_scoped_reads_but_blocks_site_mutations(): void
    {
        $minutesId = '81000000-0000-0000-0000-000000000021';
        DB::table('site_meeting_minutes')->insert([
            'id' => $minutesId,
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'contract_business_version' => 1,
            'meeting_type' => 'weekly-coordination',
            'meeting_date' => now()->subDays(10)->toDateString(),
            'attendee_account_ids' => json_encode([self::RE_ACCOUNT, self::CONTRACTOR_ACCOUNT], JSON_THROW_ON_ERROR),
            'agenda' => 'Review work completed before expiry',
            'decisions' => json_encode(['Continue under the active contract record'], JSON_THROW_ON_ERROR),
            'issued_file_version_ids' => json_encode([], JSON_THROW_ON_ERROR),
            'required_signature_account_ids' => json_encode([], JSON_THROW_ON_ERROR),
            'issued_by_customer_account_id' => self::RE_ACCOUNT,
            'issued_by_company_id' => self::CONSULTANT_COMPANY,
            'issued_at' => now()->subDays(10),
            'supersedes_minutes_id' => null,
            'supersedes_business_version' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now()->subDays(10),
        ]);

        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)
            ->assertOk()
            ->assertJsonPath('data.item.ref.recordId', $minutesId);

        $this->postJson('/api/v1/site/meeting-minutes', [])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'COMPANY_SUBSCRIPTION_REQUIRED');
        self::assertSame(1, DB::table('site_meeting_minutes')->where('id', $minutesId)->count());

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)
            ->assertOk()
            ->assertJsonPath('data.item.ref.recordId', $minutesId);

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);
        Passport::actingAs($this->engineer);
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)->assertNotFound();

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)->assertOk();
    }

    public function test_current_contract_scoped_meeting_history_returns_only_safe_summaries_and_conceals_wrong_or_revoked_scope(): void
    {
        [$minutesId] = $this->issueMinutes();

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes')
            ->assertOk()
            ->assertJsonPath('data.items.0.ref.recordType', 'site-meeting-minutes')
            ->assertJsonPath('data.items.0.ref.recordId', $minutesId)
            ->assertJsonPath('data.items.0.contractId', self::CONTRACT)
            ->assertJsonPath('data.items.0.meetingType', 'weekly-coordination')
            ->assertJsonPath('data.items.0.meetingDate', '2026-10-27')
            ->assertJsonPath('data.items.0.openActions.0.ref.recordId', '81000000-0000-0000-0000-000000000012')
            ->assertJsonPath('data.items.0.openActions.0.title', 'Submit the revised work schedule')
            ->assertJsonPath('data.items.0.openActions.0.dueDate', '2026-10-29')
            ->assertJsonMissingPath('data.items.0.attendeeAccountIds')
            ->assertJsonMissingPath('data.items.0.actions')
            ->assertJsonMissingPath('data.items.0.issuedFileVersionIds')
            ->assertJsonMissingPath('data.items.0.requiredSignatureAccountIds')
            ->assertJsonMissingPath('data.items.0.storageKey');

        $this->getJson('/api/v1/contracts/76000000-0000-0000-0000-000000000099/site/meeting-minutes')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes')->assertNotFound();
    }

    public function test_assigned_action_owner_completes_once_with_owned_exact_evidence_and_server_time(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $notifications = app(ListSiteNotifications::class);
        $assignedInbox = $notifications->list($this->contractorUser, self::CONTRACT);
        self::assertSame('ready', $assignedInbox['status']);
        self::assertCount(1, array_filter($assignedInbox['items'], static fn (array $item): bool => $item['category'] === 'assigned'));
        $assignedNotification = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->where('category', 'assigned')->first();
        self::assertNotNull($assignedNotification);
        self::assertSame('site-meeting-action', $assignedNotification->source_record_type);
        self::assertSame($actionId, $assignedNotification->source_record_id);
        self::assertSame(1, (int) $assignedNotification->source_business_version);
        DB::table('site_notifications')->where('id', $assignedNotification->id)
            ->update(['recipient_customer_account_id' => self::RE_ACCOUNT]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')
            ->update(['permission_ids' => ['site.meeting.issue', 'site.meeting.read', 'site.meeting.action.complete']]);
        $wrongRecipientInbox = $notifications->list($this->engineer, self::CONTRACT);
        self::assertSame('ready', $wrongRecipientInbox['status']);
        self::assertCount(0, array_filter($wrongRecipientInbox['items'], static fn (array $item): bool => $item['category'] === 'assigned'));
        DB::table('site_notifications')->where('id', $assignedNotification->id)
            ->update(['recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT]);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')
            ->update(['permission_ids' => ['site.meeting.issue', 'site.meeting.read']]);
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence', [
            'file' => UploadedFile::fake()->create('action-evidence.pdf', 1, 'application/pdf'),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000021'])->assertCreated();
        $fileVersionId = $upload->json('data.fileVersionId');
        self::assertIsString($fileVersionId);
        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $fileVersionId, 'owning_record_type' => 'site-meeting-action', 'owning_record_id' => $actionId,
            'owning_business_version' => 1, 'scope_contract_id' => self::CONTRACT, 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT,
        ]);
        $commandId = '82000000-0000-0000-0000-000000000012';
        $payload = [
            'commandType' => 'site.meeting.action.complete', 'commandId' => $commandId,
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$fileVersionId],
        ];

        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')
            ->update(['permission_ids' => ['site.meeting.issue', 'site.meeting.read', 'site.meeting.action.complete']]);
        Passport::actingAs($this->engineer);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', $payload, ['Idempotency-Key' => $commandId])
            ->assertForbidden();
        self::assertSame(0, DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count());

        Passport::actingAs($this->contractorUser);
        $completionResponse = $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', $payload, ['Idempotency-Key' => $commandId])
            ->assertCreated()
            ->assertJsonPath('data.state', 'completed')
            ->assertJsonPath('data.completionEvidenceFileVersionIds.0', $fileVersionId);
        $completionReplay = $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', $payload, ['Idempotency-Key' => $commandId])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        self::assertTrue(Json::sameValue($completionResponse->json('data.ref'), $completionReplay->json('data.ref')));
        self::assertSame($completionResponse->json('data.completionEvidenceFileVersionIds'), $completionReplay->json('data.completionEvidenceFileVersionIds'));
        self::assertSame($completionResponse->json('data.completedAt'), $completionReplay->json('data.completedAt'));
        $assignedInboxAfterCompletion = $notifications->list($this->contractorUser, self::CONTRACT);
        self::assertSame('ready', $assignedInboxAfterCompletion['status']);
        self::assertCount(0, array_filter($assignedInboxAfterCompletion['items'], static fn (array $item): bool => $item['category'] === 'assigned'));
        $completionCount = DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count();
        $auditCount = DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.complete')->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->count();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000012')
            ->update(['permission_ids' => ['site.meeting.issue', 'site.meeting.read']]);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', $payload, ['Idempotency-Key' => $commandId])
            ->assertForbidden();
        self::assertSame($completionCount, DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count());
        self::assertSame($auditCount, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.complete')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->count());
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)
            ->assertOk()
            ->assertJsonPath('data.item.actions.0.state', 'completed')
            ->assertJsonPath('data.item.actions.0.completionEvidenceFileVersionIds.0', $fileVersionId)
            ->assertJsonMissingPath('data.item.actions.0.objectVersionId');
        self::assertSame(1, DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.complete')->count());
        $notification = DB::table('site_notifications')->where('category', 'approved')->where('required_permission_id', 'site.meeting.read')->first();
        self::assertNotNull($notification);
        self::assertSame(self::RE_ACCOUNT, $notification->recipient_customer_account_id);
        self::assertSame('site-meeting-action', $notification->source_record_type);
        self::assertSame($actionId, $notification->source_record_id);
        self::assertSame(1, (int) $notification->source_business_version);
        $completionInbox = $notifications->list($this->engineer, self::CONTRACT);
        self::assertSame('ready', $completionInbox['status']);
        self::assertCount(1, array_filter($completionInbox['items'], static fn (array $item): bool => $item['category'] === 'approved'));

        $workflow = DB::table('outbox_messages')->where('event_type', 'workflow.transition.committed')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->first();
        $notificationIntent = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->first();
        self::assertNotNull($workflow);
        self::assertNotNull($notificationIntent);
        $event = json_decode((string) $workflow->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('contractor-site-manager', $event['attribution']['roleReference']);
        self::assertSame([$fileVersionId], array_column($event['payload']['evidenceRefs'], 'fileVersionId'));
        $intentPayload = json_decode((string) $notificationIntent->payload, true, 512, JSON_THROW_ON_ERROR);
        $intent = $intentPayload['in_app_notification'];
        $intentKeys = array_keys($intent);
        sort($intentKeys);
        self::assertSame(['category', 'contract_business_version', 'contract_id', 'discipline', 'meeting_minutes', 'project_id', 'recipient_account_id', 'record_state', 'required_permission_id', 'requires_execution_appointment', 'source', 'source_event_key', 'system_notice_code', 'target_path', 'title'], $intentKeys);
        self::assertSame('meeting-action-completed', $intent['system_notice_code']);
        self::assertSame($workflow->event_id, $intent['source_event_key']);
        self::assertSame(self::RE_ACCOUNT, $intent['recipient_account_id']);
        self::assertSame(self::PROJECT, $intent['project_id']);
        self::assertSame(self::CONTRACT, $intent['contract_id']);
        self::assertSame(1, $intent['contract_business_version']);
        self::assertSame('site-meeting-action', $intent['source']['record_type']);
        self::assertSame($actionId, $intent['source']['record_id']);
        self::assertSame(1, $intent['source']['business_version']);
        self::assertSame($minutesId, $intent['meeting_minutes']['record_id']);
        self::assertSame(1, $intent['meeting_minutes']['business_version']);
        self::assertSame('approved', $intent['category']);
        self::assertSame('A meeting action was completed.', $intent['title']);
        self::assertSame($notification->target_path, $intent['target_path']);
        self::assertSame('site.meeting.read', $intent['required_permission_id']);
        self::assertFalse($intent['requires_execution_appointment']);
        self::assertNull($intent['discipline']);
        self::assertSame('completed', $intent['record_state']);
        $projectIntents = DB::table('outbox_messages')->where('event_type', 'communications.project-notification.requested')
            ->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->orderBy('event_id')->get();
        self::assertCount(2, $projectIntents);
        self::assertEqualsCanonicalizing([self::CONTRACTOR_ACCOUNT, self::RE_ACCOUNT], $projectIntents->map(static function (object $row): string {
            return json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['project_notification']['recipient_account_id'];
        })->all());
        foreach ($projectIntents as $projectIntent) {
            $payload = json_decode((string) $projectIntent->payload, true, 512, JSON_THROW_ON_ERROR);
            self::assertSame($workflow->event_id, $payload['project_notification']['source_event_id']);
            self::assertSame($actionId, $payload['project_notification']['source_record_id']);
            self::assertSame(1, $payload['project_notification']['source_business_version']);
            self::assertSame($minutesId, $payload['project_notification']['meeting_minutes_id']);
            self::assertSame(1, $payload['project_notification']['meeting_minutes_business_version']);
            self::assertStringNotContainsString((string) DB::table('site_meeting_actions')->where('id', $actionId)->value('title'), (string) $projectIntent->payload);
            self::assertStringNotContainsString($fileVersionId, (string) $projectIntent->payload);
            $published = new WorkflowOutboxMessagePublished(
                (string) $projectIntent->event_id, (string) $projectIntent->event_type, (int) $projectIntent->schema_version,
                (string) $projectIntent->aggregate_type, (string) $projectIntent->aggregate_id, $projectIntent->scope_company_id,
                $projectIntent->scope_project_id, $payload, Carbon::parse($projectIntent->occurred_at)->toISOString(), 0,
            );
            app(MaterializeSiteMeetingActionProjectNotification::class)->consume($published);
            app(MaterializeSiteMeetingActionProjectNotification::class)->consume($published);
        }
        self::assertSame(2, DB::table('project_notifications')->where('source_event_id', $workflow->event_id)->count());
        self::assertSame(2, DB::table('project_notifications')->where('source_event_id', $workflow->event_id)->where('occurred_at', $workflow->occurred_at)->count());
        self::assertSame(4, DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->count());
        $projectInbox = app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT);
        self::assertSame('ready', $projectInbox['status']);
        $meetingActionNotices = array_values(array_filter($projectInbox['items'], static fn (array $item): bool => $item['code'] === 'site-meeting-action-completed'));
        self::assertCount(1, $meetingActionNotices);
        $projectNoticeKeys = array_keys($meetingActionNotices[0]);
        sort($projectNoticeKeys);
        self::assertSame(['code', 'id', 'occurredAt', 'readAt', 'targetPath'], $projectNoticeKeys);
        self::assertSame('/dashboard/site?projectId='.self::PROJECT.'&contractId='.self::CONTRACT.'&meetingMinutesId='.$minutesId.'#site-meeting-minutes', $meetingActionNotices[0]['targetPath']);
        self::assertSame(Carbon::parse($workflow->occurred_at)->toISOString(), Carbon::parse($meetingActionNotices[0]['occurredAt'])->toISOString());
        $contractorProjectNoticeId = $meetingActionNotices[0]['id'];
        self::assertSame('ready', app(ProjectNotifications::class)->open($this->contractorUser, self::PROJECT, $contractorProjectNoticeId)['status']);
        self::assertSame('ready', app(ProjectNotifications::class)->markRead($this->contractorUser, self::PROJECT, $contractorProjectNoticeId)['status']);
        $forgedProjectIntent = json_decode((string) $projectIntents->first()->payload, true, 512, JSON_THROW_ON_ERROR);
        $forgedProjectIntent['project_notification']['recipient_account_id'] = self::OWNER_ACCOUNT;
        $forgedEventId = (string) Str::uuid();
        app(MaterializeSiteMeetingActionProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $forgedEventId, 'communications.project-notification.requested', 1, 'site.meeting-action', $actionId,
            $projectIntents->first()->scope_company_id, self::PROJECT, $forgedProjectIntent, Carbon::parse($projectIntents->first()->occurred_at)->toISOString(), 0,
        ));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => $forgedEventId, 'recipient_customer_account_id' => self::OWNER_ACCOUNT,
            'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame(0, DB::table('project_notifications')->where('recipient_customer_account_id', self::OWNER_ACCOUNT)->where('source_event_id', $workflow->event_id)->count());
        self::assertSame(hash('sha256', implode('|', [$workflow->event_id, self::RE_ACCOUNT])), $notification->dedupe_key);

        $contractorIntent = $projectIntents->first(static function (object $row): bool {
            return json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['project_notification']['recipient_account_id'] === self::CONTRACTOR_ACCOUNT;
        });
        $contractorIntentPayload = json_decode((string) $contractorIntent->payload, true, 512, JSON_THROW_ON_ERROR);
        $mismatchedVersionPayload = $contractorIntentPayload;
        $mismatchedVersionPayload['project_notification']['meeting_minutes_business_version'] = 2;
        $mismatchedVersionEventId = (string) Str::uuid();
        app(MaterializeSiteMeetingActionProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $mismatchedVersionEventId, (string) $contractorIntent->event_type, (int) $contractorIntent->schema_version,
            (string) $contractorIntent->aggregate_type, (string) $contractorIntent->aggregate_id, $contractorIntent->scope_company_id,
            $contractorIntent->scope_project_id, $mismatchedVersionPayload, Carbon::parse($contractorIntent->occurred_at)->toISOString(), 0,
        ));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => $mismatchedVersionEventId, 'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);

        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT)->update(['status' => 'inactive', 'record_version' => 2]);
        $inactiveAccountEventId = (string) Str::uuid();
        app(MaterializeSiteMeetingActionProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $inactiveAccountEventId, (string) $contractorIntent->event_type, (int) $contractorIntent->schema_version,
            (string) $contractorIntent->aggregate_type, (string) $contractorIntent->aggregate_id, $contractorIntent->scope_company_id,
            $contractorIntent->scope_project_id, $contractorIntentPayload, Carbon::parse($contractorIntent->occurred_at)->toISOString(), 0,
        ));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => $inactiveAccountEventId, 'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);
        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT)->update(['status' => 'active', 'record_version' => 3]);

        $misdirectedIntent = $intentPayload;
        $misdirectedIntent['in_app_notification']['recipient_account_id'] = self::CONTRACTOR_ACCOUNT;
        $misdirectedEventId = (string) Str::uuid();
        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $misdirectedEventId,
            (string) $notificationIntent->event_type,
            (int) $notificationIntent->schema_version,
            (string) $notificationIntent->aggregate_type,
            (string) $notificationIntent->aggregate_id,
            $notificationIntent->scope_company_id,
            $notificationIntent->scope_project_id,
            $misdirectedIntent,
            now()->toISOString(),
            0,
        ));
        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $misdirectedEventId,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'outcome' => 'suppressed',
            'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame(0, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->where('source_record_id', $actionId)->where('system_notice_code', 'meeting-action-completed')->count());

        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            (string) $notificationIntent->event_id,
            (string) $notificationIntent->event_type,
            (int) $notificationIntent->schema_version,
            (string) $notificationIntent->aggregate_type,
            (string) $notificationIntent->aggregate_id,
            $notificationIntent->scope_company_id,
            $notificationIntent->scope_project_id,
            $intentPayload,
            Carbon::parse($notificationIntent->occurred_at)->toISOString(),
            0,
        ));
        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $notificationIntent->event_id,
            'recipient_customer_account_id' => self::RE_ACCOUNT,
            'outcome' => 'materialized',
            'failure_code' => null,
        ]);
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::RE_ACCOUNT)
            ->where('source_record_id', $actionId)->where('system_notice_code', 'meeting-action-completed')->count());

        $actionTitle = DB::table('site_meeting_actions')->where('id', $actionId)->value('title');
        $meetingAgenda = DB::table('site_meeting_minutes')->where('id', $minutesId)->value('agenda');
        self::assertIsString($actionTitle);
        self::assertIsString($meetingAgenda);
        self::assertStringNotContainsString($actionTitle, json_encode($intentPayload, JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString($meetingAgenda, json_encode($intentPayload, JSON_THROW_ON_ERROR));
        self::assertStringNotContainsString($fileVersionId, json_encode($intentPayload, JSON_THROW_ON_ERROR));

        app(RecordSiteNotification::class)->record(
            $intent['source_event_key'], $intent['recipient_account_id'], $intent['project_id'], $intent['contract_id'],
            $intent['category'], $intent['title'], $intent['target_path'], $intent['required_permission_id'],
            $intent['requires_execution_appointment'], $intent['discipline'], now(), $intent['source'], $intent['system_notice_code'],
        );
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::RE_ACCOUNT)->where('source_record_id', $actionId)->count());
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000012')->update(['status' => 'revoked', 'revoked_at' => now()]);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT)['status']);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->open($this->contractorUser, self::PROJECT, $contractorProjectNoticeId)['status']);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->markRead($this->contractorUser, self::PROJECT, $contractorProjectNoticeId)['status']);
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000011')->update(['status' => 'revoked', 'revoked_at' => now()]);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->list($this->engineer, self::PROJECT)['status']);
        $assignerIntent = $projectIntents->first(static function (object $row): bool {
            return json_decode((string) $row->payload, true, 512, JSON_THROW_ON_ERROR)['project_notification']['recipient_account_id'] === self::RE_ACCOUNT;
        });
        $assignerPayload = json_decode((string) $assignerIntent->payload, true, 512, JSON_THROW_ON_ERROR);
        $revokedEventId = (string) Str::uuid();
        app(MaterializeSiteMeetingActionProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            $revokedEventId, (string) $assignerIntent->event_type, (int) $assignerIntent->schema_version,
            (string) $assignerIntent->aggregate_type, (string) $assignerIntent->aggregate_id, $assignerIntent->scope_company_id,
            $assignerIntent->scope_project_id, $assignerPayload, Carbon::parse($assignerIntent->occurred_at)->toISOString(), 0,
        ));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => $revokedEventId, 'recipient_customer_account_id' => self::RE_ACCOUNT,
            'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable',
        ]);
        $this->getJson('/api/v1/site/meeting-minutes/'.$minutesId)->assertNotFound();
    }

    public function test_competing_mysql_action_completions_commit_once_without_duplicate_audit_or_outbox(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence', [
            'file' => UploadedFile::fake()->create('action-race-evidence.pdf', 1, 'application/pdf'),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000031'])->assertCreated();
        $fileVersionId = $upload->json('data.fileVersionId');
        self::assertIsString($fileVersionId);

        $inputs = [];
        foreach (['82000000-0000-0000-0000-000000000032', '82000000-0000-0000-0000-000000000033'] as $commandId) {
            $inputs[] = [
                'command_id' => $commandId, 'minutes_id' => $minutesId, 'minutes_business_version' => 1,
                'action_id' => $actionId, 'action_business_version' => 1, 'evidence_file_version_ids' => [$fileVersionId],
            ];
        }

        $results = $this->runParallelActionCompletions($this->contractorUser->id, $inputs[0], $inputs[1], $actionId);
        $statuses = array_column($results, 'status');
        sort($statuses);
        self::assertSame(['already-completed', 'completed'], $statuses);
        self::assertNotSame($results[0]['pid'], $results[1]['pid'], 'The race must use independent worker processes.');
        self::assertSame(1, DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count());
        self::assertSame(1, DB::table('site_meeting_commands')->whereIn('command_id', array_column($inputs, 'command_id'))->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.complete')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('aggregate_type', 'site.meeting-action')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('event_type', 'workflow.transition.committed')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $actionId)->where('event_type', 'communications.in-app.requested')->count());
    }

    public function test_completed_action_evidence_download_requires_current_scoped_meeting_read_and_exact_version_membership(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $bytes = 'private meeting action evidence';
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence', [
            'file' => UploadedFile::fake()->createWithContent('action-evidence.pdf', $bytes),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000022'])->assertCreated()->json('data.fileVersionId');
        self::assertIsString($fileVersionId);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', [
            'commandType' => 'site.meeting.action.complete', 'commandId' => '82000000-0000-0000-0000-000000000023',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$fileVersionId],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000023'])->assertCreated();

        $download = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/'.$fileVersionId);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($bytes));
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.started')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.completed')->count());

        $foreignCompanyId = '55000000-0000-0000-0000-000000000099';
        $foreignAccountId = '65000000-0000-0000-0000-000000000099';
        $foreignUser = User::factory()->create();
        Company::query()->create(['id' => $foreignCompanyId, 'label' => 'Synthetic Unappointed Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $foreignAccountId, 'company_id' => $foreignCompanyId, 'label' => 'Unappointed Meeting Reader', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $foreignAccountId, 'user_id' => $foreignUser->id]);
        Passport::actingAs($foreignUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/'.$fileVersionId)->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.started')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.completed')->count());

        Passport::actingAs($this->contractorUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/79000000-0000-0000-0000-000000000099')->assertNotFound();
        ScopedAccessGrant::query()->whereKey('95000000-0000-0000-0000-000000000012')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/'.$fileVersionId)->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.started')->count());
    }

    public function test_completed_action_evidence_download_rechecks_the_login_account_after_the_scoped_read(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence', [
            'file' => UploadedFile::fake()->createWithContent('identity-race-evidence.pdf', 'synthetic private evidence'),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000041'])->assertCreated()->json('data.fileVersionId');
        self::assertIsString($fileVersionId);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', [
            'commandType' => 'site.meeting.action.complete', 'commandId' => '82000000-0000-0000-0000-000000000042',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$fileVersionId],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000042'])->assertCreated();

        self::assertSame('ready', app(ReadScopedSiteMeetingMinutes::class)->read($this->contractorUser, $minutesId)['status']);
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->contractorUser->getAuthIdentifier())
            ->andReturn(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_ACCOUNT, self::RE_ACCOUNT);
        $this->mock(FileVersionRepository::class)->shouldNotReceive('findOriginalVersionForExactOwnerScope');
        $this->mock(PrivateEvidenceDeliveryRepository::class)->shouldNotReceive('findOriginal');
        $this->mock(PrivateEvidenceObjectStore::class)->shouldNotReceive('open');

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/'.$fileVersionId)
            ->assertNotFound();
        self::assertSame(0, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.started')->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $actionId)->where('action', 'site.meeting.action.evidence.download.completed')->count());
    }

    public function test_completed_action_evidence_with_an_unstatable_stream_returns_unavailable_without_audit(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence', [
            'file' => UploadedFile::fake()->createWithContent('unstatable-action-evidence.pdf', 'private unstatable meeting evidence'),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000043'])->assertCreated()->json('data.fileVersionId');
        self::assertIsString($fileVersionId);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', [
            'commandType' => 'site.meeting.action.complete', 'commandId' => '82000000-0000-0000-0000-000000000044',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$fileVersionId],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000044'])->assertCreated();

        if (! in_array('unstatable-site-meeting-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-meeting-evidence', UnstatableSiteMeetingEvidenceStream::class);
        }
        UnstatableSiteMeetingEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-meeting-evidence://action', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/evidence/'.$fileVersionId);

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee('private unstatable meeting evidence', false)
            ->assertDontSee('unstatable-action-evidence.pdf', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteMeetingEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $actionId)->whereIn('action', [
            'site.meeting.action.evidence.download.started',
            'site.meeting.action.evidence.download.completed',
        ])->count());
    }

    public function test_action_completion_rejects_an_otherwise_matching_evidence_version_without_the_current_contract_scope(): void
    {
        [$minutesId, $actionId] = $this->issueMinutes();
        $unboundVersionId = '79000000-0000-0000-0000-000000000024';
        DB::table('controlled_file_versions')->insert([
            'id' => 'site-meeting-unbound-evidence', 'file_version_id' => $unboundVersionId,
            'file_id' => '79000000-0000-0000-0000-000000000025', 'filename' => 'unbound-action-evidence.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT,
            'uploader_company_id' => self::CONTRACTOR_COMPANY, 'server_recorded_at' => now(),
            'object_version_id' => 'unbound-action-evidence-v1', 'checksum_sha256' => str_repeat('a', 64),
            'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR_COMPANY,
            'scope_contract_id' => null, 'scope_tender_id' => null, 'owning_record_type' => 'site-meeting-action',
            'owning_record_id' => $actionId, 'owning_business_version' => 1, 'lifecycle' => 'original',
            'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);

        Passport::actingAs($this->contractorUser);
        $this->postJson('/api/v1/site/meeting-minutes/'.$minutesId.'/actions/'.$actionId.'/commands:complete', [
            'commandType' => 'site.meeting.action.complete', 'commandId' => '82000000-0000-0000-0000-000000000024',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$unboundVersionId],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000024'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_meeting_action_completions')->where('action_id', $actionId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $actionId)->count());
    }

    public function test_issuing_minutes_rejects_an_otherwise_matching_issued_file_without_the_current_contract_scope(): void
    {
        $minutesId = '81000000-0000-0000-0000-000000000015';
        $fileVersionId = '79000000-0000-0000-0000-000000000026';
        DB::table('controlled_file_versions')->insert([
            'id' => 'site-meeting-unbound-issued-file', 'file_version_id' => $fileVersionId,
            'file_id' => '79000000-0000-0000-0000-000000000027', 'filename' => 'unbound-issued-minutes.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => self::RE_ACCOUNT,
            'uploader_company_id' => self::CONSULTANT_COMPANY, 'server_recorded_at' => now(),
            'object_version_id' => 'unbound-issued-minutes-v1', 'checksum_sha256' => str_repeat('b', 64),
            'project_id' => self::PROJECT, 'scope_company_id' => self::CONSULTANT_COMPANY,
            'scope_contract_id' => null, 'scope_tender_id' => null, 'owning_record_type' => 'site-meeting-minutes',
            'owning_record_id' => $minutesId, 'owning_business_version' => 1, 'lifecycle' => 'original',
            'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);

        $this->postJson('/api/v1/site/meeting-minutes', [
            'commandType' => 'site.meeting.issue', 'commandId' => '82000000-0000-0000-0000-000000000025',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT, 'meetingType' => 'weekly-coordination', 'meetingDate' => '2026-10-27',
            'attendeeAccountIds' => [self::RE_ACCOUNT, self::CONTRACTOR_ACCOUNT], 'agenda' => 'Review the issued file boundary',
            'decisions' => ['Record only Contract-scoped issued files'], 'actions' => [],
            'issuedFileVersionIds' => [$fileVersionId], 'requiredSignatureAccountIds' => [],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000025'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(0, DB::table('site_meeting_minutes')->where('id', $minutesId)->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_id', $minutesId)->count());
    }

    public function test_changed_decision_creates_a_linked_follow_up_without_changing_the_original(): void
    {
        [$originalId, $originalActionId] = $this->issueMinutes();
        $this->fakePrivateEvidenceStore();
        Passport::actingAs($this->contractorUser);
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site/meeting-minutes/'.$originalId.'/actions/'.$originalActionId.'/evidence', [
            'file' => UploadedFile::fake()->create('follow-up-original-action-evidence.pdf', 1, 'application/pdf'),
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000026'])->assertCreated()->json('data.fileVersionId');
        self::assertIsString($fileVersionId);
        $this->postJson('/api/v1/site/meeting-minutes/'.$originalId.'/actions/'.$originalActionId.'/commands:complete', [
            'commandType' => 'site.meeting.action.complete', 'commandId' => '82000000-0000-0000-0000-000000000027',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $originalId, 'businessVersion' => 1],
            'actionRef' => ['recordType' => 'site-meeting-action', 'recordId' => $originalActionId, 'businessVersion' => 1],
            'completionEvidenceFileVersionIds' => [$fileVersionId],
        ], ['Idempotency-Key' => '82000000-0000-0000-0000-000000000027'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'completed')
            ->assertJsonPath('data.completionEvidenceFileVersionIds', [$fileVersionId]);
        $originalBeforeFollowUp = $this->getJson('/api/v1/site/meeting-minutes/'.$originalId)
            ->assertOk()
            ->assertJsonPath('data.item.actions.0.ref.recordId', $originalActionId)
            ->assertJsonPath('data.item.actions.0.state', 'completed')
            ->assertJsonPath('data.item.actions.0.completionEvidenceFileVersionIds', [$fileVersionId]);
        $originalCompletedAt = $originalBeforeFollowUp->json('data.item.actions.0.completedAt');
        self::assertIsString($originalCompletedAt);

        Passport::actingAs($this->engineer);
        $newId = '81000000-0000-0000-0000-000000000013';
        $newActionId = '81000000-0000-0000-0000-000000000014';
        $commandId = '82000000-0000-0000-0000-000000000013';
        $payload = [
            'commandType' => 'site.meeting.followup.issue', 'commandId' => $commandId,
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $newId, 'businessVersion' => 1],
            'supersedesMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $originalId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT, 'meetingType' => 'weekly-coordination', 'meetingDate' => '2026-10-27',
            'attendeeAccountIds' => [self::RE_ACCOUNT, self::CONTRACTOR_ACCOUNT], 'agenda' => 'Record the follow-up decision',
            'decisions' => ['Use the revised work sequence'],
            'actions' => [[
                'ref' => ['recordType' => 'site-meeting-action', 'recordId' => $newActionId, 'businessVersion' => 1],
                'title' => 'Submit the revised work schedule', 'ownerAccountId' => self::CONTRACTOR_ACCOUNT, 'dueDate' => '2026-10-30',
            ]],
            'issuedFileVersionIds' => [], 'requiredSignatureAccountIds' => [],
        ];

        $this->postJson('/api/v1/site/meeting-minutes/'.$originalId.'/follow-ups', $payload, ['Idempotency-Key' => $commandId])
            ->assertCreated()
            ->assertJsonPath('data.ref.recordId', $newId)
            ->assertJsonPath('data.supersedesMinutesRef.recordId', $originalId);
        $this->assertDatabaseHas('site_meeting_minutes', ['id' => $originalId, 'agenda' => 'Review this week’s work', 'supersedes_minutes_id' => null]);
        $this->assertDatabaseHas('site_meeting_minutes', ['id' => $newId, 'supersedes_minutes_id' => $originalId, 'supersedes_business_version' => 1]);
        $this->getJson('/api/v1/site/meeting-minutes/'.$originalId)
            ->assertOk()
            ->assertJsonPath('data.item.ref.recordId', $originalId)
            ->assertJsonPath('data.item.ref.businessVersion', 1)
            ->assertJsonPath('data.item.agenda', 'Review this week’s work')
            ->assertJsonPath('data.item.decisions', ['Proceed with the approved sequence'])
            ->assertJsonPath('data.item.actions.0.ref.recordId', $originalActionId)
            ->assertJsonPath('data.item.actions.0.title', 'Submit the revised work schedule')
            ->assertJsonPath('data.item.actions.0.state', 'completed')
            ->assertJsonPath('data.item.actions.0.completionEvidenceFileVersionIds', [$fileVersionId])
            ->assertJsonPath('data.item.actions.0.completedAt', $originalCompletedAt)
            ->assertJsonPath('data.item.issuedFileVersionIds', [])
            ->assertJsonPath('data.item.supersedesMinutesRef', null);
        $this->getJson('/api/v1/site/meeting-minutes/'.$newId)
            ->assertOk()
            ->assertJsonPath('data.item.ref.recordId', $newId)
            ->assertJsonPath('data.item.ref.businessVersion', 1)
            ->assertJsonPath('data.item.decisions', ['Use the revised work sequence'])
            ->assertJsonPath('data.item.actions.0.ref.recordId', $newActionId)
            ->assertJsonPath('data.item.actions.0.title', 'Submit the revised work schedule')
            ->assertJsonPath('data.item.actions.0.state', 'open')
            ->assertJsonPath('data.item.actions.0.completionEvidenceFileVersionIds', [])
            ->assertJsonPath('data.item.supersedesMinutesRef.recordId', $originalId)
            ->assertJsonPath('data.item.supersedesMinutesRef.businessVersion', 1);
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $newId)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('site.meeting.followup.issue', $event['payload']['transition']);
        self::assertSame($originalId, $event['source']['recordId']);
        self::assertSame($newId, $event['payload']['result']['recordId']);
    }

    /** @return array{string,string,TestResponse<Response>} */
    private function issueMinutes(): array
    {
        $minutesId = '81000000-0000-0000-0000-000000000011';
        $actionId = '81000000-0000-0000-0000-000000000012';
        $command = [
            'commandType' => 'site.meeting.issue', 'commandId' => '82000000-0000-0000-0000-000000000011',
            'meetingMinutesRef' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutesId, 'businessVersion' => 1],
            'contractId' => self::CONTRACT, 'meetingType' => 'weekly-coordination', 'meetingDate' => '2026-10-27',
            'attendeeAccountIds' => [self::RE_ACCOUNT, self::CONTRACTOR_ACCOUNT], 'agenda' => 'Review this week’s work',
            'decisions' => ['Proceed with the approved sequence'],
            'actions' => [[
                'ref' => ['recordType' => 'site-meeting-action', 'recordId' => $actionId, 'businessVersion' => 1],
                'title' => 'Submit the revised work schedule', 'ownerAccountId' => self::CONTRACTOR_ACCOUNT, 'dueDate' => '2026-10-29',
            ]],
            'issuedFileVersionIds' => [], 'requiredSignatureAccountIds' => [],
        ];
        $response = $this->postJson('/api/v1/site/meeting-minutes', $command, ['Idempotency-Key' => $command['commandId']])->assertCreated();

        return [$minutesId, $actionId, $response, $command];
    }

    /**
     * @param  array{command_id:string,minutes_id:string,minutes_business_version:int,action_id:string,action_business_version:int,evidence_file_version_ids:list<string>}  $firstInput
     * @param  array{command_id:string,minutes_id:string,minutes_business_version:int,action_id:string,action_business_version:int,evidence_file_version_ids:list<string>}  $secondInput
     * @return list<array{pid:int,status:string}>
     */
    private function runParallelActionCompletions(int $userId, array $firstInput, array $secondInput, string $actionId): array
    {
        // Child processes must see the synthetic rows. Mark the schema stale after
        // committing so the next test still receives a clean database.
        if (DB::connection()->transactionLevel() > 0) {
            DB::connection()->commit();
            RefreshDatabaseState::$migrated = false;
        }

        $connectionName = 'site_meeting_action_race_blocker';
        config(['database.connections.'.$connectionName => DB::connection()->getConfig()]);
        DB::purge($connectionName);
        $blocker = DB::connection($connectionName);
        $blocker->beginTransaction();
        self::assertNotNull($blocker->table('site_meeting_actions')->where('id', $actionId)->lockForUpdate()->first());

        $workers = [];
        try {
            foreach ([$firstInput, $secondInput] as $input) {
                $pair = stream_socket_pair(STREAM_PF_UNIX, STREAM_SOCK_STREAM, STREAM_IPPROTO_IP);
                self::assertNotFalse($pair);
                $pid = pcntl_fork();
                self::assertNotSame(-1, $pid, 'pcntl_fork must start an independent meeting-action worker.');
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
                        $result = app(CompleteSiteMeetingAction::class)->execute($user, $input);
                        fwrite($pair[1], json_encode(['pid' => getmypid(), 'status' => $result['status']], JSON_THROW_ON_ERROR)."\n");
                        fclose($pair[1]);
                        exit(0);
                    } catch (\Throwable) {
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

    private function fakePrivateEvidenceStore(): void
    {
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            /** @var array<string,string> */
            private array $objects = [];

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                $path = $file->getRealPath();
                $checksum = $path === false ? false : hash_file('sha256', $path);
                if ($checksum === false) {
                    throw new \RuntimeException('The synthetic upload could not be hashed.');
                }

                $contents = file_get_contents($path);
                if ($contents === false) {
                    throw new \RuntimeException('The synthetic upload could not be read.');
                }
                $this->objects[$objectVersionId] = $contents;

                return new StoredEvidenceObjectVersion($objectVersionId, $checksum);
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                $contents = $this->objects[$objectVersionId] ?? null;
                if (! is_string($contents) || ! hash_equals($expectedChecksumSha256, hash('sha256', $contents))) {
                    return false;
                }
                $stream = fopen('php://temp', 'r+');
                if ($stream === false) {
                    return false;
                }
                fwrite($stream, $contents);
                rewind($stream);

                return $stream;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
    }
}

final class UnstatableSiteMeetingEvidenceStream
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
