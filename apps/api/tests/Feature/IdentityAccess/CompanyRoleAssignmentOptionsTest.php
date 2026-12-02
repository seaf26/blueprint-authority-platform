<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/**
 * The administrator's pick-from-lists screen: colleagues, ready-made roles and the places the
 * company takes part in. Giving the role itself still goes through POST /access-grants.
 */
final class CompanyRoleAssignmentOptionsTest extends TestCase
{
    use RefreshDatabase;

    private string $companyId;

    private string $adminAccountId;

    private string $colleagueAccountId;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->companyId = (string) Str::uuid();
        Company::query()->create(['id' => $this->companyId, 'label' => 'Nile Developments', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        [$this->admin, $this->adminAccountId] = $this->account($this->companyId, 'admin@nile.example.test', ['COMPANY_ADMINISTRATOR']);
        [, $this->colleagueAccountId] = $this->account($this->companyId, 'pm@nile.example.test', []);
    }

    public function test_an_administrator_gets_colleagues_ready_made_roles_and_their_own_places(): void
    {
        $projectId = $this->project($this->companyId, 'Nile Tower');
        $otherCompany = (string) Str::uuid();
        Company::query()->create(['id' => $otherCompany, 'label' => 'Other Owner', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        $this->project($otherCompany, 'Someone else project');

        Passport::actingAs($this->admin);
        $data = $this->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data');

        self::assertSame('Nile Developments', $data['company']['label']);
        self::assertSame([$this->colleagueAccountId], array_column($data['people'], 'account_id'), 'the administrator cannot give a role to themselves');
        $roles = array_column($data['roles'], 'permissions', 'role_id');
        self::assertContains('project.read', $roles['owner-project-manager']['project']);
        self::assertArrayNotHasKey('owner-administrator', $roles);
        self::assertArrayNotHasKey('contractor-director', $roles, 'only roles of the company type are offered');

        $places = $data['places'];
        self::assertContains('company', array_column($places, 'kind'));
        $project = collect($places)->firstWhere('project_id', $projectId);
        self::assertSame('Nile Tower', $project['label']);
        self::assertContains('owner-project-manager', $project['role_ids']);
        self::assertNull(collect($places)->first(fn (array $place): bool => $place['label'] === 'Someone else project'));
        self::assertSame(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], $data['restrictions']);
    }

    public function test_a_role_chosen_from_the_lists_can_actually_be_given(): void
    {
        $projectId = $this->project($this->companyId, 'Nile Tower');

        Passport::actingAs($this->admin);
        $data = $this->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data');
        $permissions = collect($data['roles'])->firstWhere('role_id', 'owner-project-manager')['permissions']['project'];

        $this->postJson('/api/v1/access-grants', [
            'target_account_id' => $this->colleagueAccountId,
            'role_id' => 'owner-project-manager',
            'permission_ids' => $permissions,
            'scope' => ['kind' => 'project', 'project_id' => $projectId],
            'effective_from' => now()->subMinute()->format('Y-m-d\TH:i:sP'),
            'effective_until' => now()->addYear()->format('Y-m-d\TH:i:sP'),
            'context' => [],
            'restrictions' => $data['restrictions'],
            'reason' => 'Role given by the company administrator.',
        ], ['Idempotency-Key' => (string) Str::uuid()])->assertCreated();

        self::assertSame(1, DB::table('scoped_access_grants')->where('customer_account_id', $this->colleagueAccountId)->where('scope_project_id', $projectId)->count());
    }

    public function test_only_company_administrators_may_read_the_lists(): void
    {
        [$plain] = $this->account($this->companyId, 'plain@nile.example.test', []);
        Passport::actingAs($plain);
        $this->getJson('/api/v1/company/role-assignment-options')->assertForbidden();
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

    private function project(string $ownerCompanyId, string $label): string
    {
        $id = (string) Str::uuid();
        Project::query()->create([
            'id' => $id, 'label' => $label, 'owner_company_id' => $ownerCompanyId, 'creator_customer_user_id' => (int) User::factory()->create()->id,
            'status' => 'draft', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'settings_source_refs' => [],
        ]);

        return $id;
    }
}
