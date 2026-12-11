<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ListMyContractsTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '55000000-0000-0000-0000-000000000291';

    private const CONTRACTOR = '55000000-0000-0000-0000-000000000292';

    private const PROJECT_A = '75000000-0000-0000-0000-000000000291';

    private const PROJECT_B = '75000000-0000-0000-0000-000000000292';

    private const CONTRACT_A = '76000000-0000-0000-0000-000000000291';

    private const CONTRACT_B = '76000000-0000-0000-0000-000000000292';

    private const ACCOUNT = '65000000-0000-0000-0000-000000000291';

    private const OTHER_ACCOUNT = '65000000-0000-0000-0000-000000000292';

    private const OWNER_ACCOUNT = '65000000-0000-0000-0000-000000000293';

    private User $contractor;

    private User $colleague;

    private User $ownerUser;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->contractor = User::factory()->create();
        $this->colleague = User::factory()->create();
        $this->ownerUser = User::factory()->create();
        foreach ([[self::ACCOUNT, self::CONTRACTOR, $this->contractor], [self::OTHER_ACCOUNT, self::CONTRACTOR, $this->colleague], [self::OWNER_ACCOUNT, self::OWNER, $this->ownerUser]] as [$id, $company, $user]) {
            CustomerAccount::query()->create(['id' => $id, 'company_id' => $company, 'label' => 'Synthetic account', 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $id, 'user_id' => $user->id]);
        }
        foreach ([[self::PROJECT_A, 'Synthetic villa', self::CONTRACT_A, 'Active'], [self::PROJECT_B, 'Synthetic tower', self::CONTRACT_B, 'Draft']] as [$project, $label, $contract, $state]) {
            Project::query()->create([
                'id' => $project, 'label' => $label, 'owner_company_id' => self::OWNER,
                'creator_customer_user_id' => $this->ownerUser->id, 'status' => 'active', 'record_version' => 1,
                'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
                'settings_source_refs' => ['fixture:list-my-contracts:v1'],
            ]);
            DB::table('contracts')->insert([
                'id' => $contract, 'project_id' => $project, 'owner_company_id' => self::OWNER,
                'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => (string) \Illuminate\Support\Str::uuid(),
                'tender_business_version' => 1,
                'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) \Illuminate\Support\Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                'terms_file_version_id' => (string) \Illuminate\Support\Str::uuid(), 'state' => $state, 'programme_status' => 'PendingApproval',
                'site_activation' => 'Locked', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        // Only the first contractor user, and only on contract A, may read a contract.
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000291', 'customer_account_id' => self::ACCOUNT,
            'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_A, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_A, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
    }

    public function test_a_contractor_sees_only_the_contracts_they_may_read_with_their_projects(): void
    {
        Passport::actingAs($this->contractor);

        $response = $this->getJson('/api/v1/contracts')->assertOk();
        self::assertSame([[
            'contract_id' => self::CONTRACT_A, 'project_id' => self::PROJECT_A, 'project_label' => 'Synthetic villa',
            'project_timezone' => 'Africa/Cairo', 'state' => 'Active', 'site_activation' => 'Locked',
        ]], $response->json('data'));
    }

    public function test_a_colleague_without_a_contract_role_sees_an_empty_list(): void
    {
        Passport::actingAs($this->colleague);

        $this->getJson('/api/v1/contracts')->assertOk()->assertJsonPath('data', []);
    }

    public function test_owner_staff_without_a_contract_role_get_an_empty_list(): void
    {
        Passport::actingAs($this->ownerUser);

        $this->getJson('/api/v1/contracts')->assertOk()->assertJsonPath('data', []);
    }

    /** Owner request 11 Dec 2026 (UX plan step 2): owner finance reaches its contract, and only that one. */
    public function test_owner_staff_with_a_contract_role_see_that_contract(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000292', 'customer_account_id' => self::OWNER_ACCOUNT,
            'company_id' => self::OWNER, 'role_id' => 'owner-finance', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_A, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_A, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($this->ownerUser);

        $response = $this->getJson('/api/v1/contracts')->assertOk();
        self::assertSame([self::CONTRACT_A], array_column($response->json('data'), 'contract_id'));
    }

    public function test_it_needs_a_signed_in_user(): void
    {
        $this->getJson('/api/v1/contracts')->assertUnauthorized();
    }
}
