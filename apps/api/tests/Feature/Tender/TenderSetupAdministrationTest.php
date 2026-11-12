<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderSetupAdministrationTest extends TestCase
{
    use RefreshDatabase;

    private const PLATFORM_COMPANY_ID = '11000000-0000-0000-0000-000000000001';

    private const PLATFORM_ACCOUNT_ID = '12000000-0000-0000-0000-000000000001';

    private const PROJECT_COMPANY_ID = '13000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '14000000-0000-0000-0000-000000000001';

    private User $operator;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-27 12:00:00');

        Company::query()->create(['id' => self::PLATFORM_COMPANY_ID, 'label' => 'Synthetic Platform', 'company_types' => ['Platform'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::PROJECT_COMPANY_ID, 'label' => 'Synthetic Project Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $this->operator = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::PLATFORM_ACCOUNT_ID, 'company_id' => self::PLATFORM_COMPANY_ID, 'label' => 'Synthetic Platform Operator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::PLATFORM_ACCOUNT_ID, 'user_id' => $this->operator->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Tender Project',
            'owner_company_id' => self::PROJECT_COMPANY_ID,
            'creator_customer_user_id' => $this->operator->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-setup:v1'],
        ]);
        Passport::actingAs($this->operator);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_current_platform_operator_can_create_update_and_retire_a_durable_work_field_without_deleting_it(): void
    {
        $this->grantSetupAuthority();

        $created = $this->postJson('/api/v1/tender-work-fields', ['code' => 'concrete', 'label' => 'Concrete works'], $this->idempotency('create-field'))
            ->assertCreated()
            ->assertJsonPath('data.code', 'concrete');
        $workFieldId = $created->json('data.id');

        $this->patchJson("/api/v1/tender-work-fields/{$workFieldId}", ['code' => 'concrete-works', 'label' => 'Concrete works package'], $this->idempotency('update-field'))
            ->assertOk()
            ->assertJsonPath('data.code', 'concrete-works');
        $this->patchJson("/api/v1/tender-work-fields/{$workFieldId}", ['active' => false], $this->idempotency('retire-field'))
            ->assertOk()
            ->assertJsonPath('data.active', false);

        $this->assertDatabaseHas('tender_work_fields', ['id' => $workFieldId, 'code' => 'concrete-works', 'label' => 'Concrete works package', 'active' => 0]);
        $this->assertDatabaseCount('outbox_messages', 3);
    }

    public function test_tender_setup_denies_if_platform_login_identity_disappears_inside_the_transaction(): void
    {
        $this->grantSetupAuthority();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities') || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PLATFORM_ACCOUNT_ID)->delete();
        });

        $this->postJson('/api/v1/tender-work-fields', ['code' => 'identity-loss', 'label' => 'Should not be created'], $this->idempotency('identity-loss-setup'))
            ->assertForbidden();

        self::assertTrue($mappingRemoved, 'The transaction must re-resolve the Platform login identity.');
        $this->assertDatabaseCount('tender_work_fields', 0);
        $this->assertDatabaseCount('tender_setup_commands', 0);
        $this->assertDatabaseCount('tender_setup_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_tender_setup_denies_if_the_platform_account_changes_company_inside_the_transaction(): void
    {
        $this->grantSetupAuthority();
        $nextPlatformCompanyId = '11000000-0000-0000-0000-000000000002';
        Company::query()->create(['id' => $nextPlatformCompanyId, 'label' => 'Synthetic Replacement Platform', 'company_types' => ['Platform'], 'status' => 'active', 'record_version' => 1]);
        $companyChanged = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$companyChanged, $nextPlatformCompanyId): void {
            if ($companyChanged || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities') || str_starts_with(strtolower(trim($query)), 'delete')) {
                return;
            }

            $companyChanged = true;
            DB::table('customer_accounts')->where('id', self::PLATFORM_ACCOUNT_ID)->update(['company_id' => $nextPlatformCompanyId]);
            DB::table('scoped_access_grants')->where('id', '15000000-0000-0000-0000-000000000001')->update([
                'company_id' => $nextPlatformCompanyId,
                'scope_company_id' => $nextPlatformCompanyId,
            ]);
        });

        $this->postJson('/api/v1/tender-work-fields', ['code' => 'company-remap', 'label' => 'Must not be created'], $this->idempotency('company-remap-setup'))
            ->assertForbidden();

        self::assertTrue($companyChanged, 'The company mapping must change after preflight and before the transactional authority recheck.');
        $this->assertDatabaseCount('tender_work_fields', 0);
        $this->assertDatabaseCount('tender_setup_commands', 0);
        $this->assertDatabaseCount('tender_setup_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_all_setup_mutations_deny_after_platform_identity_disappears_before_receipt_lookup(): void
    {
        $this->grantSetupAuthority();
        $workFieldId = $this->createWorkField();
        $criteria = $this->postJson($this->criteriaVersionsUrl($workFieldId), [
            'standard_document' => ['heading' => 'Synthetic criteria for identity test'],
        ], $this->idempotency('identity-criteria-source'))->assertCreated()->json('data');

        $mutations = [
            'update-work-field' => fn (string $key) => $this->patchJson(
                '/api/v1/tender-work-fields/'.$workFieldId,
                ['label' => 'Must not update'],
                $this->idempotency($key),
            ),
            'create-criteria-version' => fn (string $key) => $this->postJson(
                $this->criteriaVersionsUrl($workFieldId),
                ['standard_document' => ['heading' => 'Must not create']],
                $this->idempotency($key),
            ),
            'activate-criteria-version' => fn (string $key) => $this->putJson(
                $this->criteriaActiveVersionUrl($workFieldId),
                ['criteria_id' => $criteria['id'], 'criteria_version' => $criteria['version']],
                $this->idempotency($key),
            ),
        ];

        foreach ($mutations as $name => $mutation) {
            $before = [
                'work_fields' => DB::table('tender_work_fields')->orderBy('id')->get()->toJson(),
                'criteria_versions' => DB::table('tender_project_field_criteria_versions')->orderBy('project_id')->orderBy('work_field_id')->orderBy('criteria_version')->get()->toJson(),
                'criteria_selections' => DB::table('tender_project_field_criteria')->orderBy('project_id')->orderBy('work_field_id')->get()->toJson(),
                'commands' => DB::table('tender_setup_commands')->count(),
                'audits' => DB::table('tender_setup_audits')->count(),
                'outbox' => DB::table('outbox_messages')->count(),
            ];
            $mappingRemoved = false;
            DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
                if ($mappingRemoved || $connection->transactionLevel() < 2
                    || ! str_contains($query, 'customer_account_login_identities')
                    || str_starts_with(strtolower(trim($query)), 'delete')) {
                    return;
                }

                $mappingRemoved = true;
                DB::table('customer_account_login_identities')->where('customer_account_id', self::PLATFORM_ACCOUNT_ID)->delete();
            });

            $mutation('identity-loss-'.$name)->assertForbidden();
            self::assertTrue($mappingRemoved, 'The '.$name.' command must re-resolve the Platform login identity.');
            self::assertSame($before['work_fields'], DB::table('tender_work_fields')->orderBy('id')->get()->toJson());
            self::assertSame($before['criteria_versions'], DB::table('tender_project_field_criteria_versions')->orderBy('project_id')->orderBy('work_field_id')->orderBy('criteria_version')->get()->toJson());
            self::assertSame($before['criteria_selections'], DB::table('tender_project_field_criteria')->orderBy('project_id')->orderBy('work_field_id')->get()->toJson());
            self::assertSame($before['commands'], DB::table('tender_setup_commands')->count());
            self::assertSame($before['audits'], DB::table('tender_setup_audits')->count());
            self::assertSame($before['outbox'], DB::table('outbox_messages')->count());

            CustomerAccountLoginIdentity::query()->create([
                'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
                'user_id' => $this->operator->id,
            ]);
        }
    }

    public function test_current_platform_operator_can_read_the_complete_work_field_catalog_including_retired_entries(): void
    {
        $this->grantSetupAuthority();
        $active = $this->createWorkField();
        $retired = $this->postJson('/api/v1/tender-work-fields', ['code' => 'legacy', 'label' => 'Legacy works'], $this->idempotency('create-retired-field'))
            ->assertCreated()
            ->json('data.id');
        $this->patchJson("/api/v1/tender-work-fields/{$retired}", ['active' => false], $this->idempotency('retire-field-for-read'))
            ->assertOk();

        $this->getJson('/api/v1/tender-setup/work-fields')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonFragment(['id' => $active, 'code' => 'concrete', 'label' => 'Concrete works', 'active' => true])
            ->assertJsonFragment(['id' => $retired, 'code' => 'legacy', 'label' => 'Legacy works', 'active' => false]);
    }

    public function test_current_platform_operator_can_read_criteria_history_and_active_version_for_only_the_exact_pair(): void
    {
        $this->grantSetupAuthority();
        $workFieldId = $this->createWorkField();
        $first = $this->postJson($this->criteriaVersionsUrl($workFieldId), ['standard_document' => ['heading' => 'Original criteria']], $this->idempotency('read-criteria-one'))
            ->assertCreated();
        $second = $this->postJson($this->criteriaVersionsUrl($workFieldId), ['standard_document' => ['heading' => 'Current criteria']], $this->idempotency('read-criteria-two'))
            ->assertCreated();
        $this->putJson($this->criteriaActiveVersionUrl($workFieldId), ['criteria_id' => $second->json('data.id'), 'criteria_version' => 2], $this->idempotency('select-read-criteria-two'))
            ->assertOk();

        $otherProjectId = '14000000-0000-0000-0000-000000000002';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'Other synthetic Tender Project',
            'owner_company_id' => self::PROJECT_COMPANY_ID,
            'creator_customer_user_id' => $this->operator->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-setup:v1'],
        ]);
        $foreignProjectCriteria = $this->postJson('/api/v1/projects/'.$otherProjectId.'/tender-work-fields/'.$workFieldId.'/criteria-versions', ['standard_document' => ['heading' => 'Other project criteria']], $this->idempotency('read-criteria-other-project'))
            ->assertCreated();

        $this->getJson($this->criteriaVersionsUrl($workFieldId))
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.work_field_id', $workFieldId)
            ->assertJsonPath('data.active_version.criteria_id', $second->json('data.id'))
            ->assertJsonPath('data.active_version.criteria_version', 2)
            ->assertJsonCount(2, 'data.versions')
            ->assertJsonFragment(['id' => $first->json('data.id'), 'version' => 1, 'standard_document' => ['heading' => 'Original criteria'], 'active' => false])
            ->assertJsonFragment(['id' => $second->json('data.id'), 'version' => 2, 'standard_document' => ['heading' => 'Current criteria'], 'active' => true]);

        $this->getJson('/api/v1/projects/'.$otherProjectId.'/tender-work-fields/'.$workFieldId.'/criteria-versions')
            ->assertOk()
            ->assertJsonPath('data.project_id', $otherProjectId)
            ->assertJsonPath('data.work_field_id', $workFieldId)
            ->assertJsonPath('data.active_version', null)
            ->assertJsonCount(1, 'data.versions')
            ->assertJsonFragment(['id' => $foreignProjectCriteria->json('data.id'), 'version' => 3, 'standard_document' => ['heading' => 'Other project criteria'], 'active' => false])
            ->assertJsonMissing(['id' => $first->json('data.id')]);

        $otherWorkFieldId = $this->postJson('/api/v1/tender-work-fields', ['code' => 'steel', 'label' => 'Steel works'], $this->idempotency('read-other-field'))
            ->assertCreated()
            ->json('data.id');
        $this->getJson($this->criteriaVersionsUrl($otherWorkFieldId))
            ->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.work_field_id', $otherWorkFieldId)
            ->assertJsonPath('data.active_version', null)
            ->assertJsonCount(0, 'data.versions')
            ->assertJsonMissingPath('data.versions.0');
    }

    public function test_tender_setup_reads_deny_missing_revoked_wrong_role_and_wrong_scope_authority_without_disclosing_records(): void
    {
        $this->postJson('/api/v1/tender-work-fields', ['code' => 'hidden', 'label' => 'Hidden works'], $this->idempotency('create-hidden-field'))
            ->assertForbidden();
        DB::table('tender_work_fields')->insert(['id' => '16000000-0000-0000-0000-000000000001', 'code' => 'hidden', 'label' => 'Hidden works', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);

        foreach ([
            ['status' => 'revoked'],
            ['role_id' => 'platform-operations-reader'],
            ['role_id' => 'platform-operations-reader', 'scope_company_id' => self::PROJECT_COMPANY_ID],
        ] as $index => $overrides) {
            $this->grantSetupAuthority($overrides);
            $this->getJson('/api/v1/tender-setup/work-fields')
                ->assertForbidden()
                ->assertJsonMissing(['code' => 'hidden']);
            $this->getJson($this->criteriaVersionsUrl('16000000-0000-0000-0000-000000000001'))
                ->assertForbidden()
                ->assertJsonMissing(['code' => 'hidden']);
            ScopedAccessGrant::query()->delete();
        }

        $this->assertDatabaseCount('tender_work_fields', 1);
    }

    public function test_exact_idempotency_replay_preserves_one_mutation_audit_and_outbox_record(): void
    {
        $this->grantSetupAuthority();
        $headers = $this->idempotency('replay-work-field');
        $payload = ['code' => 'concrete', 'label' => 'Concrete works'];

        $created = $this->postJson('/api/v1/tender-work-fields', $payload, $headers)
            ->assertCreated();
        $this->postJson('/api/v1/tender-work-fields', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.id', $created->json('data.id'));
        $this->postJson('/api/v1/tender-work-fields', ['code' => 'concrete', 'label' => 'Changed label'], $headers)
            ->assertConflict()
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $this->assertDatabaseCount('tender_work_fields', 1);
        $this->assertDatabaseCount('tender_setup_commands', 1);
        $this->assertDatabaseCount('tender_setup_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_current_platform_operator_creates_immutable_criteria_versions_and_explicitly_selects_one_for_the_exact_project_and_field(): void
    {
        $this->grantSetupAuthority();
        $workFieldId = $this->createWorkField();

        $first = $this->postJson($this->criteriaVersionsUrl($workFieldId), ['standard_document' => ['heading' => 'Concrete technical criteria', 'items' => [['id' => 'quality', 'text' => 'Submit the operator-supplied quality evidence.']]]], $this->idempotency('create-criteria-one'))
            ->assertCreated()
            ->assertJsonPath('data.version', 1);
        $second = $this->postJson($this->criteriaVersionsUrl($workFieldId), ['standard_document' => ['heading' => 'Concrete revised criteria', 'items' => [['id' => 'quality', 'text' => 'Submit the revised operator-supplied quality evidence.']]]], $this->idempotency('create-criteria-two'))
            ->assertCreated()
            ->assertJsonPath('data.version', 2);

        $this->putJson($this->criteriaActiveVersionUrl($workFieldId), ['criteria_id' => $second->json('data.id'), 'criteria_version' => 2], $this->idempotency('select-criteria-two'))
            ->assertOk()
            ->assertJsonPath('data.criteria_id', $second->json('data.id'));

        $this->assertDatabaseHas('tender_project_field_criteria', ['project_id' => self::PROJECT_ID, 'work_field_id' => $workFieldId, 'criteria_id' => $second->json('data.id'), 'criteria_version' => 2]);
        $this->expectException(QueryException::class);
        DB::table('tender_qualification_criteria_standards')->where('id', $first->json('data.id'))->update(['standard_document' => json_encode(['revised' => true], JSON_THROW_ON_ERROR)]);
    }

    public function test_criteria_version_cannot_be_activated_for_a_different_project_or_work_field_than_the_one_it_was_created_for(): void
    {
        $this->grantSetupAuthority();
        $sourceWorkFieldId = $this->createWorkField();
        $criteria = $this->postJson($this->criteriaVersionsUrl($sourceWorkFieldId), ['standard_document' => ['heading' => 'Concrete criteria']], $this->idempotency('create-source-criteria'))
            ->assertCreated();
        $otherWorkFieldId = $this->postJson('/api/v1/tender-work-fields', ['code' => 'steel', 'label' => 'Steel works'], $this->idempotency('create-other-field'))
            ->assertCreated()
            ->json('data.id');

        $this->putJson($this->criteriaActiveVersionUrl($otherWorkFieldId), ['criteria_id' => $criteria->json('data.id'), 'criteria_version' => $criteria->json('data.version')], $this->idempotency('activate-cross-field-criteria'))
            ->assertUnprocessable();

        $otherProjectId = '14000000-0000-0000-0000-000000000002';
        Project::query()->create([
            'id' => $otherProjectId,
            'label' => 'Other synthetic Tender Project',
            'owner_company_id' => self::PROJECT_COMPANY_ID,
            'creator_customer_user_id' => $this->operator->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-setup:v1'],
        ]);
        $this->putJson('/api/v1/projects/'.$otherProjectId.'/tender-work-fields/'.$sourceWorkFieldId.'/criteria-active-version', ['criteria_id' => $criteria->json('data.id'), 'criteria_version' => $criteria->json('data.version')], $this->idempotency('activate-cross-project-criteria'))
            ->assertUnprocessable();

        $this->assertDatabaseMissing('tender_project_field_criteria', ['project_id' => self::PROJECT_ID, 'work_field_id' => $otherWorkFieldId]);
        $this->assertDatabaseMissing('tender_project_field_criteria', ['project_id' => $otherProjectId, 'work_field_id' => $sourceWorkFieldId]);
    }

    public function test_criteria_version_origin_binding_is_immutable(): void
    {
        $this->grantSetupAuthority();
        $workFieldId = $this->createWorkField();
        $criteria = $this->postJson($this->criteriaVersionsUrl($workFieldId), ['standard_document' => ['heading' => 'Concrete criteria']], $this->idempotency('create-immutable-origin-criteria'))
            ->assertCreated();
        $otherWorkFieldId = $this->postJson('/api/v1/tender-work-fields', ['code' => 'steel', 'label' => 'Steel works'], $this->idempotency('create-immutable-origin-other-field'))
            ->assertCreated()
            ->json('data.id');

        $this->expectException(QueryException::class);
        DB::table('tender_project_field_criteria_versions')
            ->where(['criteria_id' => $criteria->json('data.id'), 'criteria_version' => $criteria->json('data.version')])
            ->update(['work_field_id' => $otherWorkFieldId]);
    }

    public function test_absent_expired_revoked_wrong_role_and_wrong_scope_grants_are_denied_without_writes(): void
    {
        foreach ([
            [],
            ['effective_until' => now()->subMinute()],
            ['status' => 'revoked'],
            ['role_id' => 'platform-operations-reader'],
            ['role_id' => 'platform-operations-reader', 'scope_company_id' => self::PROJECT_COMPANY_ID],
        ] as $overrides) {
            if ($overrides !== []) {
                $this->grantSetupAuthority($overrides);
            }
            $this->postJson('/api/v1/tender-work-fields', ['code' => 'forbidden-'.count($overrides), 'label' => 'Must not persist'], $this->idempotency('forbidden-'.count($overrides)))
                ->assertForbidden()
                ->assertJsonPath('error.code', 'FORBIDDEN')
                ->assertJsonPath('error.retryable', false);
            $this->assertDatabaseCount('tender_work_fields', 0);
            ScopedAccessGrant::query()->delete();
        }
    }

    public function test_exact_tender_setup_grant_from_a_non_platform_company_is_denied_without_writes(): void
    {
        Company::query()->whereKey(self::PLATFORM_COMPANY_ID)->update(['company_types' => ['Client']]);
        try {
            $this->grantSetupAuthority();
            $this->fail('MySQL accepted Tender setup authority for a non-Platform company.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }

        $this->assertDatabaseCount('tender_work_fields', 0);
        $this->assertDatabaseCount('tender_setup_commands', 0);
        $this->assertDatabaseCount('tender_setup_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_catalog_only_platform_grant_never_authorizes_tender_publication_evaluation_award_or_bid_opening(): void
    {
        $this->grantSetupAuthority();
        $authority = $this->app->make(CurrentCustomerAuthority::class);
        self::assertNull($authority->roleForProjectAction($this->operator, 'tender.publish', self::PROJECT_ID, AppointmentRequirement::None, ['owner-procurement-manager'], 'Tender'));

        $access = $this->app->make(ScopedAccessPolicy::class);
        foreach (['tender.prequalification.evaluate', 'tender.award.approve', 'tender.bid.open'] as $permission) {
            self::assertSame([], $access->authorizedRoleIds(new ScopedAccessRequest(
                self::PLATFORM_ACCOUNT_ID,
                $permission,
                ScopedGrantScope::tender(self::PROJECT_ID, '16000000-0000-0000-0000-000000000001'),
                AppointmentRequirement::None,
                now(),
                phase: 'Tender',
                recordState: 'published',
            )));
        }
    }

    private function createWorkField(): string
    {
        return $this->postJson('/api/v1/tender-work-fields', ['code' => 'concrete', 'label' => 'Concrete works'], $this->idempotency('create-criteria-field'))
            ->assertCreated()
            ->json('data.id');
    }

    private function criteriaVersionsUrl(string $workFieldId): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/tender-work-fields/'.$workFieldId.'/criteria-versions';
    }

    /** @return array<string,string> */
    private function idempotency(string $value): array
    {
        return ['Idempotency-Key' => $value];
    }

    private function criteriaActiveVersionUrl(string $workFieldId): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/tender-work-fields/'.$workFieldId.'/criteria-active-version';
    }

    /** @param array{effective_until?: \DateTimeInterface, status?: string, role_id?: string, scope_company_id?: string} $overrides */
    private function grantSetupAuthority(array $overrides = []): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '15000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'company_id' => self::PLATFORM_COMPANY_ID,
            'role_id' => $overrides['role_id'] ?? 'platform-tender-operations',
            'permission_ids' => ($overrides['role_id'] ?? 'platform-tender-operations') === 'platform-tender-operations'
                ? ['tender.setup.manage']
                : ['platform.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => $overrides['scope_company_id'] ?? self::PLATFORM_COMPANY_ID,
            'scope_project_id' => null,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => $overrides['effective_until'] ?? now()->addHour(),
            'grantor_customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'issuance_kind' => 'platform-protected-admin',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => $overrides['status'] ?? 'active',
            'revoked_at' => ($overrides['status'] ?? 'active') === 'revoked' ? now() : null,
        ]);
    }
}
