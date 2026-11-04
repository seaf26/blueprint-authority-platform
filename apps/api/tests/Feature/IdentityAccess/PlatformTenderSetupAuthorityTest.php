<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class PlatformTenderSetupAuthorityTest extends TestCase
{
    use RefreshDatabase;

    private const PLATFORM_COMPANY_ID = 'd1000000-0000-0000-0000-000000000001';

    private const PLATFORM_OPERATOR_ID = 'd2000000-0000-0000-0000-000000000001';

    private const PLATFORM_TARGET_ID = 'd2000000-0000-0000-0000-000000000002';

    private const PLATFORM_TARGET_TWO_ID = 'd2000000-0000-0000-0000-000000000003';

    private const COMPANY_ID = 'd1000000-0000-0000-0000-000000000002';

    private const OWNER_COMPANY_ID = 'd1000000-0000-0000-0000-000000000003';

    private const UNRELATED_PROJECT_ID = 'd4000000-0000-0000-0000-000000000001';

    private const MISSING_PROJECT_ID = 'd4000000-0000-0000-0000-000000000002';

    private const COMPANY_ADMIN_ID = 'd2000000-0000-0000-0000-000000000004';

    private const TENDER_OPERATOR_ID = 'd2000000-0000-0000-0000-000000000005';

    private const EXPIRY = '2027-10-28T00:00:00+00:00';

    private string $passportTestKeyPath;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-28 12:00:00+00:00');
        $this->passportTestKeyPath = sys_get_temp_dir().'/platform-tender-admin-passport-'.bin2hex(random_bytes(16));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        Company::query()->create([
            'id' => self::PLATFORM_COMPANY_ID,
            'label' => 'Synthetic Platform',
            'company_types' => ['Platform'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => self::COMPANY_ID,
            'label' => 'Synthetic Contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        foreach ([self::PLATFORM_OPERATOR_ID, self::PLATFORM_TARGET_ID, self::PLATFORM_TARGET_TWO_ID] as $accountId) {
            CustomerAccount::query()->create([
                'id' => $accountId,
                'company_id' => self::PLATFORM_COMPANY_ID,
                'label' => 'Synthetic Platform account',
                'status' => 'active',
                'record_version' => 1,
            ]);
        }
        CustomerAccount::query()->create([
            'id' => self::COMPANY_ADMIN_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic ordinary company administrator',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::TENDER_OPERATOR_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic tender operator without Platform settings authority',
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_unauthenticated_actor_cannot_issue_or_revoke_platform_setup_authority(): void
    {
        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertUnauthorized();
        $this->postJson('/api/v1/platform/tender-setup-authorities/d3000000-0000-0000-0000-000000000001:revoke', ['reason' => 'Synthetic revocation reason.'])
            ->assertUnauthorized();

        $this->assertDatabaseCount('scoped_access_grants', 0);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_bootstrap_derived_operator_issues_and_revokes_only_the_exact_platform_setup_permission(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        Passport::actingAs($operator);

        $issue = $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertCreated()
            ->assertJsonPath('data.role_id', 'platform-tender-operations')
            ->assertJsonPath('data.permission_ids', ['tender.setup.manage'])
            ->assertJsonPath('data.scope.kind', 'company')
            ->assertJsonPath('data.scope.company_id', self::PLATFORM_COMPANY_ID);

        $grantId = $issue->json('data.id');
        $grant = ScopedAccessGrant::query()->findOrFail($grantId);
        $this->assertSame(self::PLATFORM_TARGET_ID, $grant->customer_account_id);
        $this->assertSame(self::PLATFORM_COMPANY_ID, $grant->company_id);
        $this->assertSame('platform-tender-operations', $grant->role_id);
        $this->assertSame(['tender.setup.manage'], $grant->permission_ids);
        $this->assertSame([], $grant->context);
        $this->assertSame([
            'phases' => ['Tender'],
            'disciplines' => ['ALL_DISCIPLINES'],
            'recordStates' => ['ALL_RECORD_STATES'],
        ], $grant->restrictions);
        $this->assertSame('company', $grant->scope_kind);
        $this->assertSame(self::PLATFORM_COMPANY_ID, $grant->scope_company_id);
        $this->assertNull($grant->scope_project_id);
        $this->assertNull($grant->scope_tender_id);
        $this->assertNull($grant->scope_contract_id);
        $this->assertSame(self::PLATFORM_OPERATOR_ID, $grant->grantor_customer_account_id);
        $this->assertSame('platform-protected-admin', $grant->issuance_kind);

        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 1);
        $this->assertDatabaseCount('scoped_access_grant_histories', 1);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'identity.platform-tender-setup-authority.issued',
            'aggregate_id' => $grantId,
            'scope_company_id' => self::PLATFORM_COMPANY_ID,
            'scope_project_id' => null,
        ]);

        $this->postJson('/api/v1/platform/tender-setup-authorities/'.$grantId.':revoke', ['reason' => 'Synthetic rotation.'])
            ->assertOk()
            ->assertJsonPath('data.id', $grantId)
            ->assertJsonPath('data.status', 'revoked');

        $this->assertDatabaseHas('scoped_access_grants', [
            'id' => $grantId,
            'status' => 'revoked',
            'record_version' => 2,
        ]);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 2);
        $this->assertDatabaseCount('scoped_access_grant_histories', 2);
        $this->assertDatabaseCount('outbox_messages', 3);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'identity.platform-tender-setup-authority.revoked',
            'aggregate_id' => $grantId,
            'scope_company_id' => self::PLATFORM_COMPANY_ID,
            'scope_project_id' => null,
        ]);
    }

    public function test_platform_tender_setup_authority_cannot_list_or_read_unrelated_owner_project(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        $grant = ScopedAccessGrant::query()
            ->where('customer_account_id', self::PLATFORM_OPERATOR_ID)
            ->sole();

        $this->assertSame('active', $grant->status);
        $this->assertSame(['tender.setup.manage'], $grant->permission_ids);
        $this->assertSame('company', $grant->scope_kind);
        $this->assertSame(self::PLATFORM_COMPANY_ID, $grant->scope_company_id);
        $this->assertSame(0, ScopedAccessGrant::query()
            ->where('customer_account_id', self::PLATFORM_OPERATOR_ID)
            ->where('scope_kind', 'project')
            ->count());

        Company::query()->create([
            'id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Owner',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $projectCreator = User::factory()->create();
        Project::query()->create([
            'id' => self::UNRELATED_PROJECT_ID,
            'label' => 'Synthetic unrelated Owner project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $projectCreator->id,
            'status' => 'fixture-active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
        $this->assertDatabaseHas('projects', [
            'id' => self::UNRELATED_PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
        ]);

        Passport::actingAs($operator);

        $this->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonPath('data', [])
            ->assertJsonPath('page.item_count', 0);

        $inaccessible = $this->getJson('/api/v1/projects/'.self::UNRELATED_PROJECT_ID)->assertNotFound();
        $missing = $this->getJson('/api/v1/projects/'.self::MISSING_PROJECT_ID)->assertNotFound();

        $this->assertSame($missing->json('error'), $inaccessible->json('error'));
    }

    public function test_ordinary_company_administrator_cannot_manage_platform_catalog_authority(): void
    {
        $admin = $this->mapUser(self::COMPANY_ADMIN_ID);
        ScopedAccessGrant::query()->create($this->grantAttributes(
            self::COMPANY_ADMIN_ID,
            self::COMPANY_ID,
            'company-administrator',
            ['company.account.manage'],
            'company',
            self::COMPANY_ID,
        ));
        Passport::actingAs($admin);

        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertForbidden();

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_tender_operator_without_protected_platform_authority_cannot_manage_the_catalog_permission(): void
    {
        $operator = $this->mapUser(self::TENDER_OPERATOR_ID);
        ScopedAccessGrant::query()->create($this->grantAttributes(
            self::TENDER_OPERATOR_ID,
            self::COMPANY_ID,
            'contractor-estimator',
            ['tender.register'],
            'company',
            self::COMPANY_ID,
        ));
        Passport::actingAs($operator);

        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertForbidden();

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_expired_or_revoked_bootstrap_authority_cannot_issue_another_grant(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        $bootstrapGrant = ScopedAccessGrant::query()->where('customer_account_id', self::PLATFORM_OPERATOR_ID)->sole();
        $bootstrapGrant->forceFill(['effective_until' => Carbon::now()->subSecond()])->save();
        Passport::actingAs($operator);

        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertForbidden();

        $bootstrapGrant->forceFill([
            'effective_until' => Carbon::now()->addYear(),
            'status' => 'revoked',
            'revoked_at' => Carbon::now(),
        ])->save();
        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertForbidden();

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_operator_cannot_issue_to_themself_or_an_account_outside_the_same_platform_company(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        Passport::actingAs($operator);

        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_OPERATOR_ID))
            ->assertForbidden();
        $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::COMPANY_ADMIN_ID))
            ->assertNotFound();

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_attempted_scope_or_capability_expansion_is_rejected_without_writes(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        Passport::actingAs($operator);

        $this->postJson('/api/v1/platform/tender-setup-authorities', [
            ...$this->issueBody(self::PLATFORM_TARGET_ID),
            'permission_ids' => ['tender.setup.manage', 'tender.package.publish'],
            'scope_kind' => 'project',
            'scope_project_id' => 'd4000000-0000-0000-0000-000000000001',
        ])->assertUnprocessable();

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_mysql_rejects_platform_tender_setup_grants_with_expanded_permission_or_business_scope(): void
    {
        $this->expectException(QueryException::class);

        DB::table('scoped_access_grants')->insert($this->grantAttributes(
            self::PLATFORM_TARGET_ID,
            self::PLATFORM_COMPANY_ID,
            'platform-tender-operations',
            ['tender.setup.manage', 'tender.package.publish'],
            'company',
            self::PLATFORM_COMPANY_ID,
            'platform-protected-admin',
            self::PLATFORM_OPERATOR_ID,
        ));
    }

    public function test_mysql_rejects_platform_tender_setup_grants_with_project_scope(): void
    {
        $attributes = $this->grantAttributes(
            self::PLATFORM_TARGET_ID,
            self::PLATFORM_COMPANY_ID,
            'platform-tender-operations',
            ['tender.setup.manage'],
            'project',
            self::PLATFORM_COMPANY_ID,
            'platform-protected-admin',
            self::PLATFORM_OPERATOR_ID,
        );
        $attributes['scope_project_id'] = 'd4000000-0000-0000-0000-000000000001';

        $this->expectException(QueryException::class);
        DB::table('scoped_access_grants')->insert($attributes);
    }

    public function test_operator_cannot_revoke_their_own_bootstrap_authority(): void
    {
        $operator = $this->bootstrapAndMapOperator();
        $grantId = ScopedAccessGrant::query()->where('customer_account_id', self::PLATFORM_OPERATOR_ID)->sole()->id;
        Passport::actingAs($operator);

        $this->postJson('/api/v1/platform/tender-setup-authorities/'.$grantId.':revoke', ['reason' => 'Synthetic self-revocation attempt.'])
            ->assertForbidden();

        $this->assertDatabaseHas('scoped_access_grants', ['id' => $grantId, 'status' => 'active', 'record_version' => 1]);
        $this->assertDatabaseCount('platform_tender_setup_admin_audits', 0);
    }

    public function test_platform_setup_history_and_audit_are_rejected_by_mysql_when_mutated_directly(): void
    {
        Passport::actingAs($this->bootstrapAndMapOperator());
        $response = $this->postJson('/api/v1/platform/tender-setup-authorities', $this->issueBody(self::PLATFORM_TARGET_ID))
            ->assertCreated();
        $grantId = $response->json('data.id');
        $historyId = DB::table('scoped_access_grant_histories')->where('scoped_access_grant_id', $grantId)->value('id');
        $auditId = DB::table('platform_tender_setup_admin_audits')->value('id');

        try {
            DB::table('scoped_access_grant_histories')->where('id', $historyId)->update(['change' => 'rewritten']);
            $this->fail('MySQL accepted a direct history update.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
        try {
            DB::table('scoped_access_grant_histories')->where('id', $historyId)->delete();
            $this->fail('MySQL accepted a direct history delete.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }

        try {
            DB::table('platform_tender_setup_admin_audits')->where('id', $auditId)->update(['reason' => 'rewritten']);
            $this->fail('MySQL accepted a direct audit update.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
        try {
            DB::table('platform_tender_setup_admin_audits')->where('id', $auditId)->delete();
            $this->fail('MySQL accepted a direct audit delete.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
    }

    /** @return array<string, mixed> */
    private function issueBody(string $targetAccountId): array
    {
        return [
            'target_customer_account_id' => $targetAccountId,
            'reason' => 'Synthetic Platform operator rotation.',
            'effective_until' => self::EXPIRY,
        ];
    }

    private function bootstrapAndMapOperator(): User
    {
        $exitCode = Artisan::call('identity-access:bootstrap-tender-setup', [
            'customer-account-id' => self::PLATFORM_OPERATOR_ID,
            '--owner-approval-reference' => 'SYNTHETIC-OWNER-APPROVAL',
            '--reason' => 'Synthetic first Platform admin test.',
            '--effective-until' => self::EXPIRY,
        ]);
        $this->assertSame(0, $exitCode, Artisan::output());

        return $this->mapUser(self::PLATFORM_OPERATOR_ID);
    }

    private function mapUser(string $accountId): User
    {
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $accountId,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    /** @param list<string> $permissions
     * @return array<string,mixed>
     */
    private function grantAttributes(
        string $accountId,
        string $companyId,
        string $roleId,
        array $permissions,
        string $scopeKind,
        string $scopeCompanyId,
        string $issuanceKind = 'ordinary',
        ?string $grantorId = null,
    ): array {
        return [
            'id' => (string) Str::uuid(),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode([
                'phases' => ['Tender'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ], JSON_THROW_ON_ERROR),
            'scope_kind' => $scopeKind,
            'scope_company_id' => $scopeCompanyId,
            'scope_project_id' => null,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => Carbon::now()->subMinute(),
            'effective_until' => Carbon::now()->addYear(),
            'grantor_customer_account_id' => $grantorId ?? $accountId,
            'issuance_kind' => $issuanceKind,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'created_at' => Carbon::now(),
            'updated_at' => Carbon::now(),
        ];
    }
}
