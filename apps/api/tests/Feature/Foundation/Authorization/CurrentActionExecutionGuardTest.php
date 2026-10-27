<?php

namespace Tests\Feature\Foundation\Authorization;

use App\Models\User;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionDutySeparationDenial;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class CurrentActionExecutionGuardTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const COMPANY_ID = '30000000-0000-0000-0000-000000000001';

    private const CUSTOMER_ACCOUNT_ID = '50000000-0000-4000-8000-000000000001';

    private const PROJECT_ID = '20000000-0000-4000-8000-000000000001';

    private const CONTRACT_ID = '50000000-0000-0000-0000-000000000001';

    private const RECORD_ID = '74000000-0000-0000-0000-000000000002';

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

    #[DataProvider('actionFamilies')]
    public function test_passport_current_customer_with_a_current_database_grant_can_execute_each_action_family(string $action): void
    {
        $this->actingAsMappedCustomer();
        $this->createCurrentGrant($action);
        $executed = false;

        $decision = $this->guard()->execute(
            new ActionAuthorizationRequest($action, $this->scope(), self::RECORD_ID),
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertTrue($decision->allowed);
        self::assertTrue($executed);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function actionFamilies(): iterable
    {
        yield 'submit' => ['shop.submit'];
        yield 'review' => ['shop.decide'];
        yield 'approve' => ['design.ceo.approve'];
        yield 'sign' => ['contract.record-signature'];
        yield 'export' => ['design.evidence.export'];
    }

    public function test_missing_passport_authentication_denies_by_default_without_executing_the_service_callback(): void
    {
        $executed = false;

        $decision = $this->guard()->execute(
            new ActionAuthorizationRequest('shop.submit', $this->scope(), self::RECORD_ID),
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertSame('no-current-matching-grant', $decision->reason);
        self::assertFalse($executed);
    }

    public function test_unmapped_passport_user_is_denied_without_executing_the_service_callback(): void
    {
        Passport::actingAs(User::factory()->create());
        $executed = false;

        $decision = $this->guard()->execute(
            new ActionAuthorizationRequest('shop.submit', $this->scope(), self::RECORD_ID),
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertFalse($executed);
    }

    public function test_mapped_passport_user_without_a_current_grant_is_denied(): void
    {
        $this->actingAsMappedCustomer();
        $executed = false;

        $decision = $this->guard()->execute(
            new ActionAuthorizationRequest('shop.submit', $this->scope(), self::RECORD_ID),
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertFalse($executed);
    }

    public function test_expired_revoked_and_out_of_scope_current_database_grants_are_denied(): void
    {
        $this->actingAsMappedCustomer();

        foreach ([
            ['status' => 'active', 'effective_until' => now()->subMinute(), 'project_id' => self::PROJECT_ID],
            ['status' => 'active', 'effective_until' => now()->addHour(), 'project_id' => self::PROJECT_ID, 'revoked_at' => now()],
            ['status' => 'active', 'effective_until' => now()->addHour(), 'project_id' => '20000000-0000-4000-8000-000000000099'],
        ] as $overrides) {
            $grant = $this->createCurrentGrant('shop.submit', $overrides);
            $executed = false;

            $decision = $this->guard()->execute(
                new ActionAuthorizationRequest('shop.submit', $this->scope(), self::RECORD_ID),
                static function () use (&$executed): void {
                    $executed = true;
                },
            );

            self::assertFalse($decision->allowed);
            self::assertFalse($executed);
            $grant->delete();
        }
    }

    public function test_record_specific_duty_separation_overrides_combined_current_database_grants_for_the_approved_dependent_shop_drawing(): void
    {
        $this->actingAsMappedCustomer();
        $this->createCurrentGrant('shop.decide', ['id' => '80000000-0000-0000-0000-000000000003']);
        $this->createCurrentGrant('design.ceo.approve', ['id' => '80000000-0000-0000-0000-000000000004']);
        $executed = false;

        $decision = $this->guard()->execute(
            new ActionAuthorizationRequest('shop.decide', $this->scope(), self::RECORD_ID, [
                new ActionDutySeparationDenial(self::RECORD_ID, self::CUSTOMER_ACCOUNT_ID),
            ]),
            static function () use (&$executed): void {
                $executed = true;
            },
        );

        self::assertFalse($decision->allowed);
        self::assertSame('record-duty-separation', $decision->reason);
        self::assertFalse($executed);
    }

    private function guard(): CurrentActionExecutionGuard
    {
        return $this->app->make(CurrentActionExecutionGuard::class);
    }

    private function actingAsMappedCustomer(): User
    {
        $user = User::factory()->create();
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
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        Passport::actingAs($user, ['token.scope.not.used.for.authorisation']);

        return $user;
    }

    /**
     * @param  array{id?: string, status?: string, effective_until?: \DateTimeInterface, project_id?: string, revoked_at?: \DateTimeInterface}  $overrides
     */
    private function createCurrentGrant(string $action, array $overrides = []): ScopedAccessGrant
    {
        return ScopedAccessGrant::query()->create([
            'id' => $overrides['id'] ?? '80000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'synthetic-action-role',
            'permission_ids' => [$action],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $overrides['project_id'] ?? self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => $overrides['effective_until'] ?? now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => $overrides['status'] ?? 'active',
            'revoked_at' => $overrides['revoked_at'] ?? (($overrides['status'] ?? 'active') === 'revoked' ? now() : null),
        ]);
    }

    private function scope(): ActionScope
    {
        return new ActionScope(self::PROJECT_ID, self::COMPANY_ID, self::CONTRACT_ID);
    }
}
