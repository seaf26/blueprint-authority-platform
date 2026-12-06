<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Stitch M1 project profile; owner decision 2026-12-06: fixed type list, budget for the Owner's company only. */
final class ProjectProfileTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT = '72000000-0000-0000-0000-000000000001';

    private const OWNER = '52000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '52000000-0000-0000-0000-000000000002';

    private const FOREIGN = '52000000-0000-0000-0000-000000000003';

    private string $path = '/api/v1/projects/'.self::PROJECT.'/profile';

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        foreach ([self::OWNER => ['Owner', 'Owner'], self::CONSULTANT => ['Consultant', 'Consultant'], self::FOREIGN => ['Foreign', 'Owner']] as $id => [$label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Profile Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:profile:v1'],
        ]);
        DB::table('design_appointments')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT, 'source_agreement_ref' => 'fixture:agreement',
            'source_ref' => 'fixture:appointment', 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active',
            'authorised_role_ids' => json_encode(['consultant-discipline-engineer'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_owner_ceo_sets_the_profile_and_each_change_is_kept_once(): void
    {
        $ceo = $this->user('ceo', self::OWNER, 'owner-ceo', ['project.read', 'project.settings.manage']);
        Passport::actingAs($ceo);
        $this->getJson($this->path)->assertOk()
            ->assertJsonPath('data.profile_version', 1)->assertJsonPath('data.project_type', null)->assertJsonPath('data.budget', null)
            ->assertJsonPath('data.budget_visible', true)->assertJsonPath('data.can_edit', true)
            ->assertHeader('Cache-Control', 'no-store, private');

        $profile = $this->profile(['project_type' => 'healthcare', 'location' => 'New Cairo, Egypt', 'budget' => ['amount_minor' => 125_000_000_000, 'currency' => 'EGP'], 'site_area_m2' => 18_500, 'gfa_m2' => 124_500.5]);
        $this->putJson($this->path, $profile)->assertOk()
            ->assertJsonPath('data.profile_version', 2)->assertJsonPath('data.project_type', 'healthcare')->assertJsonPath('data.location', 'New Cairo, Egypt')
            ->assertJsonPath('data.budget.amount_minor', 125_000_000_000)->assertJsonPath('data.budget.currency', 'EGP')
            ->assertJsonPath('data.site_area_m2', 18500)->assertJsonPath('data.gfa_m2', 124500.5);

        // The same values again change nothing; a stale version is refused.
        $this->putJson($this->path, [...$profile, 'expected_profile_version' => 2])->assertOk()->assertJsonPath('data.profile_version', 2);
        $this->putJson($this->path, [...$profile, 'location' => 'Cairo'])->assertStatus(409)->assertJsonPath('error.code', 'PROFILE_VERSION_CONFLICT');

        $audit = DB::table('project_profile_audits')->sole();
        self::assertSame('project.profile.changed', $audit->action);
        self::assertSame('owner-ceo', $audit->role_reference);
        self::assertSame([1, 2], [(int) $audit->profile_version_before, (int) $audit->profile_version_after]);
        self::assertEquals(['project_type' => 'healthcare', 'location' => 'New Cairo, Egypt', 'budget_minor' => 125_000_000_000, 'budget_currency' => 'EGP', 'site_area_m2' => '18500.00', 'gfa_m2' => '124500.50'], json_decode((string) $audit->after, true));
        $event = DB::table('outbox_messages')->where('event_type', 'project.profile.changed')->sole();
        self::assertStringNotContainsString('125000000000', (string) $event->payload);
        self::assertSame(['project_type', 'location', 'budget_minor', 'budget_currency', 'site_area_m2', 'gfa_m2'], json_decode((string) $event->payload, true)['changed_fields']);

        // Clearing fields is a change too, and shows in the activity log under the project.
        $this->putJson($this->path, $this->profile(['expected_profile_version' => 2]))->assertOk()->assertJsonPath('data.profile_version', 3)->assertJsonPath('data.budget', null);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=project')->assertOk()->assertJsonPath('data.items.0.action', 'project.profile.changed');
    }

    public function test_only_the_owner_company_sees_the_budget_and_only_its_ceo_or_pm_can_edit(): void
    {
        $ceo = $this->user('ceo', self::OWNER, 'owner-ceo', ['project.read', 'project.settings.manage']);
        Passport::actingAs($ceo);
        $this->putJson($this->path, $this->profile(['project_type' => 'commercial', 'budget' => ['amount_minor' => 500, 'currency' => 'EGP'], 'gfa_m2' => 1000]))->assertOk();

        $reviewer = $this->user('reviewer', self::OWNER, 'owner-technical-reviewer', ['project.read', 'project.settings.manage']);
        Passport::actingAs($reviewer);
        $this->getJson($this->path)->assertOk()->assertJsonPath('data.budget.amount_minor', 500)->assertJsonPath('data.can_edit', false);
        $this->putJson($this->path, $this->profile(['expected_profile_version' => 2]))->assertForbidden();

        $engineer = $this->user('engineer', self::CONSULTANT, 'consultant-discipline-engineer', ['project.read']);
        Passport::actingAs($engineer);
        $read = $this->getJson($this->path)->assertOk()->assertJsonPath('data.project_type', 'commercial')->assertJsonPath('data.gfa_m2', 1000)
            ->assertJsonPath('data.budget_visible', false)->assertJsonPath('data.budget', null)->assertJsonPath('data.can_edit', false);
        self::assertStringNotContainsString('"amount_minor"', (string) $read->getContent());
        $this->putJson($this->path, $this->profile(['expected_profile_version' => 2]))->assertForbidden();

        $outsider = $this->user('outsider', self::FOREIGN, 'owner-ceo', ['project.read', 'project.settings.manage']);
        Passport::actingAs($outsider);
        $this->getJson($this->path)->assertNotFound();
        $this->getJson('/api/v1/projects/'.Str::uuid().'/profile')->assertNotFound();
        self::assertSame(1, DB::table('project_profile_audits')->count());
    }

    public function test_profile_values_outside_the_rules_are_refused_without_writes(): void
    {
        Passport::actingAs($this->user('pm', self::OWNER, 'owner-project-manager', ['project.read', 'project.settings.manage']));
        foreach ([
            ['project_type' => 'castle'],
            ['location' => str_repeat('x', 201)],
            ['budget' => ['amount_minor' => -1, 'currency' => 'EGP']],
            ['budget' => ['amount_minor' => 10, 'currency' => 'XXZ']],
            ['budget' => ['currency' => 'EGP', 'amount_minor' => 10]],
            ['budget' => ['amount_minor' => 10.5, 'currency' => 'EGP']],
            ['site_area_m2' => 0],
            ['site_area_m2' => 12.345],
            ['gfa_m2' => '1000'],
            ['gfa_m2' => 100_000_001],
            ['expected_profile_version' => 0],
        ] as $bad) {
            $this->putJson($this->path, $this->profile($bad))->assertUnprocessable();
        }
        $missing = $this->profile();
        unset($missing['gfa_m2']);
        $this->putJson($this->path, $missing)->assertUnprocessable();
        $this->putJson($this->path, [...$this->profile(), 'label' => 'Renamed'])->assertUnprocessable();
        self::assertSame(0, DB::table('project_profile_audits')->count());

        // Laravel trims text and turns empty text into null before the checks, so padded or empty locations are normal input.
        $this->putJson($this->path, $this->profile(['project_type' => 'mixed-use', 'location' => '  Giza  ', 'site_area_m2' => 12.5]))->assertOk()
            ->assertJsonPath('data.location', 'Giza')->assertJsonPath('data.site_area_m2', 12.5);
        $this->putJson($this->path, $this->profile(['expected_profile_version' => 2, 'project_type' => 'mixed-use', 'location' => '', 'site_area_m2' => 12.5]))->assertOk()
            ->assertJsonPath('data.location', null);
    }

    /**
     * @param  array<string,mixed>  $overrides
     * @return array<string,mixed>
     */
    private function profile(array $overrides = []): array
    {
        return [...['expected_profile_version' => 1, 'project_type' => null, 'location' => null, 'budget' => null, 'site_area_m2' => null, 'gfa_m2' => null], ...$overrides];
    }

    /** @param list<string> $permissions */
    private function user(string $key, string $companyId, string $role, array $permissions): User
    {
        $user = User::factory()->create();
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $key, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $this->accounts[$key] = $accountId;
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role, 'permission_ids' => $permissions,
            'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);

        return $user;
    }
}
