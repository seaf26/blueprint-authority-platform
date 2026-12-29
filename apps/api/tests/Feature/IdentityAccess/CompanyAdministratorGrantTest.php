<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\DTOs\ChangeScopedAccessGrantDisciplines;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\ReadManageableScopedAccessGrants;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Projects\Models\Project;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Owner decision 2026-12-01: a company administrator grants roles of their own company on projects,
 * tenders and contracts the company already takes part in, without delegation or nomination.
 */
final class CompanyAdministratorGrantTest extends TestCase
{
    use RefreshDatabase;

    private string $ownerCompany;

    private string $otherOwnerCompany;

    private string $contractorCompany;

    private string $ownerAdmin;

    private string $ownerColleague;

    private string $contractorAdmin;

    private string $contractorColleague;

    private string $plainOwnerUser;

    private string $project;

    private string $otherProject;

    private string $tender;

    private string $contract;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-02 10:00:00+00:00');

        $this->ownerCompany = $this->company('Owner A', 'Owner');
        $this->otherOwnerCompany = $this->company('Owner B', 'Owner');
        $this->contractorCompany = $this->company('Contractor', 'Contractor');
        $this->ownerAdmin = $this->account($this->ownerCompany, ['COMPANY_ADMINISTRATOR']);
        $this->ownerColleague = $this->account($this->ownerCompany, []);
        $this->plainOwnerUser = $this->account($this->ownerCompany, []);
        $this->contractorAdmin = $this->account($this->contractorCompany, ['COMPANY_ADMINISTRATOR']);
        $this->contractorColleague = $this->account($this->contractorCompany, []);
        $this->project = $this->project($this->ownerCompany);
        $this->otherProject = $this->project($this->otherOwnerCompany);
        $this->tender = $this->tender($this->project, $this->ownerCompany);
        $this->contract = $this->contract($this->project, $this->ownerCompany, $this->tender);
        DB::table('tender_registrations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $this->contractorCompany,
            'representative_customer_account_id' => $this->contractorAdmin, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'fixture-registration', 'command_fingerprint' => str_repeat('b', 64), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_administrator_grants_an_own_company_role_on_an_own_project_and_the_audit_names_the_authority(): void
    {
        $grant = $this->service()->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['project.read', 'project.update'], ScopedGrantScope::project($this->project)));

