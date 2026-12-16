<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Projects\Models\Project;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** Owner decision 2026-12-01: the Owner Project Manager appoints and ends Design and Execution Consultants. */
final class ConsultantAppointmentsTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private string $ownerCompany;

    private string $consultantCompany;

    private string $contractorCompany;

    private string $project;

    private string $contract;

    private User $pm;

    private User $plainOwnerUser;

    private User $otherOwnerPm;

    private string $consultantAdmin;

    private string $consultantColleague;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ownerCompany = $this->company('Owner', 'Owner');
        $this->consultantCompany = $this->company('Consultant', 'Consultant');
        $this->contractorCompany = $this->company('Contractor', 'Contractor');
        [$this->pm, $pmAccount] = $this->user($this->ownerCompany, []);
        [$this->plainOwnerUser] = $this->user($this->ownerCompany, []);
        $this->consultantAdmin = $this->user($this->consultantCompany, ['COMPANY_ADMINISTRATOR'])[1];
        $this->consultantColleague = $this->user($this->consultantCompany, [])[1];
        $otherOwner = $this->company('Other Owner', 'Owner');
        [$this->otherOwnerPm, $otherPmAccount] = $this->user($otherOwner, []);

        $this->project = Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Project', 'owner_company_id' => $this->ownerCompany,
            'creator_customer_user_id' => $this->pm->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1,
            'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:appointments:v1'],
        ])->id;
        $this->contract = $this->contract();

        $this->grant($pmAccount, $this->ownerCompany, 'owner-project-manager', ['project.design-appointment.manage'], 'project', $this->project);
        $this->grant($pmAccount, $this->ownerCompany, 'owner-project-manager', ['contract.execution-appointment.manage'], 'contract', $this->project, $this->contract);
        $this->grant($otherPmAccount, $otherOwner, 'owner-project-manager', ['project.design-appointment.manage'], 'project', $this->project);
        $this->seedCompanyOperationalSubscription($this->ownerCompany, $pmAccount);
    }

    public function test_the_project_manager_appoints_and_ends_the_design_consultant(): void
    {
        $access = $this->app->make(ConsultantAppointmentAccess::class);
        self::assertFalse($access->hasEffectiveDesignAppointment($this->consultantCompany, $this->project, 'consultant-discipline-engineer', now()));

        Passport::actingAs($this->pm);
        $this->getJson('/api/v1/consultant-companies')->assertOk()->assertJsonPath('data.items.0.company_id', $this->consultantCompany);
        $created = $this->postJson($this->designUrl(), ['consultant_company_id' => $this->consultantCompany])
            ->assertCreated()->assertJsonPath('data.status', 'active');
        $appointmentId = $created->json('data.appointment_id');
        self::assertTrue($access->hasEffectiveDesignAppointment($this->consultantCompany, $this->project, 'consultant-discipline-engineer', now()));
        self::assertTrue($access->hasEffectiveDesignAppointment($this->consultantCompany, $this->project, 'design-project-director', now()));

        // Appointing the same company again changes nothing.
        $this->postJson($this->designUrl(), ['consultant_company_id' => $this->consultantCompany])->assertOk()->assertJsonPath('data.appointment_id', $appointmentId);
        self::assertSame(1, DB::table('design_appointments')->count());
        $this->getJson($this->designUrl())->assertOk()->assertJsonCount(1, 'data.items');

        $this->postJson($this->designUrl().'/'.$appointmentId.'/commands:end')->assertOk()->assertJsonPath('data.status', 'ended');
        $this->postJson($this->designUrl().'/'.$appointmentId.'/commands:end')->assertOk()->assertJsonPath('data.status', 'ended');
        self::assertFalse($access->hasEffectiveDesignAppointment($this->consultantCompany, $this->project, 'consultant-discipline-engineer', now()));
        self::assertSame(['appointed', 'ended'], DB::table('consultant_appointment_audits')->orderBy('occurred_at')->orderBy('action')->pluck('action')->all());
        self::assertSame(2, DB::table('outbox_messages')->where('event_type', 'like', 'design.consultant-appointment.%')->count());
    }

    public function test_only_the_owner_project_manager_with_current_authority_may_appoint(): void
    {
        $payload = ['consultant_company_id' => $this->consultantCompany];

        Passport::actingAs($this->plainOwnerUser);
        $this->postJson($this->designUrl(), $payload)->assertForbidden();
        Passport::actingAs($this->otherOwnerPm);
        $this->postJson($this->designUrl(), $payload)->assertForbidden();
        $this->getJson('/api/v1/consultant-companies')->assertOk();

        Passport::actingAs($this->pm);
        $this->postJson($this->designUrl(), ['consultant_company_id' => $this->contractorCompany])->assertUnprocessable();
        $this->postJson($this->designUrl(), ['consultant_company_id' => (string) Str::uuid()])->assertUnprocessable();
        $this->postJson($this->designUrl(), [...$payload, 'valid_until' => now()->subDay()->toIso8601String()])->assertUnprocessable();
        $this->postJson($this->designUrl(), [...$payload, 'extra' => 1])->assertUnprocessable();
        $this->postJson('/api/v1/projects/'.Str::uuid().'/design-appointments', $payload)->assertNotFound();
        self::assertSame(0, DB::table('design_appointments')->count());

        $consultantUser = User::query()->whereIn('id', CustomerAccountLoginIdentity::query()->where('customer_account_id', $this->consultantAdmin)->pluck('user_id'))->firstOrFail();
        Passport::actingAs($consultantUser);
        $this->getJson('/api/v1/consultant-companies')->assertForbidden();
    }

    public function test_the_execution_consultant_is_appointed_per_contract_and_is_effective_while_the_contract_is_active(): void
    {
        $access = $this->app->make(ConsultantAppointmentAccess::class);
        Passport::actingAs($this->pm);

        $created = $this->postJson($this->executionUrl(), ['consultant_company_id' => $this->consultantCompany])->assertCreated();
        $appointmentId = $created->json('data.appointment_id');
        // A Draft contract has no effective execution team yet.
        self::assertFalse($access->hasEffectiveExecutionAppointment($this->consultantCompany, $this->project, $this->contract, now()));
        DB::table('contracts')->where('id', $this->contract)->update(['state' => 'Active']);
        self::assertTrue($access->hasEffectiveExecutionAppointment($this->consultantCompany, $this->project, $this->contract, now()));

        $this->postJson($this->executionUrl(), ['consultant_company_id' => $this->consultantCompany])->assertOk()->assertJsonPath('data.appointment_id', $appointmentId);
        $this->getJson($this->executionUrl())->assertOk()->assertJsonCount(1, 'data.items');
        $this->postJson($this->executionUrl().'/'.$appointmentId.'/commands:end')->assertOk()->assertJsonPath('data.status', 'ended');
        self::assertFalse($access->hasEffectiveExecutionAppointment($this->consultantCompany, $this->project, $this->contract, now()));

        Passport::actingAs($this->plainOwnerUser);
        $this->postJson($this->executionUrl(), ['consultant_company_id' => $this->consultantCompany])->assertForbidden();
        Passport::actingAs($this->otherOwnerPm);
        $this->getJson($this->executionUrl())->assertForbidden();
    }

    /** Owner decision 2026-12-16: the owner CEO may look at the Execution Consultant list but not change it. */
    public function test_the_owner_ceo_sees_the_execution_consultant_but_cannot_change_it(): void
    {
        [$ceo, $ceoAccount] = $this->user($this->ownerCompany, []);
        $this->grant($ceoAccount, $this->ownerCompany, 'owner-ceo', ['contract.read'], 'contract', $this->project, $this->contract);

        Passport::actingAs($this->pm);
        $appointmentId = $this->postJson($this->executionUrl(), ['consultant_company_id' => $this->consultantCompany])->assertCreated()->json('data.appointment_id');
        $this->getJson($this->executionUrl())->assertOk()->assertJsonPath('data.can_manage', true);

        Passport::actingAs($ceo);
        $this->getJson($this->executionUrl())->assertOk()->assertJsonCount(1, 'data.items')->assertJsonPath('data.can_manage', false);
        $this->postJson($this->executionUrl(), ['consultant_company_id' => $this->consultantCompany])->assertForbidden();
        $this->postJson($this->executionUrl().'/'.$appointmentId.'/commands:end')->assertForbidden();
        self::assertSame('active', DB::table('execution_appointments')->where('id', $appointmentId)->value('status'));

        // A plain owner user still sees nothing.
        Passport::actingAs($this->plainOwnerUser);
        $this->getJson($this->executionUrl())->assertForbidden();
    }

    public function test_a_consultant_administrator_can_staff_only_while_the_company_is_appointed(): void
    {
        Carbon::setTestNow(now());
        $service = $this->app->make(ScopedAccessGrantService::class);
        $issue = fn () => $service->issue(new IssueScopedAccessGrant(
            (string) Str::uuid(), $this->consultantColleague, 'consultant-discipline-engineer', ['design.drawing.revise'], ScopedGrantScope::project($this->project),
            now()->subMinute(), now()->addDays(30), $this->consultantAdmin, [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'staffing', '192.0.2.10',
        ));

        try {
            $issue();
            self::fail('A company that is not appointed must not be able to staff the project.');
        } catch (DomainException) {
            self::assertTrue(true);
        }

        Passport::actingAs($this->pm);
        $this->postJson($this->designUrl(), ['consultant_company_id' => $this->consultantCompany])->assertCreated();
        self::assertSame('active', $issue()->status);
        Carbon::setTestNow();
    }

    private function designUrl(): string
    {
        return '/api/v1/projects/'.$this->project.'/design-appointments';
    }

    private function executionUrl(): string
    {
        return '/api/v1/contracts/'.$this->contract.'/execution-appointments';
    }

    private function company(string $label, string $type): string
    {
        return Company::query()->create(['id' => (string) Str::uuid(), 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1])->id;
    }

    /**
     * @param  list<string>  $capabilities
     * @return array{0:User,1:string}
     */
    private function user(string $companyId, array $capabilities): array
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => 'Account '.Str::random(5), 'status' => 'active', 'record_version' => 1,
            'company_capabilities' => $capabilities === [] ? null : $capabilities,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

        return [$user, $account->id];
    }

    private function contract(): string
    {
        $tender = (string) Str::uuid();
        $account = DB::table('customer_accounts')->where('company_id', $this->ownerCompany)->value('id');
        DB::table('tender_packages')->insert([
            'id' => $tender, 'project_id' => $this->project, 'owner_company_id' => $this->ownerCompany, 'package_number' => 'PKG-1', 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender']), 'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $account, 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'fixture-'.$tender,
            'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $id = (string) Str::uuid();
        DB::table('contracts')->insert([
            'id' => $id, 'project_id' => $this->project, 'owner_company_id' => $this->ownerCompany, 'awarded_company_id' => $this->contractorCompany,
            'tender_package_id' => $tender, 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['fixture:loa']), 'terms_file_version_id' => (string) Str::uuid(),
            'state' => 'Draft', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked', 'required_handover_ref' => null,
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }

    /** @param list<string> $permissions */
    private function grant(string $accountId, string $companyId, string $role, array $permissions, string $kind, string $projectId, ?string $contractId = null): void
    {
        DB::table('scoped_access_grants')->insert([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => json_encode($permissions), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => $kind, 'scope_project_id' => $projectId, 'scope_contract_id' => $contractId, 'effective_from' => now()->subHour(), 'effective_until' => now()->addYear(),
            'grantor_customer_account_id' => $accountId, 'issuance_kind' => 'ordinary', 'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
