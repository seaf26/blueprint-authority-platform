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

/** Spec 300 phase 2: site-attention notes pinned to one exact Design revision. */
final class DesignSiteNoteTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000401';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000402';

    private const RIVAL_COMPANY_ID = '50000000-0000-0000-0000-000000000403';

    private const OWNER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000401';

    private const ENGINEER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000402';

    private const RIVAL_ACCOUNT_ID = '60000000-0000-0000-0000-000000000403';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000401';

    private const DRAWING_ID = '80000000-0000-0000-0000-000000000401';

    private const REVISION_ID = '90000000-0000-0000-0000-000000000401';

    private const OTHER_REVISION_ID = '90000000-0000-0000-0000-000000000402';

    private const COMMAND_ID = 'c0000000-0000-0000-0000-000000000401';

    private string $passportTestKeyPath;

    private User $reader;

    private User $engineer;

    private User $rival;

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-site-notes-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        $this->createCompany(self::OWNER_COMPANY_ID, 'Client');
        $this->createCompany(self::CONSULTANT_COMPANY_ID, 'Consultant');
        $this->createCompany(self::RIVAL_COMPANY_ID, 'Consultant');
        $this->reader = $this->createMappedUser(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'Synthetic Owner Note Reader');
        $this->engineer = $this->createMappedUser(self::ENGINEER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'Synthetic Discipline Engineer');
        $this->rival = $this->createMappedUser(self::RIVAL_ACCOUNT_ID, self::RIVAL_COMPANY_ID, 'Synthetic Rival Note Reader');

        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Site Note Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->reader->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:design-site-note-project:v1'],
        ]);
        $this->createGrant('b0000000-0000-0000-0000-000000000401', self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-design-reader', ['design.workspace.read']);
        $this->createGrant('b0000000-0000-0000-0000-000000000402', self::ENGINEER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'consultant-discipline-engineer', ['design.workspace.read', 'design.revision.upload']);
        DesignAppointment::query()->create([
            'id' => 'c0000000-0000-0000-0000-000000000402',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'fixture:design-site-note-appointment',
            'source_ref' => 'fixture:design-site-note-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-401',
            'drawing_number_normalized' => 'ARC-401',
            'title' => 'Synthetic Site Note Drawing',
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => 'd0000000-0000-0000-0000-000000000401',
            'command_fingerprint' => hash('sha256', 'synthetic-site-note-drawing'),
            'registered_by_customer_account_id' => self::ENGINEER_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->createRevision(self::REVISION_ID, 'A');
        $this->createRevision(self::OTHER_REVISION_ID, 'B');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_site_notes_require_authentication(): void
    {
        $this->getJson($this->url(self::REVISION_ID))->assertUnauthorized();
        $this->postJson($this->url(self::REVISION_ID), $this->payload())->assertUnauthorized();
    }

    public function test_design_engineer_pins_a_note_and_every_reader_sees_it_read_only(): void
    {
        Passport::actingAs($this->engineer);
        $created = $this->postJson($this->url(self::REVISION_ID), $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.note.title', 'Column C4 offset')
            ->assertJsonPath('data.note.category', 'coordination')
            ->assertJsonPath('data.note.anchor.x', 12.5)
            ->assertJsonPath('data.note.status', 'active')
            ->assertJsonPath('data.note.created_by_customer_account_id', self::ENGINEER_ACCOUNT_ID);
        $noteId = $created->json('data.note.note_id');

        $this->getJson($this->url(self::REVISION_ID))
            ->assertOk()
            ->assertJsonPath('data.can_manage', true)
            ->assertJsonPath('data.notes.0.note_id', $noteId);

        Passport::actingAs($this->reader);
        $this->getJson($this->url(self::REVISION_ID))
            ->assertOk()
            ->assertJsonPath('data.can_manage', false)
            ->assertJsonPath('data.notes.0.note_id', $noteId)
            ->assertJsonPath('data.notes.0.body', 'Confirm the offset with the structural drawing before setting out.');

        $this->getJson($this->url(self::OTHER_REVISION_ID))->assertOk()->assertJsonCount(0, 'data.notes');
        self::assertSame(1, DB::table('design_audits')->where('action', 'design.site-note.created')->where('record_id', self::REVISION_ID)->count());
    }

    public function test_a_note_can_be_added_without_a_pin(): void
    {
        Passport::actingAs($this->engineer);
        $this->postJson($this->url(self::REVISION_ID), $this->payload(['anchor' => null]))
            ->assertCreated()
            ->assertJsonPath('data.note.anchor', null);
    }

    public function test_exact_retry_replays_and_a_changed_retry_conflicts(): void
    {
        Passport::actingAs($this->engineer);
        $first = $this->postJson($this->url(self::REVISION_ID), $this->payload())->assertCreated();

        $this->postJson($this->url(self::REVISION_ID), $this->payload())
            ->assertOk()
            ->assertJsonPath('data.note.note_id', $first->json('data.note.note_id'));
        $this->postJson($this->url(self::REVISION_ID), $this->payload(['title' => 'A different title']))
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'DESIGN_SITE_NOTE_COMMAND_CONFLICT');

        self::assertSame(1, DB::table('design_revision_site_notes')->count());
        self::assertSame(1, DB::table('design_audits')->where('action', 'design.site-note.created')->count());
    }

    public function test_readers_without_design_authority_cannot_add_or_withdraw_and_outsiders_see_nothing(): void
    {
        Passport::actingAs($this->engineer);
        $noteId = $this->postJson($this->url(self::REVISION_ID), $this->payload())->json('data.note.note_id');

        Passport::actingAs($this->reader);
        $this->postJson($this->url(self::REVISION_ID), $this->payload(['command_id' => 'c0000000-0000-0000-0000-000000000499']))
            ->assertForbidden()
            ->assertJsonPath('error.code', 'DESIGN_SITE_NOTE_FORBIDDEN');
        $this->postJson($this->withdrawUrl($noteId), ['reason' => 'Not allowed'])->assertForbidden();

        Passport::actingAs($this->rival);
        $this->getJson($this->url(self::REVISION_ID))->assertNotFound()->assertJsonPath('error.code', 'DESIGN_SITE_NOTES_NOT_FOUND');
        $this->postJson($this->url(self::REVISION_ID), $this->payload(['command_id' => 'c0000000-0000-0000-0000-000000000498']))->assertNotFound();
        $this->postJson($this->withdrawUrl($noteId), ['reason' => 'Not allowed'])->assertNotFound();

        self::assertSame(1, DB::table('design_revision_site_notes')->count());
        self::assertSame('active', DB::table('design_revision_site_notes')->value('status'));
    }

    public function test_revoked_engineer_authority_stops_changes_immediately(): void
    {
        Passport::actingAs($this->engineer);
        ScopedAccessGrant::query()->whereKey('b0000000-0000-0000-0000-000000000402')->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->postJson($this->url(self::REVISION_ID), $this->payload())->assertNotFound();
        self::assertSame(0, DB::table('design_revision_site_notes')->count());
    }

    public function test_invalid_notes_are_rejected_and_store_nothing(): void
    {
        Passport::actingAs($this->engineer);
        foreach ([
            ['category' => 'gossip'],
            ['title' => ''],
            ['title' => str_repeat('t', 121)],
            ['body' => str_repeat('b', 2001)],
            ['command_id' => 'not-a-uuid'],
            ['anchor' => ['x' => 1, 'y' => 2]],
            ['anchor' => ['x' => 'left', 'y' => 2, 'z' => 0]],
            ['anchor' => ['x' => 1, 'y' => 2, 'z' => 0, 'w' => 9]],
        ] as $override) {
            $this->postJson($this->url(self::REVISION_ID), $this->payload($override))->assertUnprocessable();
        }
        self::assertSame(0, DB::table('design_revision_site_notes')->count());
    }

    public function test_withdrawing_keeps_the_note_visible_with_its_reason_and_is_safe_to_repeat(): void
    {
        Passport::actingAs($this->engineer);
        $noteId = $this->postJson($this->url(self::REVISION_ID), $this->payload())->json('data.note.note_id');

        $this->postJson($this->withdrawUrl($noteId), ['reason' => 'Resolved in revision B'])
            ->assertOk()
            ->assertJsonPath('data.note.status', 'withdrawn')
            ->assertJsonPath('data.note.withdraw_reason', 'Resolved in revision B')
            ->assertJsonPath('data.note.record_version', 2);
        $this->postJson($this->withdrawUrl($noteId), ['reason' => 'A second click'])
            ->assertOk()
            ->assertJsonPath('data.note.withdraw_reason', 'Resolved in revision B')
            ->assertJsonPath('data.note.record_version', 2);
        $this->postJson($this->withdrawUrl($noteId), [])->assertUnprocessable();

        $this->getJson($this->url(self::REVISION_ID))->assertJsonPath('data.notes.0.status', 'withdrawn');
        self::assertSame(1, DB::table('design_audits')->where('action', 'design.site-note.withdrawn')->count());
    }

    /** @param array<string, mixed> $overrides */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'command_id' => self::COMMAND_ID,
            'category' => 'coordination',
            'title' => 'Column C4 offset',
            'body' => 'Confirm the offset with the structural drawing before setting out.',
            'anchor' => ['x' => 12.5, 'y' => -3.25, 'z' => 0],
        ], $overrides);
    }

    private function url(string $revisionId): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/revisions/'.$revisionId.'/site-notes';
    }

    private function withdrawUrl(string $noteId): string
    {
        return $this->url(self::REVISION_ID).'/'.$noteId.'/commands/withdraw';
    }

    private function createCompany(string $id, string $type): void
    {
        Company::query()->create([
            'id' => $id,
            'label' => 'Synthetic '.$type.' Company '.substr($id, -3),
            'company_types' => [$type],
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    private function createMappedUser(string $accountId, string $companyId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => $label,
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }

    /** @param list<string> $permissions */
    private function createGrant(string $id, string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function createRevision(string $revisionId, string $revisionCode): void
    {
        DB::table('design_drawing_revisions')->insert([
            'id' => $revisionId,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'architectural',
            'revision_code' => $revisionCode,
            'revision_code_normalized' => $revisionCode,
            'file_version_id' => 'a0000000-0000-0000-0000-'.substr($revisionId, -12),
            'evidence_ref' => json_encode(['fileVersionId' => 'a0000000-0000-0000-0000-'.substr($revisionId, -12)], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::ENGINEER_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => self::ENGINEER_ACCOUNT_ID,
            'evidence_uploaded_at' => now(),
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => 'd0000000-0000-0000-0000-'.substr($revisionId, -12),
            'command_fingerprint' => hash('sha256', 'synthetic-site-note-revision-'.$revisionCode),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
