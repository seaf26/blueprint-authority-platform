<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

final class DesignAppointmentAccessTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000002';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    private const OTHER_PROJECT_ID = '70000000-0000-0000-0000-000000000002';

    private const ROLE_ID = 'design-discipline-engineer';

    private const AT = '2026-10-25 10:00:00+03:00';

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse(self::AT));

        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        $ownerUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Consultant Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);

        foreach ([self::PROJECT_ID, self::OTHER_PROJECT_ID] as $projectId) {
            Project::query()->create([
                'id' => $projectId,
                'label' => 'Synthetic Project',
                'owner_company_id' => self::OWNER_COMPANY_ID,
                'creator_customer_user_id' => $ownerUser->id,
                'status' => 'fixture-active',
                'record_version' => 1,
                'business_revision' => 1,
                'settings_version' => 1,
                'timezone' => 'Africa/Cairo',
                'currency' => 'EGP',
                'settings_source_refs' => ['fixture:project-settings:v1'],
            ]);
        }

        $this->createGrant();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public function test_design_action_needs_both_the_current_project_grant_and_the_matching_appointment(): void
    {
        $request = $this->designRequest();
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $this->assertFalse($policy->allows($request));

        $this->createAppointment();

        $this->assertTrue($policy->allows($request));
    }

    public function test_appointment_window_includes_start_and_excludes_end(): void
    {
        $appointment = $this->createAppointment(
            effectiveFrom: Carbon::parse(self::AT),
            effectiveUntil: Carbon::parse(self::AT)->addHour(),
        );
        $appointments = $this->app->make(ConsultantAppointmentAccess::class);

        $this->assertTrue($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse(self::AT),
        ));
        $this->assertFalse($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse($appointment->effective_until),
        ));
    }

    public function test_wrong_company_project_role_and_inactive_appointments_do_not_authorize(): void
    {
        $appointment = $this->createAppointment(companyId: self::OWNER_COMPANY_ID);
        $appointments = $this->app->make(ConsultantAppointmentAccess::class);

        $this->assertFalse($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse(self::AT),
        ));

        $appointment->forceFill(['consultant_company_id' => self::CONSULTANT_COMPANY_ID, 'project_id' => self::OTHER_PROJECT_ID])->save();
        $this->assertFalse($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse(self::AT),
        ));

        $appointment->forceFill(['project_id' => self::PROJECT_ID, 'authorised_role_ids' => ['design-project-director']])->save();
        $this->assertFalse($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse(self::AT),
        ));

        $appointment->forceFill(['authorised_role_ids' => [self::ROLE_ID], 'status' => 'ended'])->save();
        $this->assertFalse($appointments->hasEffectiveDesignAppointment(
            self::CONSULTANT_COMPANY_ID,
            self::PROJECT_ID,
            self::ROLE_ID,
            Carbon::parse(self::AT),
        ));
    }

    public function test_identity_grant_window_also_uses_an_inclusive_start_and_exclusive_end(): void
    {
        $request = new ScopedAccessRequest(
            self::CUSTOMER_ACCOUNT_ID,
            'project.read',
            ScopedGrantScope::project(self::PROJECT_ID),
            AppointmentRequirement::None,
            Carbon::parse(self::AT),
        );
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $this->assertTrue($policy->allows($request));

        ScopedAccessGrant::query()->where('id', '80000000-0000-0000-0000-000000000001')
            ->update(['effective_until' => Carbon::parse(self::AT)]);

        $this->assertFalse($policy->allows($request));
    }

    private function createGrant(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => self::ROLE_ID,
            'permission_ids' => ['design.workspace.read', 'project.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => Carbon::parse(self::AT),
            'effective_until' => Carbon::parse(self::AT)->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }

    private function createAppointment(
        ?string $companyId = null,
        ?Carbon $effectiveFrom = null,
        ?Carbon $effectiveUntil = null,
    ): DesignAppointment {
        return DesignAppointment::query()->create([
            'id' => '90000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => $companyId ?? self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:synthetic-design-appointment',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => $effectiveFrom ?? Carbon::parse(self::AT)->subHour(),
            'effective_until' => $effectiveUntil ?? Carbon::parse(self::AT)->addHour(),
            'status' => 'active',
            'authorised_role_ids' => [self::ROLE_ID],
            'record_version' => 1,
        ]);
    }

    private function designRequest(): ScopedAccessRequest
    {
        return new ScopedAccessRequest(
            self::CUSTOMER_ACCOUNT_ID,
            'design.workspace.read',
            ScopedGrantScope::project(self::PROJECT_ID),
            AppointmentRequirement::Design,
            Carbon::parse(self::AT),
        );
    }
}
