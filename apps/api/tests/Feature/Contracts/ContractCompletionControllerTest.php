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

final class ContractCompletionControllerTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACT = '76000000-0000-0000-0000-000000000011';

    private const OWNER = '55000000-0000-0000-0000-000000000011';

    private const CONTRACTOR = '55000000-0000-0000-0000-000000000012';

    private const PROJECT = '75000000-0000-0000-0000-000000000011';

    private const ACCOUNT = '65000000-0000-0000-0000-000000000011';

    private const OWNER_ACCOUNT = '65000000-0000-0000-0000-000000000012';

    private const CERTIFICATE = '76000000-0000-0000-0000-000000000012';

    private const OLD_CERTIFICATE = '76000000-0000-0000-0000-000000000013';

    private const ELIGIBLE_DEFECT = '76000000-0000-0000-0000-000000000021';

    private const OTHER_COMPANY_DEFECT = '76000000-0000-0000-0000-000000000022';

    private const CLOSED_DEFECT = '76000000-0000-0000-0000-000000000023';

    private const STALE_DEFECT = '76000000-0000-0000-0000-000000000024';

    public function test_completion_routes_require_authentication(): void
    {
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')->assertUnauthorized();
        $this->putJson('/api/v1/contracts/'.self::CONTRACT.'/completion', [
            'expected_configuration_record_version' => 0,
            'defects_liability_duration_days' => null,
            'defect_closure_authority_role_id' => null,
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000012'])->assertUnauthorized();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/completion-certificates', [], [
            'Idempotency-Key' => '76000000-0000-0000-0000-000000000013',
        ])->assertUnauthorized();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects', [], [
            'Idempotency-Key' => '76000000-0000-0000-0000-000000000014',
        ])->assertUnauthorized();
    }

    public function test_workspace_projects_correction_capability_only_for_current_open_defects_responsible_to_actor_company(): void
    {
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        $ownerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic contractor account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Synthetic Owner CEO account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $user->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $ownerUser->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic completion project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:contract-completion-correction-capability:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '78000000-0000-0000-0000-000000000011',
            'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000012', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000011', 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000011', 'customer_account_id' => self::ACCOUNT,
            'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.read', 'contract.defect.correct'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000012', 'customer_account_id' => self::OWNER_ACCOUNT,
            'company_id' => self::OWNER, 'role_id' => 'owner-ceo', 'permission_ids' => ['contract.read', 'contract.defect.correct'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('contract_completion_configurations')->insert([
            'contract_id' => self::CONTRACT, 'defects_liability_duration_days' => 365, 'defect_closure_authority_role_id' => null,
            'record_version' => 1, 'updated_by_customer_account_id' => self::ACCOUNT, 'updated_at' => now(),
        ]);
        foreach ([[self::OLD_CERTIFICATE, 1], [self::CERTIFICATE, 2]] as [$certificateId, $version]) {
            DB::table('contract_completion_certificates')->insert([
                'id' => $certificateId, 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
                'certificate_version' => $version, 'contract_record_version' => 1, 'effective_date' => now()->subDays(10)->toDateString(),
                'outstanding_items' => json_encode([], JSON_THROW_ON_ERROR), 'evidence_file_version_ids' => json_encode([], JSON_THROW_ON_ERROR),
                'issuer_customer_account_id' => self::ACCOUNT, 'issuer_role_reference' => 'contractor-site-manager', 'issued_at' => now()->subDays(3 - $version),
            ]);
        }
        DB::table('contract_completion_certificate_approvals')->insert([
            'id' => '76000000-0000-0000-0000-000000000014', 'certificate_id' => self::CERTIFICATE, 'contract_id' => self::CONTRACT,
            'certificate_version' => 2, 'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-ceo', 'approved_at' => now()->subDay(),
        ]);
        foreach ([
            [self::ELIGIBLE_DEFECT, self::CERTIFICATE, 2, self::CONTRACTOR, 'open'],
            [self::OTHER_COMPANY_DEFECT, self::CERTIFICATE, 2, self::OWNER, 'open'],
            [self::CLOSED_DEFECT, self::CERTIFICATE, 2, self::CONTRACTOR, 'closed'],
            [self::STALE_DEFECT, self::OLD_CERTIFICATE, 1, self::CONTRACTOR, 'open'],
        ] as [$id, $certificateId, $version, $companyId, $status]) {
            DB::table('contract_defects')->insert([
                'id' => $id, 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
                'certificate_id' => $certificateId, 'certificate_version' => $version,
                'description' => 'Synthetic defect '.$id, 'responsible_party_reference' => $companyId,
                'evidence_file_version_ids' => json_encode([], JSON_THROW_ON_ERROR), 'reported_by_customer_account_id' => self::ACCOUNT,
                'reported_at' => now()->subDay(), 'status' => $status,
            ]);
        }

        Passport::actingAs($user);
        $defects = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')
            ->assertOk()->json('data.defects');
        $capabilities = collect($defects)->mapWithKeys(fn (array $defect): array => [$defect['defect_id'] => $defect['can_record_correction']])->sortKeys()->all();

        self::assertSame([
            self::ELIGIBLE_DEFECT => true,
            self::OTHER_COMPANY_DEFECT => false,
            self::CLOSED_DEFECT => false,
            self::STALE_DEFECT => false,
        ], $capabilities);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.self::STALE_DEFECT.'/commands:record-correction', [
            'correction' => 'Attempt to correct a defect from a superseded certificate.',
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000031'])->assertForbidden();
        self::assertSame(0, DB::table('contract_defect_corrections')->count());
        self::assertSame(0, DB::table('contract_completion_commands')->where('action', 'correct')->count());
        self::assertSame(0, DB::table('contract_completion_audits')->where('action', 'contracts.completion.correct')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'contracts.completion.correct')->count());

        DB::table('contract_completion_configurations')->where('contract_id', self::CONTRACT)->update(['defects_liability_duration_days' => null]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.self::ELIGIBLE_DEFECT.'/commands:record-correction', [
            'correction' => 'Attempt to correct a defect without an effective source certificate.',
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000034'])->assertForbidden();
        self::assertSame(0, DB::table('contract_defect_corrections')->count());
        self::assertSame(0, DB::table('contract_completion_commands')->where('action', 'correct')->count());
        self::assertSame(0, DB::table('contract_completion_audits')->where('action', 'contracts.completion.correct')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'contracts.completion.correct')->count());
        DB::table('contract_completion_configurations')->where('contract_id', self::CONTRACT)->update(['defects_liability_duration_days' => 365]);

        Passport::actingAs($ownerUser);
        $ownerDefects = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/completion-workspace')
            ->assertOk()->json('data.defects');
        $ownerCapabilities = collect($ownerDefects)->mapWithKeys(fn (array $defect): array => [$defect['defect_id'] => $defect['can_record_correction']])->sortKeys()->all();
        self::assertSame([
            self::ELIGIBLE_DEFECT => false,
            self::OTHER_COMPANY_DEFECT => true,
            self::CLOSED_DEFECT => false,
            self::STALE_DEFECT => false,
        ], $ownerCapabilities);

        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.self::OTHER_COMPANY_DEFECT.'/commands:record-correction', [
            'correction' => 'Owner-responsible defect corrected by its Owner.',
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000032'])->assertCreated();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/defects/'.self::ELIGIBLE_DEFECT.'/commands:record-correction', [
            'correction' => 'Owner must not correct the Contractor-responsible defect.',
            'evidence_file_version_ids' => [],
        ], ['Idempotency-Key' => '76000000-0000-0000-0000-000000000033'])->assertForbidden();
        self::assertSame(1, DB::table('contract_defect_corrections')->count());
        self::assertSame(self::OWNER_ACCOUNT, DB::table('contract_defect_corrections')->value('actor_customer_account_id'));
    }
}
