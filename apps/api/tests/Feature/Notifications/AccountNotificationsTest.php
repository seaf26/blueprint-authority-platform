<?php

namespace Tests\Feature\Notifications;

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

/** Navbar bell, owner request 2026-12-16: everything new for a person across their projects. */
final class AccountNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT = '74000000-0000-0000-0000-000000000011';

    private const OWNER = '54000000-0000-0000-0000-000000000011';

    private const CONTRACTOR = '54000000-0000-0000-0000-000000000012';

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-16 09:00:00');
        foreach ([self::OWNER => ['Nile', 'Owner'], self::CONTRACTOR => ['Delta', 'Contractor']] as $id => [$label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Bell Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:bell:v1'],
        ]);
        $this->person('admin', self::OWNER);
        $this->person('site', self::CONTRACTOR);
    }

    public function test_a_person_added_to_a_project_sees_it_and_can_mark_it_read(): void
    {
        $grant = $this->grant('site', 'contractor-site-manager', $this->accounts['admin']);

        Passport::actingAs($this->users['site']);
        $feed = $this->getJson('/api/v1/me/notifications')->assertOk()->json('data');
        $this->assertSame(1, $feed['unreadCount']);
        $this->assertCount(1, $feed['items']);
        $this->assertSame('added-to-project', $feed['items'][0]['kind']);
        $this->assertSame('project-added', $feed['items'][0]['code']);
        $this->assertSame('Bell Tower', $feed['items'][0]['projectLabel']);
        $this->assertSame('Contractor Site Manager', $feed['items'][0]['roleLabel']);
        $this->assertSame('/dashboard/projects/'.self::PROJECT, $feed['items'][0]['targetPath']);
        $this->assertSame($grant, $feed['items'][0]['id']);
        $this->assertNull($feed['items'][0]['readAt']);

        $this->postJson('/api/v1/me/notifications/'.$grant.'/commands:read', [])->assertOk();
        $after = $this->getJson('/api/v1/me/notifications')->assertOk()->json('data');
        $this->assertSame(0, $after['unreadCount']);
        $this->assertNotNull($after['items'][0]['readAt']);
    }

    public function test_adding_yourself_or_an_old_grant_is_not_news(): void
    {
        $this->grant('admin', 'owner-ceo', $this->accounts['admin']); // own grant
        $old = $this->grant('site', 'contractor-site-manager', $this->accounts['admin']);
        DB::table('scoped_access_grants')->where('id', $old)->update(['created_at' => now()->subDays(45)]);

        Passport::actingAs($this->users['admin']);
        $this->assertSame(0, $this->getJson('/api/v1/me/notifications')->assertOk()->json('data.unreadCount'));
        Passport::actingAs($this->users['site']);
        $this->assertSame(0, $this->getJson('/api/v1/me/notifications')->assertOk()->json('data.unreadCount'));
    }

    public function test_read_all_marks_everything_and_never_touches_another_person(): void
    {
        $this->grant('site', 'contractor-site-manager', $this->accounts['admin']);
        $this->grant('admin', 'owner-technical-reviewer', $this->accounts['site']);

        Passport::actingAs($this->users['site']);
        $this->postJson('/api/v1/me/notifications/commands:read-all', [])->assertOk()->assertJsonPath('data.changedCount', 1);
        $this->assertSame(0, $this->getJson('/api/v1/me/notifications')->json('data.unreadCount'));

        Passport::actingAs($this->users['admin']);
        $this->assertSame(1, $this->getJson('/api/v1/me/notifications')->json('data.unreadCount'));
    }

    public function test_someone_elses_item_cannot_be_marked_and_bad_bodies_are_refused(): void
    {
        $grant = $this->grant('site', 'contractor-site-manager', $this->accounts['admin']);

        Passport::actingAs($this->users['admin']);
        $this->postJson('/api/v1/me/notifications/'.$grant.'/commands:read', [])->assertNotFound();
        $this->postJson('/api/v1/me/notifications/commands:read-all', ['extra' => true])->assertStatus(422);
        $this->postJson('/api/v1/me/notifications/'.Str::uuid().'/commands:read', [])->assertNotFound();
    }

    public function test_new_design_comments_and_revisions_reach_only_people_who_may_read_them(): void
    {
        $reviewerGrant = (string) Str::uuid();
        ScopedAccessGrant::query()->create([
            'id' => $reviewerGrant, 'customer_account_id' => $this->accounts['admin'], 'company_id' => self::OWNER, 'role_id' => 'owner-technical-reviewer',
            'permission_ids' => ['design.workspace.read', 'project.read'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(5), 'grantor_customer_account_id' => $this->accounts['admin'],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);
        Schema::disableForeignKeyConstraints();
        $drawing = (string) Str::uuid();
        $revision = (string) Str::uuid();
        $comment = (string) Str::uuid();
        $at = now()->subHour();
        $engineer = $this->accounts['site'];
        DB::table('design_drawings')->insert([
            'id' => $drawing, 'project_id' => self::PROJECT, 'discipline' => 'structural', 'drawing_number' => 'S-201', 'drawing_number_normalized' => 'S-201',
            'title' => 'Core layout', 'drawing_type' => 'plan', 'status' => 'registered', 'command_id' => (string) Str::uuid(),
            'command_fingerprint' => str_repeat('a', 64), 'registered_by_customer_account_id' => $engineer, 'record_version' => 1,
            'business_revision' => 1, 'registered_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => $revision, 'project_id' => self::PROJECT, 'drawing_id' => $drawing, 'discipline' => 'structural', 'revision_code' => 'P02',
            'revision_code_normalized' => 'P02', 'file_version_id' => (string) Str::uuid(), 'evidence_ref' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $engineer, 'uploader_company_id' => self::CONTRACTOR, 'status' => 'under-review',
            'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('b', 64),
            'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_comments')->insert([
            'id' => $comment, 'project_id' => self::PROJECT, 'drawing_id' => $drawing, 'revision_id' => $revision, 'discipline' => 'structural',
            'classification' => 'major', 'text' => 'Confidential: the core wall is too thin.', 'state' => 'open',
            'author_customer_account_id' => $engineer, 'assigned_reviewer_customer_account_id' => $engineer,
            'assigned_engineer_customer_account_id' => $engineer, 'record_version' => 1, 'business_revision' => 1,
            'create_command_id' => (string) Str::uuid(), 'create_command_fingerprint' => str_repeat('c', 64),
            'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        Schema::enableForeignKeyConstraints();

        Passport::actingAs($this->users['admin']);
        $response = $this->getJson('/api/v1/me/notifications')->assertOk();
        $feed = $response->json('data');
        $kinds = array_column($feed['items'], 'kind');
        sort($kinds);
        $this->assertSame(['design-comment', 'design-revision'], $kinds);
        $this->assertSame(2, $feed['unreadCount']);
        $this->assertStringNotContainsString('Confidential', $response->getContent());
        $byKind = array_column($feed['items'], null, 'kind');
        $this->assertSame('S-201', $byKind['design-revision']['drawingNumber']);
        $this->assertSame('P02', $byKind['design-revision']['revisionCode']);
        $this->assertSame('/dashboard/projects/'.self::PROJECT.'/design/comments/'.$comment, $byKind['design-comment']['targetPath']);

        $this->postJson('/api/v1/me/notifications/'.$revision.'/commands:read', [])->assertOk();
        $this->assertSame(1, $this->getJson('/api/v1/me/notifications')->json('data.unreadCount'));

        // The person who recorded them is told nothing about their own work, and sees no other discipline's news.
        $this->grant('site', 'contractor-site-manager', $this->accounts['admin']);
        Passport::actingAs($this->users['site']);
        $kinds = array_column($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), 'kind');
        $this->assertSame(['added-to-project'], $kinds);
    }

    public function test_it_needs_a_signed_in_person(): void
    {
        $this->getJson('/api/v1/me/notifications')->assertUnauthorized();
    }

    private function person(string $key, string $companyId): void
    {
        $user = User::factory()->create(['email' => $key.'@bell.example.test']);
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $this->accounts[$key] = $accountId;
        $this->users[$key] = $user;
    }

    private function grant(string $key, string $role, string $grantor): string
    {
        $id = (string) Str::uuid();
        ScopedAccessGrant::query()->create([
            'id' => $id, 'customer_account_id' => $this->accounts[$key], 'company_id' => $key === 'admin' ? self::OWNER : self::CONTRACTOR, 'role_id' => $role,
            'permission_ids' => ['project.read'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(5), 'grantor_customer_account_id' => $grantor,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);

        return $id;
    }
}
