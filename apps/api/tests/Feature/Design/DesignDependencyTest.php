<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DesignDependencyTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    /** @var array<string, User> */
    private array $usersByAccount = [];

    private const OWNER_COMPANY_ID = '54000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '54000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '74000000-0000-0000-0000-000000000001';

    private const DIRECTOR_ACCOUNT_ID = '64000000-0000-0000-0000-000000000001';

    private const RESPONSIBLE_ACCOUNT_ID = '64000000-0000-0000-0000-000000000002';

    private const OWNER_READER_ACCOUNT_ID = '64000000-0000-0000-0000-000000000003';

    private const LEAD_ARCHITECT_ACCOUNT_ID = '64000000-0000-0000-0000-000000000004';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-dependency-'.bin2hex(random_bytes(12));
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

    public function test_project_director_can_record_open_dependency_with_authorized_responsible_owner_and_atomic_event(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record', 'design.workspace.read']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $payload = $this->payload();
        $created = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload);
        $created->assertCreated()
            ->assertJsonPath('data.upstream_discipline', 'architectural')
            ->assertJsonPath('data.blocked_discipline', 'mep')
            ->assertJsonPath('data.responsible_customer_account_id', self::RESPONSIBLE_ACCOUNT_ID)
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.record_version', 1);

        $dependencyId = $created->json('data.id');
        $this->assertDatabaseHas('design_dependencies', [
            'id' => $dependencyId,
            'project_id' => self::PROJECT_ID,
            'status' => 'open',
            'responsible_customer_account_id' => self::RESPONSIBLE_ACCOUNT_ID,
        ]);
        $this->assertDatabaseHas('design_audits', ['action' => 'design.dependency.record', 'record_id' => $dependencyId]);
        $this->assertDatabaseHas('outbox_messages', ['event_type' => 'workflow.transition.committed', 'aggregate_id' => $dependencyId]);
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $dependencyId)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('design.dependency.record', $event['payload']['transition']);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies')
            ->assertOk()
            ->assertJsonPath('data.dependencies.0.id', $dependencyId)
            ->assertJsonPath('data.dependencies.0.status', 'open')
            ->assertJsonFragment(['upstream_discipline' => 'architectural', 'blocked_discipline' => 'mep']);
    }

    public function test_project_director_can_list_only_currently_eligible_responsibles_for_the_selected_discipline_pair(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.dependency.record', 'design.workspace.read',
        ]);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->grant(self::OWNER_READER_ACCOUNT_ID, 'owner-technical-reviewer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/eligible-responsibles?upstream_discipline=architectural&blocked_discipline=mep')
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonFragment(['customer_account_id' => self::RESPONSIBLE_ACCOUNT_ID, 'label' => 'Responsible Engineer'])
            ->assertJsonFragment(['customer_account_id' => self::OWNER_READER_ACCOUNT_ID, 'label' => 'Owner Technical Reviewer']);

        $revokedId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::RESPONSIBLE_ACCOUNT_ID)
            ->value('id');
        self::assertNotNull($revokedId);
        DB::table('scoped_access_grants')->where('id', $revokedId)->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/eligible-responsibles?upstream_discipline=architectural&blocked_discipline=mep')
            ->assertOk()
            ->assertJsonMissing(['customer_account_id' => self::RESPONSIBLE_ACCOUNT_ID, 'label' => 'Responsible Engineer']);
    }

    public function test_responsible_candidates_require_a_valid_authorized_discipline_pair_and_strict_query(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.dependency.record', 'design.workspace.read',
        ]);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/eligible-responsibles?upstream_discipline=mep&blocked_discipline=mep')
            ->assertUnprocessable();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/eligible-responsibles?upstream_discipline=mep&blocked_discipline=unknown')
            ->assertUnprocessable();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/eligible-responsibles?upstream_discipline=mep&blocked_discipline=civil&extra=ignored')
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_DEPENDENCY_QUERY');
    }

    public function test_current_project_director_closes_dependency_without_rewriting_original_issue_and_records_atomic_history(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', [
            'design.dependency.record', 'design.dependency.close', 'design.workspace.read',
        ]);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $created = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())->assertCreated();
        $dependencyId = $created->json('data.id');
        $originalRecordedAt = DB::table('design_dependencies')->where('id', $dependencyId)->value('recorded_at');

        $closed = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', [
            'command_id' => 'a4000000-0000-0000-0000-000000000002',
            'expected_record_version' => 1,
            'resolution' => 'The reflected ceiling coordination was issued to both disciplines.',
        ])->assertOk()
            ->assertJsonPath('data.id', $dependencyId)
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.upstream_discipline', 'architectural')
            ->assertJsonPath('data.blocked_discipline', 'mep')
            ->assertJsonPath('data.reason', 'Coordinate reflected ceiling design before MEP coordination.')
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.record_version', 2)
            ->assertJsonPath('data.business_revision', 2)
            ->assertJsonPath('data.resolution', 'The reflected ceiling coordination was issued to both disciplines.')
            ->assertJsonPath('data.closed_by_customer_account_id', self::DIRECTOR_ACCOUNT_ID);

        self::assertSame($created->json('data.recorded_at'), $closed->json('data.recorded_at'));
        self::assertNotEmpty($closed->json('data.closed_at'));
        self::assertNotNull(DB::table('design_dependencies')->where('id', $dependencyId)->value('closed_at'));
        $this->assertDatabaseHas('design_dependencies', [
            'id' => $dependencyId,
            'reason' => 'Coordinate reflected ceiling design before MEP coordination.',
            'recorded_by_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
            'status' => 'closed',
            'resolution' => 'The reflected ceiling coordination was issued to both disciplines.',
            'closed_by_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
        ]);
        self::assertSame($originalRecordedAt, DB::table('design_dependencies')->where('id', $dependencyId)->value('recorded_at'));
        $this->assertDatabaseHas('design_audits', [
            'action' => 'design.dependency.close',
            'record_id' => $dependencyId,
            'actor_customer_account_id' => self::DIRECTOR_ACCOUNT_ID,
        ]);
        $auditMetadata = json_decode((string) DB::table('design_audits')->where('action', 'design.dependency.close')->where('record_id', $dependencyId)->value('metadata'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('The reflected ceiling coordination was issued to both disciplines.', $auditMetadata['resolution']);
        self::assertSame(self::DIRECTOR_ACCOUNT_ID, $auditMetadata['closed_by_customer_account_id']);
        self::assertNotEmpty($auditMetadata['closed_at']);
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $dependencyId)->where('event_type', 'workflow.transition.committed')->orderByDesc('created_at')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('design.dependency.close', $event['payload']['transition']);
        self::assertSame(2, $event['payload']['result']['businessVersion']);
        self::assertSame(2, DB::table('design_audits')->where('record_id', $dependencyId)->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_id', $dependencyId)->count());

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies')
            ->assertOk()
            ->assertJsonPath('data.dependencies.0.status', 'closed')
            ->assertJsonPath('data.dependencies.0.resolution', 'The reflected ceiling coordination was issued to both disciplines.')
            ->assertJsonPath('data.dependencies.0.can_close', false);
    }

    public function test_dependency_close_replay_is_exact_and_does_not_duplicate_history(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record', 'design.dependency.close']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);
        $dependencyId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())->assertCreated()->json('data.id');
        $payload = [
            'command_id' => 'a4000000-0000-0000-0000-000000000003',
            'expected_record_version' => 1,
            'resolution' => 'Coordinated issue resolved.',
        ];

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', $payload)
            ->assertOk()->assertJsonPath('data.status', 'closed');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', $payload)
            ->assertOk()->assertJsonPath('data.status', 'closed')->assertJsonPath('data.record_version', 2);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', array_merge($payload, ['resolution' => 'Changed resolution.']))
            ->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $grantId = ScopedAccessGrant::query()->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)->value('id');
        self::assertNotNull($grantId);
        DB::table('scoped_access_grants')->where('id', $grantId)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', $payload)
            ->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_dependencies', 1);
        $this->assertDatabaseCount('design_dependency_commands', 2);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_dependency_close_denies_wrong_role_and_stale_record_version_without_mutation(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $engineer = $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.dependency.close']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);
        $dependencyId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())->assertCreated()->json('data.id');

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', [
            'command_id' => 'a4000000-0000-0000-0000-000000000006',
            'expected_record_version' => 1,
            'resolution' => 'Unknown request properties are rejected.',
            'ignored_property' => true,
        ])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_DEPENDENCY_CLOSURE');

        Passport::actingAs($engineer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', [
            'command_id' => 'a4000000-0000-0000-0000-000000000004',
            'expected_record_version' => 1,
            'resolution' => 'Wrong role must not close.',
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $authorisedDirector = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.close']);
        Passport::actingAs($authorisedDirector);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies/'.$dependencyId.'/commands/close', [
            'command_id' => 'a4000000-0000-0000-0000-000000000005',
            'expected_record_version' => 2,
            'resolution' => 'Stale version must not close.',
        ])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertDatabaseHas('design_dependencies', ['id' => $dependencyId, 'status' => 'open', 'record_version' => 1]);
        $this->assertDatabaseCount('design_dependency_commands', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_lead_architect_reads_all_project_disciplines_only_under_explicit_broad_read_grant(): void
    {
        $leadArchitect = $this->grant(self::LEAD_ARCHITECT_ACCOUNT_ID, 'design-lead-architect', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($leadArchitect);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')
            ->assertOk()
            ->assertJsonCount(5, 'data.disciplines')
            ->assertJsonFragment(['code' => 'architectural'])
            ->assertJsonFragment(['code' => 'structural'])
            ->assertJsonFragment(['code' => 'mep'])
            ->assertJsonFragment(['code' => 'low-current'])
            ->assertJsonFragment(['code' => 'civil']);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/lead', [
            'lead_customer_account_id' => self::LEAD_ARCHITECT_ACCOUNT_ID,
            'command_id' => 'a2000000-0000-0000-0000-000000000092',
            'expected_record_version' => 0,
        ])->assertNotFound();

        $this->assertDatabaseCount('design_project_disciplines', 0);
        $this->assertDatabaseCount('design_discipline_lead_commands', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_identical_dependency_command_replays_and_changed_reuse_is_rejected(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);
        $payload = $this->payload();

        $created = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)->assertCreated();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)
            ->assertOk()
            ->assertJsonPath('data.id', $created->json('data.id'));
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', array_merge($payload, ['reason' => 'Changed reason']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseCount('design_dependencies', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_revoked_project_grant_denies_an_identical_dependency_command_replay_without_new_effects(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);
        $payload = $this->payload();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)->assertCreated();

        $grantId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->where('scope_kind', 'project')
            ->where('scope_project_id', self::PROJECT_ID)
            ->where('status', 'active')
            ->value('id');
        self::assertNotNull($grantId);
        DB::table('scoped_access_grants')->where('id', $grantId)->update([
            'status' => 'revoked',
            'revoked_at' => now(),
        ]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_dependencies', 1);
        $this->assertDatabaseCount('design_dependency_commands', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_query_exception_receipt_recovery_rechecks_current_design_policy_before_replay(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);
        $payload = $this->payload();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)->assertCreated();
        $grantId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->where('role_id', 'consultant-project-director')
            ->value('id');
        self::assertNotNull($grantId);

        $simulatedFailure = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use ($grantId, &$simulatedFailure): void {
            if ($grant->id !== $grantId || $simulatedFailure) {
                return;
            }

            $simulatedFailure = true;
            DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                'status' => 'revoked',
                'revoked_at' => now(),
            ]);
            throw new QueryException('mysql', 'select * from scoped_access_grants', [], new \PDOException('simulated query failure'));
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $payload)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($simulatedFailure, 'The simulated query failure must enter receipt recovery after grant revocation.');
        $this->assertDatabaseCount('design_dependencies', 1);
        $this->assertDatabaseCount('design_dependency_commands', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_grant_revoked_after_design_precheck_is_rejected_by_current_action_guard_before_writes(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $grantId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->value('id');
        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use ($grantId, &$revokedBetweenChecks): void {
            if ($grant->id === $grantId && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The test must revoke authority after the initial Design precheck.');
        $this->assertDatabaseCount('design_dependencies', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_transaction_rechecks_the_full_policy_when_only_a_wrong_role_grant_remains_current(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $directorGrantId = ScopedAccessGrant::query()
            ->where('customer_account_id', self::DIRECTOR_ACCOUNT_ID)
            ->where('role_id', 'consultant-project-director')
            ->value('id');
        self::assertNotNull($directorGrantId);

        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use ($directorGrantId, &$revokedBetweenChecks): void {
            if ($grant->id === $directorGrantId && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The valid director grant must be revoked after the initial policy check.');
        $this->assertDatabaseCount('design_dependencies', 0);
        $this->assertDatabaseCount('design_dependency_commands', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_only_project_director_with_candidate_action_may_record_dependency(): void
    {
        $engineer = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($engineer);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
        $this->assertDatabaseCount('design_dependencies', 0);
    }

    public function test_dependency_owner_needs_current_project_design_read_access(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload())
            ->assertForbidden()
            ->assertJsonPath('error.code', 'DEPENDENCY_OWNER_NOT_ELIGIBLE');
        $this->assertDatabaseCount('design_dependencies', 0);
    }

    public function test_owner_company_account_can_be_responsible_with_read_grant_without_design_consultant_appointment(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::OWNER_READER_ACCOUNT_ID, 'owner-technical-reviewer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload([
            'responsible_customer_account_id' => self::OWNER_READER_ACCOUNT_ID,
        ]))
            ->assertCreated()
            ->assertJsonPath('data.responsible_customer_account_id', self::OWNER_READER_ACCOUNT_ID);
    }

    public function test_self_dependency_is_rejected(): void
    {
        $director = $this->grant(self::DIRECTOR_ACCOUNT_ID, 'consultant-project-director', ['design.dependency.record']);
        $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        $this->createConsultantAppointment();
        Passport::actingAs($director);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies', $this->payload([
            'blocked_discipline' => 'architectural',
        ]))->assertUnprocessable();
        $this->assertDatabaseCount('design_dependencies', 0);
    }

    public function test_owner_company_reader_can_list_dependencies_without_a_design_consultant_appointment(): void
    {
        $this->grant(self::OWNER_READER_ACCOUNT_ID, 'owner-technical-reviewer', ['design.workspace.read']);
        Passport::actingAs($this->usersByAccount[self::OWNER_READER_ACCOUNT_ID]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')->assertOk();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/register')->assertOk();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies')
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.dependencies', []);
    }

    public function test_consultant_without_active_design_appointment_cannot_list_dependencies(): void
    {
        $consultant = $this->grant(self::RESPONSIBLE_ACCOUNT_ID, 'consultant-discipline-engineer', ['design.workspace.read']);
        Passport::actingAs($consultant);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    /** @return array<string, mixed> */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'command_id' => 'a4000000-0000-0000-0000-000000000001',
            'upstream_discipline' => 'architectural',
            'blocked_discipline' => 'mep',
            'reason' => 'Coordinate reflected ceiling design before MEP coordination.',
            'responsible_customer_account_id' => self::RESPONSIBLE_ACCOUNT_ID,
        ], $overrides);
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
            self::DIRECTOR_ACCOUNT_ID => [self::CONSULTANT_COMPANY_ID, 'Project Director'],
            self::RESPONSIBLE_ACCOUNT_ID => [self::CONSULTANT_COMPANY_ID, 'Responsible Engineer'],
            self::OWNER_READER_ACCOUNT_ID => [self::OWNER_COMPANY_ID, 'Owner Technical Reviewer'],
            self::LEAD_ARCHITECT_ACCOUNT_ID => [self::CONSULTANT_COMPANY_ID, 'Lead Architect'],
        ] as $accountId => [$companyId, $label]) {
            CustomerAccount::query()->create([
                'id' => $accountId,
                'company_id' => $companyId,
                'label' => $label,
                'status' => 'active',
                'record_version' => 1,
            ]);
            $user = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
            $this->usersByAccount[$accountId] = $user;
        }

        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->usersByAccount[self::DIRECTOR_ACCOUNT_ID]->id,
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
    private function grant(string $accountId, string $roleId, array $permissions): User
    {
        $companyId = $accountId === self::OWNER_READER_ACCOUNT_ID ? self::OWNER_COMPANY_ID : self::CONSULTANT_COMPANY_ID;
        ScopedAccessGrant::query()->create([
            'id' => sprintf('84000000-0000-0000-0000-%012d', ScopedAccessGrant::query()->count() + 1),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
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

    private function createConsultantAppointment(): void
    {
        DesignAppointment::query()->create([
            'id' => '94000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-project-director', 'consultant-discipline-engineer', 'design-lead-architect'],
            'record_version' => 1,
        ]);
    }
}
