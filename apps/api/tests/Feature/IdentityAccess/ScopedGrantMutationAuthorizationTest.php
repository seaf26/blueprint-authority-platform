<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\IdentityAccessAudit;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Projects\Models\Project;
use DomainException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ScopedGrantMutationAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '51000000-0000-4000-8000-000000000001';

    private const CONSULTANT_COMPANY_ID = '51000000-0000-4000-8000-000000000002';

    private const CONTRACTOR_COMPANY_ID = '51000000-0000-4000-8000-000000000003';

    private const ACTOR_ACCOUNT_ID = '52000000-0000-4000-8000-000000000001';

    private const DESIGN_ACCOUNT_ID = '52000000-0000-4000-8000-000000000002';

    private const EXECUTION_ACCOUNT_ID = '52000000-0000-4000-8000-000000000003';

    private const CONTRACTOR_ACCOUNT_ID = '52000000-0000-4000-8000-000000000004';

    private const NOMINATOR_ACCOUNT_ID = '52000000-0000-4000-8000-000000000005';

    private const PROJECT_ID = '53000000-0000-4000-8000-000000000001';

    private const TENDER_ID = '54000000-0000-4000-8000-000000000001';

    private const CONTRACT_ID = '55000000-0000-4000-8000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-10-28 10:00:00+00:00');

        foreach ([
            [self::OWNER_COMPANY_ID, 'Synthetic Owner', ['Owner']],
            [self::CONSULTANT_COMPANY_ID, 'Synthetic Consultant', ['Consultant']],
            [self::CONTRACTOR_COMPANY_ID, 'Synthetic Contractor', ['Contractor']],
        ] as [$id, $label, $types]) {
            Company::query()->create([
                'id' => $id,
                'label' => $label,
                'company_types' => $types,
                'status' => 'active',
                'record_version' => 1,
            ]);
        }

        CustomerAccount::query()->create([
            'id' => self::ACTOR_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Current Owner Administrator',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::DESIGN_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Design Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::EXECUTION_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Resident Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'label' => 'Contractor Director',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::NOMINATOR_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Unprivileged Consultant Member',
            'status' => 'active',
            'record_version' => 1,
        ]);

        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Scoped Grant Authority Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:scoped-grant-authority:v1'],
        ]);
        $this->seedTenderAndContractSources();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public function test_issue_uses_one_current_complete_delegation_and_persists_matching_history_audit_and_outbox(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        $grant = $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000001',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        ));

        self::assertDatabaseCount('shared_audit_events', 1);
        $issuedEvent = DB::table('shared_audit_events')->first();
        self::assertNotNull($issuedEvent);
        self::assertSame('identity.access-grant.issued', $issuedEvent->event_type);
        self::assertSame(self::ACTOR_ACCOUNT_ID, $issuedEvent->actor_id);
        self::assertSame(self::OWNER_COMPANY_ID, $issuedEvent->actor_organisation_id);
        self::assertSame('owner-administrator', $issuedEvent->actor_role_reference);
        self::assertSame('192.0.2.44', $issuedEvent->actor_ip_address);
        self::assertSame('project', $issuedEvent->scope_kind);
        self::assertSame(self::OWNER_COMPANY_ID, $issuedEvent->scope_company_id);
        self::assertSame(self::PROJECT_ID, $issuedEvent->scope_project_id);
        self::assertNull($issuedEvent->before_version);
        self::assertSame(1, (int) $issuedEvent->after_version);

        self::assertSame(1, $grant->record_version);
        self::assertDatabaseHas('scoped_access_grant_histories', [
            'scoped_access_grant_id' => $grant->id,
            'change' => 'issued',
            'source_version_before' => 0,
            'source_version_after' => 1,
            'delegation_authority_id' => 'delegation-design',
        ]);

        $audit = IdentityAccessAudit::query()->sole();
        self::assertSame('design staffing for the assigned project', $audit->metadata['reason']);
        self::assertSame(self::ACTOR_ACCOUNT_ID, $audit->metadata['actor_customer_account_id']);
        self::assertSame(self::DESIGN_ACCOUNT_ID, $audit->metadata['target_customer_account_id']);
        self::assertNull($audit->metadata['previous_scope']);
        self::assertSame(1, $audit->metadata['source']['after_version']);

        $payload = json_decode((string) DB::table('outbox_messages')->sole()->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($audit->metadata, $payload['mutation']);
    }

    public function test_narrow_http_route_reduces_permissions_and_keeps_the_existing_scope_context_and_audit_chain(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000031',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read', 'project.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        $this->loginOwnerAdministrator();

        $url = '/api/v1/access-grants/'.$grant->id.':narrow';
        $this->patchJson($url, [
            'expected_record_version' => 1,
            'permission_ids' => ['design.workspace.read'],
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => now()->addMinutes(20)->toIso8601String(),
            'reason' => 'Reduce this Engineer grant to the read-only workspace duty.',
            'scope' => ['kind' => 'project', 'project_id' => self::PROJECT_ID],
        ])->assertUnprocessable();

        $this->patchJson($url, [
            'expected_record_version' => 1,
            'permission_ids' => ['design.workspace.read'],
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => now()->addMinutes(20)->toIso8601String(),
            'reason' => 'Reduce this Engineer grant to the read-only workspace duty.',
        ])->assertOk()
            ->assertJsonPath('data.id', $grant->id)
            ->assertJsonPath('data.permission_ids', ['design.workspace.read'])
            ->assertJsonPath('data.scope.kind', 'project')
            ->assertJsonPath('data.scope.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.context', [])
            ->assertJsonPath('data.restrictions', [
                'phases' => ['ALL_PHASES'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ])
            ->assertJsonPath('data.record_version', 2)
            ->assertJsonPath('data.grant_version', 2);

        self::assertDatabaseCount('scoped_access_grant_histories', 2);
        self::assertDatabaseHas('scoped_access_grant_histories', [
            'scoped_access_grant_id' => $grant->id,
            'change' => 'narrowed',
            'source_version_before' => 1,
            'source_version_after' => 2,
        ]);
        self::assertDatabaseCount('shared_audit_events', 2);
        self::assertDatabaseCount('outbox_messages', 2);
    }

    public function test_issue_http_route_uses_the_authenticated_actor_exact_scope_and_service_authorization(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-http', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-http', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $user = $this->loginOwnerAdministrator();

        $body = [
            'target_account_id' => self::DESIGN_ACCOUNT_ID,
            'role_id' => 'design-discipline-engineer',
            'permission_ids' => ['design.workspace.read'],
            'scope' => ['kind' => 'project', 'project_id' => self::PROJECT_ID],
            'effective_from' => now()->subMinute()->toIso8601String(),
            'effective_until' => now()->addMinutes(30)->toIso8601String(),
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'reason' => 'Issue the nominated project role for the approved Design appointment.',
        ];
        $headers = ['Idempotency-Key' => '56000000-0000-4000-8000-000000000097'];
        $this->postJson('/api/v1/access-grants', $body, $headers)->assertCreated()
            ->assertJsonPath('data.target_account_id', self::DESIGN_ACCOUNT_ID)
            ->assertJsonPath('data.role_id', 'design-discipline-engineer')
            ->assertJsonPath('data.scope.kind', 'project')
            ->assertJsonPath('data.scope.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.permission_ids.0', 'design.workspace.read')
            ->assertJsonPath('data.record_version', 1)
            ->assertHeader('Cache-Control', 'private, no-store');

        self::assertDatabaseCount('scoped_access_grants', 1);
        self::assertDatabaseHas('scoped_access_grant_histories', ['change' => 'issued', 'delegation_authority_id' => 'delegation-design-http']);
        self::assertDatabaseCount('shared_audit_events', 1);
        self::assertDatabaseCount('outbox_messages', 1);

        $this->postJson('/api/v1/access-grants', $body, $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'GRANT_COMMAND_CONFLICT');
        self::assertDatabaseCount('scoped_access_grants', 1);
        self::assertDatabaseCount('shared_audit_events', 1);
        self::assertDatabaseCount('outbox_messages', 1);

        $this->assertDatabaseHas('customer_account_login_identities', [
            'user_id' => $user->id,
            'customer_account_id' => self::ACTOR_ACCOUNT_ID,
        ]);
    }

    public function test_managed_grant_list_requires_current_delegation_and_returns_only_minimal_issued_records(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-managed-list', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-managed-list', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000301',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        ScopedAccessGrant::query()->create([
            'id' => '56000000-0000-4000-8000-000000000302',
            'customer_account_id' => self::DESIGN_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'design-discipline-engineer',
            'permission_ids' => ['design.workspace.read'],
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addMinutes(30),
            'grantor_customer_account_id' => self::NOMINATOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
        $this->getJson('/api/v1/access-grants')->assertUnauthorized();
        $this->loginOwnerAdministrator();

        $this->getJson('/api/v1/access-grants')
            ->assertOk()
            ->assertHeader('Cache-Control', 'private, no-store')
            ->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.id', $grant->id)
            ->assertJsonPath('data.items.0.target_account_id', self::DESIGN_ACCOUNT_ID)
            ->assertJsonPath('data.items.0.record_version', 1)
            ->assertJsonPath('data.items.1.id', '56000000-0000-4000-8000-000000000302')
            ->assertJsonPath('page.next_cursor', null)
            ->assertJsonMissingPath('data.items.0.context')
            ->assertJsonMissingPath('data.items.0.restrictions');
        $this->getJson('/api/v1/access-grants?after=not-a-uuid')->assertUnprocessable();

        DB::table('owner_grant_delegations')
            ->where('id', 'delegation-design-managed-list')
            ->update(['status' => 'revoked']);

        $this->getJson('/api/v1/access-grants')
            ->assertOk()
            ->assertJsonCount(0, 'data.items');
    }

    public function test_managed_grant_list_denies_if_login_identity_disappears_inside_transaction(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-managed-list-identity', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-managed-list-identity', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000303',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        $user = $this->loginOwnerAdministrator();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $user): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('user_id', $user->id)->delete();
        });

        $response = $this->getJson('/api/v1/access-grants');
        $response
            ->assertForbidden()
            ->assertJsonPath('error.code', 'GRANTS_UNAVAILABLE')
            ->assertJsonMissingPath('data.items');

        self::assertTrue($mappingRemoved);
        self::assertStringNotContainsString($grant->id, $response->getContent());
        self::assertDatabaseHas('scoped_access_grants', [
            'id' => $grant->id,
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    public function test_managed_grant_list_denies_if_login_identity_is_remapped_inside_transaction(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-managed-list-remap', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-managed-list-remap', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000304',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        $user = $this->loginOwnerAdministrator();
        $mappingChanged = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingChanged, $user): void {
            if ($mappingChanged || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || str_starts_with(strtolower(trim($query)), 'update')) {
                return;
            }

            $mappingChanged = true;
            DB::table('customer_account_login_identities')
                ->where('user_id', $user->id)
                ->update(['customer_account_id' => self::DESIGN_ACCOUNT_ID]);
        });

        $response = $this->getJson('/api/v1/access-grants');
        $response
            ->assertForbidden()
            ->assertJsonPath('error.code', 'GRANTS_UNAVAILABLE')
            ->assertJsonMissingPath('data.items');

        self::assertTrue($mappingChanged);
        self::assertStringNotContainsString($grant->id, $response->getContent());
        self::assertDatabaseHas('scoped_access_grants', [
            'id' => $grant->id,
            'status' => 'active',
            'record_version' => 1,
        ]);
    }

    public function test_issue_http_route_rejects_scope_replacement_and_unknown_fields(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-http', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-http', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $this->loginOwnerAdministrator();
        $body = [
            'target_account_id' => self::DESIGN_ACCOUNT_ID,
            'role_id' => 'design-discipline-engineer',
            'permission_ids' => ['design.workspace.read'],
            'scope' => ['kind' => 'project', 'project_id' => self::PROJECT_ID],
            'effective_from' => now()->subMinute()->toIso8601String(),
            'effective_until' => now()->addMinutes(30)->toIso8601String(),
            'context' => ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            'restrictions' => ['recordStates' => ['ALL_RECORD_STATES']],
            'reason' => 'Issue the nominated project role for the approved Design appointment.',
        ];

        $headers = ['Idempotency-Key' => '56000000-0000-4000-8000-000000000096'];
        $this->postJson('/api/v1/access-grants', $body)->assertUnprocessable();
        $this->postJson('/api/v1/access-grants', [...$body, 'unexpected' => true], $headers)->assertUnprocessable();
        $this->postJson('/api/v1/access-grants', [...$body, 'scope' => ['kind' => 'project', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID]], $headers)
            ->assertUnprocessable();
        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('shared_audit_events', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_issue_rejects_permissions_outside_the_delegation_allowlist(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation(
            'delegation-design-allowlist',
            self::CONSULTANT_COMPANY_ID,
            'design-discipline-engineer',
            ScopedGrantScope::project(self::PROJECT_ID),
            ['design.workspace.read'],
        );
        $this->seedNomination('nomination-design-allowlist', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000099',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['project.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        )));
        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('shared_audit_events', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_issue_rechecks_the_authenticated_account_mapping_inside_the_transaction(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design-identity', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design-identity', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $user = $this->loginOwnerAdministrator();
        DB::table('customer_account_login_identities')->where('user_id', $user->id)->update(['customer_account_id' => self::DESIGN_ACCOUNT_ID]);

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000098',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
            authenticatedUserId: $user->id,
        )));
        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('shared_audit_events', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_narrow_and_revoke_http_routes_require_authentication_before_mutation(): void
    {
        $grantId = '56000000-0000-4000-8000-000000000032';

        $this->patchJson('/api/v1/access-grants/'.$grantId.':narrow', [
            'expected_record_version' => 1,
            'permission_ids' => ['design.workspace.read'],
            'effective_from' => now()->toIso8601String(),
            'effective_until' => now()->addHour()->toIso8601String(),
            'reason' => 'Unauthenticated requests cannot mutate grants.',
        ])->assertUnauthorized();

        $this->postJson('/api/v1/access-grants/'.$grantId.':revoke', [
            'expected_record_version' => 1,
            'reason' => 'Unauthenticated requests cannot mutate grants.',
        ])->assertUnauthorized();

        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('scoped_access_grant_histories', 0);
        self::assertDatabaseCount('identity_access_audits', 0);
        self::assertDatabaseCount('shared_audit_events', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revoke_http_route_still_works_when_target_account_is_inactive(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000032',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        CustomerAccount::query()->whereKey(self::DESIGN_ACCOUNT_ID)->update(['status' => 'inactive']);
        $this->loginOwnerAdministrator();

        $this->postJson('/api/v1/access-grants/'.$grant->id.':revoke', [
            'expected_record_version' => 1,
            'reason' => 'Remove access after the staff account became inactive.',
        ])->assertOk()
            ->assertJsonPath('data.id', $grant->id)
            ->assertJsonPath('data.status', 'revoked')
            ->assertJsonPath('data.record_version', 2)
            ->assertJsonPath('data.grant_version', 2);

        self::assertDatabaseHas('scoped_access_grant_histories', [
            'scoped_access_grant_id' => $grant->id,
            'change' => 'revoked',
            'source_version_before' => 1,
            'source_version_after' => 2,
        ]);
        self::assertDatabaseCount('shared_audit_events', 2);
        self::assertDatabaseCount('outbox_messages', 2);
    }

    public function test_narrow_http_route_rechecks_the_authenticated_account_mapping_inside_its_transaction(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000033',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read', 'project.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        $user = $this->loginOwnerAdministrator();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $user): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('user_id', $user->id)->delete();
        });

        $this->patchJson('/api/v1/access-grants/'.$grant->id.':narrow', [
            'expected_record_version' => 1,
            'permission_ids' => ['design.workspace.read'],
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => now()->addMinutes(20)->toIso8601String(),
            'reason' => 'Remove project read from this grant.',
        ])->assertNotFound()
            ->assertJsonPath('error.code', 'GRANT_NOT_AVAILABLE');

        self::assertTrue($mappingRemoved);
        self::assertDatabaseHas('customer_account_login_identities', ['user_id' => $user->id, 'customer_account_id' => self::ACTOR_ACCOUNT_ID]);
        self::assertSame(1, (int) DB::table('scoped_access_grants')->where('id', $grant->id)->value('record_version'));
        self::assertDatabaseCount('scoped_access_grant_histories', 1);
        self::assertDatabaseCount('identity_access_audits', 1);
        self::assertDatabaseCount('outbox_messages', 1);
        self::assertDatabaseCount('shared_audit_events', 1);
    }

    public function test_revoke_http_route_rechecks_the_authenticated_account_mapping_inside_its_transaction(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            '56000000-0000-4000-8000-000000000034',
            self::DESIGN_ACCOUNT_ID,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_ID),
        ));
        $user = $this->loginOwnerAdministrator();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $user): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('user_id', $user->id)->delete();
        });

        $this->postJson('/api/v1/access-grants/'.$grant->id.':revoke', [
            'expected_record_version' => 1,
            'reason' => 'Recheck current actor identity before revocation.',
        ])->assertNotFound()
            ->assertJsonPath('error.code', 'GRANT_NOT_AVAILABLE');

        self::assertTrue($mappingRemoved);
        self::assertDatabaseHas('customer_account_login_identities', ['user_id' => $user->id, 'customer_account_id' => self::ACTOR_ACCOUNT_ID]);
        self::assertDatabaseHas('scoped_access_grants', ['id' => $grant->id, 'status' => 'active', 'record_version' => 1]);
        self::assertDatabaseCount('scoped_access_grant_histories', 1);
        self::assertDatabaseCount('identity_access_audits', 1);
        self::assertDatabaseCount('outbox_messages', 1);
        self::assertDatabaseCount('shared_audit_events', 1);
    }

    public function test_issue_fails_closed_without_current_independent_owner_authority_or_target_nomination(): void
    {
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $this->seedForgedOwnerAdministratorGrant();

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000002',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        )));

        $this->seedOwnerAdministrator();
        DB::table('external_staff_nominations')->where('id', 'nomination-design')->update(['status' => 'withdrawn']);

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000003',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        )));

        self::assertDatabaseCount('scoped_access_grants', 1);
        self::assertDatabaseCount('scoped_access_grant_histories', 0);
        self::assertDatabaseCount('identity_access_audits', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_accepted_nomination_by_an_active_member_without_current_nomination_authority_is_denied(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-unprivileged-member', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, self::NOMINATOR_ACCOUNT_ID, false);
        $this->seedDesignAppointment('design-discipline-engineer');

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000011',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        )));

        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('scoped_access_grant_histories', 0);
        self::assertDatabaseCount('identity_access_audits', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_accepted_nomination_by_an_active_member_with_current_nomination_authority_is_authorized(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-authorized-member', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, self::NOMINATOR_ACCOUNT_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000014',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        ));

        self::assertDatabaseCount('scoped_access_grants', 1);
        self::assertDatabaseCount('scoped_access_grant_histories', 1);
        self::assertDatabaseCount('identity_access_audits', 1);
        self::assertDatabaseCount('outbox_messages', 1);
    }

    public function test_scoped_grant_history_rows_reject_database_updates(): void
    {
        $historyId = $this->issueDesignGrantAndHistoryId('56000000-0000-4000-8000-000000000012');

        $this->assertHistoryMutationRejected(fn (): int => DB::table('scoped_access_grant_histories')
            ->where('id', $historyId)
            ->update(['change' => 'tampered']));
    }

    public function test_scoped_grant_history_rows_reject_database_deletes(): void
    {
        $historyId = $this->issueDesignGrantAndHistoryId('56000000-0000-4000-8000-000000000013');

        $this->assertHistoryMutationRejected(fn (): int => DB::table('scoped_access_grant_histories')
            ->where('id', $historyId)
            ->delete());
    }

    public function test_self_grants_and_unsupported_platform_roles_are_denied_without_success_effects(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-owner-ceo', self::OWNER_COMPANY_ID, 'owner-ceo', ScopedGrantScope::company(self::OWNER_COMPANY_ID));
        DB::table('organisation_role_nominations')->insert([
            'id' => 'organisation-nomination-owner-ceo',
            'customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-ceo',
            'status' => 'verified',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000009',
            targetAccountId: self::ACTOR_ACCOUNT_ID,
            roleId: 'owner-ceo',
            permissions: ['project.create'],
            scope: ScopedGrantScope::company(self::OWNER_COMPANY_ID),
        )));

        $this->seedDelegation('delegation-platform', self::CONSULTANT_COMPANY_ID, 'platform-operator', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-platform', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000010',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'platform-operator',
            permissions: ['identity.grant.issue'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        )));

        self::assertDatabaseCount('scoped_access_grants', 0);
        self::assertDatabaseCount('scoped_access_grant_histories', 0);
        self::assertDatabaseCount('identity_access_audits', 0);
        self::assertDatabaseCount('outbox_messages', 0);
    }

    public function test_tender_and_contract_grants_require_their_exact_current_source_relationships(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedNomination('nomination-contractor', self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID);
        $this->seedDelegation('delegation-contractor-tender', self::CONTRACTOR_COMPANY_ID, 'contractor-estimator', ScopedGrantScope::tender(self::PROJECT_ID, self::TENDER_ID));
        $this->seedDelegation('delegation-contractor-contract', self::CONTRACTOR_COMPANY_ID, 'contractor-director', ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID));

        $tenderGrant = $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000004',
            targetAccountId: self::CONTRACTOR_ACCOUNT_ID,
            roleId: 'contractor-estimator',
            permissions: ['tender.bid.prepare'],
            scope: ScopedGrantScope::tender(self::PROJECT_ID, self::TENDER_ID),
        ));
        $contractGrant = $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000005',
            targetAccountId: self::CONTRACTOR_ACCOUNT_ID,
            roleId: 'contractor-director',
            permissions: ['contract.sign'],
            scope: ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
        ));

        self::assertSame('tender', $tenderGrant->scope_kind);
        self::assertSame('contract', $contractGrant->scope_kind);
    }

    public function test_execution_role_requires_its_own_current_execution_appointment_not_a_design_appointment(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-execution', self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer', ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID));
        $this->seedNomination('nomination-execution', self::EXECUTION_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000006',
            targetAccountId: self::EXECUTION_ACCOUNT_ID,
            roleId: 'execution-resident-engineer',
            permissions: ['contract.read'],
            scope: ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
        )));

        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['state' => 'Active']);
        DB::table('execution_appointments')->insert([
            'id' => '57000000-0000-4000-8000-000000000001',
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        self::assertSame('active', $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000007',
            targetAccountId: self::EXECUTION_ACCOUNT_ID,
            roleId: 'execution-resident-engineer',
            permissions: ['contract.read'],
            scope: ScopedGrantScope::contract(self::PROJECT_ID, self::CONTRACT_ID),
        ))->status);
        self::assertDatabaseCount('shared_audit_events', 1);
    }

    public function test_narrow_and_revoke_are_authorized_by_the_current_tuple_and_keep_an_atomic_history(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');
        $grant = $this->service()->issue($this->issueCommand(
            grantId: '56000000-0000-4000-8000-000000000008',
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read', 'project.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        ));

        $narrowed = $this->service()->narrow(new NarrowScopedAccessGrant(
            $grant->id,
            self::ACTOR_ACCOUNT_ID,
            $grant->record_version,
            ['design.workspace.read'],
            $grant->effective_from->addMinute(),
            $grant->effective_until->subMinute(),
            'reduce to the remaining Design duty',
            '192.0.2.44',
        ));
        self::assertSame(['design.workspace.read'], $narrowed->permission_ids);
        self::assertDatabaseCount('shared_audit_events', 2);
        self::assertDatabaseHas('shared_audit_events', [
            'event_type' => 'identity.access-grant.narrowed',
            'actor_ip_address' => '192.0.2.44',
            'record_id' => $grant->id,
            'before_version' => 1,
            'after_version' => 2,
        ]);

        $this->assertMutationDenied(fn (): ScopedAccessGrant => $this->service()->narrow(new NarrowScopedAccessGrant(
            $narrowed->id,
            self::ACTOR_ACCOUNT_ID,
            $narrowed->record_version,
            ['design.workspace.read', 'project.read'],
            $narrowed->effective_from,
            $narrowed->effective_until,
            'attempt to re-expand a current grant',
            '192.0.2.44',
        )));
        self::assertDatabaseCount('identity_access_audits', 2);
        self::assertDatabaseCount('outbox_messages', 2);

        CustomerAccount::query()->whereKey(self::DESIGN_ACCOUNT_ID)->update(['status' => 'inactive']);
        $revoked = $this->service()->revoke(new RevokeScopedAccessGrant(
            $narrowed->id,
            self::ACTOR_ACCOUNT_ID,
            $narrowed->record_version,
            'remove the no-longer-needed grant',
            '192.0.2.44',
        ));
        self::assertSame('revoked', $revoked->status);
        self::assertDatabaseCount('scoped_access_grant_histories', 3);
        self::assertDatabaseCount('identity_access_audits', 3);
        self::assertDatabaseCount('outbox_messages', 3);
        self::assertDatabaseCount('shared_audit_events', 3);
        self::assertDatabaseHas('shared_audit_events', [
            'event_type' => 'identity.access-grant.revoked',
            'actor_ip_address' => '192.0.2.44',
            'record_id' => $grant->id,
            'before_version' => 2,
            'after_version' => 3,
        ]);
    }

    public function test_invalid_audit_actor_ip_rolls_back_the_grant_and_all_committed_effects(): void
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        try {
            $this->service()->issue($this->issueCommand(
                grantId: '56000000-0000-4000-8000-000000000009',
                targetAccountId: self::DESIGN_ACCOUNT_ID,
                roleId: 'design-discipline-engineer',
                permissions: ['design.workspace.read'],
                scope: ScopedGrantScope::project(self::PROJECT_ID),
                actorIpAddress: 'not-an-ip-address',
            ));
            self::fail('An invalid audit actor IP must reject the grant mutation.');
        } catch (\InvalidArgumentException) {
            self::assertDatabaseCount('scoped_access_grants', 0);
            self::assertDatabaseCount('scoped_access_grant_histories', 0);
            self::assertDatabaseCount('identity_access_audits', 0);
            self::assertDatabaseCount('outbox_messages', 0);
            self::assertDatabaseCount('shared_audit_events', 0);
        }
    }

    private function service(): ScopedAccessGrantService
    {
        return $this->app->make(ScopedAccessGrantService::class);
    }

    private function loginOwnerAdministrator(): User
    {
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);
        Passport::actingAs($user);

        return $user;
    }

    private function issueCommand(
        string $grantId,
        string $targetAccountId,
        string $roleId,
        array $permissions,
        ScopedGrantScope $scope,
        string $actorIpAddress = '192.0.2.44',
        ?int $authenticatedUserId = null,
    ): IssueScopedAccessGrant {
        return new IssueScopedAccessGrant(
            $grantId,
            $targetAccountId,
            $roleId,
            $permissions,
            $scope,
            now()->subMinute(),
            now()->addMinutes(30),
            self::ACTOR_ACCOUNT_ID,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'design staffing for the assigned project',
            $actorIpAddress,
            $authenticatedUserId,
        );
    }

    private function seedOwnerAdministrator(): void
    {
        DB::table('owner_administrator_appointments')->insert([
            'id' => '58000000-0000-4000-8000-000000000001',
            'customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'status' => 'active',
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function seedDelegation(string $id, string $targetCompanyId, string $roleId, ScopedGrantScope $scope, ?array $permissionIds = null): void
    {
        $permissionIds ??= match ($roleId) {
            'design-discipline-engineer' => ['design.workspace.read', 'project.read'],
            'owner-ceo' => ['identity.grant.issue', 'project.create'],
            'contractor-estimator' => ['tender.bid.prepare'],
            'contractor-director' => ['contract.sign'],
            'execution-resident-engineer' => ['contract.read'],
            default => [],
        };
        DB::table('owner_grant_delegations')->insert([
            'id' => $id,
            'actor_customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'target_company_id' => $targetCompanyId,
            'target_role_id' => $roleId,
            'permission_ids' => json_encode($permissionIds, JSON_THROW_ON_ERROR),
            'scope_kind' => $scope->kind,
            'scope_company_id' => $scope->companyId,
            'scope_project_id' => $scope->projectId,
            'scope_tender_id' => $scope->tenderId,
            'scope_contract_id' => $scope->contractId,
            'status' => 'active',
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'record_version' => 3,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function seedNomination(
        string $id,
        string $targetAccountId,
        string $targetCompanyId,
        ?string $nominatorAccountId = null,
        bool $withCurrentNominationAuthority = true,
    ): void {
        $nominatorAccountId ??= $targetAccountId;

        DB::table('external_staff_nominations')->insert([
            'id' => $id,
            'nominator_customer_account_id' => $nominatorAccountId,
            'target_customer_account_id' => $targetAccountId,
            'target_company_id' => $targetCompanyId,
            'project_id' => self::PROJECT_ID,
            'status' => 'accepted',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        if ($withCurrentNominationAuthority) {
            DB::table('customer_account_capabilities')->insert([
                'id' => (string) Str::uuid(),
                'customer_account_id' => $nominatorAccountId,
                'company_id' => $targetCompanyId,
                'capability' => 'nominate-own-staff',
                'status' => 'active',
                'effective_from' => now()->subHour(),
                'effective_until' => now()->addHour(),
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function issueDesignGrantAndHistoryId(string $grantId): string
    {
        $this->seedOwnerAdministrator();
        $this->seedDelegation('delegation-design', self::CONSULTANT_COMPANY_ID, 'design-discipline-engineer', ScopedGrantScope::project(self::PROJECT_ID));
        $this->seedNomination('nomination-design', self::DESIGN_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID);
        $this->seedDesignAppointment('design-discipline-engineer');

        $this->service()->issue($this->issueCommand(
            grantId: $grantId,
            targetAccountId: self::DESIGN_ACCOUNT_ID,
            roleId: 'design-discipline-engineer',
            permissions: ['design.workspace.read'],
            scope: ScopedGrantScope::project(self::PROJECT_ID),
        ));

        return (string) DB::table('scoped_access_grant_histories')->sole()->id;
    }

    private function assertHistoryMutationRejected(\Closure $mutation): void
    {
        try {
            $mutation();
            self::fail('Expected the append-only scoped grant history row to reject mutation.');
        } catch (QueryException) {
            self::assertTrue(true);
        }
    }

    private function seedDesignAppointment(string $roleId): void
    {
        DesignAppointment::query()->create([
            'id' => '59000000-0000-4000-8000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'fixture:design-appointment',
            'source_ref' => 'fixture:design-appointment:v1',
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => [$roleId],
            'record_version' => 1,
        ]);
    }

    private function seedForgedOwnerAdministratorGrant(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '56000000-0000-4000-8000-000000000099',
            'customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-administrator',
            'permission_ids' => ['identity.grant.issue'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => self::OWNER_COMPANY_ID,
            'scope_project_id' => null,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function seedTenderAndContractSources(): void
    {
        DB::table('tender_packages')->insert([
            'id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'PKG-001',
            'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender'], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => self::ACTOR_ACCOUNT_ID,
            'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'fixture-scoped-grant-tender',
            'command_fingerprint' => str_repeat('a', 64),
            'issued_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_registrations')->insert([
            'id' => '5a000000-0000-4000-8000-000000000001',
            'tender_package_id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'state' => 'registered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'fixture-scoped-grant-registration',
            'command_fingerprint' => str_repeat('b', 64),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => self::TENDER_ID,
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['fixture:loa'], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '5b000000-0000-4000-8000-000000000001',
            'state' => 'Draft',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'required_handover_ref' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function assertMutationDenied(\Closure $mutation): void
    {
        try {
            $mutation();
            self::fail('Expected the unauthorized scoped-grant mutation to be denied.');
        } catch (DomainException) {
            self::assertTrue(true);
        }
    }
}
