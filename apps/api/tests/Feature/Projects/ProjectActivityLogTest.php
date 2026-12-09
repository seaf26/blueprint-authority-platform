<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Stitch S15 activity log; owner decision 2026-12-06: owner sees all, others only their own company. */
final class ProjectActivityLogTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '57000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '57000000-0000-0000-0000-000000000002';

    private const CONTRACTOR = '57000000-0000-0000-0000-000000000003';

    private const PROJECT = '77000000-0000-0000-0000-000000000001';

    private const OTHER_PROJECT = '77000000-0000-0000-0000-000000000002';

    private string $keyPath;

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-06 10:00:00');
        $this->keyPath = sys_get_temp_dir().'/passport-activity-'.bin2hex(random_bytes(8));
        mkdir($this->keyPath, 0700, true);
        Passport::loadKeysFrom($this->keyPath);
        Artisan::call('passport:keys');

        foreach ([self::OWNER => ['Nile Owner', 'Client'], self::CONSULTANT => ['Delta Design', 'Consultant'], self::CONTRACTOR => ['Atlas Build', 'Contractor']] as $id => [$label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        $n = 0;
        foreach (['owner' => self::OWNER, 'owner-outsider' => self::OWNER, 'consultant' => self::CONSULTANT, 'contractor' => self::CONTRACTOR, 'contractor-outsider' => self::CONTRACTOR] as $key => $company) {
            $n++;
            $accountId = sprintf('67000000-0000-0000-0000-%012d', $n);
            $this->accounts[$key] = $accountId;
            $this->users[$key] = User::factory()->create();
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $company, 'label' => ucfirst($key).' Person', 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $this->users[$key]->id]);
        }
        foreach ([self::PROJECT, self::OTHER_PROJECT] as $projectId) {
            Project::query()->create([
                'id' => $projectId,
                'label' => 'Activity Project',
                'owner_company_id' => self::OWNER,
                'creator_customer_user_id' => $this->users['owner']->id,
                'status' => 'active',
                'record_version' => 1,
                'business_revision' => 1,
                'settings_version' => 1,
                'timezone' => 'Africa/Cairo',
                'currency' => 'EGP',
                'settings_source_refs' => ['fixture:project-settings:v1'],
            ]);
        }
        $this->grant('owner', self::OWNER, 'owner-ceo', 'project');
        $this->grant('consultant', self::CONSULTANT, 'consultant-project-director', 'project');
        $this->grant('contractor', self::CONTRACTOR, 'contractor-director', 'tender');

        Schema::disableForeignKeyConstraints();
        $this->audit('project_creation_audits', 'owner', self::OWNER, 'project.created', '2026-12-01 09:00:00', [
            'actor_customer_user_id' => $this->users['owner']->id, 'role_reference' => 'owner-ceo', 'project_status' => 'active',
        ], record: false);
        $this->audit('design_audits', 'consultant', self::CONSULTANT, 'design.drawing.register', '2026-12-02 09:00:00');
        $this->audit('design_audits', 'consultant', self::CONSULTANT, 'design.drawing-revision.viewer.requested', '2026-12-02 09:01:00');
        $this->audit('design_audits', 'owner', self::OWNER, 'design.drawing-revision.viewer.opened', '2026-12-02 09:02:00');
        $this->audit('tender_package_audits', 'owner', self::OWNER, 'tender.publish', '2026-12-03 09:00:00', record: 'tender_package_id');
        $this->audit('tender_package_audits', 'contractor', self::CONTRACTOR, 'tender.bid.submit', '2026-12-03 10:00:00', record: 'tender_package_id');
        $this->audit('site_audits', 'contractor', self::CONTRACTOR, 'site.ir.submit', '2026-12-04 09:00:00');
        $this->audit('design_audits', 'owner', self::OWNER, 'design.ceo.approve', '2026-12-05 09:00:00', projectId: self::OTHER_PROJECT);
        Schema::enableForeignKeyConstraints();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->keyPath);
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_owner_sees_every_company_except_other_companies_tender_actions(): void
    {
        Passport::actingAs($this->users['owner']);
        $response = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')
            ->assertOk()
            ->assertJsonPath('data.viewerSide', 'owner')
            ->assertJsonPath('data.nextCursor', null)
            ->assertJsonPath('data.items.0.action', 'site.ir.submit')
            ->assertJsonPath('data.items.0.phase', 'site')
            ->assertJsonPath('data.items.0.companyLabel', 'Atlas Build')
            ->assertJsonPath('data.items.0.actorLabel', 'Contractor Person')
            ->assertJsonPath('data.items.0.side', 'other')
            ->assertJsonMissingPath('data.items.0.metadata');

        $actions = array_column($response->json('data.items'), 'action');
        self::assertSame([
            'site.ir.submit',
            'tender.publish',
            'design.drawing-revision.viewer.opened',
            'design.drawing.register',
            'project.created',
        ], $actions, 'newest first; no bid, no duplicate viewer request, nothing from the other project');

        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=design')
            ->assertOk()
            ->assertJsonCount(2, 'data.items');
    }

    public function test_other_companies_see_only_their_own_actions(): void
    {
        Passport::actingAs($this->users['contractor']);
        $contractor = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')
            ->assertOk()
            ->assertJsonPath('data.viewerSide', 'participant');
        self::assertSame(['site.ir.submit', 'tender.bid.submit'], array_column($contractor->json('data.items'), 'action'));

        Passport::actingAs($this->users['consultant']);
        $consultant = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertOk();
        self::assertSame(['design.drawing.register'], array_column($consultant->json('data.items'), 'action'));
    }

    public function test_actor_me_keeps_only_the_callers_own_actions(): void
    {
        $this->audit('design_audits', 'owner-outsider', self::OWNER, 'design.ceo.reject', '2026-12-05 12:00:00');

        Passport::actingAs($this->users['owner']);
        $all = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertOk();
        self::assertContains('Owner-outsider Person', array_column($all->json('data.items'), 'actorLabel'));

        $mine = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?actor=me')->assertOk();
        $labels = array_unique(array_column($mine->json('data.items'), 'actorLabel'));
        self::assertSame(['Owner Person'], array_values($labels));
        self::assertNotContains('design.ceo.reject', array_column($mine->json('data.items'), 'action'));

        Passport::actingAs($this->users['contractor']);
        $contractor = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?actor=me')->assertOk();
        self::assertSame(['site.ir.submit', 'tender.bid.submit'], array_column($contractor->json('data.items'), 'action'));

        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?actor=someone')->assertStatus(422);
    }

    public function test_people_without_a_role_on_the_project_get_not_found(): void
    {
        Passport::actingAs($this->users['contractor-outsider']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertNotFound();

        Passport::actingAs($this->users['owner-outsider']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertNotFound();

        Passport::actingAs($this->users['contractor']);
        $this->getJson('/api/v1/projects/'.self::OTHER_PROJECT.'/activity')->assertNotFound();
    }

    public function test_pages_follow_the_cursor_and_bad_queries_are_refused(): void
    {
        Schema::disableForeignKeyConstraints();
        for ($i = 0; $i < 52; $i++) {
            $this->audit('site_audits', 'contractor', self::CONTRACTOR, 'site.ir.claim', Carbon::parse('2026-12-05 08:00:00')->addSeconds($i)->format('Y-m-d H:i:s'));
        }
        Schema::enableForeignKeyConstraints();

        Passport::actingAs($this->users['owner']);
        $first = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertOk()->assertJsonCount(50, 'data.items');
        $cursor = $first->json('data.nextCursor');
        self::assertIsString($cursor);
        $second = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?before='.$cursor)->assertOk();
        self::assertNull($second->json('data.nextCursor'));
        $all = [...array_column($first->json('data.items'), 'eventId'), ...array_column($second->json('data.items'), 'eventId')];
        self::assertCount(52 + 5, $all);
        self::assertSame($all, array_values(array_unique($all)));

        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=bids')->assertUnprocessable();
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?before=not-a-cursor!')->assertUnprocessable();
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?company='.self::CONTRACTOR)->assertUnprocessable();
    }

    private function grant(string $key, string $company, string $role, string $scopeKind): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $this->accounts[$key],
            'company_id' => $company,
            'role_id' => $role,
            'permission_ids' => ['project.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => $scopeKind,
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => $scopeKind === 'tender' ? (string) Str::uuid() : null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addDay(),
            'grantor_customer_account_id' => $this->accounts['owner'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    /** @param array<string,mixed> $extra */
    private function audit(
        string $table,
        string $actor,
        string $company,
        string $action,
        string $at,
        array $extra = [],
        string|false $record = 'record_id',
        string $projectId = self::PROJECT,
    ): void {
        $row = [
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $this->accounts[$actor],
            'company_id' => $company,
            'project_id' => $projectId,
            'occurred_at' => $at,
            ...$extra,
        ];
        if ($record !== false) {
            $row[$record] = (string) Str::uuid();
            $row['metadata'] = json_encode(['secret' => 'never returned'], JSON_THROW_ON_ERROR);
            $row['created_at'] = $at;
        }
        DB::table($table)->insert($row);
    }
}
