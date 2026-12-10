<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\Design\Models\DesignRevisionReservation;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DesignDrawingRegistrationTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000002';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    private const GRANT_ID = '80000000-0000-0000-0000-000000000001';

    private const FROZEN_AT = '2026-10-26 09:00:00';

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(self::FROZEN_AT);

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-register-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        $this->createActorsAndProject();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_assigned_consultant_can_register_a_draft_drawing_with_atomic_audit_and_outbox(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $response = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload());

        $response->assertCreated()
            ->assertJsonPath('data.discipline', 'architectural')
            ->assertJsonPath('data.drawing_number', 'ARC-101')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.record_version', 1);

        $drawingId = $response->json('data.id');
        $this->assertDatabaseHas('design_drawings', [
            'id' => $drawingId,
            'project_id' => self::PROJECT_ID,
            'drawing_number' => 'ARC-101',
            'status' => 'draft',
        ]);
        $this->assertDatabaseHas('design_audits', [
            'action' => 'design.drawing.register',
            'actor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'record_id' => $drawingId,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'design.drawing',
            'aggregate_id' => $drawingId,
        ]);

        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_id', $drawingId)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertSame('design.drawing.register', $event['payload']['transition']);
        self::assertSame([], $event['payload']['evidenceRefs']);
    }

    public function test_registration_rechecks_current_authority_inside_the_write_transaction(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use (&$revokedBetweenChecks): void {
            if ($grant->id === self::GRANT_ID && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The grant must be revoked after the initial registration policy check.');
        $this->assertDatabaseCount('design_drawings', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_registration_database_conflict_recovery_rechecks_current_assignment_before_receipt_reads(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $assignments = \Mockery::mock(DesignDisciplineAssignmentRepository::class);
        $assignments->shouldReceive('isActiveFor')->with(self::PROJECT_ID, self::CUSTOMER_ACCOUNT_ID, 'architectural')
            ->times(3)->andReturn(true, true, false);
        $this->app->instance(DesignDisciplineAssignmentRepository::class, $assignments);

        $drawings = \Mockery::mock(DesignDrawingRepository::class);
        $drawings->shouldReceive('findByCommandId')->once()->andReturn(null);
        $drawings->shouldReceive('findByProjectNumber')->once()->andReturn(null);
        $drawings->shouldReceive('create')->once()->andThrow(new QueryException(
            'sqlite', 'insert into design_drawings', [], new \PDOException('synthetic constraint race'),
        ));
        $this->app->instance(DesignDrawingRepository::class, $drawings);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertForbidden()
            ->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');

        $this->assertDatabaseCount('design_drawings', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_reservation_database_conflict_recovery_rechecks_current_assignment_before_receipt_reads(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = '93000000-0000-0000-0000-000000000084';
        DB::table('design_drawings')->insert($this->drawingRow($drawingId, 'ARC-804', 'Reservation recovery authority'));

        $assignments = \Mockery::mock(DesignDisciplineAssignmentRepository::class);
        $assignments->shouldReceive('isActiveFor')->with(self::PROJECT_ID, self::CUSTOMER_ACCOUNT_ID, 'architectural')
            ->times(3)->andReturn(true, true, false);
        $this->app->instance(DesignDisciplineAssignmentRepository::class, $assignments);

        $revisions = \Mockery::mock(DesignDrawingRevisionRepository::class);
        $revisions->shouldReceive('findCommand')->once()->andReturn(null);
        $revisions->shouldReceive('findReservationForUpdate')->once()->andReturn(null);
        $revisions->shouldReceive('reserve')->once()->andThrow(new QueryException(
            'sqlite', 'insert into design_revision_reservations', [], new \PDOException('synthetic constraint race'),
        ));
        $this->app->instance(DesignDrawingRevisionRepository::class, $revisions);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000084',
            'revision_code' => 'A',
        ])->assertForbidden()
            ->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');

        $this->assertDatabaseCount('design_revision_reservations', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_evidence_attachment_database_conflict_recovery_rechecks_current_assignment_before_receipt_reads(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = '93000000-0000-0000-0000-000000000085';
        DB::table('design_drawings')->insert($this->drawingRow($drawingId, 'ARC-805', 'Attachment recovery authority'));
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000085',
            'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        DB::table('controlled_file_versions')->insert($this->revisionEvidenceRow(
            '19000000-0000-0000-0000-000000000085',
            $revisionId,
        ));

        $reservation = DB::table('design_revision_reservations')->where('id', $revisionId)->first();
        self::assertNotNull($reservation);

        $assignments = \Mockery::mock(DesignDisciplineAssignmentRepository::class);
        $assignments->shouldReceive('isActiveFor')->with(self::PROJECT_ID, self::CUSTOMER_ACCOUNT_ID, 'architectural')
            ->times(3)->andReturn(true, true, false);
        $this->app->instance(DesignDisciplineAssignmentRepository::class, $assignments);

        $revisions = \Mockery::mock(DesignDrawingRevisionRepository::class);
        $revisions->shouldReceive('findCommand')->once()->andReturn(null);
        $revisions->shouldReceive('findReservationByIdForUpdate')->once()->andReturn((new DesignRevisionReservation)->forceFill((array) $reservation));
        $revisions->shouldReceive('createRevision')->once()->andThrow(new QueryException(
            'sqlite', 'insert into design_drawing_revisions', [], new \PDOException('synthetic constraint race'),
        ));
        $this->app->instance(DesignDrawingRevisionRepository::class, $revisions);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000086',
            'file_version_id' => '19000000-0000-0000-0000-000000000085',
        ])->assertForbidden()
            ->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');

        $this->assertDatabaseCount('design_drawing_revisions', 0);
        $this->assertDatabaseHas('design_revision_reservations', ['id' => $revisionId, 'status' => 'reserved']);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_revision_reservation_rechecks_current_authority_inside_the_write_transaction(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = '93000000-0000-0000-0000-000000000081';
        DB::table('design_drawings')->insert($this->drawingRow($drawingId, 'ARC-801', 'Reservation authority race'));

        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use (&$revokedBetweenChecks): void {
            if ($grant->id === self::GRANT_ID && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000081',
            'revision_code' => 'A',
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The grant must be revoked after the initial reservation policy check.');
        $this->assertDatabaseCount('design_revision_reservations', 0);
        $this->assertDatabaseCount('design_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_evidence_attachment_rechecks_current_authority_inside_the_write_transaction(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = '93000000-0000-0000-0000-000000000082';
        DB::table('design_drawings')->insert($this->drawingRow($drawingId, 'ARC-802', 'Attachment authority race'));
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000082',
            'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        DB::table('controlled_file_versions')->insert($this->revisionEvidenceRow(
            '19000000-0000-0000-0000-000000000082',
            $revisionId,
        ));

        $revokedBetweenChecks = false;
        ScopedAccessGrant::retrieved(function (ScopedAccessGrant $grant) use (&$revokedBetweenChecks): void {
            if ($grant->id === self::GRANT_ID && ! $revokedBetweenChecks) {
                $revokedBetweenChecks = true;
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                ]);
            }
        });

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000083',
            'file_version_id' => '19000000-0000-0000-0000-000000000082',
        ])->assertNotFound()->assertJsonPath('error.code', 'REVISION_NOT_FOUND');

        self::assertTrue($revokedBetweenChecks, 'The grant must be revoked after the initial attachment policy check.');
        $this->assertDatabaseCount('design_drawing_revisions', 0);
        $this->assertDatabaseHas('design_revision_reservations', ['id' => $revisionId, 'status' => 'reserved']);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_drawing_id_lookup_is_scoped_by_project_before_returning_a_record(): void
    {
        $otherProjectId = '70000000-0000-0000-0000-000000000099';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'Other synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => User::query()->firstOrFail()->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:other-project-settings:v1'],
        ]);

        $localDrawingId = '93000000-0000-0000-0000-000000000091';
        $foreignDrawingId = '93000000-0000-0000-0000-000000000092';
        DB::table('design_drawings')->insert([
            $this->drawingRow($localDrawingId, 'ARC-201', 'Local drawing'),
            array_merge($this->drawingRow($foreignDrawingId, 'ARC-202', 'Foreign drawing'), ['project_id' => $otherProjectId]),
        ]);

        $drawings = app(DesignDrawingRepository::class);
        self::assertSame($localDrawingId, $drawings->findForProject(self::PROJECT_ID, $localDrawingId)?->id);
        self::assertNull($drawings->findForProject(self::PROJECT_ID, $foreignDrawingId));
        self::assertNull($drawings->findForProject($otherProjectId, $localDrawingId));
        self::assertSame($foreignDrawingId, $drawings->findForProject($otherProjectId, $foreignDrawingId)?->id);
    }

    public function test_authorized_project_user_cannot_read_or_reserve_a_guessed_foreign_drawing_id(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $otherProjectId = '70000000-0000-0000-0000-000000000098';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'Other synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $user->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:foreign-project-settings:v1'],
        ]);
        $foreignDrawingId = '93000000-0000-0000-0000-000000000093';
        DB::table('design_drawings')->insert(array_merge(
            $this->drawingRow($foreignDrawingId, 'ARC-203', 'Private foreign drawing'),
            ['project_id' => $otherProjectId],
        ));

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$foreignDrawingId.'/revisions')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_NOT_FOUND')
            ->assertJsonMissingPath('data');
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$foreignDrawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000093',
            'revision_code' => 'A',
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_revision_reservations', 0);
        $this->assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_assigned_consultant_can_reserve_a_revision_and_bind_its_exact_evidence_version(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawing = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated();
        $drawingId = $drawing->json('data.id');
        $reservation = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000021',
            'revision_code' => 'A',
        ])->assertCreated()
            ->assertJsonPath('data.revision_code', 'A')
            ->assertJsonPath('data.status', 'awaiting_evidence');

        $revisionId = $reservation->json('data.revision_id');
        $evidence = $this->revisionEvidenceRow(
            '19000000-0000-0000-0000-000000000021',
            $revisionId,
        );
        $evidence['server_recorded_at'] = '2026-10-25 09:20:30';
        DB::table('controlled_file_versions')->insert($evidence);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000022',
            'file_version_id' => '19000000-0000-0000-0000-000000000021',
        ])->assertCreated()
            ->assertJsonPath('data.revision_id', $revisionId)
            ->assertJsonPath('data.revision_code', 'A')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.file_version_id', '19000000-0000-0000-0000-000000000021')
            ->assertJsonPath('data.evidence_uploader_actor_id', self::CUSTOMER_ACCOUNT_ID)
            ->assertJsonPath('data.evidence_uploaded_at', '2026-10-25T09:20:30+00:00')
            ->assertJsonMissingPath('data.evidence_ref');

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000021',
            'revision_code' => 'A',
        ])->assertOk()
            ->assertJsonPath('data.revision_id', $revisionId)
            ->assertJsonPath('data.status', 'awaiting_evidence')
            ->assertJsonPath('data.record_version', 1);

        $this->assertDatabaseHas('design_drawing_revisions', [
            'id' => $revisionId,
            'drawing_id' => $drawingId,
            'project_id' => self::PROJECT_ID,
            'revision_code' => 'A',
            'file_version_id' => '19000000-0000-0000-0000-000000000021',
            'evidence_uploader_actor_id' => self::CUSTOMER_ACCOUNT_ID,
            'evidence_uploaded_at' => '2026-10-25 09:20:30',
            'status' => 'draft',
            'record_version' => 2,
        ]);
        $this->assertDatabaseHas('design_revision_reservations', ['id' => $revisionId, 'status' => 'consumed']);
        $this->assertDatabaseCount('design_audits', 3);
        $this->assertDatabaseCount('outbox_messages', 3);
        $attachEvent = DB::table('outbox_messages')->where('aggregate_id', $revisionId)->pluck('payload')
            ->map(static fn (string $payload): array => json_decode($payload, true, 512, JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => $event['payload']['transition'] === 'design.revision.attach-evidence');
        self::assertSame('consultant-discipline-engineer', $attachEvent['attribution']['roleReference']);
    }

    public function test_resubmission_retains_an_explicit_supersession_link_in_revision_history(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $firstRevisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000041',
            'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        $firstEvidence = $this->revisionEvidenceRow('19000000-0000-0000-0000-000000000041', $firstRevisionId);
        $firstEvidence['id'] = 'file-version:design-revision-041';
        $firstEvidence['file_id'] = '19000000-0000-0000-0000-000000000141';
        $firstEvidence['object_version_id'] = 'object.design.revision.041';
        DB::table('controlled_file_versions')->insert($firstEvidence);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$firstRevisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000042',
            'file_version_id' => '19000000-0000-0000-0000-000000000041',
        ])->assertCreated();

        $secondRevisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000043',
            'revision_code' => 'B',
            'supersedes_revision_id' => $firstRevisionId,
        ])->assertCreated()->assertJsonPath('data.supersedes_revision_id', $firstRevisionId)->json('data.revision_id');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000043',
            'revision_code' => 'B',
            'supersedes_revision_id' => $firstRevisionId,
        ])->assertOk()->assertJsonPath('data.revision_id', $secondRevisionId)->assertJsonPath('data.supersedes_revision_id', $firstRevisionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000043',
            'revision_code' => 'B',
        ])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $secondEvidence = $this->revisionEvidenceRow('19000000-0000-0000-0000-000000000042', $secondRevisionId);
        $secondEvidence['id'] = 'file-version:design-revision-042';
        $secondEvidence['file_id'] = '19000000-0000-0000-0000-000000000142';
        $secondEvidence['object_version_id'] = 'object.design.revision.042';
        DB::table('controlled_file_versions')->insert($secondEvidence);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$secondRevisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000044',
            'file_version_id' => '19000000-0000-0000-0000-000000000042',
        ])->assertCreated()->assertJsonPath('data.supersedes_revision_id', $firstRevisionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$secondRevisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000044',
            'file_version_id' => '19000000-0000-0000-0000-000000000042',
        ])->assertOk()->assertJsonPath('data.supersedes_revision_id', $firstRevisionId);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000043',
            'revision_code' => 'B',
            'supersedes_revision_id' => $firstRevisionId,
        ])->assertOk()->assertJsonPath('data.revision_id', $secondRevisionId)->assertJsonPath('data.supersedes_revision_id', $firstRevisionId);

        $otherDrawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload([
            'command_id' => 'a0000000-0000-0000-0000-000000000046',
            'drawing_number' => 'ARC-102',
        ]))->assertCreated()->json('data.id');
        $foreignRevisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$otherDrawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000047',
            'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        $foreignEvidence = $this->revisionEvidenceRow('19000000-0000-0000-0000-000000000043', $foreignRevisionId);
        $foreignEvidence['id'] = 'file-version:design-revision-043';
        $foreignEvidence['file_id'] = '19000000-0000-0000-0000-000000000143';
        $foreignEvidence['object_version_id'] = 'object.design.revision.043';
        DB::table('controlled_file_versions')->insert($foreignEvidence);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$otherDrawingId.'/revisions/'.$foreignRevisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000048',
            'file_version_id' => '19000000-0000-0000-0000-000000000043',
        ])->assertCreated();

        $auditCount = DB::table('design_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $reservationCount = DB::table('design_revision_reservations')->count();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000049',
            'revision_code' => 'C',
            'supersedes_revision_id' => $foreignRevisionId,
        ])->assertConflict()->assertJsonPath('error.code', 'REVISION_ALREADY_SUPERSEDED');
        $this->assertSame($auditCount, DB::table('design_audits')->count());
        $this->assertSame($outboxCount, DB::table('outbox_messages')->count());
        $this->assertSame($reservationCount, DB::table('design_revision_reservations')->count());

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000045',
            'revision_code' => 'C',
            'supersedes_revision_id' => $firstRevisionId,
        ])->assertConflict()->assertJsonPath('error.code', 'REVISION_ALREADY_SUPERSEDED');

        $history = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions')->assertOk()->json('data.revisions');
        $historyById = collect($history)->keyBy('revision_id');
        self::assertSame($secondRevisionId, $historyById[$firstRevisionId]['superseded_by']['revision_id']);
        self::assertSame($firstRevisionId, $historyById[$secondRevisionId]['supersedes_revision_id']);

        $supersessionMutationDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $secondRevisionId)->update(['supersedes_revision_id' => null]);
        } catch (QueryException $exception) {
            $supersessionMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($supersessionMutationDenied, 'The database must reject changes to an attached revision supersession link.');
        $supersessionDeleteDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $secondRevisionId)->delete();
        } catch (QueryException $exception) {
            $supersessionDeleteDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($supersessionDeleteDenied, 'The database must reject deletion of an attached supersession link.');

        $identityMutationDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $secondRevisionId)->update([
                'file_version_id' => '19000000-0000-0000-0000-000000000099',
            ]);
        } catch (QueryException $exception) {
            $identityMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($identityMutationDenied, 'The database must reject replacing a revision’s exact FileVersion.');

        $evidenceMutationDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $secondRevisionId)->update([
                'evidence_ref' => json_encode(['recordType' => 'other-record'], JSON_THROW_ON_ERROR),
            ]);
        } catch (QueryException $exception) {
            $evidenceMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($evidenceMutationDenied, 'The database must reject rewriting a revision’s pinned evidence reference.');

        $createdAtMutationDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $secondRevisionId)->update([
                'created_at' => '2000-01-01 00:00:00',
            ]);
        } catch (QueryException $exception) {
            $createdAtMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($createdAtMutationDenied, 'The database must reject rewriting a revision’s creation timestamp.');

        $standaloneDeleteDenied = false;
        try {
            DB::table('design_drawing_revisions')->where('id', $foreignRevisionId)->delete();
        } catch (QueryException $exception) {
            $standaloneDeleteDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($standaloneDeleteDenied, 'The database must reject deleting a revision even when it has no successor.');

        $this->assertDatabaseHas('design_drawing_revisions', [
            'id' => $secondRevisionId,
            'supersedes_revision_id' => $firstRevisionId,
        ]);
    }

    public function test_assigned_consultant_can_upload_a_private_exact_file_version_with_safe_idempotent_retry(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        Storage::fake('local');

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000071', 'revision_code' => 'B',
        ])->assertCreated()->json('data.revision_id');
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/upload-evidence';
        $payload = [
            'command_id' => 'a0000000-0000-0000-0000-000000000072',
            'file' => UploadedFile::fake()->createWithContent('A-101-B.dwg', 'synthetic drawing bytes'),
        ];

        $uploaded = $this->post($url, $payload, ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.filename', 'A-101-B.dwg')
            ->assertJsonPath('data.uploader_actor_id', self::CUSTOMER_ACCOUNT_ID)
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonMissingPath('data.object_version_id')
            ->assertJsonMissingPath('data.checksum_sha256')
            ->assertJsonMissingPath('data.storage_key')
            ->assertJsonMissingPath('data.url');

        $fileVersionId = $uploaded->json('data.file_version_id');
        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($metadata);
        self::assertSame(self::CUSTOMER_ACCOUNT_ID, $metadata->uploader_actor_id);
        self::assertSame(self::CONSULTANT_COMPANY_ID, $metadata->uploader_company_id);
        self::assertSame($revisionId, $metadata->owning_record_id);
        self::assertSame(1, (int) $metadata->owning_business_version);
        self::assertSame(hash('sha256', 'synthetic drawing bytes'), $metadata->checksum_sha256);
        self::assertSame('original', $metadata->lifecycle);
        Storage::disk('local')->assertExists('controlled-evidence/originals/'.$metadata->object_version_id);

        $this->post($url, [
            'command_id' => 'a0000000-0000-0000-0000-000000000072',
            'file' => UploadedFile::fake()->createWithContent('A-101-B.dwg', 'synthetic drawing bytes'),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.file_version_id', $fileVersionId);

        $this->post($url, [
            'command_id' => 'a0000000-0000-0000-0000-000000000072',
            'file' => UploadedFile::fake()->createWithContent('A-101-B.dwg', 'different bytes'),
        ], ['Accept' => 'application/json'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseCount('controlled_file_versions', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        self::assertCount(1, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_consultant_without_active_discipline_assignment_cannot_upload_or_create_file_metadata(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        Passport::actingAs($user);
        Storage::fake('local');

        $drawingId = '92000000-0000-0000-0000-000000000001';
        DB::table('design_drawings')->insert($this->drawingRow($drawingId, 'ARC-102', 'Unassigned drawing'));
        $revisionId = '92000000-0000-0000-0000-000000000002';
        DB::table('design_revision_reservations')->insert([
            'id' => $revisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => $drawingId,
            'discipline' => 'architectural',
            'revision_code' => 'A',
            'revision_code_normalized' => 'A',
            'reserved_by_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'command_id' => 'a0000000-0000-0000-0000-000000000081',
            'command_fingerprint' => hash('sha256', 'unassigned-reservation'),
            'status' => 'reserved',
            'record_version' => 1,
            'reserved_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/upload-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000082',
            'file' => UploadedFile::fake()->createWithContent('unassigned.dwg', 'must not be stored'),
        ], ['Accept' => 'application/json'])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');

        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_upload_rechecks_current_grant_before_committing_exact_file_metadata(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        Storage::fake('local');

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000091', 'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');

        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                $contents = file_get_contents($file->getRealPath());
                Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $contents);
                ScopedAccessGrant::query()->firstOrFail()->forceFill([
                    'status' => 'revoked',
                    'revoked_at' => now(),
                    'record_version' => 2,
                ])->save();

                return new StoredEvidenceObjectVersion($objectVersionId, hash('sha256', $contents));
            }

            public function discardUncommitted(string $objectVersionId): void
            {
                Storage::disk('local')->delete('controlled-evidence/originals/'.$objectVersionId);
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return false;
            }
        });

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/upload-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000092',
            'file' => UploadedFile::fake()->createWithContent('A-101-A.dwg', 'synthetic drawing bytes'),
        ], ['Accept' => 'application/json'])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'REVISION_NOT_FOUND');

        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_upload_denies_a_changed_customer_account_company_mapping_before_committing_exact_file_metadata(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        Storage::fake('local');

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000093', 'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');

        $objectStore = new class(self::CUSTOMER_ACCOUNT_ID, self::PROJECT_ID, self::OWNER_COMPANY_ID) implements PrivateEvidenceObjectStore
        {
            public bool $remappedAccount = false;

            public function __construct(
                private readonly string $customerAccountId,
                private readonly string $projectId,
                private readonly string $newCompanyId,
            ) {}

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                $contents = file_get_contents($file->getRealPath());
                Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $contents);
                DB::table('customer_accounts')->where('id', $this->customerAccountId)->update([
                    'company_id' => $this->newCompanyId,
                    'updated_at' => now(),
                ]);
                DB::table('scoped_access_grants')->where('customer_account_id', $this->customerAccountId)->update([
                    'company_id' => $this->newCompanyId,
                    'updated_at' => now(),
                ]);
                DB::table('design_appointments')->where('project_id', $this->projectId)->update([
                    'consultant_company_id' => $this->newCompanyId,
                    'updated_at' => now(),
                ]);
                $this->remappedAccount = true;

                return new StoredEvidenceObjectVersion($objectVersionId, hash('sha256', $contents));
            }

            public function discardUncommitted(string $objectVersionId): void
            {
                Storage::disk('local')->delete('controlled-evidence/originals/'.$objectVersionId);
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return false;
            }
        };
        $this->app->instance(PrivateEvidenceObjectStore::class, $objectStore);

        $this->post('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/upload-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000094',
            'file' => UploadedFile::fake()->createWithContent('A-101-A.dwg', 'synthetic drawing bytes'),
        ], ['Accept' => 'application/json'])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'REVISION_NOT_FOUND');

        self::assertTrue($objectStore->remappedAccount, 'The account mapping must change after the initial upload policy check.');
        $this->assertDatabaseCount('controlled_file_versions', 0);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 0);
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_assigned_design_reader_can_list_pending_and_attached_revisions_without_private_evidence_metadata(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000061',
            'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        $readUrl = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions';

        $this->getJson($readUrl)
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.drawing_id', $drawingId)
            ->assertJsonPath('data.revisions.0.revision_id', $revisionId)
            ->assertJsonPath('data.revisions.0.revision_code', 'A')
            ->assertJsonPath('data.revisions.0.status', 'awaiting_evidence')
            ->assertJsonPath('data.revisions.0.evidence_uploader_actor_id', null)
            ->assertJsonPath('data.revisions.0.evidence_uploaded_at', null)
            ->assertJsonMissingPath('data.revisions.0.evidence_ref');

        $evidence = $this->revisionEvidenceRow(
            '19000000-0000-0000-0000-000000000061',
            $revisionId,
        );
        $evidence['server_recorded_at'] = '2026-10-25 09:20:30';
        DB::table('controlled_file_versions')->insert($evidence);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000062',
            'file_version_id' => '19000000-0000-0000-0000-000000000061',
        ])->assertCreated();

        $this->getJson($readUrl)
            ->assertOk()
            ->assertJsonPath('data.revisions.0.revision_id', $revisionId)
            ->assertJsonPath('data.revisions.0.status', 'draft')
            ->assertJsonPath('data.revisions.0.file_version_id', '19000000-0000-0000-0000-000000000061')
            ->assertJsonPath('data.revisions.0.evidence_uploader_actor_id', self::CUSTOMER_ACCOUNT_ID)
            ->assertJsonPath('data.revisions.0.evidence_uploaded_at', '2026-10-25T09:20:30+00:00')
            ->assertJsonMissingPath('data.revisions.0.evidence_ref')
            ->assertJsonMissingPath('data.revisions.0.storage_key');
    }

    public function test_design_revision_history_is_hidden_when_current_read_permission_is_removed(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        ScopedAccessGrant::query()->firstOrFail()->forceFill([
            'permission_ids' => ['design.revision.upload'],
        ])->save();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'DRAWING_NOT_FOUND');
    }

    public function test_batch_revision_read_returns_each_drawing_exactly_like_the_single_read_and_hides_foreign_drawings(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000071',
            'revision_code' => 'A',
        ])->assertCreated();
        $missingId = '93000000-0000-0000-0000-000000000071';
        $batchUrl = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-revisions?drawing_ids=';

        $single = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions')
            ->assertOk()->json('data');
        $this->getJson($batchUrl.$drawingId.','.$missingId)
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.drawings.0.drawing_id', $drawingId)
            ->assertJsonPath('data.drawings.0.available', true)
            ->assertJsonPath('data.drawings.0.revisions', $single)
            ->assertJsonPath('data.drawings.1.drawing_id', $missingId)
            ->assertJsonPath('data.drawings.1.available', false)
            ->assertJsonPath('data.drawings.1.revisions', null);

        $this->getJson($batchUrl)->assertStatus(422)->assertJsonPath('error.code', 'INVALID_DRAWING_IDS');
        $this->getJson($batchUrl.'not-a-uuid')->assertStatus(422);
        $this->getJson($batchUrl.$drawingId.','.$drawingId)->assertStatus(422);
    }

    public function test_batch_revision_read_sees_a_permission_removed_after_an_earlier_read(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $batchUrl = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-revisions?drawing_ids='.$drawingId;
        $this->getJson($batchUrl)->assertOk()->assertJsonPath('data.drawings.0.available', true);

        // The per-request lookup memory must never carry an earlier answer past a change to the account or grant.
        DB::table('customer_accounts')->where('id', self::CUSTOMER_ACCOUNT_ID)->update(['status' => 'suspended']);
        $this->getJson($batchUrl)->assertOk()->assertJsonPath('data.drawings.0.available', false);
    }

    public function test_revision_reservation_replays_identically_and_rejects_duplicate_codes(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $url = '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions';
        $payload = ['command_id' => 'a0000000-0000-0000-0000-000000000031', 'revision_code' => ' a '];

        $first = $this->postJson($url, $payload)->assertCreated()->assertJsonPath('data.revision_code', 'a');
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.revision_id', $first->json('data.revision_id'));
        $this->postJson($url, ['command_id' => 'a0000000-0000-0000-0000-000000000032', 'revision_code' => 'A'])
            ->assertStatus(409)->assertJsonPath('error.code', 'REVISION_CODE_ALREADY_EXISTS');
        $this->postJson($url, ['command_id' => 'a0000000-0000-0000-0000-000000000031', 'revision_code' => 'B'])
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseCount('design_revision_reservations', 1);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_mismatched_evidence_does_not_consume_revision_reservation_or_write_audit(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        $revisionId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000041', 'revision_code' => 'A',
        ])->assertCreated()->json('data.revision_id');
        DB::table('controlled_file_versions')->insert($this->revisionEvidenceRow(
            '19000000-0000-0000-0000-000000000041', '70000000-0000-0000-0000-000000000099',
        ));

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions/'.$revisionId.'/commands/attach-evidence', [
            'command_id' => 'a0000000-0000-0000-0000-000000000042', 'file_version_id' => '19000000-0000-0000-0000-000000000041',
        ])->assertNotFound()->assertJsonPath('error.code', 'EVIDENCE_VERSION_NOT_FOUND');

        $this->assertDatabaseHas('design_revision_reservations', ['id' => $revisionId, 'status' => 'reserved']);
        $this->assertDatabaseMissing('design_drawing_revisions', ['id' => $revisionId]);
        $this->assertDatabaseCount('design_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_design_reader_without_revision_upload_permission_cannot_reserve_revision(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);
        $drawingId = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated()->json('data.id');
        ScopedAccessGrant::query()->firstOrFail()->forceFill([
            'permission_ids' => ['design.workspace.read'],
        ])->save();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.$drawingId.'/revisions', [
            'command_id' => 'a0000000-0000-0000-0000-000000000051',
            'revision_code' => 'A',
        ])->assertNotFound()->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');

        $this->assertDatabaseCount('design_revision_reservations', 0);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_design_reader_can_read_the_canonical_project_scoped_discipline_catalog(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')
            ->assertOk()
            ->assertJsonPath('data.kind', 'catalog')
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.disciplines.0.code', 'architectural')
            ->assertJsonPath('data.disciplines.1.code', 'structural')
            ->assertJsonPath('data.disciplines.2.code', 'mep')
            ->assertJsonPath('data.disciplines.2.children', ['hvac', 'fire', 'elevators', 'plumbing', 'gas', 'bms', 'medical-gases'])
            ->assertJsonPath('data.disciplines.3.code', 'low-current')
            ->assertJsonPath('data.disciplines.4.code', 'civil')
            ->assertJsonMissingPath('data.disciplines.0.lead_customer_account_id')
            ->assertJsonMissingPath('data.disciplines.0.status');
    }

    public function test_current_design_reader_can_list_only_project_drawing_metadata_in_stable_order(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        DB::table('design_drawings')->insert([
            $this->drawingRow('92000000-0000-0000-0000-000000000002', 'ARC-020', 'Second'),
            $this->drawingRow('92000000-0000-0000-0000-000000000001', 'ARC-010', 'First'),
            $this->drawingRow('92000000-0000-0000-0000-000000000003', 'STR-001', 'Structure'),
        ]);
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings')
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.drawings.0.id', '92000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.drawings.0.drawing_number', 'ARC-010')
            ->assertJsonPath('data.drawings.0.status', 'draft')
            ->assertJsonPath('data.drawings.1.id', '92000000-0000-0000-0000-000000000002')
            ->assertJsonPath('data.drawings.2.id', '92000000-0000-0000-0000-000000000003')
            ->assertJsonMissingPath('data.drawings.0.file_url')
            ->assertJsonMissingPath('data.drawings.0.revisions');
    }

    public function test_discipline_scoped_grant_sees_only_its_design_register_and_configuration(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->limitGrantToDesignDisciplines(['architectural']);
        DB::table('design_drawings')->insert([
            $this->drawingRow('92000000-0000-0000-0000-000000000011', 'ARC-010', 'Visible'),
            $this->drawingRow('92000000-0000-0000-0000-000000000012', 'STR-010', 'Not visible'),
        ]);
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')
            ->assertOk()
            ->assertJsonCount(1, 'data.disciplines')
            ->assertJsonPath('data.disciplines.0.code', 'architectural');

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/register')
            ->assertOk()
            ->assertJsonCount(1, 'data.disciplines')
            ->assertJsonPath('data.disciplines.0.discipline', 'architectural');

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings')
            ->assertOk()
            ->assertJsonCount(1, 'data.drawings')
            ->assertJsonPath('data.drawings.0.discipline', 'architectural');
    }

    public function test_design_dependency_read_requires_authority_for_both_disciplines(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->limitGrantToDesignDisciplines(['architectural', 'structural']);
        DB::table('design_dependencies')->insert([
            $this->dependencyRow('94000000-0000-0000-0000-000000000001', 'architectural', 'structural'),
            $this->dependencyRow('94000000-0000-0000-0000-000000000002', 'structural', 'mep'),
        ]);
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/dependencies')
            ->assertOk()
            ->assertJsonCount(1, 'data.dependencies')
            ->assertJsonPath('data.dependencies.0.id', '94000000-0000-0000-0000-000000000001');
    }

    public function test_drawing_register_is_masked_without_current_design_read_authority(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        ScopedAccessGrant::query()->firstOrFail()->forceFill([
            'permission_ids' => ['design.drawing.register'],
        ])->save();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_drawing_register_does_not_leak_records_between_projects(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/70000000-0000-0000-0000-000000000002/design/drawings')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_design_catalog_is_not_visible_without_the_current_design_appointment(): void
    {
        $user = $this->createDesignGrant();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_design_catalog_is_not_visible_without_project_scoped_read_grant(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        ScopedAccessGrant::query()->firstOrFail()->forceFill([
            'permission_ids' => ['design.drawing.register'],
        ])->save();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_design_catalog_grant_cannot_be_reused_for_another_project(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/70000000-0000-0000-0000-000000000002/design/disciplines')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'PROJECT_NOT_FOUND');
    }

    public function test_project_role_without_discipline_assignment_cannot_register(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        Passport::actingAs($user);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertForbidden();

        $this->assertDatabaseCount('design_drawings', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revoked_design_grant_cannot_register_even_with_an_active_appointment_and_assignment(): void
    {
        $user = $this->createDesignGrant(status: 'revoked');
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertNotFound();

        $this->assertDatabaseCount('design_drawings', 0);
    }

    public function test_missing_current_appointment_denies_registration_even_with_a_grant_and_assignment(): void
    {
        $user = $this->createDesignGrant();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertNotFound();

        $this->assertDatabaseCount('design_drawings', 0);
    }

    public function test_duplicate_project_drawing_number_identifies_existing_record_without_replacing_it(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $first = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload([
            'command_id' => 'a0000000-0000-0000-0000-000000000002',
            'drawing_number' => 'arc-101',
            'title' => 'Attempted replacement',
        ]))
            ->assertConflict()
            ->assertJsonPath('error.code', 'DRAWING_NUMBER_ALREADY_EXISTS')
            ->assertJsonPath('error.existing_drawing_id', $first->json('data.id'));

        $this->assertDatabaseCount('design_drawings', 1);
        $this->assertDatabaseHas('design_drawings', [
            'id' => $first->json('data.id'),
            'title' => 'North Elevation',
        ]);
    }

    public function test_unknown_fields_and_invalid_discipline_are_rejected(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload(['owner_company_id' => self::OWNER_COMPANY_ID]))
            ->assertUnprocessable();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload(['discipline' => 'unknown']))
            ->assertUnprocessable();
    }

    public function test_identical_command_retry_returns_original_result_without_duplicate_audit_or_event(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $first = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertOk()
            ->assertJsonPath('data.id', $first->json('data.id'));

        $this->assertDatabaseCount('design_drawings', 1);
        $this->assertDatabaseCount('design_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_reusing_command_id_with_changed_input_is_rejected(): void
    {
        $user = $this->createDesignGrant();
        $this->createAppointment();
        $this->createDisciplineAssignment();
        Passport::actingAs($user);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload())
            ->assertCreated();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', $this->payload(['title' => 'Changed title']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseCount('design_drawings', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    /** @param array<string, mixed> $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'command_id' => 'a0000000-0000-0000-0000-000000000001',
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-101',
            'title' => 'North Elevation',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
        ], $overrides);
    }

    private function createActorsAndProject(): void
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
            'label' => 'Synthetic Consultant Company',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Discipline Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);

        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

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

    private function createDesignGrant(string $status = 'active'): User
    {
        $user = User::query()->firstOrFail();
        ScopedAccessGrant::query()->create([
            'id' => self::GRANT_ID,
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'consultant-discipline-engineer',
            'permission_ids' => ['design.drawing.register', 'design.revision.upload', 'design.workspace.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => $status,
            'revoked_at' => $status === 'revoked' ? now() : null,
        ]);

        return $user;
    }

    private function createAppointment(): void
    {
        DesignAppointment::query()->create([
            'id' => '90000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:design-consultancy',
            'source_ref' => 'fixture:appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
    }

    private function createDisciplineAssignment(): void
    {
        DB::table('design_discipline_assignments')->insert([
            'id' => '91000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /** @param list<string> $disciplines */
    private function limitGrantToDesignDisciplines(array $disciplines): void
    {
        ScopedAccessGrant::query()->firstOrFail()->forceFill([
            'permission_ids' => ['design.workspace.read'],
            'context' => ['phase' => 'Design', 'designDisciplines' => $disciplines],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
        ])->save();
    }

    /** @return array<string, mixed> */
    private function dependencyRow(string $id, string $upstream, string $blocked): array
    {
        $suffix = substr($id, -2);

        return [
            'id' => $id,
            'project_id' => self::PROJECT_ID,
            'upstream_discipline' => $upstream,
            'blocked_discipline' => $blocked,
            'reason' => 'Coordination review is needed.',
            'responsible_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'status' => 'open',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '95000000-0000-0000-0000-0000000000'.$suffix,
            'command_fingerprint' => hash('sha256', $id),
            'recorded_by_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    /** @return array<string, mixed> */
    private function drawingRow(string $id, string $number, string $title): array
    {
        return [
            'id' => $id,
            'project_id' => self::PROJECT_ID,
            'discipline' => str_starts_with($number, 'ARC-') ? 'architectural' : 'structural',
            'drawing_number' => $number,
            'drawing_number_normalized' => $number,
            'title' => $title,
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => '93000000-0000-0000-0000-'.str_pad(substr($id, -2), 12, '0', STR_PAD_LEFT),
            'command_fingerprint' => hash('sha256', $number),
            'registered_by_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    /** @return array<string, mixed> */
    private function revisionEvidenceRow(string $fileVersionId, string $revisionId): array
    {
        return [
            'id' => 'file-version:design-revision-a',
            'file_version_id' => $fileVersionId,
            'file_id' => '19000000-0000-0000-0000-000000000121',
            'filename' => 'ARC-101-A.dwg',
            'media_type' => 'application/acad',
            'uploader_actor_id' => self::CUSTOMER_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => 'object.design.revision.a',
            'checksum_sha256' => str_repeat('a', 64),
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
        ];
    }
}