        self::assertSame('active', $grant->status);
        self::assertSame($this->ownerCompany, $grant->company_id);
        $this->assertDatabaseHas('scoped_access_grant_histories', ['scoped_access_grant_id' => $grant->id, 'delegation_authority_id' => 'company-administrator:'.$this->ownerAdmin]);
    }

    public function test_contractor_administrator_grants_on_a_registered_tender_and_an_awarded_contract(): void
    {
        $tenderGrant = $this->service()->issue($this->command($this->contractorAdmin, $this->contractorColleague, 'contractor-estimator', ['tender.read'], ScopedGrantScope::tender($this->project, $this->tender)));
        $contractGrant = $this->service()->issue($this->command($this->contractorAdmin, $this->contractorColleague, 'contractor-site-manager', ['contract.read'], ScopedGrantScope::contract($this->project, $this->contract)));

        self::assertSame('tender', $tenderGrant->scope_kind);
        self::assertSame('contract', $contractGrant->scope_kind);
    }

    public function test_the_company_must_take_part_and_the_actor_must_be_its_administrator(): void
    {
        $service = $this->service();
        // A project owned by a different company.
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['project.read'], ScopedGrantScope::project($this->otherProject))));
        // A colleague without the administrator capability.
        $this->assertDenied(fn () => $service->issue($this->command($this->plainOwnerUser, $this->ownerColleague, 'owner-project-manager', ['project.read'], ScopedGrantScope::project($this->project))));
        // A different company's account as target (the administrator only administers their own company).
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->contractorColleague, 'contractor-site-manager', ['contract.read'], ScopedGrantScope::contract($this->project, $this->contract))));
        // A contractor that is not the awarded company on that contract.
        $stranger = $this->company('Stranger', 'Contractor');
        $strangerAdmin = $this->account($stranger, ['COMPANY_ADMINISTRATOR']);
        $strangerColleague = $this->account($stranger, []);
        $this->assertDenied(fn () => $service->issue($this->command($strangerAdmin, $strangerColleague, 'contractor-site-manager', ['contract.read'], ScopedGrantScope::contract($this->project, $this->contract))));
        $this->assertDenied(fn () => $service->issue($this->command($strangerAdmin, $strangerColleague, 'contractor-estimator', ['tender.read'], ScopedGrantScope::tender($this->project, $this->tender))));
        self::assertSame(0, ScopedAccessGrant::query()->count());
    }

    public function test_protected_roles_self_grants_and_platform_permissions_are_refused(): void
    {
        $service = $this->service();
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-administrator', ['project.read'], ScopedGrantScope::project($this->project))));
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->ownerAdmin, 'owner-project-manager', ['project.read'], ScopedGrantScope::project($this->project))));
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['platform.companies.manage'], ScopedGrantScope::project($this->project))));
        $this->assertDenied(fn () => $service->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['Not A Permission'], ScopedGrantScope::project($this->project))));
        self::assertSame(0, ScopedAccessGrant::query()->count());
    }

    public function test_administrators_narrow_and_revoke_their_own_companys_grants_only(): void
    {
        $grant = $this->service()->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['project.read', 'project.update'], ScopedGrantScope::project($this->project)));

        $otherAdmin = $this->account($this->otherOwnerCompany, ['COMPANY_ADMINISTRATOR']);
        $this->assertDenied(fn () => $this->service()->revoke(new RevokeScopedAccessGrant($grant->id, $otherAdmin, $grant->record_version, 'not mine', '192.0.2.1')));

        $narrowed = $this->service()->narrow(new NarrowScopedAccessGrant(
            $grant->id, $this->ownerAdmin, $grant->record_version, ['project.read'], $grant->effective_from, $grant->effective_until, 'read only', '192.0.2.1',
        ));
        self::assertSame(['project.read'], $narrowed->permission_ids);

        $revoked = $this->service()->revoke(new RevokeScopedAccessGrant($grant->id, $this->ownerAdmin, $narrowed->record_version, 'left the project', '192.0.2.1'));
        self::assertSame('revoked', $revoked->status);
    }

    public function test_an_administrator_changes_a_site_engineers_disciplines_in_one_step(): void
    {
        $command = $this->command($this->contractorAdmin, $this->contractorColleague, 'contractor-site-engineer', ['contract.read'], ScopedGrantScope::contract($this->project, $this->contract));
        $grant = $this->service()->issue(new IssueScopedAccessGrant(
            $command->id, $command->customerAccountId, $command->roleId, $command->permissionIds, $command->scope, $command->effectiveFrom, $command->effectiveUntil,
            $command->actorCustomerAccountId, [], ['phases' => ['ALL_PHASES'], 'disciplines' => ['Structural'], 'recordStates' => ['ALL_RECORD_STATES']], 'site team', '192.0.2.1',
        ));
        // Spec 369: this role came from the company's team.
        DB::table('company_team_grants')->insert([
            'id' => (string) Str::uuid(), 'company_id' => $grant->company_id, 'customer_account_id' => $grant->customer_account_id, 'role_id' => $grant->role_id,
            'scope_key' => 'contract:'.$this->contract, 'scoped_access_grant_id' => $grant->id, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $changed = $this->service()->changeDisciplines(new ChangeScopedAccessGrantDisciplines(
            $grant->id, $this->contractorAdmin, $grant->record_version, ['Structural', 'Architectural'], 'finishing works', '192.0.2.1',
        ));

        self::assertSame(['Architectural', 'Structural'], $changed->restrictions['disciplines']);
        self::assertSame('active', $changed->status);
        self::assertSame($grant->scope_contract_id, $changed->scope_contract_id);
        self::assertSame($grant->effective_until->toIso8601String(), $changed->effective_until->toIso8601String());
        self::assertSame('revoked', ScopedAccessGrant::query()->findOrFail($grant->id)->status);
        self::assertSame($changed->id, DB::table('company_team_grants')->value('scoped_access_grant_id'), 'Leaving the job must still take the new role back.');
        // Same disciplines again, an outdated version, or a role without disciplines is refused.
        $this->assertDenied(fn () => $this->service()->changeDisciplines(new ChangeScopedAccessGrantDisciplines(
            $changed->id, $this->contractorAdmin, $changed->record_version, ['Architectural', 'Structural'], 'again', '192.0.2.1',
        )));
        $this->assertDenied(fn () => $this->service()->changeDisciplines(new ChangeScopedAccessGrantDisciplines(
            $grant->id, $this->contractorAdmin, $grant->record_version, ['Plumbing'], 'old one', '192.0.2.1',
        )));
        $manager = $this->service()->issue($this->command($this->contractorAdmin, $this->contractorColleague, 'contractor-site-manager', ['contract.read'], ScopedGrantScope::contract($this->project, $this->contract)));
        $this->assertDenied(fn () => $this->service()->changeDisciplines(new ChangeScopedAccessGrantDisciplines(
            $manager->id, $this->contractorAdmin, $manager->record_version, ['Plumbing'], 'not an engineer', '192.0.2.1',
        )));
        // Another company's administrator cannot change it.
        $otherAdmin = $this->account($this->otherOwnerCompany, ['COMPANY_ADMINISTRATOR']);
        $this->assertDenied(fn () => $this->service()->changeDisciplines(new ChangeScopedAccessGrantDisciplines(
            $changed->id, $otherAdmin, $changed->record_version, ['Plumbing'], 'not mine', '192.0.2.1',
        )));
        self::assertSame('active', ScopedAccessGrant::query()->findOrFail($changed->id)->status);
    }

    public function test_an_administrator_lists_the_managed_grants_of_their_own_company_only(): void
    {
        $mine = $this->service()->issue($this->command($this->ownerAdmin, $this->ownerColleague, 'owner-project-manager', ['project.read'], ScopedGrantScope::project($this->project)));
        $strangerCompany = $this->company('Other Owner', 'Owner');
        $strangerAccount = $this->account($strangerCompany, []);
        DB::table('scoped_access_grants')->insert([
            'id' => (string) Str::uuid(), 'customer_account_id' => $strangerAccount, 'company_id' => $strangerCompany, 'role_id' => 'owner-project-manager',
            'permission_ids' => json_encode(['project.read']), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => 'project', 'scope_project_id' => $this->otherProject, 'effective_from' => now()->subHour(), 'effective_until' => now()->addDay(),
            'grantor_customer_account_id' => $strangerAccount, 'issuance_kind' => 'ordinary', 'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->ownerAdmin, 'user_id' => $user->id]);

        $result = $this->app->make(ReadManageableScopedAccessGrants::class)->execute($user, null);

        self::assertSame('ready', $result['status']);
        self::assertSame([$mine->id], array_column($result['items'] ?? [], 'id'));
    }

    private function service(): ScopedAccessGrantService
    {
        return $this->app->make(ScopedAccessGrantService::class);
    }

    /** @param list<string> $permissions */
    private function command(string $actor, string $target, string $role, array $permissions, ScopedGrantScope $scope): IssueScopedAccessGrant
    {
        return new IssueScopedAccessGrant(
            (string) Str::uuid(), $target, $role, $permissions, $scope, now()->subMinute(), now()->addDays(30), $actor, [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'staffing for the assigned work', '192.0.2.44',
        );
    }

    private function assertDenied(\Closure $mutation): void
    {
        try {
            $mutation();
            self::fail('Expected the grant mutation to be denied.');
        } catch (DomainException) {
            self::assertTrue(true);
        }
    }

    private function company(string $label, string $type): string
    {
        return Company::query()->create(['id' => (string) Str::uuid(), 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1])->id;
    }

    /** @param list<string> $capabilities */
    private function account(string $companyId, array $capabilities): string
    {
        return CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => 'Account '.Str::random(5), 'status' => 'active', 'record_version' => 1,
            'company_capabilities' => $capabilities === [] ? null : $capabilities,
        ])->id;
    }

    private function project(string $ownerCompanyId): string
    {
        return Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Project '.Str::random(4), 'owner_company_id' => $ownerCompanyId,
            'creator_customer_user_id' => User::factory()->create()->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1,
            'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:company-admin-grant:v1'],
        ])->id;
    }

    private function tender(string $projectId, string $ownerCompanyId): string
    {
        $id = (string) Str::uuid();
        DB::table('tender_packages')->insert([
            'id' => $id, 'project_id' => $projectId, 'owner_company_id' => $ownerCompanyId, 'package_number' => 'PKG-'.Str::random(4), 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender'], JSON_THROW_ON_ERROR), 'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $this->ownerAdmin, 'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'fixture-tender-'.$id, 'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }

    private function contract(string $projectId, string $ownerCompanyId, string $tenderId): string
    {
        $id = (string) Str::uuid();
        DB::table('contracts')->insert([
            'id' => $id, 'project_id' => $projectId, 'owner_company_id' => $ownerCompanyId, 'awarded_company_id' => $this->contractorCompany,
            'tender_package_id' => $tenderId, 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['fixture:loa'], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Draft', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }
}
