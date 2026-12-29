<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantRoleCatalogue;
use App\Modules\IdentityAccess\Authorisation\TeamJobCatalogue;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 369 part 1: a company's own team — a size and who does each job. */
final class CompanyTeamTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/company/team';

    private string $companyId;

    private string $adminAccountId;

    private string $colleagueAccountId;

    private User $admin;

    private User $colleague;

    protected function setUp(): void
    {
        parent::setUp();
        $this->companyId = $this->company('Nile Developments', ['Owner']);
        [$this->admin, $this->adminAccountId] = $this->account($this->companyId, 'admin@nile.example.test', ['COMPANY_ADMINISTRATOR']);
        [$this->colleague, $this->colleagueAccountId] = $this->account($this->companyId, 'pm@nile.example.test', []);
    }

    public function test_a_new_company_reads_an_empty_team_with_the_job_lists_and_its_people(): void
    {
        Passport::actingAs($this->colleague);
        $data = $this->getJson(self::PATH)->assertOk()->json('data');

        self::assertFalse($data['can_edit']);
        self::assertEqualsCanonicalizing([$this->adminAccountId, $this->colleagueAccountId], array_column($data['people'], 'account_id'));
        self::assertCount(1, $data['teams']);
        $team = $data['teams'][0];
        self::assertSame('Owner', $team['company_type']);
        self::assertNull($team['team_size']);
        self::assertSame(0, $team['record_version']);
        self::assertSame(['ceo', 'pm'], $team['sizes']['s']['shown']);
        self::assertSame('pm', $team['sizes']['s']['folded']['tech']);
        self::assertSame([], $team['assignments']['ceo']);
        self::assertSame([['tech', 'ceo']], $team['different_people']);
    }

    public function test_each_reader_gets_their_own_jobs_with_the_jobs_folded_into_them(): void
    {
        Passport::actingAs($this->admin);
        $this->getJson(self::PATH)->assertOk()->assertJsonPath('data.teams.0.my_jobs', []);
        $this->putJson(self::PATH, [
            'company_type' => 'Owner', 'record_version' => 0, 'team_size' => 's',
            'assignments' => ['ceo' => [$this->adminAccountId], 'pm' => [$this->colleagueAccountId]],
        ])->assertOk()->assertJsonPath('data.teams.0.my_jobs', ['ceo', 'fin']);

        Passport::actingAs($this->colleague);
        $this->getJson(self::PATH)->assertOk()->assertJsonPath('data.teams.0.my_jobs', ['pm', 'tech', 'proc', 'comm']);
    }

    public function test_an_administrator_saves_the_team_and_a_stale_version_is_refused(): void
    {
        Passport::actingAs($this->admin);
        $body = [
            'company_type' => 'Owner', 'record_version' => 0, 'team_size' => 's',
            'assignments' => ['ceo' => [$this->adminAccountId], 'pm' => [$this->colleagueAccountId, $this->adminAccountId]],
        ];
        $team = $this->putJson(self::PATH, $body)->assertOk()->json('data.teams.0');
        self::assertSame('s', $team['team_size']);
        self::assertSame(1, $team['record_version']);
        self::assertSame([$this->colleagueAccountId, $this->adminAccountId], $team['assignments']['pm']);

        $this->putJson(self::PATH, $body)->assertStatus(409);
        $this->putJson(self::PATH, ['record_version' => 1, 'team_size' => 'l', 'assignments' => ['fin' => [$this->colleagueAccountId]]] + $body)
            ->assertOk()->assertJsonPath('data.teams.0.assignments.fin', [$this->colleagueAccountId])
            ->assertJsonPath('data.teams.0.assignments.ceo', []);
    }

    public function test_only_an_administrator_changes_the_team(): void
    {
        Passport::actingAs($this->colleague);
        $this->putJson(self::PATH, ['company_type' => 'Owner', 'record_version' => 0, 'team_size' => 's', 'assignments' => []])->assertForbidden();
        $this->assertDatabaseCount('company_team_structures', 0);
    }

    public function test_wrong_jobs_people_and_shapes_are_refused(): void
    {
        $otherCompany = $this->company('Delta Contracting', ['Contractor']);
        [, $outsider] = $this->account($otherCompany, 'dir@delta.example.test', []);
        Passport::actingAs($this->admin);
        $base = ['company_type' => 'Owner', 'record_version' => 0, 'team_size' => 's', 'assignments' => []];

        $this->putJson(self::PATH, ['assignments' => ['fin' => []]] + $base)->assertStatus(422);            // fin is folded at size s
        $this->putJson(self::PATH, ['assignments' => ['dir' => []]] + $base)->assertStatus(422);            // a contractor job
        $this->putJson(self::PATH, ['assignments' => ['ceo' => [$outsider]]] + $base)->assertStatus(422);   // another company's person
        $this->putJson(self::PATH, ['assignments' => ['ceo' => ['not-a-uuid']]] + $base)->assertStatus(422);
        $this->putJson(self::PATH, ['assignments' => ['ceo' => [$this->adminAccountId, $this->adminAccountId]]] + $base)->assertStatus(422);
        $this->putJson(self::PATH, ['team_size' => 'x'] + $base)->assertStatus(422);
        $this->putJson(self::PATH, ['company_type' => 'Contractor'] + $base)->assertStatus(422);            // not this company's type
        $this->putJson(self::PATH, $base + ['extra' => true])->assertStatus(422);
        $this->assertDatabaseCount('company_team_structures', 0);
    }

    public function test_a_person_who_left_is_dropped_when_the_team_is_read(): void
    {
        Passport::actingAs($this->admin);
        $this->putJson(self::PATH, ['company_type' => 'Owner', 'record_version' => 0, 'team_size' => 's', 'assignments' => ['pm' => [$this->colleagueAccountId]]])->assertOk();
        CustomerAccount::query()->whereKey($this->colleagueAccountId)->update(['status' => 'suspended']);

        $this->getJson(self::PATH)->assertOk()->assertJsonPath('data.teams.0.assignments.pm', []);
    }

    public function test_every_job_stands_for_real_roles_and_every_size_covers_every_job(): void
    {
        $jobs = new TeamJobCatalogue;
        $roles = new ScopedGrantRoleCatalogue;
        foreach (['Owner', 'Consultant', 'Contractor'] as $type) {
            foreach ($jobs->jobs($type) as $roleIds) {
                foreach ($roleIds as $roleId) {
                    self::assertNotSame([], $roles->readyMadeRolesFor([$type])[$roleId] ?? [], "$roleId has a ready-made permission set");
                }
            }
            foreach (TeamJobCatalogue::SIZES as $size) {
                $shown = $jobs->shownJobs($type, $size);
                $folded = $jobs->foldedJobs($type, $size);
                self::assertEqualsCanonicalizing(array_keys($jobs->jobs($type)), [...$shown, ...array_keys($folded)]);
                self::assertSame([], array_diff($folded, $shown), 'a hidden job is done by a shown job');
                foreach ($jobs->differentPeoplePairs($type) as [$first, $second]) {
                    self::assertNotSame($folded[$first] ?? $first, $folded[$second] ?? $second, "$first and $second stay two jobs at size $size");
                }
            }
        }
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
