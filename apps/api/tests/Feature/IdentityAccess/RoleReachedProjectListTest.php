<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/**
 * Owner decision 2026-12-09: "My projects" and the project picker also list a project the person reaches only
 * through a current tender or contract role. Bidders see it only while the tender is open; the winner keeps it.
 */
final class RoleReachedProjectListTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '51000000-0000-0000-0000-000000000001';

    private const WINNER = '51000000-0000-0000-0000-000000000002';

    private const LOSER = '51000000-0000-0000-0000-000000000003';

    private const PROJECT = '71000000-0000-0000-0000-000000000001';

    private const OTHER_PROJECT = '71000000-0000-0000-0000-000000000002';

    private const TENDER = '72000000-0000-0000-0000-000000000001';

    private const CONTRACT = '73000000-0000-0000-0000-000000000001';

    private string $passportTestKeyPath;

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-role-reached-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        $this->company(self::OWNER, 'Owner Co', 'Owner');
        $this->company(self::WINNER, 'Winner Co', 'Contractor');
        $this->company(self::LOSER, 'Loser Co', 'Contractor');
        foreach (['chair' => self::OWNER, 'winner' => self::WINNER, 'loser' => self::LOSER, 'site' => self::WINNER, 'nobody' => self::LOSER] as $key => $company) {
            $this->account($key, $company);
        }
        $this->project(self::PROJECT, 'Tower B');
        $this->project(self::OTHER_PROJECT, 'Other');
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'package_number' => 'PKG-1', 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender']), 'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $this->accounts['chair'], 'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'fixture-'.self::TENDER, 'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::WINNER,
            'tender_package_id' => self::TENDER, 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->grant('chair', self::OWNER, 'owner-tender-committee-chair', ['tender.opening.attend'], 'tender');
        $this->grant('winner', self::WINNER, 'contractor-estimator', ['tender.bid.submit'], 'tender');
        $this->grant('loser', self::LOSER, 'contractor-estimator', ['tender.bid.submit'], 'tender');
        $this->grant('site', self::WINNER, 'contractor-site-manager', ['contract.read'], 'contract');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_a_contract_role_lists_the_project_and_says_it_opens_on_that_contract(): void
    {
        Passport::actingAs($this->users['site']);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', self::PROJECT)
            ->assertJsonPath('data.0.label', 'Tower B')
            ->assertJsonPath('data.0.reach', ['kind' => 'contract', 'contract_id' => self::CONTRACT]);
    }

    /** Spec 366: a storekeeper works on the company's Stock page; the project's own pages are closed to that role. */
    public function test_a_storekeeper_role_alone_does_not_list_the_project(): void
    {
        $this->account('keeper', self::WINNER);
        $this->grant('keeper', self::WINNER, 'contractor-storekeeper', ['stock.store.keep'], 'contract');
        Passport::actingAs($this->users['keeper']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');

        $this->grant('keeper', self::WINNER, 'contractor-site-engineer', ['contract.read'], 'contract');
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', self::PROJECT);
    }

    public function test_bidders_see_the_project_while_the_tender_is_open(): void
    {
        foreach (['winner', 'loser', 'chair'] as $key) {
            Passport::actingAs($this->users[$key]);
            $this->getJson('/api/v1/projects')
                ->assertOk()
                ->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.id', self::PROJECT)
                ->assertJsonPath('data.0.reach', ['kind' => 'tender', 'tender_id' => self::TENDER]);
        }
    }

    public function test_after_the_award_losing_bidders_stop_seeing_the_project_and_the_winner_and_owner_staff_keep_it(): void
    {
        $this->letterOfAward(self::WINNER, 'issued');

        Passport::actingAs($this->users['loser']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');

        Passport::actingAs($this->users['winner']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.reach.kind', 'tender');

        Passport::actingAs($this->users['chair']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.reach.kind', 'tender');
    }

    public function test_a_declined_award_reopens_the_tender_for_the_other_bidders(): void
    {
        $this->letterOfAward(self::WINNER, 'declined');

        Passport::actingAs($this->users['loser']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_the_cached_list_follows_an_award_made_after_it_was_cached(): void
    {
        Passport::actingAs($this->users['loser']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data');

        $this->letterOfAward(self::WINNER, 'accepted');

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_a_project_wide_reader_gets_reach_project_and_revoked_or_mismatched_roles_list_nothing(): void
    {
        $this->grant('nobody', self::LOSER, 'contractor-site-manager', ['contract.read'], 'contract', self::OTHER_PROJECT);
        Passport::actingAs($this->users['nobody']);
        // The grant names a contract of another project: nothing is listed.
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');

        ScopedAccessGrant::query()->where('customer_account_id', $this->accounts['site'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        Passport::actingAs($this->users['site']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');

        $this->grant('chair', self::OWNER, 'owner-ceo', ['project.read'], 'project');
        Passport::actingAs($this->users['chair']);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.reach', ['kind' => 'project']);
    }

    public function test_role_reached_projects_do_not_open_the_project_page_or_join_design_filters(): void
    {
        Passport::actingAs($this->users['site']);

        $this->getJson('/api/v1/projects/'.self::PROJECT)->assertNotFound();
        $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')->assertOk()->assertJsonCount(0, 'data');
    }

    private function letterOfAward(string $companyId, string $state): void
    {
        // The opening session, minutes and bid behind the letter are covered by the tender tests.
        Schema::disableForeignKeyConstraints();
        DB::table('tender_letters_of_award')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'session_id' => (string) Str::uuid(), 'minutes_id' => (string) Str::uuid(),
            'sealed_bid_id' => (string) Str::uuid(), 'company_id' => $companyId, 'amount_minor' => 1_000_000, 'currency' => 'EGP', 'reason' => 'Lowest compliant',
            'awarded_by_customer_account_id' => $this->accounts['chair'], 'state' => $state, 'business_version' => 1, 'record_version' => 1,
            'awarded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        Schema::enableForeignKeyConstraints();
    }

    /** @param list<string> $permissions */
    private function grant(string $key, string $companyId, string $roleId, array $permissions, string $scopeKind, string $projectId = self::PROJECT): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$key], 'company_id' => $companyId, 'role_id' => $roleId,
            'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => $scopeKind, 'scope_company_id' => null, 'scope_project_id' => $projectId,
            'scope_tender_id' => $scopeKind === 'tender' ? self::TENDER : null,
            'scope_contract_id' => $scopeKind === 'contract' ? self::CONTRACT : null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $this->accounts[$key], 'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);
    }

    private function company(string $id, string $label, string $type): void
    {
        Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
    }

    private function account(string $key, string $companyId): void
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $key, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->accounts[$key] = $account->id;
        $this->users[$key] = $user;
    }

    private function project(string $id, string $label): void
    {
        Project::query()->create([
            'id' => $id, 'label' => $label, 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::query()->firstOrFail()->id,
            'status' => 'fixture-active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1,
            'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }
}
