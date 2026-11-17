<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Tests\TestCase;

class PassportAuthenticationTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-test-'.bin2hex(random_bytes(16));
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

    public function test_a_passport_authenticated_user_resolves_to_its_customer_account(): void
    {
        $user = User::factory()->create();
        $this->createCustomerAccount();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        Passport::actingAs($user);

        $this->assertSame($user->id, Auth::guard('api')->id());
        $this->assertSame(
            self::CUSTOMER_ACCOUNT_ID,
            $this->app->make(CustomerAccountLoginIdentityRepository::class)
                ->findCustomerAccountIdForUser($user->id),
        );
    }

    public function test_an_unmapped_passport_user_has_no_customer_account_authority(): void
    {
        $user = User::factory()->create();

        Passport::actingAs($user);

        $this->assertSame($user->id, Auth::guard('api')->id());
        $this->assertNull(
            $this->app->make(CustomerAccountLoginIdentityRepository::class)
                ->findCustomerAccountIdForUser($user->id),
        );
    }

    public function test_me_requires_passport_authentication_and_a_mapped_active_customer_account(): void
    {
        $this->getJson('/api/v1/me')->assertUnauthorized();

        $unmappedUser = User::factory()->create();
        Passport::actingAs($unmappedUser);
        $this->getJson('/api/v1/me')->assertForbidden();

        $user = $this->mappedUser();
        Passport::actingAs($user, ['token.scope.not.used.for.authorisation']);

        $this->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('data.id', self::CUSTOMER_ACCOUNT_ID)
            ->assertJsonPath('data.company_id', self::COMPANY_ID)
            ->assertJsonPath('data.company_types.0', 'Client')
            ->assertJsonPath('data.record_version', 1);
    }

    public function test_current_access_grant_inventory_returns_only_time_effective_records_for_the_authenticated_account(): void
    {
        $user = $this->mappedUser();
        Passport::actingAs($user);

        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000010',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'consultant-site-engineer',
            'permission_ids' => ['site.ir.claim', 'site.ir.grade-a'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 2,
            'record_version' => 2,
            'status' => 'active',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000011',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['payments.ipc.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Payments'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subDays(2),
            'effective_until' => now()->subDay(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);

        $this->getJson('/api/v1/me/access-grants')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.grantId', '80000000-0000-0000-0000-000000000010')
            ->assertJsonPath('data.items.0.roleId', 'consultant-site-engineer')
            ->assertJsonPath('data.items.0.permissionIds.0', 'site.ir.claim')
            ->assertJsonPath('data.items.0.scope.projectId', self::PROJECT_ID)
            ->assertJsonPath('data.items.0.recordVersion', 2)
            ->assertJsonPath('meta.source_version', 1);
    }

    public function test_current_access_grant_inventory_requires_a_mapped_customer_account(): void
    {
        $this->getJson('/api/v1/me/access-grants')->assertUnauthorized();

        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/me/access-grants')
            ->assertForbidden()
            ->assertJsonPath('error.code', 'UNSUPPORTED_PRINCIPAL');
    }

    public function test_project_path_requires_a_current_database_grant_and_hides_denials(): void
    {
        $this->app->instance(ProjectReadReferenceReader::class, new InMemoryProjectReadReferenceReader([
            self::PROJECT_ID => new ProjectReadReference(self::PROJECT_ID, 'Synthetic Project', 3, self::COMPANY_ID, 'fixture-active', 1, 'Africa/Cairo', 'EGP'),
        ]));

        $user = $this->mappedUser();
        Passport::actingAs($user, ['token.scope.not.used.for.authorisation']);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertNotFound();

        $grant = ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'project-reader',
            'permission_ids' => ['project.read'],
            'context' => [],
            'restrictions' => [
                'phases' => ['ALL_PHASES'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)
            ->assertOk()
            ->assertJsonPath('data.id', self::PROJECT_ID)
            ->assertJsonPath('data.label', 'Synthetic Project')
            ->assertJsonPath('data.record_version', 3)
            ->assertJsonPath('data.settings.timezone', 'Africa/Cairo')
            ->assertJsonPath('data.settings.currency', 'EGP');

        $grant->forceFill(['restrictions' => [
            'phases' => ['Design'],
            'disciplines' => ['Architectural'],
            'recordStates' => ['ALL_RECORD_STATES'],
        ]])->save();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertNotFound();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'?phase=Design&discipline=Structural')->assertNotFound();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'?phase=Design&discipline=Architectural')->assertOk();

        $customerAccount = CustomerAccount::query()->findOrFail(self::CUSTOMER_ACCOUNT_ID);
        $customerAccount->forceFill(['status' => 'inactive'])->save();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertForbidden();
        $customerAccount->forceFill(['status' => 'active'])->save();

        $company = Company::query()->findOrFail(self::COMPANY_ID);
        $company->forceFill(['status' => 'inactive'])->save();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertForbidden();
        $company->forceFill(['status' => 'active'])->save();

        $grant->forceFill(['status' => 'revoked', 'revoked_at' => now()])->save();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertNotFound();
    }

    private function createCustomerAccount(): void
    {
        Company::query()->create([
            'id' => self::COMPANY_ID,
            'label' => 'Synthetic Customer Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic Customer User',
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    private function mappedUser(): User
    {
        $user = User::factory()->create();
        $this->createCustomerAccount();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        return $user;
    }
}

final class InMemoryProjectReadReferenceReader implements ProjectReadReferenceReader
{
    /** @param array<string, ProjectReadReference> $projects */
    public function __construct(private array $projects) {}

    public function find(string $projectId): ?ProjectReadReference
    {
        return $this->projects[$projectId] ?? null;
    }

    public function findForUpdate(string $projectId): ?ProjectReadReference
    {
        return $this->projects[$projectId] ?? null;
    }

    /**
     * @param  list<string>  $projectIds
     * @return list<ProjectReadReference>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array
    {
        return [];
    }
}
