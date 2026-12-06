<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Stitch team workload; owner decision 2026-12-06: each company sees only its own people, managers only. */
final class DesignTeamWorkloadTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT = '73000000-0000-0000-0000-000000000001';

    private const OWNER = '53000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '53000000-0000-0000-0000-000000000002';

    private const FOREIGN = '53000000-0000-0000-0000-000000000003';

    private string $path = '/api/v1/projects/'.self::PROJECT.'/design/team-workload';

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-06 10:00:00');
        foreach ([self::OWNER => ['Nile', 'Owner'], self::CONSULTANT => ['Delta', 'Consultant'], self::FOREIGN => ['Foreign', 'Owner']] as $id => [$label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Workload Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:workload:v1'],
        ]);
        DB::table('design_appointments')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT, 'source_agreement_ref' => 'fixture:agreement',
            'source_ref' => 'fixture:appointment', 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active',
            'authorised_role_ids' => json_encode(['consultant-project-director', 'consultant-discipline-engineer'], JSON_THROW_ON_ERROR),
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->person('ceo', 'Nile CEO', self::OWNER, 'owner-ceo', null);
        $this->person('reviewer', 'Nile Reviewer', self::OWNER, 'owner-technical-reviewer', null);
        $this->person('director', 'Delta Director', self::CONSULTANT, 'consultant-project-director', null);
        $this->person('structural-director', 'Delta Structures Director', self::CONSULTANT, 'consultant-project-director', ['structural']);
        $this->person('engineer', 'Delta Engineer', self::CONSULTANT, 'consultant-discipline-engineer', null);
        $this->person('outsider', 'Foreign CEO', self::FOREIGN, 'owner-ceo', null);

        Schema::disableForeignKeyConstraints();
        $structural = $this->drawing('structural', 'S-101');
        $architectural = $this->drawing('architectural', 'A-101');
        $this->comment($structural, 'major', 'open', '2026-12-01 09:00:00');
        $this->comment($architectural, 'minor', 'in-progress', '2026-12-02 09:00:00');
        $this->comment($structural, 'major', 'disputed', '2026-12-03 09:00:00');
        $resolved = $this->comment($structural, 'minor', 'resolved', '2026-11-30 09:00:00');
        DB::table('design_comment_history')->insert([
            'id' => (string) Str::uuid(), 'comment_id' => $resolved, 'sequence' => 2, 'transition' => 'resolved', 'from_state' => 'in-progress',
            'to_state' => 'resolved', 'actor_customer_account_id' => $this->accounts['engineer'], 'explanation' => null, 'occurred_at' => '2026-12-04 12:00:00',
        ]);
        $this->comment($structural, 'major', 'closed', '2026-11-29 09:00:00');
        $this->transmittal($structural, 'under-review', '2026-12-05 08:00:00');
        $this->transmittal($architectural, 'received', '2026-12-05 09:00:00');
        DB::table('design_project_disciplines')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'discipline' => 'structural', 'lead_customer_account_id' => $this->accounts['engineer'],
            'state' => 'draft', 'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('c', 64),
            'configured_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach (['structural' => 'active', 'architectural' => 'active', 'mep' => 'inactive'] as $discipline => $status) {
            DB::table('design_discipline_assignments')->insert([
                'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'customer_account_id' => $this->accounts['engineer'], 'discipline' => $discipline,
                'status' => $status, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        Schema::enableForeignKeyConstraints();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_the_owner_manager_sees_only_owner_staff_and_their_reviews(): void
    {
        Passport::actingAs($this->users['ceo']);
        $response = $this->getJson($this->path)->assertOk()->assertHeader('Cache-Control', 'no-store, private');

        $people = collect($response->json('data.people'))->keyBy('name');
        self::assertSame(['Nile Reviewer', 'Nile CEO'], $people->keys()->all());
        self::assertSame(1, $people['Nile Reviewer']['comments_to_close']);
        self::assertSame(1, $people['Nile Reviewer']['reviews_waiting']);
        self::assertSame(0, $people['Nile Reviewer']['comments_to_answer']);
        self::assertSame(2, $people['Nile Reviewer']['open_items']);
        self::assertSame('2026-12-04T12:00:00.000000Z', $people['Nile Reviewer']['oldest_waiting_since']);
        self::assertSame(['owner-technical-reviewer'], $people['Nile Reviewer']['roles']);
        self::assertSame(0, $people['Nile CEO']['open_items']);
        self::assertNull($people['Nile CEO']['oldest_waiting_since']);
        $response->assertJsonPath('data.totals', ['people' => 2, 'comments_to_answer' => 0, 'comments_to_close' => 1, 'reviews_waiting' => 1]);
        self::assertStringNotContainsString('Delta', (string) $response->getContent());
    }

    public function test_the_consultant_director_sees_only_consultant_staff_in_the_disciplines_they_manage(): void
    {
        Passport::actingAs($this->users['director']);
        $response = $this->getJson($this->path)->assertOk();
        $engineer = collect($response->json('data.people'))->firstWhere('name', 'Delta Engineer');
        self::assertSame(3, $engineer['comments_to_answer']);
        self::assertSame(2, $engineer['major_comments_to_answer']);
        self::assertSame(0, $engineer['comments_to_close']);
        self::assertSame('2026-12-01T09:00:00.000000Z', $engineer['oldest_waiting_since']);
        self::assertSame(['structural'], $engineer['leads']);
        self::assertSame(['architectural', 'structural'], $engineer['disciplines']);
        self::assertSame('Delta Engineer', $response->json('data.people.0.name'));
        self::assertStringNotContainsString('Nile', (string) $response->getContent());

        // A director limited to structural sees only structural work.
        Passport::actingAs($this->users['structural-director']);
        $limited = $this->getJson($this->path)->assertOk()->assertJsonPath('data.disciplines', ['structural']);
        $engineer = collect($limited->json('data.people'))->firstWhere('name', 'Delta Engineer');
        self::assertSame(2, $engineer['comments_to_answer']);
        self::assertSame(['structural'], $engineer['disciplines']);
    }

    public function test_staff_who_are_not_managers_and_outsiders_are_refused(): void
    {
        Passport::actingAs($this->users['engineer']);
        $this->getJson($this->path)->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        Passport::actingAs($this->users['reviewer']);
        $this->getJson($this->path)->assertForbidden();
        Passport::actingAs($this->users['outsider']);
        $this->getJson($this->path)->assertNotFound();
        Passport::actingAs($this->users['ceo']);
        $this->getJson($this->path.'?person=x')->assertStatus(422);
        $this->getJson('/api/v1/projects/'.Str::uuid().'/design/team-workload')->assertNotFound();
    }

    /** @param list<string>|null $disciplines */
    private function person(string $key, string $label, string $companyId, string $role, ?array $disciplines): void
    {
        $user = User::factory()->create();
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $this->accounts[$key] = $accountId;
        $this->users[$key] = $user;
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => ['design.workspace.read', 'project.read'],
            'context' => $disciplines === null ? [] : ['phase' => 'Design', 'designDisciplines' => $disciplines],
            'restrictions' => $disciplines === null
                ? ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                : ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);
    }

    /** @return array{drawing:string,revision:string,discipline:string} */
    private function drawing(string $discipline, string $number): array
    {
        $drawing = (string) Str::uuid();
        $revision = (string) Str::uuid();
        $at = '2026-11-28 08:00:00';
        DB::table('design_drawings')->insert([
            'id' => $drawing, 'project_id' => self::PROJECT, 'discipline' => $discipline, 'drawing_number' => $number,
            'drawing_number_normalized' => $number, 'title' => $number, 'drawing_type' => 'plan', 'status' => 'registered',
            'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('a', 64),
            'registered_by_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1, 'business_revision' => 1,
            'registered_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => $revision, 'project_id' => self::PROJECT, 'drawing_id' => $drawing, 'discipline' => $discipline,
            'revision_code' => 'P01', 'revision_code_normalized' => 'P01',
            'file_version_id' => (string) Str::uuid(), 'evidence_ref' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $this->accounts['engineer'], 'uploader_company_id' => self::CONSULTANT,
            'status' => 'under-review', 'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(),
            'command_fingerprint' => str_repeat('b', 64), 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);

        return ['drawing' => $drawing, 'revision' => $revision, 'discipline' => $discipline];
    }

    /** @param array{drawing:string,revision:string,discipline:string} $drawing */
    private function comment(array $drawing, string $classification, string $state, string $at): string
    {
        $id = (string) Str::uuid();
        DB::table('design_comments')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'], 'revision_id' => $drawing['revision'],
            'discipline' => $drawing['discipline'], 'classification' => $classification, 'text' => 'Check the detail.', 'state' => $state,
            'author_customer_account_id' => $this->accounts['reviewer'], 'assigned_reviewer_customer_account_id' => $this->accounts['reviewer'],
            'assigned_engineer_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1, 'business_revision' => 1,
            'create_command_id' => (string) Str::uuid(), 'create_command_fingerprint' => str_repeat('d', 64), 'recorded_at' => $at,
            'created_at' => $at, 'updated_at' => $at,
        ]);

        return $id;
    }

    /** @param array{drawing:string,revision:string,discipline:string} $drawing */
    private function transmittal(array $drawing, string $receiptStatus, string $at): void
    {
        $id = (string) Str::uuid();
        DB::table('design_transmittals')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT, 'recipient_company_id' => self::OWNER,
            'created_by_customer_account_id' => $this->accounts['engineer'],
            'included_revision_snapshot' => json_encode([[
                'revision_id' => $drawing['revision'], 'drawing_id' => $drawing['drawing'], 'discipline' => $drawing['discipline'], 'revision_code' => 'P01',
            ]], JSON_THROW_ON_ERROR),
            'status' => 'sent', 'issue_number' => 'BA-TR-'.substr($id, 0, 4), 'sent_at' => $at, 'create_command_id' => (string) Str::uuid(),
            'create_command_fingerprint' => str_repeat('e', 64), 'record_version' => 2, 'business_revision' => 2, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_transmittal_receipts')->insert([
            'id' => (string) Str::uuid(), 'transmittal_id' => $id, 'owner_company_id' => self::OWNER,
            'received_by_customer_account_id' => $this->accounts['reviewer'], 'source_business_version' => 2,
            'received_at' => $at, 'status' => $receiptStatus, 'record_version' => 1, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_transmittal_review_assignments')->insert([
            'id' => (string) Str::uuid(), 'transmittal_id' => $id, 'reviewer_customer_account_id' => $this->accounts['reviewer'],
            'assigned_by_customer_account_id' => $this->accounts['ceo'], 'assigned_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
