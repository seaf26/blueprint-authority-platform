<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class CompanyScopedProjectCreationAuthorityTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '70000000-0000-0000-0000-000000000001';

    private const OTHER_COMPANY_ID = '70000000-0000-0000-0000-000000000002';

    private const OWNER_ACCOUNT_ID = '71000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '72000000-0000-0000-0000-000000000001';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::OTHER_COMPANY_ID,
            'label' => 'Synthetic Other Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        $this->user = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::OWNER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner User',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::OWNER_ACCOUNT_ID,
            'user_id' => $this->user->id,
        ]);
    }

    public function test_current_owner_ceo_or_project_manager_with_own_company_project_create_grant_is_authorized(): void
    {
        foreach (['owner-ceo', 'owner-project-manager'] as $index => $roleId) {
            $this->createCompanyGrant($roleId, ['project.create'], sprintf('73000000-0000-0000-0000-%012d', $index + 1));

            self::assertTrue($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));

            ScopedAccessGrant::query()->delete();
        }
    }

    public function test_company_scoped_project_create_grant_denies_wrong_company_wrong_action_and_inactive_grants(): void
    {
        $this->createCompanyGrant('owner-ceo', ['project.create'], '73000000-0000-0000-0000-000000000010');
        self::assertFalse($this->authority()->canCreateProjectForOwnCompany($this->user, self::OTHER_COMPANY_ID));

        ScopedAccessGrant::query()->delete();
        $this->createCompanyGrant('owner-ceo', ['project.read'], '73000000-0000-0000-0000-000000000011');
        self::assertFalse($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));

        ScopedAccessGrant::query()->delete();
        $this->createCompanyGrant('owner-administrator', ['project.create'], '73000000-0000-0000-0000-000000000012');
        self::assertFalse($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));

        ScopedAccessGrant::query()->delete();
        $this->createCompanyGrant('owner-ceo', ['project.create'], '73000000-0000-0000-0000-000000000013', ['effective_until' => now()->subMinute()]);
        self::assertFalse($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));

        ScopedAccessGrant::query()->delete();
        $this->createCompanyGrant('owner-ceo', ['project.create'], '73000000-0000-0000-0000-000000000014', ['status' => 'revoked', 'revoked_at' => now()]);
        self::assertFalse($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));
    }

    public function test_company_scoped_creation_authority_does_not_create_project_read_access_or_bypass_record_duty_rules(): void
    {
        $this->createCompanyGrant('owner-ceo', ['project.create'], '73000000-0000-0000-0000-000000000020');
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Existing Synthetic Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->user->id,
            'status' => 'fixture-active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);

        self::assertTrue($this->authority()->canCreateProjectForOwnCompany($this->user, self::OWNER_COMPANY_ID));
        self::assertFalse($this->authority()->canReadProject($this->user, self::PROJECT_ID));
    }

    private function authority(): CurrentCustomerAuthority
    {
        return $this->app->make(CurrentCustomerAuthority::class);
    }

    /** @param list<string> $permissions
     * @param  array{effective_until?: \DateTimeInterface, status?: string, revoked_at?: \DateTimeInterface}  $overrides
     */
    private function createCompanyGrant(string $roleId, array $permissions, string $grantId, array $overrides = []): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $grantId,
            'customer_account_id' => self::OWNER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => self::OWNER_COMPANY_ID,
            'scope_project_id' => null,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => $overrides['effective_until'] ?? now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => $overrides['status'] ?? 'active',
            'revoked_at' => $overrides['revoked_at'] ?? null,
        ]);
    }
}
