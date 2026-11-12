<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class PermittedProjectListTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-project-list-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_project_list_requires_authentication_and_returns_empty_for_an_account_without_grants(): void
    {
        $this->getJson('/api/v1/projects')->assertUnauthorized();

        $user = $this->mappedUser();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertExactJsonStructure([
                'data' => [],
                'page' => ['item_count', 'next_cursor'],
                'meta' => ['correlation_id', 'data_as_of', 'source_version'],
            ])
            ->assertJsonPath('page.item_count', 0)
            ->assertJsonPath('page.next_cursor', null);
    }

    public function test_project_list_includes_only_current_direct_project_read_grants_and_deduplicates(): void
    {
        $user = $this->mappedUser();
        $this->createProject('70000000-0000-0000-0000-000000000001', 'First');
        $this->createProject('70000000-0000-0000-0000-000000000002', 'Second');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000003', '70000000-0000-0000-0000-000000000002', ['project.read'], 'contract');
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', '70000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.0.label', 'First')
            ->assertJsonPath('data.0.record_version', 3)
            ->assertJsonPath('page.item_count', 1)
            ->assertJsonPath('page.next_cursor', null);
    }

    public function test_platform_operator_does_not_inherit_a_business_accounts_project_read_grant(): void
    {
        $businessUser = $this->mappedUser();
        $projectId = '70000000-0000-0000-0000-000000000001';
        $this->createProject($projectId, 'Business project');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000001', $projectId);

        $platformUser = $this->mappedPlatformOperator();
        Passport::actingAs($platformUser);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertExactJsonStructure([
                'data' => [],
                'page' => ['item_count', 'next_cursor'],
                'meta' => ['correlation_id', 'data_as_of', 'source_version'],
            ])
            ->assertJsonPath('page.item_count', 0)
            ->assertJsonPath('page.next_cursor', null);
    }

    public function test_project_list_rechecks_revocation_on_each_request(): void
    {
        $user = $this->mappedUser();
        $this->createProject('70000000-0000-0000-0000-000000000001', 'First');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001');
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_project_list_uses_scoped_redis_projection_but_rechecks_live_grants_and_records(): void
    {
        $user = $this->mappedUser();
        $projectId = '70000000-0000-0000-0000-000000000001';
        $grantId = '80000000-0000-0000-0000-000000000001';
        $this->createProject($projectId, 'First');
        $this->createProjectReadGrant($grantId, $projectId);
        Passport::actingAs($user);

        Cache::store('redis')->tags(['identity-permitted-projects:account:'.self::CUSTOMER_ACCOUNT_ID])->flush();
        DB::enableQueryLog();
        DB::flushQueryLog();

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonPath('data.0.id', $projectId)
            ->assertJsonPath('data.0.label', 'First');

        self::assertGreaterThan(0, $this->queriesForTable('projects'));

        DB::flushQueryLog();
        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonPath('data.0.id', $projectId)
            ->assertJsonPath('data.0.label', 'First');

        self::assertGreaterThan(0, $this->queriesForTable('projects'), 'A cached projection must still reread current project records.');
        self::assertGreaterThan(0, $this->queriesForTable('scoped_access_grants'), 'Current grants must remain authoritative on every request.');

        ScopedAccessGrant::query()->whereKey($grantId)
            ->update(['status' => 'revoked', 'revoked_at' => now(), 'grant_version' => 2, 'record_version' => 2]);

        DB::flushQueryLog();
        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        self::assertGreaterThan(0, $this->queriesForTable('scoped_access_grants'));
        Cache::store('redis')->tags(['identity-permitted-projects:account:'.self::CUSTOMER_ACCOUNT_ID])->flush();
    }

    public function test_project_list_rechecks_current_record_state_before_returning_a_cached_projection(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');

        $user = $this->mappedUser();
        $projectId = '70000000-0000-0000-0000-000000000009';
        $this->createProject($projectId, 'Record-state projection boundary');
        $this->createProjectReadGrant(
            '80000000-0000-0000-0000-000000000009',
            $projectId,
            ['project.read'],
            'project',
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['fixture-active']],
        );
        Passport::actingAs($user);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects')
                ->assertOk()
                ->assertJsonPath('data.0.id', $projectId)
                ->assertJsonCount(1, 'data');

            Project::query()->whereKey($projectId)->update(['status' => 'fixture-closed', 'record_version' => 4]);

            $this->getJson('/api/v1/projects')
                ->assertOk()
                ->assertJsonCount(0, 'data');
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_rejects_a_grant_with_conflicting_extra_scope_ids(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');

        $this->mappedUser();
        $designUser = $this->mappedDesignConsultantUser();
        $projectId = '70000000-0000-0000-0000-000000000015';
        $grantId = '80000000-0000-0000-0000-000000000015';
        $this->createProject($projectId, 'Malformed project grant scope');
        $this->createDesignProjectReadGrant($grantId, $projectId);
        $this->createDesignAppointment('90000000-0000-0000-0000-000000000015', $projectId, now()->addHour());
        DB::table('scoped_access_grants')->where('id', $grantId)->update([
            'scope_tender_id' => '72000000-0000-0000-0000-000000000015',
        ]);
        Passport::actingAs($designUser);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonCount(0, 'data');
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_returns_current_project_fields_from_a_cached_projection(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');

        $user = $this->mappedUser();
        $projectId = '70000000-0000-0000-0000-000000000013';
        $this->createProject($projectId, 'Cached project label');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000013', $projectId);
        Passport::actingAs($user);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects')
                ->assertOk()
                ->assertJsonPath('data.0.label', 'Cached project label')
                ->assertJsonPath('data.0.record_version', 1);

            Project::query()->whereKey($projectId)->update([
                'label' => 'Current project label',
                'record_version' => 2,
            ]);

            $this->getJson('/api/v1/projects')
                ->assertOk()
                ->assertJsonPath('data.0.label', 'Current project label')
                ->assertJsonPath('data.0.record_version', 2);
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_bypasses_cached_design_projection_after_the_appointment_ends(): void
    {
        $this->mappedUser();
        $designUser = $this->mappedDesignConsultantUser();
        $projectId = '70000000-0000-0000-0000-000000000010';
        $grantId = '80000000-0000-0000-0000-000000000010';
        $appointmentId = '90000000-0000-0000-0000-000000000010';
        $this->createProject($projectId, 'Design cache revocation');
        $this->createDesignProjectReadGrant($grantId, $projectId);
        $appointment = $this->createDesignAppointment($appointmentId, $projectId, now()->addHour());
        Passport::actingAs($designUser);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonPath('data.0.id', $projectId)
                ->assertJsonCount(1, 'data');

            $appointment->forceFill(['status' => 'ended'])->save();

            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonCount(0, 'data');
            self::assertSame('active', DB::table('scoped_access_grants')->where('id', $grantId)->value('status'));
            self::assertSame(1, DB::table('scoped_access_grants')->where('id', $grantId)->value('grant_version'));
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_bypasses_cached_design_projection_at_the_appointments_exclusive_end(): void
    {
        $this->mappedUser();
        $designUser = $this->mappedDesignConsultantUser();
        $projectId = '70000000-0000-0000-0000-000000000011';
        $grantId = '80000000-0000-0000-0000-000000000011';
        $appointmentId = '90000000-0000-0000-0000-000000000011';
        $effectiveUntil = now()->addMinute();
        $this->createProject($projectId, 'Design cache expiry');
        $this->createDesignProjectReadGrant($grantId, $projectId);
        $this->createDesignAppointment($appointmentId, $projectId, $effectiveUntil);
        Passport::actingAs($designUser);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonPath('data.0.id', $projectId)
                ->assertJsonCount(1, 'data');

            Carbon::setTestNow($effectiveUntil);
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonCount(0, 'data');
            self::assertSame('active', DB::table('scoped_access_grants')->where('id', $grantId)->value('status'));
            self::assertSame(1, DB::table('scoped_access_grants')->where('id', $grantId)->value('grant_version'));
        } finally {
            Carbon::setTestNow();
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_refreshes_cached_design_projection_when_an_appointment_becomes_effective(): void
    {
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');

        $this->mappedUser();
        $designUser = $this->mappedDesignConsultantUser();
        $projectId = '70000000-0000-0000-0000-000000000014';
        $grantId = '80000000-0000-0000-0000-000000000014';
        $this->createProject($projectId, 'Design cache appointment addition');
        $this->createDesignProjectReadGrant($grantId, $projectId);
        Passport::actingAs($designUser);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonCount(0, 'data');

            $this->createDesignAppointment('90000000-0000-0000-0000-000000000014', $projectId, now()->addHour());

            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonPath('data.0.id', $projectId)
                ->assertJsonCount(1, 'data');
            self::assertSame('active', DB::table('scoped_access_grants')->where('id', $grantId)->value('status'));
            self::assertSame(1, DB::table('scoped_access_grants')->where('id', $grantId)->value('grant_version'));
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_does_not_treat_a_current_execution_appointment_as_design_authority_after_the_design_appointment_ends(): void
    {
        $this->mappedUser();
        $designUser = $this->mappedDesignConsultantUser();
        $projectId = '70000000-0000-0000-0000-000000000012';
        $grantId = '80000000-0000-0000-0000-000000000012';
        $designAppointmentId = '90000000-0000-0000-0000-000000000012';
        $executionAppointmentId = '91000000-0000-0000-0000-000000000012';
        $contractId = '71000000-0000-0000-0000-000000000012';
        $this->createProject($projectId, 'Design cache execution appointment boundary');
        $this->createDesignProjectReadGrant($grantId, $projectId);
        $designAppointment = $this->createDesignAppointment($designAppointmentId, $projectId, now()->addHour());
        $this->createCurrentExecutionAppointment($executionAppointmentId, $projectId, $contractId);
        Passport::actingAs($designUser);
        $this->flushPermittedProjectCache();

        try {
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonPath('data.0.id', $projectId)
                ->assertJsonCount(1, 'data');

            $designAppointment->forceFill(['status' => 'ended'])->save();

            self::assertSame('active', DB::table('execution_appointments')->where('id', $executionAppointmentId)->value('status'));
            $this->getJson('/api/v1/projects?phase=Design&design_discipline=architectural')
                ->assertOk()
                ->assertJsonCount(0, 'data');
            self::assertSame('active', DB::table('scoped_access_grants')->where('id', $grantId)->value('status'));
            self::assertSame(1, DB::table('scoped_access_grants')->where('id', $grantId)->value('grant_version'));
        } finally {
            $this->flushPermittedProjectCache();
        }
    }

    public function test_project_list_falls_back_to_mysql_when_redis_is_unavailable(): void
    {
        $user = $this->mappedUser();
        $projectId = '70000000-0000-0000-0000-000000000001';
        $this->createProject($projectId, 'First');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000001', $projectId);
        Passport::actingAs($user);
        config(['database.redis.cache.port' => 1, 'database.redis.cache.timeout' => 0.01]);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonPath('data.0.id', $projectId)
            ->assertJsonPath('data.0.label', 'First');
    }

    public function test_restrictions_from_separate_grants_are_not_combined_to_discover_a_project(): void
    {
        $user = $this->mappedUser();
        $this->createProject('70000000-0000-0000-0000-000000000001', 'Restricted');
        $this->createProjectReadGrant(
            '80000000-0000-0000-0000-000000000001',
            '70000000-0000-0000-0000-000000000001',
            ['project.read'],
            'project',
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['Structural'], 'recordStates' => ['ALL_RECORD_STATES']],
        );
        $this->createProjectReadGrant(
            '80000000-0000-0000-0000-000000000002',
            '70000000-0000-0000-0000-000000000001',
            ['project.read'],
            'project',
            ['phases' => ['Design'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
        );
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_cursor_is_bound_to_the_requested_page_size(): void
    {
        $user = $this->mappedUser();
        $this->createProject('70000000-0000-0000-0000-000000000001', 'First');
        $this->createProject('70000000-0000-0000-0000-000000000002', 'Second');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001');
        $this->createProjectReadGrant('80000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000002');
        Passport::actingAs($user);

        $cursor = $this->getJson('/api/v1/projects?page_size=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->json('page.next_cursor');
        $this->assertIsString($cursor);

        $this->getJson('/api/v1/projects?page_size=2&cursor='.urlencode($cursor))
            ->assertStatus(400)
            ->assertJsonPath('error.code', 'INVALID_REQUEST')
            ->assertJsonPath('error.field_errors.0.field', 'cursor')
            ->assertJsonPath('error.field_errors.0.code', 'MALFORMED_CURSOR');

        $this->getJson('/api/v1/projects?page_size=1&cursor='.urlencode($cursor))
            ->assertOk()
            ->assertJsonPath('data.0.id', '70000000-0000-0000-0000-000000000002');
    }

    public function test_design_discipline_selector_narrows_a_v3_grant(): void
    {
        $user = $this->mappedUser();
        $this->createProject('70000000-0000-0000-0000-000000000001', 'MEP Project');
        $this->createProjectReadGrant(
            '80000000-0000-0000-0000-000000000001',
            '70000000-0000-0000-0000-000000000001',
            ['project.read'],
            'project',
            ['recordStates' => ['ALL_RECORD_STATES']],
            ['phase' => 'Design', 'designDisciplines' => ['mep']],
        );
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects?phase=Design&design_discipline=mep')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->getJson('/api/v1/projects?phase=Design&design_discipline=civil')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    private function createProject(string $id, string $label): void
    {
        Project::query()->create([
            'id' => $id,
            'label' => $label,
            'owner_company_id' => self::COMPANY_ID,
            'creator_customer_user_id' => User::query()->firstOrFail()->id,
            'status' => 'fixture-active',
            'record_version' => 3,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }

    /**
     * @param  list<string>  $permissionIds
     * @param  array<string,list<string>>  $restrictions
     * @param  array<string,mixed>  $context
     */
    private function createProjectReadGrant(
        string $id,
        string $projectId,
        array $permissionIds = ['project.read'],
        string $scopeKind = 'project',
        array $restrictions = ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
        array $context = [],
    ): void {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'owner-ceo',
            'permission_ids' => $permissionIds,
            'context' => $context,
            'restrictions' => $restrictions,
            'scope_kind' => $scopeKind,
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => $scopeKind === 'tender' ? '90000000-0000-0000-0000-000000000001' : null,
            'scope_contract_id' => $scopeKind === 'contract' ? '90000000-0000-0000-0000-000000000002' : null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }

    private function createDesignProjectReadGrant(string $id, string $projectId): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => '60000000-0000-0000-0000-000000000010',
            'company_id' => '50000000-0000-0000-0000-000000000010',
            'role_id' => 'design-project-director',
            'permission_ids' => ['project.read'],
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => '60000000-0000-0000-0000-000000000010',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }

    private function createDesignAppointment(string $id, string $projectId, Carbon $effectiveUntil): DesignAppointment
    {
        return DesignAppointment::query()->create([
            'id' => $id,
            'project_id' => $projectId,
            'consultant_company_id' => '50000000-0000-0000-0000-000000000010',
            'source_agreement_ref' => 'fixture:design-appointment',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => $effectiveUntil,
            'status' => 'active',
            'authorised_role_ids' => ['design-project-director'],
            'record_version' => 1,
        ]);
    }

    private function createCurrentExecutionAppointment(string $id, string $projectId, string $contractId): void
    {
        DB::table('contracts')->insert([
            'id' => $contractId,
            'project_id' => $projectId,
            'owner_company_id' => self::COMPANY_ID,
            'awarded_company_id' => '50000000-0000-0000-0000-000000000010',
            'tender_package_id' => '72000000-0000-0000-0000-000000000012',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '72000000-0000-0000-0000-000000000013', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '73000000-0000-0000-0000-000000000012',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'required_handover_ref' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => $id,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'company_id' => '50000000-0000-0000-0000-000000000010',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function mappedUser(): User
    {
        $user = User::factory()->create();

        Company::query()->create([
            'id' => self::COMPANY_ID,
            'label' => 'Synthetic Owner Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic Owner CEO',
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    private function mappedPlatformOperator(): User
    {
        $companyId = '51000000-0000-0000-0000-000000000001';
        $accountId = '61000000-0000-0000-0000-000000000001';
        $user = User::factory()->create();

        Company::query()->create([
            'id' => $companyId,
            'label' => 'Synthetic Platform',
            'company_types' => ['Platform'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => 'Synthetic Platform Operator',
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $accountId,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    private function mappedDesignConsultantUser(): User
    {
        $user = User::factory()->create();
        Company::query()->create([
            'id' => '50000000-0000-0000-0000-000000000010',
            'label' => 'Synthetic Design Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => '60000000-0000-0000-0000-000000000010',
            'company_id' => '50000000-0000-0000-0000-000000000010',
            'label' => 'Synthetic Design Project Director',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => '60000000-0000-0000-0000-000000000010',
            'user_id' => $user->id,
        ]);

        return $user;
    }

    private function flushPermittedProjectCache(): void
    {
        Cache::store('redis')->tags(['identity-permitted-projects:account:60000000-0000-0000-0000-000000000010'])->flush();
    }

    private function queriesForTable(string $table): int
    {
        return count(array_filter(DB::getQueryLog(), static fn (array $query): bool => str_contains(
            strtolower($query['query']),
            '`'.$table.'`',
        ) && str_starts_with(strtolower(ltrim($query['query'])), 'select ')));
    }
}
