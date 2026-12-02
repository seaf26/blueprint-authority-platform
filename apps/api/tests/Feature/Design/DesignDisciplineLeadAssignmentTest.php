<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DesignDisciplineLeadAssignmentTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    /** @var array<string, User> */
    private array $usersByAccount = [];

    private const OWNER_COMPANY_ID = '52000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '52000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '72000000-0000-0000-0000-000000000001';

    private const DIRECTOR_ACCOUNT_ID = '62000000-0000-0000-0000-000000000001';

    private const LEAD_ACCOUNT_ID = '62000000-0000-0000-0000-000000000002';

    private const REPLACEMENT_LEAD_ACCOUNT_ID = '62000000-0000-0000-0000-000000000003';

    private const REMAPPED_DIRECTOR_ACCOUNT_ID = '62000000-0000-0000-0000-000000000004';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-lead-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        Storage::fake('local');
        $this->createProjectAndAccounts();
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_project_director_lists_the_eligible_leads_and_nobody_else_can(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $lead = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        $path = '/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/lead-candidates';

        Passport::actingAs($director);
        $data = $this->getJson($path)->assertOk()->json('data');
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $discipline) {
            self::assertSame([self::LEAD_ACCOUNT_ID], array_column($data['disciplines'][$discipline], 'customer_account_id'), $discipline);
        }

        Passport::actingAs($lead);
        $this->getJson($path)->assertNotFound();
        $this->getJson($path.'?discipline=civil')->assertNotFound();
    }

    public function test_project_director_can_assign_an_eligible_consultant_lead_and_create_audit_and_outbox(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($director);

        $payload = [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000001',
            'expected_record_version' => 0,
        ];

        $created = $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', $payload);
        $created->assertCreated()
            ->assertJsonPath('data.discipline', 'architectural')
            ->assertJsonPath('data.lead_customer_account_id', self::LEAD_ACCOUNT_ID)
            ->assertJsonPath('data.state', 'draft')
            ->assertJsonPath('data.record_version', 1);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', $payload)
            ->assertOk()
            ->assertJsonPath('data.id', $created->json('data.id'));

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', array_merge($payload, [
            'expected_record_version' => 1,
        ]))->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseHas('design_project_disciplines', [
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'state' => 'draft',
        ]);
        $this->assertDatabaseHas('design_discipline_assignments', [
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => self::LEAD_ACCOUNT_ID,
            'discipline' => 'architectural',
            'status' => 'active',
        ]);
        $this->assertDatabaseHas('design_audits', [
            'action' => 'design.discipline.configure',
            'record_id' => DB::table('design_project_disciplines')->where('project_id', self::PROJECT_ID)->value('id'),
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'design.discipline-package',
        ]);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
        $this->assertDatabaseCount('design_discipline_lead_commands', 1);
        $event = json_decode((string) DB::table('outbox_messages')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertSame('design.discipline.configure', $event['payload']['transition']);
    }

    public function test_another_consultant_role_cannot_configure_even_if_it_has_the_candidate_action_grant(): void
    {
        $engineer = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($engineer);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000002',
            'expected_record_version' => 0,
        ])->assertNotFound();

        $this->assertDatabaseCount('design_project_disciplines', 0);
    }

    public function test_lead_selection_does_not_create_a_grant_and_rejects_target_without_eligible_grant(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createAppointment();
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/structural/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000003',
            'expected_record_version' => 0,
        ])->assertForbidden()
            ->assertJsonPath('error.code', 'LEAD_NOT_ELIGIBLE');

        $this->assertDatabaseCount('design_project_disciplines', 0);
        $this->assertDatabaseCount('scoped_access_grants', 1);
    }

    public function test_project_director_must_have_a_current_project_grant_and_appointment(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/civil/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000004',
            'expected_record_version' => 0,
        ])->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_project_disciplines', 0);
    }

    public function test_project_register_lists_all_five_disciplines_and_seven_mep_children_without_inventing_leads(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.workspace.read']);
        $this->createAppointment();
        Passport::actingAs($director);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/register')
            ->assertOk()
            ->assertJsonPath('data.kind', 'project-register')
            ->assertJsonPath('data.configuration_state', 'incomplete')
            ->assertJsonPath('data.disciplines.0.discipline', 'architectural')
            ->assertJsonPath('data.disciplines.0.configuration_state', 'not_configured')
            ->assertJsonPath('data.disciplines.0.lead_customer_account_id', null)
            ->assertJsonPath('data.disciplines.2.discipline', 'mep')
            ->assertJsonPath('data.disciplines.2.mep_children', ['hvac', 'fire', 'elevators', 'plumbing', 'gas', 'bms', 'medical-gases'])
            ->assertJsonPath('data.disciplines.4.discipline', 'civil');
    }

    public function test_project_director_can_version_and_clear_the_optional_architectural_concept_gate(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure', 'design.workspace.read']);
        $this->createAppointment();
        Passport::actingAs($director);

        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/concept-gate';
        $this->getJson($url)->assertOk()
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.enabled', null)
            ->assertJsonPath('data.state', 'unset')
            ->assertJsonPath('data.settings_version', null);

        $enable = [
            'enabled' => true,
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000020',
        ];
        $created = $this->postJson($url, $enable)->assertCreated()
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.state', 'enabled')
            ->assertJsonPath('data.settings_version', 1)
            ->assertJsonPath('data.replayed', false);

        $this->postJson($url, $enable)->assertOk()
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.settings_version', 1)
            ->assertJsonPath('data.replayed', true);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
        $conceptEvent = json_decode((string) DB::table('outbox_messages')
            ->where('aggregate_type', 'design.project-concept-gate')
            ->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('design', $conceptEvent['producer']['name']);

        $this->postJson($url, [
            'enabled' => false,
            'expected_settings_version' => 1,
            'command_id' => 'a2000000-0000-0000-0000-000000000021',
        ])->assertOk()
            ->assertJsonPath('data.state', 'disabled')
            ->assertJsonPath('data.settings_version', 2);

        $this->postJson($url, [
            'enabled' => null,
            'expected_settings_version' => 2,
            'command_id' => 'a2000000-0000-0000-0000-000000000022',
        ])->assertOk()
            ->assertJsonPath('data.enabled', null)
            ->assertJsonPath('data.state', 'unset')
            ->assertJsonPath('data.settings_version', 3);

        $this->assertDatabaseHas('design_project_concept_gates', [
            'project_id' => self::PROJECT_ID,
            'enabled' => null,
            'settings_version' => 3,
            'business_revision' => 3,
        ]);
        $this->assertDatabaseCount('design_audits', 3);
        $this->assertDatabaseCount('outbox_messages', 3);
        self::assertNotNull($created->json('data.command_id'));
    }

    public function test_concept_history_reports_only_currently_granted_actions_and_an_empty_private_history(): void
    {
        $reviewer = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.workspace.read', 'design.concept.submit', 'design.concept.approve',
        ]);
        $this->createAppointment();
        Passport::actingAs($reviewer);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts')
            ->assertOk()
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.capabilities.can_submit', true)
            ->assertJsonPath('data.capabilities.can_decide', true);

        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)->firstOrFail();
        $grant->update(['permission_ids' => ['design.workspace.read']]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts')
            ->assertOk()
            ->assertJsonPath('data.capabilities.can_submit', false)
            ->assertJsonPath('data.capabilities.can_decide', false);
    }

    public function test_concept_submission_replay_and_exact_version_decision_preserve_history(): void
    {
        $submitter = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', [
            'design.workspace.read', 'design.concept.submit',
        ]);
        $reviewer = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.workspace.read', 'design.concept.approve',
        ]);
        $this->createAppointment();
        Passport::actingAs($submitter);
        $commandId = 'a2000000-0000-0000-0000-000000000040';
        $upload = static fn () => UploadedFile::fake()->createWithContent('architectural-concept.pdf', '%PDF synthetic concept bytes');

        $created = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts', [
            'command_id' => $commandId,
            'file' => $upload(),
        ])->assertCreated()->assertJsonPath('data.state', 'pending-review');
        $submissionId = $created->json('data.id');
        $fileVersionId = $created->json('data.file_version_id');

        $preview = $this->get('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/files/'.$fileVersionId.'/content')
            ->assertOk()->assertStreamed()->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame('%PDF synthetic concept bytes', $preview->streamedContent());
        self::assertStringContainsString('private', (string) $preview->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $preview->headers->get('Cache-Control'));
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/files/a2000000-0000-0000-0000-000000000099/content')
            ->assertNotFound();

        $rivalCompanyId = '52000000-0000-0000-0000-000000000003';
        $rivalAccountId = '62000000-0000-0000-0000-000000000005';
        Company::query()->create([
            'id' => $rivalCompanyId,
            'label' => 'Synthetic Unappointed Design Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'label' => 'Synthetic Unappointed Design Document Controller',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $rival = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $rivalAccountId,
            'user_id' => $rival->id,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '83000000-0000-0000-0000-000000000099',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'design-document-controller',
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
            'grantor_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $auditCount = DB::table('design_audits')->count();
        $conceptCount = DB::table('design_concept_submissions')->count();
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        Passport::actingAs($rival);
        $rivalPreview = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/files/'.$fileVersionId.'/content');
        $rivalPreview->assertNotFound()
            ->assertJsonPath('error.code', 'CONCEPT_FILE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.storage_locator');
        $rivalPreview->assertDontSee('%PDF synthetic concept bytes', false)
            ->assertDontSee('architectural-concept.pdf', false)
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee('controlled-evidence/originals', false);
        self::assertNull($rivalPreview->headers->get('Content-Disposition'));
        self::assertNull($rivalPreview->headers->get('Content-Length'));
        self::assertSame($auditCount, DB::table('design_audits')->count());
        self::assertSame($conceptCount, DB::table('design_concept_submissions')->count());
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());

        Passport::actingAs($submitter);

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts', [
            'command_id' => $commandId,
            'file' => $upload(),
        ])->assertOk()->assertJsonPath('data.id', $submissionId)->assertJsonPath('data.file_version_id', $fileVersionId);

        Passport::actingAs($reviewer);
        $decision = [
            'command_id' => 'a2000000-0000-0000-0000-000000000041',
            'business_version' => 1,
            'file_version_id' => $fileVersionId,
            'decision' => 'approved',
        ];
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', $decision)
            ->assertCreated()->assertJsonPath('data.state', 'approved')
            ->assertJsonPath('data.decision.file_version_id', $fileVersionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', $decision)
            ->assertOk()->assertJsonPath('data.state', 'approved')
            ->assertJsonPath('data.decision.file_version_id', $fileVersionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', [
            ...$decision,
            'decision' => 'revise',
        ])->assertStatus(409);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts')
            ->assertOk()->assertJsonPath('data.items.0.id', $submissionId)
            ->assertJsonPath('data.items.0.state', 'approved')
            ->assertJsonPath('data.items.0.decision.decision', 'approved');
        self::assertDatabaseCount('project_notifications', 1);
        Passport::actingAs($submitter);
        $notifications = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonPath('data.items.0.code', 'design-concept-approved')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design#design-concept-approvals')
            ->assertJsonPath('data.items.0.readAt', null)
            ->assertJsonMissingPath('data.items.0.fileVersionId');
        $notificationId = $notifications->json('data.items.0.id');
        $decisionEvent = DB::table('outbox_messages')
            ->where('aggregate_type', 'design.concept')
            ->where('aggregate_id', $submissionId)
            ->get()
            ->first(static fn (object $row): bool => (json_decode((string) $row->payload, true)['payload']['transition'] ?? null) === 'design.concept.approved');
        self::assertNotNull($decisionEvent);
        $this->assertDatabaseHas('project_notifications', [
            'id' => $notificationId,
            'project_id' => self::PROJECT_ID,
            'recipient_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'source_type' => 'design.concept.decision-recorded',
            'source_record_id' => $submissionId,
            'source_business_version' => 1,
            'source_event_id' => $decisionEvent->event_id,
            'read_at' => null,
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$notificationId)->assertOk()
            ->assertJsonPath('data.item.code', 'design-concept-approved');
        Passport::actingAs($reviewer);
        $this->assertDatabaseCount('design_concept_submissions', 1);
        $this->assertDatabaseCount('design_concept_decisions', 1);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
        ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->where('role_id', 'consultant-project-director')
            ->where('status', 'active')
            ->firstOrFail()
            ->forceFill(['status' => 'revoked', 'revoked_at' => now()])
            ->save();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', $decision)
            ->assertNotFound();
        $this->assertDatabaseCount('design_concept_decisions', 1);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
        Passport::actingAs($submitter);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonPath('data.items.0.code', 'design-concept-approved');
        ScopedAccessGrant::query()
            ->where('customer_account_id', self::LEAD_ACCOUNT_ID)
            ->where('role_id', 'consultant-discipline-engineer')
            ->where('status', 'active')
            ->firstOrFail()
            ->forceFill(['status' => 'revoked', 'revoked_at' => now()])
            ->save();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()->assertJsonCount(0, 'data.items');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications/'.$notificationId)->assertNotFound();
    }

    public function test_concept_revise_decision_notifies_the_original_submitter_with_a_fixed_code(): void
    {
        $submitter = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', [
            'design.workspace.read', 'design.concept.submit',
        ]);
        $reviewer = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.workspace.read', 'design.concept.approve',
        ]);
        $this->createAppointment();
        Passport::actingAs($submitter);
        $created = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts', [
            'command_id' => 'a2000000-0000-0000-0000-000000000042',
            'file' => UploadedFile::fake()->createWithContent('concept-return.pdf', '%PDF synthetic concept bytes'),
        ])->assertCreated();
        $submissionId = $created->json('data.id');
        Passport::actingAs($reviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', [
            'command_id' => 'a2000000-0000-0000-0000-000000000043',
            'business_version' => 1,
            'file_version_id' => $created->json('data.file_version_id'),
            'decision' => 'revise',
        ])->assertCreated()->assertJsonPath('data.state', 'revise');

        Passport::actingAs($submitter);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/notifications')->assertOk()
            ->assertJsonPath('data.items.0.code', 'design-concept-returned-for-revision')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.self::PROJECT_ID.'/design#design-concept-approvals');
    }

    public function test_concept_decision_commits_without_a_notice_when_submitter_authority_is_revoked(): void
    {
        $submitter = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', [
            'design.workspace.read', 'design.concept.submit',
        ]);
        $reviewer = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.workspace.read', 'design.concept.approve',
        ]);
        $this->createAppointment();
        Passport::actingAs($submitter);
        $created = $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts', [
            'command_id' => 'a2000000-0000-0000-0000-000000000044',
            'file' => UploadedFile::fake()->createWithContent('concept-authority-loss.pdf', '%PDF synthetic concept bytes'),
        ])->assertCreated();
        $submissionId = $created->json('data.id');
        ScopedAccessGrant::query()
            ->where('customer_account_id', self::LEAD_ACCOUNT_ID)
            ->where('role_id', 'consultant-discipline-engineer')
            ->where('status', 'active')
            ->firstOrFail()
            ->forceFill(['status' => 'revoked', 'revoked_at' => now()])
            ->save();

        Passport::actingAs($reviewer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/concepts/'.$submissionId.'/decisions', [
            'command_id' => 'a2000000-0000-0000-0000-000000000045',
            'business_version' => 1,
            'file_version_id' => $created->json('data.file_version_id'),
            'decision' => 'approved',
        ])->assertCreated()->assertJsonPath('data.state', 'approved');
        $this->assertDatabaseCount('design_concept_decisions', 1);
        $this->assertDatabaseCount('project_notifications', 0);
    }

    public function test_project_director_can_configure_clear_and_replay_the_advisory_drawing_prefix(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure', 'design.workspace.read']);
        $this->createAppointment();
        Passport::actingAs($director);

        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-prefix';
        $this->getJson($url)->assertOk()
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertJsonPath('data.prefix', null)
            ->assertJsonPath('data.state', 'unset');

        $configure = [
            'prefix' => 'BLD-',
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000031',
        ];
        $this->postJson($url, $configure)->assertCreated()
            ->assertJsonPath('data.prefix', 'BLD-')
            ->assertJsonPath('data.state', 'configured')
            ->assertJsonPath('data.settings_version', 1)
            ->assertJsonPath('data.replayed', false);
        $this->postJson($url, $configure)->assertOk()
            ->assertJsonPath('data.prefix', 'BLD-')
            ->assertJsonPath('data.replayed', true);
        $this->postJson($url, [
            'prefix' => null,
            'expected_settings_version' => 1,
            'command_id' => 'a2000000-0000-0000-0000-000000000032',
        ])->assertOk()
            ->assertJsonPath('data.prefix', null)
            ->assertJsonPath('data.state', 'unset')
            ->assertJsonPath('data.settings_version', 2);

        $this->assertDatabaseHas('design_project_drawing_prefixes', [
            'project_id' => self::PROJECT_ID,
            'prefix' => null,
            'settings_version' => 2,
            'business_revision' => 2,
        ]);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_drawing_prefix_configuration_rejects_stale_versions_and_non_director_authority(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $engineer = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.discipline.configure']);
        $this->createAppointment();
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-prefix';

        Passport::actingAs($director);
        $this->postJson($url, [
            'prefix' => 'BLD-',
            'expected_settings_version' => 1,
            'command_id' => 'a2000000-0000-0000-0000-000000000033',
        ])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');

        Passport::actingAs($engineer);
        $this->postJson($url, [
            'prefix' => 'BLD-',
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000034',
        ])->assertNotFound();

        $this->assertDatabaseCount('design_project_drawing_prefixes', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_concept_gate_configuration_rejects_stale_versions_and_wrong_current_authority(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $engineer = $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.discipline.configure']);
        $this->createAppointment();
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/concept-gate';

        Passport::actingAs($director);
        $this->postJson($url, [
            'enabled' => false,
            'expected_settings_version' => 1,
            'command_id' => 'a2000000-0000-0000-0000-000000000023',
        ])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->postJson($url, [
            'enabled' => 'true',
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000024',
        ])->assertUnprocessable()->assertHeader('Cache-Control', 'max-age=0, no-store, private');

        $this->postJson($url, [
            'enabled' => 1,
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000026',
        ])->assertUnprocessable();

        $this->postJson($url, [
            'enabled' => 0,
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000027',
        ])->assertUnprocessable();

        $this->postJson($url, [
            'enabled' => '1',
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000028',
        ])->assertUnprocessable();

        $this->postJson($url, [
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000029',
        ])->assertUnprocessable()->assertHeader('Cache-Control', 'max-age=0, no-store, private');

        Passport::actingAs($engineer);
        $this->postJson($url, [
            'enabled' => true,
            'expected_settings_version' => 0,
            'command_id' => 'a2000000-0000-0000-0000-000000000025',
        ])->assertNotFound();

        $this->assertDatabaseCount('design_project_concept_gates', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_stale_register_version_cannot_replace_a_lead(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/mep/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000005',
            'expected_record_version' => 1,
        ])->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertDatabaseCount('design_project_disciplines', 0);
    }

    public function test_replacing_a_lead_checks_version_and_deactivates_only_the_previous_discipline_assignment(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createGrant(self::REPLACEMENT_LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000006',
            'expected_record_version' => 0,
        ])->assertCreated();

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', [
            'lead_customer_account_id' => self::REPLACEMENT_LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000007',
            'expected_record_version' => 1,
        ])->assertCreated()
            ->assertJsonPath('data.lead_customer_account_id', self::REPLACEMENT_LEAD_ACCOUNT_ID)
            ->assertJsonPath('data.record_version', 2);

        $this->assertDatabaseHas('design_discipline_assignments', [
            'customer_account_id' => self::LEAD_ACCOUNT_ID,
            'discipline' => 'architectural',
            'status' => 'inactive',
        ]);
        $this->assertDatabaseHas('design_discipline_assignments', [
            'customer_account_id' => self::REPLACEMENT_LEAD_ACCOUNT_ID,
            'discipline' => 'architectural',
            'status' => 'active',
        ]);
    }

    public function test_current_director_policy_is_rechecked_before_idempotent_receipt_replay(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($director);

        $payload = [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000010',
            'expected_record_version' => 0,
        ];
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', $payload)->assertCreated();

        $validGrantId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->where('role_id', 'consultant-project-director')
            ->value('id');
        $revokeAfterLeadPrecheck = true;
        DB::listen(function ($query) use (&$revokeAfterLeadPrecheck, $validGrantId): void {
            if (! $revokeAfterLeadPrecheck || ! str_contains($query->sql, 'scoped_access_grants')
                || ! in_array(self::LEAD_ACCOUNT_ID, $query->bindings, true)) {
                return;
            }

            $revokeAfterLeadPrecheck = false;
            DB::table('scoped_access_grants')->where('id', $validGrantId)->update([
                'status' => 'revoked',
                'revoked_at' => now(),
            ]);
        });

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', $payload)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_discipline_lead_commands', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_lead_assignment_denies_if_login_identity_changes_between_precheck_and_transaction(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $leadGrant = ScopedAccessGrant::query()->where('customer_account_id', self::LEAD_ACCOUNT_ID)->firstOrFail();
        $this->createAppointment();

        CustomerAccount::query()->create([
            'id' => self::REMAPPED_DIRECTOR_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Remapped Project Director',
            'status' => 'active',
            'record_version' => 1,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '83000000-0000-0000-0000-000000000010',
            'customer_account_id' => self::REMAPPED_DIRECTOR_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'consultant-project-director',
            'permission_ids' => ['design.discipline.configure'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        $identityRemapped = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use ($leadGrant, $director, &$identityRemapped): void {
            if ($grant->id !== $leadGrant->id || $identityRemapped) {
                return;
            }

            DB::table('customer_account_login_identities')->where('user_id', $director->id)->update([
                'customer_account_id' => self::REMAPPED_DIRECTOR_ACCOUNT_ID,
            ]);
            $identityRemapped = true;
        });
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000030',
            'expected_record_version' => 0,
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($identityRemapped);
        $this->assertDatabaseCount('design_project_disciplines', 0);
        $this->assertDatabaseCount('design_discipline_lead_commands', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_frozen_discipline_cannot_be_reconfigured(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        DB::table('design_project_disciplines')->insert([
            'id' => '93000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'discipline' => 'civil',
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'state' => 'frozen',
            'record_version' => 3,
            'business_revision' => 3,
            'command_id' => 'a3000000-0000-0000-0000-000000000001',
            'command_fingerprint' => str_repeat('a', 64),
            'configured_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/civil/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000008',
            'expected_record_version' => 3,
        ])->assertConflict()
            ->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');

        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_project_scoped_configuration_grant_cannot_be_reused_for_another_project(): void
    {
        $director = $this->createGrant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.discipline.configure']);
        $this->createGrant(self::LEAD_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.drawing.register']);
        $this->createAppointment();
        Passport::actingAs($director);

        $this->putJson('/api/v1/projects/72000000-0000-0000-0000-000000000002/design/disciplines/civil/lead', [
            'lead_customer_account_id' => self::LEAD_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000009',
            'expected_record_version' => 0,
        ])->assertNotFound();

        $this->assertDatabaseCount('design_project_disciplines', 0);
    }

    private function createProjectAndAccounts(): void
    {
        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Design Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        foreach ([
            self::DIRECTOR_ACCOUNT_ID => 'Project Director',
            self::LEAD_ACCOUNT_ID => 'Discipline Engineer',
            self::REPLACEMENT_LEAD_ACCOUNT_ID => 'Replacement Discipline Engineer',
        ] as $accountId => $label) {
            CustomerAccount::query()->create([
                'id' => $accountId,
                'company_id' => self::CONSULTANT_COMPANY_ID,
                'label' => $label,
                'status' => 'active',
                'record_version' => 1,
            ]);
        }

        foreach ([self::DIRECTOR_ACCOUNT_ID, self::LEAD_ACCOUNT_ID, self::REPLACEMENT_LEAD_ACCOUNT_ID] as $accountId) {
            $user = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create([
                'customer_account_id' => $accountId,
                'user_id' => $user->id,
            ]);
            $this->usersByAccount[$accountId] = $user;
        }
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $user->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }

    /** @param list<string> $permissions */
    private function createGrant(string $accountId, string $roleId, array $permissions): User
    {
        ScopedAccessGrant::query()->create([
            'id' => sprintf('83000000-0000-0000-0000-%012d', ScopedAccessGrant::query()->count() + 1),
            'customer_account_id' => $accountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        return $this->usersByAccount[$accountId];
    }

    private function createAppointment(): void
    {
        DesignAppointment::query()->create([
            'id' => '92000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-project-director', 'consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
    }
}
