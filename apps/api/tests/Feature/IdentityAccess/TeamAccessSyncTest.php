<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Services\CompanyWideRoleSync;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\IdentityAccess\Services\TeamAccessSync;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 369 part 2: the people named in a company's team get their access by themselves. */
final class TeamAccessSyncTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/company/team';

    private string $companyId;

    private string $adminAccountId;

    private string $pmAccountId;

    private User $admin;

    private string $projectId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->companyId = $this->company('Nile Developments', ['Owner']);
        [$this->admin, $this->adminAccountId] = $this->account($this->companyId, 'admin@nile.example.test', ['COMPANY_ADMINISTRATOR']);
        [, $this->pmAccountId] = $this->account($this->companyId, 'pm@nile.example.test', []);
        $this->projectId = $this->project($this->companyId);
    }

    public function test_saving_the_team_gives_each_person_their_jobs_access_on_the_companys_projects(): void
    {
        $changes = $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk()->json('data.access_changes');

        self::assertGreaterThan(0, $changes['given']);
        self::assertSame(0, $changes['removed']);
        self::assertTrue($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));
        // A small team folds the technical and tender jobs into the project manager.
        self::assertTrue($this->holds($this->pmAccountId, 'owner-technical-reviewer', 'project', $this->projectId));
        self::assertTrue($this->holds($this->pmAccountId, 'owner-procurement-manager', 'project', $this->projectId));
        self::assertTrue($this->holds($this->adminAccountId, 'owner-ceo', 'project', $this->projectId));
        self::assertFalse($this->holds($this->pmAccountId, 'owner-ceo', 'project', $this->projectId));
    }

    public function test_a_new_project_is_covered_and_running_again_gives_nothing_twice(): void
    {
        $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk();
        $later = $this->project($this->companyId);
        self::assertFalse($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $later));

        $first = $this->app->make(TeamAccessSync::class)->syncCompany($this->companyId);
        $second = $this->app->make(TeamAccessSync::class)->syncCompany($this->companyId);

        self::assertGreaterThan(0, $first['given']);
        self::assertSame(['given' => 0, 'removed' => 0], $second);
        self::assertTrue($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $later));
    }

    public function test_leaving_a_job_takes_back_only_what_the_team_gave(): void
    {
        $byHand = $this->grantByHand($this->pmAccountId, 'owner-finance', $this->projectId);
        $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk();
        self::assertTrue($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));

        $changes = $this->saveTeam(1, ['ceo' => [$this->adminAccountId], 'pm' => [$this->adminAccountId]])->assertOk()->json('data.access_changes');

        self::assertGreaterThan(0, $changes['removed']);
        self::assertFalse($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));
        self::assertTrue($this->holds($this->adminAccountId, 'owner-project-manager', 'project', $this->projectId));
        self::assertSame('active', DB::table('scoped_access_grants')->where('id', $byHand)->value('status'));
    }

    public function test_access_taken_back_by_hand_on_one_project_is_not_given_again(): void
    {
        $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk();
        DB::table('scoped_access_grants')->where('customer_account_id', $this->pmAccountId)->where('role_id', 'owner-project-manager')
            ->where('scope_project_id', $this->projectId)->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->app->make(TeamAccessSync::class)->syncCompany($this->companyId);

        self::assertFalse($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));
    }

    public function test_the_whole_company_sync_neither_undoes_a_removal_nor_doubles_what_the_team_gave(): void
    {
        $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk();
        self::assertTrue(DB::table('scoped_access_grants')->where('customer_account_id', $this->pmAccountId)->where('role_id', 'owner-project-manager')
            ->where('scope_kind', 'company')->where('status', 'active')->exists());
        DB::table('scoped_access_grants')->where('customer_account_id', $this->pmAccountId)->where('role_id', 'owner-project-manager')
            ->where('scope_project_id', $this->projectId)->update(['status' => 'revoked', 'revoked_at' => now()]);

        // The sync that runs every minute for whole-company roles given by hand.
        $this->app->make(CompanyWideRoleSync::class)->syncAll();
        $this->app->make(TeamAccessSync::class)->syncCompany($this->companyId);

        self::assertFalse($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));
        self::assertSame(1, DB::table('scoped_access_grants')->where('customer_account_id', $this->adminAccountId)->where('role_id', 'owner-ceo')
            ->where('scope_project_id', $this->projectId)->where('status', 'active')->count());
        self::assertSame(0, DB::table('scoped_access_grants')->whereNotNull('derived_from_grant_id')->count());
    }

    public function test_a_whole_company_role_given_by_hand_still_reaches_every_project_and_outlives_the_team(): void
    {
        DB::table('scoped_access_grants')->where('id', $this->grantByHand($this->pmAccountId, 'owner-project-manager', $this->projectId))
            ->update(['scope_kind' => 'company', 'scope_project_id' => null, 'scope_company_id' => $this->companyId]);
        $this->app->make(CompanyWideRoleSync::class)->syncAll();
        self::assertTrue($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));

        $this->saveTeam(0, ['ceo' => [$this->adminAccountId], 'pm' => [$this->pmAccountId]])->assertOk();
        $this->saveTeam(1, ['ceo' => [$this->adminAccountId], 'pm' => [$this->adminAccountId]])->assertOk();
        $this->app->make(CompanyWideRoleSync::class)->syncAll();

        self::assertTrue($this->holds($this->pmAccountId, 'owner-project-manager', 'project', $this->projectId));
        self::assertFalse($this->holds($this->pmAccountId, 'owner-procurement-manager', 'project', $this->projectId));
    }

    public function test_the_person_a_contractor_names_for_tenders_may_register_for_one(): void
    {
        $contractor = $this->company('Delta Build', ['Contractor']);
        [$contractorAdmin, $adminId] = $this->account($contractor, 'admin@delta.example.test', ['COMPANY_ADMINISTRATOR']);
        [, $estimatorId] = $this->account($contractor, 'tenders@delta.example.test', []);
        [, $siteId] = $this->account($contractor, 'site@delta.example.test', []);
        $grants = $this->app->make(ScopedAccessGrantService::class);
        self::assertNull($grants->tenderSelfRegistrationUntil($estimatorId));

        Passport::actingAs($contractorAdmin);
        $this->putJson(self::PATH, ['company_type' => 'Contractor', 'record_version' => 0, 'team_size' => 'l', 'assignments' => [
            'dir' => [$adminId], 'cm' => [$estimatorId], 'sm' => [$siteId], 'se' => [$siteId],
        ]])->assertOk();

        self::assertNotNull($grants->tenderSelfRegistrationUntil($estimatorId));
        self::assertNull($grants->tenderSelfRegistrationUntil($siteId));
    }

    /** @param array<string,list<string>> $assignments */
    private function saveTeam(int $version, array $assignments): \Illuminate\Testing\TestResponse
    {
        Passport::actingAs($this->admin);

        return $this->putJson(self::PATH, ['company_type' => 'Owner', 'record_version' => $version, 'team_size' => 's', 'assignments' => $assignments]);
    }

    private function holds(string $accountId, string $roleId, string $kind, string $projectId): bool
    {
        return DB::table('scoped_access_grants')->where('customer_account_id', $accountId)->where('role_id', $roleId)->where('scope_kind', $kind)
            ->where('scope_project_id', $projectId)->where('status', 'active')->where('effective_until', '>', now())->exists();
    }

    private function grantByHand(string $accountId, string $roleId, string $projectId): string
    {
        $id = (string) Str::uuid();
        DB::table('scoped_access_grants')->insert([
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $this->companyId, 'role_id' => $roleId,
            'permission_ids' => json_encode(['project.read']), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => 'project', 'scope_project_id' => $projectId, 'effective_from' => now()->subHour(), 'effective_until' => now()->addDay(),
            'grantor_customer_account_id' => $this->adminAccountId, 'issuance_kind' => 'ordinary', 'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }

    private function project(string $ownerCompanyId): string
    {
        return Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Project '.Str::random(4), 'owner_company_id' => $ownerCompanyId,
            'creator_customer_user_id' => User::factory()->create()->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1,
            'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:team-access:v1'],
        ])->id;
    }

    /** @param list<string> $types */
    private function company(string $label, array $types): string
    {
        $id = (string) Str::uuid();
        Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);

        return $id;
    }

    /**
     * @param  list<string>  $capabilities
     * @return array{0:User,1:string}
     */
    private function account(string $companyId, string $email, array $capabilities): array
    {
        $user = User::factory()->create(['email' => $email]);
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $email, 'status' => 'active',
            'record_version' => 1, 'company_capabilities' => $capabilities === [] ? null : $capabilities,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

        return [$user, $account->id];
    }
}
