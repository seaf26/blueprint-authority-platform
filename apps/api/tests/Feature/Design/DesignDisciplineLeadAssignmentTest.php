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
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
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

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-lead-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        $this->createProjectAndAccounts();
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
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
