<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ContractSiteHandoverTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = '55000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_COMPANY = '55000000-0000-0000-0000-000000000012';

    private const CONSULTANT_COMPANY = '55000000-0000-0000-0000-000000000013';

    private const PROJECT = '75000000-0000-0000-0000-000000000011';

    private const CONTRACT = '76000000-0000-0000-0000-000000000011';

    private const OWNER_PM = '65000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_SM = '65000000-0000-0000-0000-000000000012';

    private const RESIDENT_ENGINEER = '65000000-0000-0000-0000-000000000013';

    private const OWNER_CEO = '65000000-0000-0000-0000-000000000014';

    /** @var array<string, User> */
    private array $users = [];

    private function setUpAuthorities(): void
    {
        foreach ([
            [self::OWNER_COMPANY, 'Synthetic Owner', ['Client']],
            [self::CONTRACTOR_COMPANY, 'Synthetic Contractor', ['Contractor']],
            [self::CONSULTANT_COMPANY, 'Synthetic Execution Consultant', ['Consultant']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }

        Project::query()->create([
            'id' => self::PROJECT,
            'label' => 'Synthetic handover project',
            'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:handover-project:v1'],
        ]);

        DB::table('contracts')->insert([
            'id' => self::CONTRACT,
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '78000000-0000-0000-0000-000000000011',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000012', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000011',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'business_version' => 2,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('contracts')->insert([
            'id' => '76000000-0000-0000-0000-000000000012',
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '78000000-0000-0000-0000-000000000021',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000021',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000011',
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->createAuthority(self::OWNER_PM, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign', 'contract.read']);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => self::OWNER_PM,
            'company_id' => self::OWNER_COMPANY,
            'role_id' => 'owner-project-manager',
            'permission_ids' => ['project.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_PM,
            'grant_version' => 2,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->createAuthority(self::OWNER_CEO, self::OWNER_COMPANY, 'owner-ceo', ['contract.read', 'contract.completion.configure', 'contract.completion.countersign', 'contract.defect.close']);
        $this->createAuthority(self::CONTRACTOR_SM, self::CONTRACTOR_COMPANY, 'contractor-site-manager', ['contract.handover.sign', 'contract.read', 'contract.defect.correct']);
        $this->createAuthority(self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY, 'execution-resident-engineer', ['contract.handover.create', 'contract.handover.sign', 'contract.read', 'contract.completion.issue', 'contract.defect.report']);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::OWNER_PM);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::CONTRACTOR_SM);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::RESIDENT_ENGINEER);
    }

    public function test_completion_configuration_denies_if_owner_identity_disappears_inside_the_transaction(): void
    {
        $this->setUpAuthorities();
        $owner = $this->users[self::OWNER_CEO];
        $settings = ['expected_configuration_record_version' => 0, 'defects_liability_duration_days' => 30, 'defect_closure_authority_role_id' => 'owner-ceo'];
        $auditCount = DB::table('contract_completion_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $owner): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($owner->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_CEO)->delete();
        });
        Passport::actingAs($owner);

        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, [
            'Idempotency-Key' => '86000000-0000-0000-0000-000000000101',
        ])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during the completion transaction.');
        self::assertSame(0, DB::table('contract_completion_configurations')->where('contract_id', self::CONTRACT)->count());
        self::assertSame(0, DB::table('contract_completion_commands')->where('command_id', '86000000-0000-0000-0000-000000000101')->count());
        self::assertSame($auditCount, DB::table('contract_completion_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_completion_retry_does_not_replay_after_owner_identity_disappears_inside_the_transaction(): void
    {
        $this->setUpAuthorities();
        $owner = $this->users[self::OWNER_CEO];
        $settings = ['expected_configuration_record_version' => 0, 'defects_liability_duration_days' => 30, 'defect_closure_authority_role_id' => 'owner-ceo'];
        Passport::actingAs($owner);
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, [
            'Idempotency-Key' => '86000000-0000-0000-0000-000000000102',
        ])->assertCreated();

        $commandCount = DB::table('contract_completion_commands')->where('contract_id', self::CONTRACT)->count();
        $auditCount = DB::table('contract_completion_audits')->where('contract_id', self::CONTRACT)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', self::CONTRACT)->count();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $owner): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($owner->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_CEO)->delete();
        });

        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, [
            'Idempotency-Key' => '86000000-0000-0000-0000-000000000102',
        ])->assertForbidden()->assertJsonMissingPath('data');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping before replay returns a result.');
        self::assertSame(1, DB::table('contract_completion_configurations')->where('contract_id', self::CONTRACT)->count());
        self::assertSame($commandCount, DB::table('contract_completion_commands')->where('contract_id', self::CONTRACT)->count());
        self::assertSame($auditCount, DB::table('contract_completion_audits')->where('contract_id', self::CONTRACT)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', self::CONTRACT)->count());
    }

    public function test_handover_sign_denies_if_signer_identity_disappears_inside_the_transaction(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest(), [
            'Idempotency-Key' => 'handover-sign-identity-source-create',
        ])->assertCreated()->json('data.ref.record_id');

        $signer = $this->users[self::OWNER_PM];
        $revisionId = DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->value('id');
        $signatureCount = DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count();
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $signer->getAuthIdentifier())
            ->andReturn(self::OWNER_PM, self::OWNER_PM, null);
        Passport::actingAs($signer);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
            'expected_handover_version' => 1,
        ], ['Idempotency-Key' => 'handover-sign-identity-loss-transaction-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertSame(0, DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count());
        self::assertSame($signatureCount, DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count());
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
        self::assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'handover-sign-identity-loss-transaction-001']);
    }

    public function test_practical_completion_and_defect_lifecycle_is_scoped_idempotent_and_append_only(): void
    {
        $this->setUpAuthorities();

        $outOfScopeAccount = '65000000-0000-0000-0000-000000000015';
        $this->createAuthority($outOfScopeAccount, self::OWNER_COMPANY, 'owner-ceo', ['contract.read', 'contract.completion.configure']);
        ScopedAccessGrant::query()->where('customer_account_id', $outOfScopeAccount)->update(['scope_contract_id' => '76000000-0000-0000-0000-000000000012']);
        Passport::actingAs($this->users[$outOfScopeAccount]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')->assertNotFound();

        Passport::actingAs($this->users[self::OWNER_CEO]);
        $settings = ['expected_configuration_record_version' => 0, 'defects_liability_duration_days' => 30, 'defect_closure_authority_role_id' => 'owner-ceo'];
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [...$settings, 'actor_id' => self::OWNER_CEO], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000011'])->assertUnprocessable();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [...$settings])->assertUnprocessable();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings)->assertUnprocessable();
        $settingsKey = '86000000-0000-0000-0000-000000000001';
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, ['Idempotency-Key' => $settingsKey])->assertCreated();
        ScopedAccessGrant::query()->where('customer_account_id', self::OWNER_CEO)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, ['Idempotency-Key' => $settingsKey])->assertForbidden();
        ScopedAccessGrant::query()->where('customer_account_id', self::OWNER_CEO)->update(['status' => 'active', 'revoked_at' => null]);
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, ['Idempotency-Key' => $settingsKey])->assertOk();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [...$settings, 'defects_liability_duration_days' => 31], ['Idempotency-Key' => $settingsKey])->assertConflict();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, ['Idempotency-Key' => '86000000-0000-0000-0000-000000000015'])->assertConflict();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')->assertOk()
            ->assertJsonPath('data.configuration.record_version', 1)
            ->assertJsonPath('data.configuration.defects_liability_duration_days', 30);
        self::assertSame(1, DB::table('contract_completion_commands')->where('contract_id', self::CONTRACT)->where('action', 'configure')->count());

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', $settings, ['Idempotency-Key' => '86000000-0000-0000-0000-000000000010'])->assertForbidden();
        $certificate = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates', [
            'expected_contract_record_version' => 1,
            'effective_date' => now()->toDateString(),
            'outstanding_items' => ['Complete the lobby paint touch-up'],
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000002'])->assertCreated()
            ->assertJsonPath('data.effective', false);
        $certificateId = $certificate->json('data.certificate_id');
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects', [
            'certificate_id' => $certificateId,
            'certificate_version' => 1,
            'description' => 'Must not enter DLP before countersign',
            'responsible_party_reference' => self::CONTRACTOR_COMPANY,
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000012'])->assertUnprocessable();

        Passport::actingAs($this->users[self::OWNER_CEO]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates/'.$certificateId.'/commands:countersign', [
            'certificate_version' => 2,
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000003'])->assertConflict();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates/'.$certificateId.'/commands:countersign', [
            'certificate_version' => 1,
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000004'])->assertCreated()
            ->assertJsonPath('data.effective', true);

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $reported = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects', [
            'certificate_id' => $certificateId,
            'certificate_version' => 1,
            'description' => 'Hairline crack at lobby wall',
            'responsible_party_reference' => self::CONTRACTOR_COMPANY,
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000005'])->assertCreated();
        $defectId = $reported->json('data.defect_id');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.$defectId.'/commands:decide-closure', [
            'decision' => 'accept', 'reason' => 'Attempted by non-authority',
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000006'])->assertForbidden();

        Passport::actingAs($this->users[self::CONTRACTOR_SM]);
        $correctionBody = [
            'correction' => 'Filled and repainted', 'evidence_file_version_ids' => [],
        ];
        $correctionKey = '86000000-0000-0000-0000-000000000007';
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.$defectId.'/commands:record-correction', $correctionBody, ['Idempotency-Key' => $correctionKey])->assertCreated();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.$defectId.'/commands:record-correction', $correctionBody, ['Idempotency-Key' => $correctionKey])->assertOk();

        Passport::actingAs($this->users[self::OWNER_CEO]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.$defectId.'/commands:decide-closure', [
            'decision' => 'reject', 'reason' => 'Finish still visible',
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000008'])->assertCreated();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')->assertOk()
            ->assertJsonPath('data.defects.0.status', 'open')
            ->assertJsonCount(1, 'data.defects.0.corrections')
            ->assertJsonCount(1, 'data.defects.0.closure_decisions');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.$defectId.'/commands:decide-closure', [
            'decision' => 'accept', 'reason' => 'Correction reviewed',
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000009'])->assertCreated();

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')
            ->assertOk()
            ->assertJsonPath('data.certificate.effective', true)
            ->assertJsonPath('data.defects.0.status', 'closed')
            ->assertJsonCount(1, 'data.defects.0.corrections')
            ->assertJsonCount(2, 'data.defects.0.closure_decisions');
        self::assertSame(7, DB::table('contract_completion_commands')->where('contract_id', self::CONTRACT)->count());
        self::assertSame(7, DB::table('outbox_messages')->where('aggregate_id', self::CONTRACT)->where('event_type', 'like', 'contracts.completion.%')->count());
        self::assertSame(7, DB::table('contract_completion_audits')->where('contract_id', self::CONTRACT)->count());
        $reportAudit = DB::table('contract_completion_audits')->where('action', 'contracts.completion.report')->first();
        self::assertSame(self::RESIDENT_ENGINEER, $reportAudit->actor_customer_account_id);
        self::assertSame(self::CONSULTANT_COMPANY, $reportAudit->company_id);
        self::assertSame('execution-resident-engineer', $reportAudit->role_reference);
        self::assertSame($defectId, $reportAudit->record_id);
        self::assertSame(1, DB::table('outbox_messages')->where('event_id', $reportAudit->event_id)->count());
        self::assertStringNotContainsString('Hairline crack at lobby wall', $reportAudit->source_facts);

        $immutableRows = [
            ['contract_completion_certificates', 'id', $certificateId, 'effective_date', now()->toDateString()],
            ['contract_completion_certificate_approvals', 'certificate_id', $certificateId, 'approved_at', now()],
            ['contract_defect_corrections', 'defect_id', $defectId, 'correction', 'revised correction'],
            ['contract_defect_closure_decisions', 'defect_id', $defectId, 'reason', 'revised reason'],
            ['contract_completion_commands', 'command_id', $settingsKey, 'action', 'revised action'],
            ['contract_completion_audits', 'event_id', $reportAudit->event_id, 'action', 'revised action'],
        ];
        foreach ($immutableRows as [$table, $lookup, $value, $column, $replacement]) {
            $this->assertDatabaseMutationRejected(fn () => DB::table($table)->where($lookup, $value)->update([$column => $replacement]));
            $this->assertDatabaseMutationRejected(fn () => DB::table($table)->where($lookup, $value)->delete());
        }
    }

    public function test_defect_reporting_fails_closed_after_configured_dlp_end_date(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::OWNER_CEO]);
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [
            'expected_configuration_record_version' => 0,
            'defects_liability_duration_days' => 30,
            'defect_closure_authority_role_id' => 'owner-ceo',
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000020'])->assertCreated();

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $issued = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates', [
            'expected_contract_record_version' => 1,
            'effective_date' => now()->subDays(60)->toDateString(),
            'outstanding_items' => [],
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000021'])->assertCreated();
        $certificateId = $issued->json('data.certificate_id');

        Passport::actingAs($this->users[self::OWNER_CEO]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates/'.$certificateId.'/commands:countersign', [
            'certificate_version' => 1,
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000022'])->assertCreated();

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects', [
            'certificate_id' => $certificateId,
            'certificate_version' => 1,
            'description' => 'Reported after the configured DLP end date',
            'responsible_party_reference' => self::CONTRACTOR_COMPANY,
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '86000000-0000-0000-0000-000000000023'])->assertConflict();
        self::assertSame(0, DB::table('contract_defects')->where('contract_id', self::CONTRACT)->count());
    }

    public function test_handover_record_stays_locked_while_signature_policy_is_unavailable(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $created = $this->withHeader('Idempotency-Key', 'handover-create-1')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', [
            'expected_contract_record_version' => 1,
            'contract_business_version' => 2,
            'effective_date' => '2026-10-26',
            'inspection_date' => '2026-10-25',
            'site_conditions' => 'Access and boundary inspected.',
            'constraints' => 'North access requires a permit.',
            'observations' => 'Temporary fencing is in place.',
            'designated_owner_project_manager_id' => self::OWNER_PM,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_SM,
        ])->assertCreated()
            ->assertJsonPath('data.state', 'pending')
            ->assertJsonPath('data.missing_roles', ['owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer'])
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.programme_status', 'PendingApproval');

        $handoverId = $created->json('data.ref.record_id');

        Passport::actingAs($this->users[self::OWNER_PM]);
        $handoverRead = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover');
        self::assertSame(200, $handoverRead->status(), json_encode($handoverRead->json(), JSON_THROW_ON_ERROR));
        $handoverRead
            ->assertJsonPath('data.contract_record_version', 2)
            ->assertJsonPath('data.handover.id', $handoverId)
            ->assertJsonPath('data.handover.business_version', 1)
            ->assertJsonPath('data.handover.designated_resident_engineer_id', self::RESIDENT_ENGINEER)
            ->assertJsonPath('data.handover.signatures', [])
            ->assertJsonPath('data.handover.attachment_ready', false);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/contracts')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.contract_id', self::CONTRACT)
            ->assertJsonPath('data.0.site_activation', 'Locked');

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $replayed = $this->withHeader('Idempotency-Key', 'handover-create-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertOk();
        self::assertSame($handoverId, $replayed->json('data.ref.record_id'));

        $changed = $this->handoverRequest();
        $changed['observations'] = 'Changed input cannot reuse the original command key.';
        $this->withHeader('Idempotency-Key', 'handover-create-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $changed)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $secondHandover = $this->handoverRequest();
        $secondHandover['expected_contract_record_version'] = 2;
        $this->withHeader('Idempotency-Key', 'second-handover')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $secondHandover)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'HANDOVER_REVISION_REQUIRED');

        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('signoff-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'handover-create-signoff-evidence'])->assertCreated();

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $response = $this->withHeader('Idempotency-Key', 'handover-sign-'.($index + 1))->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        }

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')
            ->assertOk()
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonCount(0, 'data.handover.signatures');

        $this->assertDatabaseHas('contracts', [
            'id' => self::CONTRACT,
            'site_activation' => 'Locked',
            'programme_status' => 'PendingApproval',
        ]);
        $acceptedLoaRef = json_decode((string) DB::table('contracts')->where('id', self::CONTRACT)->value('accepted_loa_ref'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('tender.loa', $acceptedLoaRef['recordType']);
        self::assertSame('78000000-0000-0000-0000-000000000012', $acceptedLoaRef['recordId']);
        self::assertSame(1, $acceptedLoaRef['businessVersion']);
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        $requiredRef = DB::table('contracts')->where('id', self::CONTRACT)->value('required_handover_ref');
        self::assertSame(['recordId' => $handoverId, 'recordType' => 'site-handover', 'businessVersion' => 1], json_decode($requiredRef, true, 512, JSON_THROW_ON_ERROR));

        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();
        ScopedAccessGrant::query()->where('customer_account_id', self::RESIDENT_ENGINEER)
            ->where('role_id', 'execution-resident-engineer')
            ->update(['status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => []]);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->withHeader('Idempotency-Key', 'handover-create-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND'); // a consultant with no current execution role is concealed (PL-04)
        self::assertSame(1, DB::table('contract_site_handover_commands')->where('command_id', 'handover-create-1')->count());
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
    }

    public function test_handover_signature_and_site_activation_remain_unavailable_without_approved_signature_policy(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'policy-gated-handover-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()
            ->json('data.ref.record_id');

        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('policy-gated-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'policy-gated-handover-evidence'])->assertCreated();

        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'policy-gated-handover-sign')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');

        $this->assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'policy-gated-handover-sign']);
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    public function test_scoped_field_documents_return_only_current_approved_site_drawings_with_exact_source_pins(): void
    {
        $this->setUpAuthorities();
        // Design owns its approval state; through its published reader only the exact
        // pin of drawing ...011 is the current approved source.
        $this->mock(ApprovedDesignRevisionReader::class)->shouldReceive('findCurrentApproved')
            ->andReturnUsing(static fn (string $projectId, string $drawingId, string $revisionId, int $businessVersion, string $fileVersionId): ?ApprovedDesignRevisionSnapshot => [$drawingId, $revisionId, $businessVersion, $fileVersionId] === ['87000000-0000-0000-0000-000000000011', '88000000-0000-0000-0000-000000000011', 4, '89000000-0000-0000-0000-000000000011']
                ? new ApprovedDesignRevisionSnapshot($projectId, $drawingId, $revisionId, $businessVersion, 'structural', $fileVersionId, [], null, '65000000-0000-0000-0000-000000000099')
                : null);
        DB::table('site_contractor_drawings')->insert([
            [
                'id' => '86000000-0000-0000-0000-000000000011',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 2,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000011',
                'design_revision_id' => '88000000-0000-0000-0000-000000000011',
                'design_revision_business_version' => 4,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000011',
                'file_version_id' => '90000000-0000-0000-0000-000000000011',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-11',
                'title' => 'Approved structural field drawing',
                'status' => 'approved-for-field',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'review_reason' => 'Approved for field use.',
                'submitted_at' => now(),
                'reviewed_at' => now(),
                'business_version' => 2,
                'record_version' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000012',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 2,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000012',
                'design_revision_id' => '88000000-0000-0000-0000-000000000012',
                'design_revision_business_version' => 4,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000012',
                'file_version_id' => '90000000-0000-0000-0000-000000000012',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-12',
                'title' => 'Submitted only',
                'status' => 'submitted',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => null,
                'review_reason' => null,
                'submitted_at' => now(),
                'reviewed_at' => null,
                'business_version' => 1,
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000013',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 1,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000013',
                'design_revision_id' => '88000000-0000-0000-0000-000000000013',
                'design_revision_business_version' => 3,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000013',
                'file_version_id' => '90000000-0000-0000-0000-000000000013',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-13',
                'title' => 'Superseded contract version',
                'status' => 'approved-for-field',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'review_reason' => 'Approved for field use.',
                'submitted_at' => now(),
                'reviewed_at' => now(),
                'business_version' => 2,
                'record_version' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        Passport::actingAs($this->users[self::OWNER_PM]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')
            ->assertOk()
            ->assertJsonPath('programme_status', 'PendingApproval')
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.discipline', 'structural')
            ->assertJsonPath('data.0.shop_revision', [
                'record_type' => 'shop-drawing',
                'record_id' => '86000000-0000-0000-0000-000000000011',
                'business_version' => 2,
            ])
            ->assertJsonPath('data.0.design_revision', [
                'record_type' => 'design.drawing-revision',
                'record_id' => '88000000-0000-0000-0000-000000000011',
                'business_version' => 4,
            ])
            ->assertJsonPath('data.0.design_revision_id', '88000000-0000-0000-0000-000000000011')
            ->assertJsonPath('data.0.file_version_id', '90000000-0000-0000-0000-000000000011')
            ->assertJsonPath('data.0.field_eligible', true);
    }

    public function test_handovers_cannot_be_created_for_an_inactive_contract_or_by_an_unappointed_resident_engineer(): void
    {
        $this->setUpAuthorities();
        DB::table('contracts')->where('id', self::CONTRACT)->update(['state' => 'Draft']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'inactive-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertNotFound();

        DB::table('contracts')->where('id', self::CONTRACT)->update(['state' => 'Active']);
        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'owner-cannot-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertForbidden();

        DB::table('execution_appointments')->where('contract_id', self::CONTRACT)->update(['status' => 'revoked']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'unappointed-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertNotFound();

        $this->assertDatabaseCount('contract_site_handover_revisions', 0);
    }

    public function test_malformed_accepted_loa_reference_cannot_start_or_unlock_a_handover(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'valid-accepted-loa-handover')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()
            ->json('data.ref.record_id');
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('accepted-loa-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'accepted-loa-handover-evidence'])->assertCreated();
        foreach ([self::OWNER_PM, self::CONTRACTOR_SM] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $this->withHeader('Idempotency-Key', 'accepted-loa-before-malformed-'.$index)
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                    'expected_handover_version' => 1,
                ])->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        }

        DB::table('contracts')->where('id', self::CONTRACT)->update([
            'accepted_loa_ref' => json_encode([
                'recordType' => 'tender.loa',
                'recordId' => '78000000-0000-0000-0000-000000000012',
                'businessVersion' => 0,
            ], JSON_THROW_ON_ERROR),
        ]);

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'missing-accepted-loa-handover')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'ACCEPTED_LOA_UNAVAILABLE');

        $this->withHeader('Idempotency-Key', 'malformed-accepted-loa-final-signature')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])->assertStatus(503)
            ->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');

        $this->assertDatabaseCount('contract_site_handover_revisions', 1);
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        $this->assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'missing-accepted-loa-handover']);
        $this->assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'malformed-accepted-loa-final-signature']);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked', 'record_version' => 3]);
    }

    public function test_unrecognized_accepted_loa_record_type_cannot_start_a_handover(): void
    {
        $this->setUpAuthorities();
        DB::table('contracts')->where('id', self::CONTRACT)->update([
            'accepted_loa_ref' => json_encode([
                'recordType' => 'unrelated.record',
                'recordId' => '78000000-0000-0000-0000-000000000012',
                'businessVersion' => 1,
            ], JSON_THROW_ON_ERROR),
        ]);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'unrecognized-accepted-loa-handover')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'ACCEPTED_LOA_UNAVAILABLE');

        self::assertDatabaseCount('contract_site_handover_revisions', 0);
        self::assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'unrecognized-accepted-loa-handover']);
    }

    public function test_only_the_current_resident_engineer_can_read_active_exact_contract_eligible_signers(): void
    {
        $this->setUpAuthorities();
        $expiredOwner = '65000000-0000-0000-0000-000000000030';
        $inactiveContractor = '65000000-0000-0000-0000-000000000031';
        $wrongContractOwner = '65000000-0000-0000-0000-000000000032';
        $wrongCompanyOwner = '65000000-0000-0000-0000-000000000033';
        $this->createAuthority($expiredOwner, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        $this->createAuthority($inactiveContractor, self::CONTRACTOR_COMPANY, 'contractor-site-manager', ['contract.handover.sign']);
        $this->createAuthority($wrongContractOwner, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        $this->createAuthority($wrongCompanyOwner, self::CONTRACTOR_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        ScopedAccessGrant::query()->where('customer_account_id', $expiredOwner)->update(['effective_until' => now()->subMinute()]);
        CustomerAccount::query()->where('id', $inactiveContractor)->update(['status' => 'inactive']);
        ScopedAccessGrant::query()->where('customer_account_id', $wrongContractOwner)->update([
            'scope_contract_id' => '76000000-0000-0000-0000-000000000012',
        ]);

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $response = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')->assertOk();

        $response
            ->assertJsonPath('data.owner_project_managers.0.account_id', self::OWNER_PM)
            ->assertJsonPath('data.owner_project_managers.0.label', 'owner-project-manager')
            ->assertJsonPath('data.contractor_site_managers.0.account_id', self::CONTRACTOR_SM)
            ->assertJsonPath('data.contractor_site_managers.0.label', 'contractor-site-manager')
            ->assertJsonMissingPath('data.owner_project_managers.0.company_id')
            ->assertJsonMissingPath('data.owner_project_managers.0.permission_ids');
        self::assertCount(1, $response->json('data.owner_project_managers'));
        self::assertCount(1, $response->json('data.contractor_site_managers'));

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')->assertForbidden();

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_SM)->update(['status' => 'revoked']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')
            ->assertOk()
            ->assertJsonCount(0, 'data.contractor_site_managers');
    }

    public function test_a_signer_cannot_sign_for_another_party_or_repeat_a_signature(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handover = $this->withHeader('Idempotency-Key', 'duplicate-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())->assertCreated()->json('data.ref.record_id');
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handover.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('repeat-sign-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'repeat-sign-evidence'])->assertCreated();

        $this->withHeader('Idempotency-Key', 're-sign-1')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handover.'/commands:sign', ['expected_handover_version' => 1])
            ->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        $this->withHeader('Idempotency-Key', 're-sign-2')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handover.'/commands:sign', ['expected_handover_version' => 1])
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');

        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    public function test_revoked_handover_signer_is_forbidden_without_command_or_signature_side_effects(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'revoked-sign-handover-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()
            ->json('data.ref.record_id');
        $revisionId = DB::table('contract_site_handover_revisions')
            ->where('handover_id', $handoverId)
            ->where('business_version', 1)
            ->value('id');

        $signatureCount = DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count();
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();
        $contractRecordVersion = DB::table('contracts')->where('id', self::CONTRACT)->value('record_version');

        self::assertSame(1, DB::table('scoped_access_grants')
            ->where('customer_account_id', self::OWNER_PM)
            ->where('scope_kind', 'contract')
            ->where('scope_contract_id', self::CONTRACT)
            ->update(['status' => 'revoked', 'revoked_at' => now()]));

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'revoked-owner-sign-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])
            ->assertForbidden();

        $this->assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'revoked-owner-sign-1']);
        self::assertSame($signatureCount, DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count());
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
        self::assertSame($contractRecordVersion, DB::table('contracts')->where('id', self::CONTRACT)->value('record_version'));
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    public function test_resident_engineer_uploads_exact_contract_scoped_handover_attachment_idempotently(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'attachment-handover-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');

        $file = UploadedFile::fake()->createWithContent('site-condition-photo.txt', 'approved synthetic attachment bytes');
        $first = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => $file,
        ], ['Idempotency-Key' => 'handover-attachment-001'])->assertCreated()
            ->assertJsonMissingPath('data.object_version_id')
            ->assertJsonMissingPath('data.checksum_sha256');
        $fileVersionId = $first->json('data.file_version_id');

        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $fileVersionId,
            'project_id' => self::PROJECT,
            'scope_contract_id' => self::CONTRACT,
            'owning_record_type' => 'site-handover',
            'owning_record_id' => $handoverId,
            'owning_business_version' => 1,
        ]);
        $this->assertDatabaseHas('contract_site_handover_attachments', [
            'handover_id' => $handoverId,
            'business_version' => 1,
            'file_version_id' => $fileVersionId,
        ]);
        DB::table('contract_completion_certificates')->insert([
            'id' => '76000000-0000-0000-0000-000000000091',
            'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT,
            'certificate_version' => 1,
            'contract_record_version' => 1,
            'effective_date' => now()->toDateString(),
            'outstanding_items' => json_encode([], JSON_THROW_ON_ERROR),
            'evidence_file_version_ids' => json_encode([$fileVersionId], JSON_THROW_ON_ERROR),
            'issuer_customer_account_id' => self::RESIDENT_ENGINEER,
            'issuer_role_reference' => 'execution-resident-engineer',
            'issued_at' => now(),
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'aggregate_type' => 'contract.site-handover',
            'aggregate_id' => $handoverId,
            'event_type' => 'contracts.site-handover.attachment-added',
        ]);
        $attachmentEvent = json_decode((string) DB::table('outbox_messages')
            ->where('aggregate_type', 'contract.site-handover')
            ->where('aggregate_id', $handoverId)
            ->where('event_type', 'contracts.site-handover.attachment-added')
            ->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame([$fileVersionId], array_column($attachmentEvent['evidenceRefs'], 'fileVersionId'));
        self::assertSame('site-handover', $attachmentEvent['evidenceRefs'][0]['owningBusinessVersion']['recordType']);
        self::assertSame($handoverId, $attachmentEvent['evidenceRefs'][0]['owningBusinessVersion']['recordId']);
        self::assertSame(1, $attachmentEvent['evidenceRefs'][0]['owningBusinessVersion']['businessVersion']);
        self::assertSame(self::CONTRACT, $attachmentEvent['evidenceRefs'][0]['scope']['contractId']);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.attachments.0.file_version_id', $fileVersionId)
            ->assertJsonPath('data.handover.attachments.0.filename', 'site-condition-photo.txt')
            ->assertJsonMissingPath('data.handover.attachments.0.object_version_id')
            ->assertJsonMissingPath('data.handover.attachments.0.checksum_sha256');

        $contentPath = '/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/versions/1/attachments/'.$fileVersionId.'/content';
        $download = $this->get($contentPath)->assertOk()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        self::assertSame('approved synthetic attachment bytes', $download->streamedContent());
        $completionEvidence = $this->get('/api/v1/contracts/'.self::CONTRACT.'/completion/evidence/'.$fileVersionId.'/content')
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        self::assertSame('approved synthetic attachment bytes', $completionEvidence->streamedContent());
        self::assertSame(2, DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->count());
        $completionAuditCount = DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->count();
        $startedAuditCount = DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->where('event_type', 'started')->count();
        $completedAuditCount = DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->where('event_type', 'completed')->count();
        self::assertSame('', $this->call('HEAD', '/api/v1/contracts/'.self::CONTRACT.'/completion/evidence/'.$fileVersionId.'/content')->assertOk()->streamedContent());
        self::assertSame($completionAuditCount + 1, DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->count());
        self::assertSame($startedAuditCount + 1, DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->where('event_type', 'started')->count());
        self::assertSame($completedAuditCount, DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->where('event_type', 'completed')->count());
        $completionAuditCount++;
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/completion/evidence/79000000-0000-0000-0000-000000000099/content')->assertNotFound();
        $this->get('/api/v1/contracts/76000000-0000-0000-0000-000000000098/completion/evidence/'.$fileVersionId.'/content')->assertNotFound();
        self::assertSame($completionAuditCount, DB::table('contract_completion_evidence_download_audits')->where('contract_id', self::CONTRACT)->count());
        $deliveryAuditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        self::assertSame(2, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)
            ->whereIn('action', ['contracts.site-handover.attachment-download-started', 'contracts.site-handover.attachment-download-completed'])->count());
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/versions/2/attachments/'.$fileVersionId.'/content')->assertNotFound();
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/65000000-0000-0000-0000-000000000098/versions/1/attachments/'.$fileVersionId.'/content')->assertNotFound();
        $this->get('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/versions/1/attachments/65000000-0000-0000-0000-000000000099/content')->assertNotFound();
        $this->get('/api/v1/contracts/76000000-0000-0000-0000-000000000012/site-handovers/'.$handoverId.'/versions/1/attachments/'.$fileVersionId.'/content')->assertNotFound();
        self::assertSame($deliveryAuditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $resident = $this->users[self::RESIDENT_ENGINEER];
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $resident->getAuthIdentifier())
            ->andReturn(self::RESIDENT_ENGINEER, self::RESIDENT_ENGINEER, null);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('site-condition-photo.txt', 'approved synthetic attachment bytes'),
        ], ['Idempotency-Key' => 'handover-attachment-001'])->assertForbidden();
        self::assertSame(1, DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->count());
        self::assertSame(1, DB::table('contract_site_handover_attachments')->where('handover_id', $handoverId)->where('file_version_id', $fileVersionId)->count());
        $this->assertDatabaseCount('contract_site_handover_attachments', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);
        // End the simulated identity loss: later requests resolve accounts normally.
        $this->app->forgetInstance(CustomerAccountLoginIdentityRepository::class);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'handover-attachment-first-signature')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('late.txt', 'must be rejected'),
        ], ['Idempotency-Key' => 'handover-attachment-after-sign'])->assertCreated(); // signing is policy-gated, so the handover stays open to new evidence

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('unauthorized.txt', 'not accepted'),
        ], ['Idempotency-Key' => 'handover-attachment-denied'])->assertForbidden();
        $this->assertDatabaseCount('contract_site_handover_attachments', 2);

        DB::table('scoped_access_grants')->where('customer_account_id', self::OWNER_PM)
            ->where('scope_kind', 'contract')->where('scope_contract_id', self::CONTRACT)
            ->whereJsonContains('permission_ids', 'contract.read')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);
        Passport::actingAs($this->users[self::OWNER_PM]);
        $auditCountAfterRevocation = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $this->get($contentPath)->assertNotFound();
        self::assertSame($auditCountAfterRevocation, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
    }

    public function test_signoff_readiness_requires_an_exact_current_contract_scoped_attachment_and_keeps_history_immutable(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'm05-evidence-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');
        $revisionId = DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->value('id');
        $revisionSnapshot = DB::table('contract_site_handover_revisions')->where('id', $revisionId)->first();
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.attachment_ready', false);
        $this->withHeader('Idempotency-Key', 'm05-evidence-no-attachment-sign')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', ['expected_handover_version' => 1])
            ->assertUnprocessable()->assertJsonPath('error.code', 'HANDOVER_ATTACHMENT_REQUIRED');
        self::assertSame(0, DB::table('contract_site_handover_signatures')->count());
        self::assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'm05-evidence-no-attachment-sign']);
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('m05-current-evidence.txt', 'exact current handover evidence'),
        ], ['Idempotency-Key' => 'm05-evidence-current-upload'])->assertCreated()->json('data.file_version_id');
        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.attachment_ready', true)
            ->assertJsonPath('data.handover.attachments.0.file_version_id', $fileVersionId);
        $this->withHeader('Idempotency-Key', 'm05-evidence-current-sign')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', ['expected_handover_version' => 1])
            ->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');

        self::assertSame($revisionSnapshot->observations, DB::table('contract_site_handover_revisions')->where('id', $revisionId)->value('observations'));
        self::assertSame(1, DB::table('contract_site_handover_attachments')->where('handover_revision_id', $revisionId)->count());
        $this->expectException(QueryException::class);
        DB::table('contract_site_handover_attachments')->where('handover_revision_id', $revisionId)->update(['business_version' => 2]);
    }

    public function test_signoff_readiness_rejects_wrong_contract_or_handover_version_file_links(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'm05-scope-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');
        $revisionId = DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->value('id');
        $wrongContractFile = $this->createScopedTestFileVersion(self::PROJECT, self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY, self::CONSULTANT_COMPANY, $handoverId, 1, '76000000-0000-0000-0000-000000000012');
        $wrongVersionFile = $this->createScopedTestFileVersion(self::PROJECT, self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY, self::CONSULTANT_COMPANY, $handoverId, 2, self::CONTRACT);
        foreach ([$wrongContractFile, $wrongVersionFile] as $index => $fileVersionId) {
            DB::table('contract_site_handover_attachments')->insert([
                'id' => (string) str()->uuid(), 'handover_revision_id' => $revisionId, 'handover_id' => $handoverId,
                'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT, 'business_version' => 1,
                'file_version_id' => $fileVersionId, 'uploaded_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'command_id' => 'm05-invalid-scope-link-'.$index, 'recorded_at' => now()->addSeconds($index),
            ]);
        }
        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.attachment_ready', false);
        $this->withHeader('Idempotency-Key', 'm05-invalid-scope-sign')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', ['expected_handover_version' => 1])
            ->assertUnprocessable()->assertJsonPath('error.code', 'HANDOVER_ATTACHMENT_REQUIRED');
        self::assertSame(0, DB::table('contract_site_handover_signatures')->count());
        self::assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'm05-invalid-scope-sign']);
    }

    public function test_handover_attachment_discards_staged_file_if_login_identity_disappears_at_commit_recheck(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest(), [
            'Idempotency-Key' => 'handover-identity-commit-create',
        ])->assertCreated()->json('data.ref.record_id');

        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $receiptCount = DB::table('controlled_file_upload_receipts')->count();
        $attachmentCount = DB::table('contract_site_handover_attachments')->count();
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();
        $resident = $this->users[self::RESIDENT_ENGINEER];
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(4)
            ->with((int) $resident->getAuthIdentifier())
            ->andReturn(self::RESIDENT_ENGINEER, self::RESIDENT_ENGINEER, self::RESIDENT_ENGINEER, null);

        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('handover-identity-recheck.txt', 'synthetic staged attachment'),
        ], ['Idempotency-Key' => 'handover-identity-commit-recheck'])->assertForbidden();

        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($receiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($attachmentCount, DB::table('contract_site_handover_attachments')->count());
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_handover_attachment_download_uses_its_immutable_file_version_uploader_company_after_uploader_remap(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'handover-uploader-remap-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('immutable-uploader-company.txt', 'immutable uploader company bytes'),
        ], ['Idempotency-Key' => 'handover-uploader-remap-attachment'])->assertCreated()->json('data.file_version_id');

        DB::table('customer_accounts')->where('id', self::RESIDENT_ENGINEER)->update([
            'company_id' => self::OWNER_COMPANY,
            'updated_at' => now(),
        ]);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $download = $this->get('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/versions/1/attachments/'.$fileVersionId.'/content')
            ->assertOk();

        self::assertSame('immutable uploader company bytes', $download->streamedContent());
        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $fileVersionId,
            'uploader_company_id' => self::CONSULTANT_COMPANY,
        ]);
        $this->assertDatabaseHas('customer_accounts', [
            'id' => self::RESIDENT_ENGINEER,
            'company_id' => self::OWNER_COMPANY,
        ]);
    }

    public function test_handover_attachment_download_rejects_existing_file_versions_from_other_projects_and_companies(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'handover-scope-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');
        $currentFile = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('current.txt', 'current synthetic bytes'),
        ], ['Idempotency-Key' => 'handover-scope-current-file'])->assertCreated()->json('data.file_version_id');
        $revisionId = DB::table('contract_site_handover_revisions')
            ->where('contract_id', self::CONTRACT)->where('handover_id', $handoverId)->where('business_version', 1)->value('id');

        $foreignProjectId = '75000000-0000-0000-0000-000000000099';
        Project::query()->create([
            'id' => $foreignProjectId,
            'label' => 'Synthetic foreign project for evidence scope denial',
            'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users[self::OWNER_PM]->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:handover-foreign-project:v1'],
        ]);
        $foreignProjectFile = $this->createScopedTestFileVersion(
            $foreignProjectId, self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY, self::CONSULTANT_COMPANY, $handoverId,
        );
        $foreignCompanyFile = $this->createScopedTestFileVersion(
            self::PROJECT, self::CONTRACTOR_SM, self::CONTRACTOR_COMPANY, self::CONTRACTOR_COMPANY, $handoverId,
        );
        foreach ([$foreignProjectFile, $foreignCompanyFile] as $index => $fileVersionId) {
            DB::table('contract_site_handover_attachments')->insert([
                'id' => (string) str()->uuid(),
                'handover_revision_id' => $revisionId,
                'handover_id' => $handoverId,
                'contract_id' => self::CONTRACT,
                'project_id' => self::PROJECT,
                'business_version' => 1,
                'file_version_id' => $fileVersionId,
                'uploaded_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'command_id' => 'handover-scope-invalid-member-'.$index,
                'recorded_at' => now()->addSeconds($index + 1),
            ]);
        }

        Passport::actingAs($this->users[self::OWNER_PM]);
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        foreach ([$foreignProjectFile, $foreignCompanyFile] as $fileVersionId) {
            $this->get('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/versions/1/attachments/'.$fileVersionId.'/content')
                ->assertNotFound();
        }
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertNotSame($currentFile, $foreignProjectFile);
        self::assertNotSame($currentFile, $foreignCompanyFile);
    }

    private function createScopedTestFileVersion(string $projectId, string $uploaderId, string $uploaderCompanyId, string $scopeCompanyId, string $handoverId, int $businessVersion = 1, string $contractId = self::CONTRACT): string
    {
        $outcome = app(UploadScopedEvidenceFileVersion::class)->handle(new ScopedFileUpload(
            file: UploadedFile::fake()->createWithContent('foreign-scope.txt', 'synthetic foreign-scope evidence'),
            commandId: (string) str()->uuid(),
            uploaderActorId: $uploaderId,
            uploaderCompanyId: $uploaderCompanyId,
            projectId: $projectId,
            owningRecordType: 'site-handover',
            owningRecordId: $handoverId,
            businessVersion: $businessVersion,
            stillAuthorized: static fn (bool $isReplay): bool => true,
            scopeCompanyId: $scopeCompanyId,
            scopeContractId: $contractId,
        ));

        self::assertSame('created', $outcome->status);
        self::assertNotNull($outcome->record);

        return $outcome->record['file_version_id'];
    }

    public function test_handover_revision_remains_versioned_without_legal_signatures_or_site_activation(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $created = $this->withHeader('Idempotency-Key', 'handover-revision-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated();
        $handoverId = $created->json('data.ref.record_id');
        $createdEvent = DB::table('outbox_messages')
            ->where('aggregate_id', $handoverId)
            ->where('event_type', 'contracts.site-handover.created')
            ->first(['payload']);
        self::assertNotNull($createdEvent);
        $createdEventPayload = json_decode($createdEvent->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('2026-10-26', $createdEventPayload['handoverFacts']['effectiveDate']);
        self::assertEquals([ // JSON column: object key order is not preserved
            'recordType' => 'site-handover',
            'recordId' => $handoverId,
            'businessVersion' => 1,
        ], $createdEventPayload['handoverFacts']['recordRef']);
        $createdAudit = DB::table('contract_site_handover_audits')
            ->where('record_id', $handoverId)
            ->where('action', 'contracts.site-handover.create')
            ->first(['metadata']);
        self::assertNotNull($createdAudit);
        $createdAuditMetadata = json_decode($createdAudit->metadata, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('2026-10-26', $createdAuditMetadata['effectiveDate']);
        self::assertSame('2026-10-25', $createdAuditMetadata['inspectionDate']);
        self::assertEquals([ // JSON column: object key order is not preserved
            'recordType' => 'site-handover',
            'recordId' => $handoverId,
            'businessVersion' => 1,
        ], $createdAuditMetadata['recordRef']);

        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('revision-v1-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'revision-v1-evidence'])->assertCreated();

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $signed = $this->withHeader('Idempotency-Key', 'handover-revision-sign-v1-'.($index + 1))
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                    'expected_handover_version' => 1,
                ])->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        }

        $revision = [
            'expected_contract_record_version' => (int) DB::table('contracts')->where('id', self::CONTRACT)->value('record_version'),
            'contract_business_version' => 2,
            'expected_handover_version' => 1,
            'effective_date' => '2026-10-29',
            'inspection_date' => '2026-10-28',
            'site_conditions' => 'Revised access and boundary inspection.',
            'constraints' => 'Updated north access permit requirement.',
            'observations' => 'Additional buried utility recorded.',
        ];
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $revised = $this->withHeader('Idempotency-Key', 'handover-revision-command-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:revise', $revision)
            ->assertCreated()
            ->assertJsonPath('data.ref.record_id', $handoverId)
            ->assertJsonPath('data.ref.business_version', 2)
            ->assertJsonPath('data.state', 'pending')
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.missing_roles', ['owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']);

        $revisionEvent = DB::table('outbox_messages')
            ->where('aggregate_id', $handoverId)
            ->where('event_type', 'contracts.site-handover.revised')
            ->first(['payload']);
        self::assertNotNull($revisionEvent);
        $revisionEventPayload = json_decode($revisionEvent->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('2026-10-29', $revisionEventPayload['handoverFacts']['effectiveDate']);
        self::assertEquals([ // JSON column: object key order is not preserved
            'recordType' => 'site-handover',
            'recordId' => $handoverId,
            'businessVersion' => 2,
        ], $revisionEventPayload['handoverFacts']['recordRef']);

        $revisionAudit = DB::table('contract_site_handover_audits')
            ->where('record_id', $handoverId)
            ->where('action', 'contracts.site-handover.revise')
            ->first(['metadata']);
        self::assertNotNull($revisionAudit);
        $revisionAuditMetadata = json_decode($revisionAudit->metadata, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('2026-10-29', $revisionAuditMetadata['effectiveDate']);
        self::assertEquals([ // JSON column: object key order is not preserved
            'recordType' => 'site-handover',
            'recordId' => $handoverId,
            'businessVersion' => 2,
        ], $revisionAuditMetadata['recordRef']);

        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('revision-v2-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'revision-v2-evidence'])->assertCreated();

        $this->assertDatabaseHas('contract_site_handover_revisions', [
            'handover_id' => $handoverId,
            'business_version' => 1,
            'observations' => 'Temporary fencing is in place.',
        ]);
        $this->assertDatabaseHas('contract_site_handover_revisions', [
            'handover_id' => $handoverId,
            'business_version' => 2,
            'effective_date' => '2026-10-29',
        ]);
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        $this->assertDatabaseMissing('contract_site_handover_signatures', [
            'handover_revision_id' => DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->where('business_version', 2)->value('id'),
        ]);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.business_version', 2)
            ->assertJsonPath('data.handover.observations', 'Additional buried utility recorded.')
            ->assertJsonCount(0, 'data.handover.signatures');

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:revise', $revision, [
            'Idempotency-Key' => 'handover-revision-command-1',
        ])->assertOk()->assertJsonPath('data.ref.business_version', 2);
        $this->assertDatabaseCount('contract_site_handover_revisions', 2);
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $signed = $this->withHeader('Idempotency-Key', 'handover-revision-sign-v2-'.($index + 1))
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                    'expected_handover_version' => 2,
                ])->assertStatus(503)->assertJsonPath('error.code', 'SIGNATURE_POLICY_UNAVAILABLE');
        }
        $this->assertDatabaseCount('contract_site_handover_signatures', 0);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    /** @return array<string, int|string> */
    private function handoverRequest(): array
    {
        return [
            'expected_contract_record_version' => 1,
            'contract_business_version' => 2,
            'effective_date' => '2026-10-26',
            'inspection_date' => '2026-10-25',
            'site_conditions' => 'Access and boundary inspected.',
            'constraints' => 'North access requires a permit.',
            'observations' => 'Temporary fencing is in place.',
            'designated_owner_project_manager_id' => self::OWNER_PM,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_SM,
        ];
    }

    /** @param list<string> $permissions */
    private function createAuthority(string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        $user = User::factory()->create();
        $this->users[$accountId] = $user;
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => $roleId,
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function assertDatabaseMutationRejected(callable $mutation): void
    {
        try {
            $mutation();
            self::fail('Append-only completion record accepted an UPDATE or DELETE.');
        } catch (QueryException) {
            self::assertTrue(true);
        }
    }
}
