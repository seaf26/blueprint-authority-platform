<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Payments\Contracts\AdvancePaymentReader;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** A signed contract with round example payment rules, its people and their claims (spec 363). */
abstract class PaymentCertificateTestCase extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    protected const EGP = 100;

    /** Everything the reader gets that is, or gives away, an amount. */
    protected const AMOUNT_FIELDS = ['calculated_minor', 'approved_minor', 'difference_minor', 'reason', 'paid_minor'];

    protected string $project;

    protected string $contract;

    protected string $item;

    /** @var array<string,string> */
    protected array $companies = [];

    /** @var array<string,User> */
    protected array $users = [];

    /** @var array<string,string> */
    protected array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedContract();
    }

    protected function advancePaid(int $egp): void
    {
        $this->app->instance(AdvancePaymentReader::class, new class($egp * self::EGP) implements AdvancePaymentReader
        {
            public function __construct(private readonly int $paid) {}

            public function paidMinor(string $contractId): int
            {
                return $this->paid;
            }
        });
    }

    /** @return array<string,mixed> */
    protected function certificateFor(string $person, string $claim): array
    {
        Passport::actingAs($this->users[$person]);

        return $this->getJson($this->path($claim))->assertOk()->json('data.certificate');
    }

    /** @param array<string,mixed> $extra */
    protected function approve(string $person, string $claim, array $extra = []): TestResponse
    {
        $command = $extra + $this->command($person, $claim);

        return $this->postJson($this->path($claim).'/commands:approve', $command);
    }

    /** @return array<string,mixed> */
    protected function command(string $person, string $claim): array
    {
        return $this->body($this->certificateFor($person, $claim)['calculation']['digest']);
    }

    /** @return array<string,mixed> */
    protected function body(string $digest): array
    {
        return ['command_id' => (string) Str::uuid(), 'expected_business_version' => 1, 'expected_concurrency_version' => 1, 'calculation_digest' => $digest];
    }

    protected function path(string $claim): string
    {
        return "/api/v1/contracts/{$this->contract}/payment-certificates/{$claim}";
    }

    protected function certifiedClaim(string $quantity, ?string $certified = null): string
    {
        $claim = $this->claim($quantity);
        $this->check($claim, $quantity, $certified ?? $quantity);
        $this->certify($claim);

        return $claim;
    }

    protected function claim(string $quantity, string $by = 'manager'): string
    {
        $claim = (string) Str::uuid();
        DB::table('payment_ipc_claims')->insert(['id' => $claim, 'project_id' => $this->project, 'contract_id' => $this->contract, 'contract_business_version' => 1, 'contractor_company_id' => $this->companies['contractor'], 'submitted_by_customer_account_id' => $this->accounts[$by], 'state' => 'submitted', 'business_version' => 1, 'record_version' => 1, 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_ipc_claim_lines')->insert(['id' => (string) Str::uuid(), 'claim_id' => $claim, 'site_accepted_quantity_id' => (string) Str::uuid(), 'site_quantity_business_version' => 1, 'site_grade_decision_id' => (string) Str::uuid(), 'site_grade' => 'A', 'site_inspection_request_id' => (string) Str::uuid(), 'contract_work_item_id' => $this->item, 'contract_business_version' => 1, 'accepted_quantity' => $quantity, 'claimed_quantity' => $quantity, 'unit' => 'm3', 'evidence_refs' => '[]', 'created_at' => now(), 'updated_at' => now()]);

        return $claim;
    }

    protected function check(string $claim, string $claimed, string $certified): void
    {
        $decision = (string) Str::uuid();
        DB::table('payment_ipc_claim_qs_decisions')->insert(['id' => $decision, 'claim_id' => $claim, 'contract_id' => $this->contract, 'target_business_version' => 1, 'target_concurrency_version' => 1, 'certified_quantity' => $certified, 'qs_customer_account_id' => $this->accounts['qs'], 'decided_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_ipc_claim_qs_line_decisions')->insert(['id' => (string) Str::uuid(), 'decision_id' => $decision, 'claim_id' => $claim, 'claim_line_id' => DB::table('payment_ipc_claim_lines')->where('claim_id', $claim)->value('id'), 'target_business_version' => 1, 'claimed_quantity' => $claimed, 'certified_quantity' => $certified, 'evidence_refs' => '[]', 'qs_customer_account_id' => $this->accounts['qs'], 'decided_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    }

    protected function certify(string $claim): void
    {
        DB::table('payment_ipc_claim_re_certifications')->insert(['id' => (string) Str::uuid(), 'claim_id' => $claim, 'qs_decision_id' => DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim)->value('id'), 'contract_id' => $this->contract, 'target_business_version' => 1, 'target_concurrency_version' => 1, 're_customer_account_id' => $this->accounts['re'], 'clock_started_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    }

    /** A signed contract of EGP 40,000,000: 400,000 m3 at EGP 100, with the round example rates of the spec. */
    protected function seedContract(): void
    {
        foreach (['owner' => 'Client', 'consultant' => 'Consultant', 'contractor' => 'Contractor', 'rival' => 'Contractor'] as $key => $type) {
            $this->companies[$key] = (string) Str::uuid();
            Company::query()->create(['id' => $this->companies[$key], 'label' => "Synthetic {$key}", 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        $people = [
            'ceo' => ['owner', 'owner-ceo'], 'finance' => ['owner', 'owner-finance'], 'owner-pm' => ['owner', 'owner-project-manager'], 'auditor' => ['owner', 'owner-auditor'],
            're' => ['consultant', 'execution-resident-engineer'], 'qs' => ['consultant', 'execution-quantity-surveyor'], 'site-engineer' => ['consultant', 'execution-site-engineer'],
            'director' => ['contractor', 'contractor-director'], 'manager' => ['contractor', 'contractor-site-manager'], 'engineer' => ['contractor', 'contractor-site-engineer'],
            'rival' => ['rival', 'contractor-director'],
        ];
        foreach ($people as $key => [$company]) {
            $this->users[$key] = User::factory()->create();
            $this->accounts[$key] = (string) Str::uuid();
            CustomerAccount::query()->create(['id' => $this->accounts[$key], 'company_id' => $this->companies[$company], 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts[$key], 'user_id' => $this->users[$key]->id]);
        }
        foreach (['owner' => 'ceo', 'consultant' => 're', 'contractor' => 'director', 'rival' => 'rival'] as $company => $person) {
            $this->seedCompanyOperationalSubscription($this->companies[$company], $this->accounts[$person]);
        }
        [$this->project, $this->contract, $this->item] = [(string) Str::uuid(), (string) Str::uuid(), (string) Str::uuid()];
        DB::table('projects')->insert(['id' => $this->project, 'label' => 'Synthetic certificate project', 'owner_company_id' => $this->companies['owner'], 'creator_customer_user_id' => $this->users['ceo']->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => '["fixture:certificate:v1"]', 'created_at' => now(), 'updated_at' => now()]);
        $handover = (string) Str::uuid();
        $otherContract = (string) Str::uuid();
        $this->insertContract($this->contract, 'contractor', $handover);
        $this->insertContract($otherContract, 'rival', (string) Str::uuid());
        DB::table('contract_work_items')->insert(['id' => $this->item, 'project_id' => $this->project, 'contract_id' => $this->contract, 'contract_business_version' => 1, 'source_file_version_id' => (string) Str::uuid(), 'source_locator' => 'fixture:boq:1', 'item_code' => 'C-01', 'description' => 'Reinforced concrete', 'discipline' => 'Structural', 'unit' => 'm3', 'location' => 'Foundation', 'contracted_quantity' => '400000', 'unit_rate_minor' => 100 * self::EGP, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_payment_rules')->insert(['id' => (string) Str::uuid(), 'contract_id' => $this->contract, 'rules_version' => 1, 'advance_basis_points' => 1000, 'recovery_basis_points' => 1000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000, 'has_vat' => true, 'vat_basis_points' => 1000, 'vat_after_recovery' => false, 'vat_after_retention' => false, 'deductions' => json_encode([['name_en' => 'Example deduction', 'name_ar' => 'استقطاع للمثال', 'basis_points' => 200, 'base' => 'work']], JSON_THROW_ON_ERROR), 'set_by_customer_account_id' => $this->accounts['ceo'], 'created_at' => now(), 'updated_at' => now()]);
        $this->seedHandover($handover);
        DB::table('execution_appointments')->insert(['id' => (string) Str::uuid(), 'project_id' => $this->project, 'contract_id' => $this->contract, 'company_id' => $this->companies['consultant'], 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        foreach ($people as $key => [$company, $role]) {
            $this->grant($key, $company, $role, ['contract.read'], $key === 'rival' ? $otherContract : $this->contract, 'Contracts', 'Active');
        }
        foreach (['ceo', 'finance'] as $key) {
            $this->grant($key, 'owner', $people[$key][1], ['ipc.owner-approve'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        }
    }

    protected function insertContract(string $id, string $company, string $handover): void
    {
        DB::table('contracts')->insert(['id' => $id, 'project_id' => $this->project, 'owner_company_id' => $this->companies['owner'], 'awarded_company_id' => $this->companies[$company], 'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handover, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'currency' => 'EGP', 'retention_basis_points' => 1000, 'payment_period_days' => 30, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }

    protected function seedHandover(string $handover): void
    {
        $revision = (string) Str::uuid();
        DB::table('contract_site_handover_revisions')->insert(['id' => $revision, 'handover_id' => $handover, 'contract_id' => $this->contract, 'project_id' => $this->project, 'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Synthetic.', 'constraints' => 'None.', 'observations' => 'None.', 'designated_owner_project_manager_id' => $this->accounts['owner-pm'], 'designated_contractor_site_manager_id' => $this->accounts['manager'], 'created_by_customer_account_id' => $this->accounts['owner-pm'], 'attachment_evidence_refs' => '[]', 'command_id' => 'certificate-handover', 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now()]);
        foreach ([['manager', 'contractor', 'contractor-site-manager'], ['re', 'consultant', 'execution-resident-engineer'], ['owner-pm', 'owner', 'owner-project-manager']] as [$person, $company, $role]) {
            DB::table('contract_site_handover_signatures')->insert(['id' => (string) Str::uuid(), 'handover_revision_id' => $revision, 'handover_business_version' => 1, 'actor_customer_account_id' => $this->accounts[$person], 'company_id' => $this->companies[$company], 'role_id' => $role, 'recorded_at' => now(), 'command_id' => 'certificate-signature-'.$role, 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    /** @param list<string> $permissions */
    protected function grant(string $person, string $company, string $role, array $permissions, string $contract, string $phase, string $state): void
    {
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$person], 'company_id' => $this->companies[$company], 'role_id' => $role, 'permission_ids' => $permissions, 'context' => [], 'restrictions' => ['phases' => [$phase], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => [$state]], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $this->project, 'scope_tender_id' => null, 'scope_contract_id' => $contract, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $this->accounts['ceo'], 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
    }
}
