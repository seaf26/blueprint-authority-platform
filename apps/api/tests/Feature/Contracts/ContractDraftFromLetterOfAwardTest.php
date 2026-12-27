<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** Owner decision 2026-12-01: the Owner drafts the contract from the accepted LOA and enters the BOQ with unit rates. */
final class ContractDraftFromLetterOfAwardTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private string $ownerCompany;

    private string $contractorCompany;

    private string $project;

    private string $tender;

    private string $loa;

    private User $procurement;

    private User $ceo;

    private User $director;

    private User $stranger;

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->ownerCompany = $this->company('Owner', 'Owner');
        $this->contractorCompany = $this->company('Contractor', 'Contractor');
        $this->procurement = $this->user($this->ownerCompany, 'procurement');
        $this->ceo = $this->user($this->ownerCompany, 'ceo');
        $this->director = $this->user($this->contractorCompany, 'director');
        $this->stranger = $this->user($this->company('Other Owner', 'Owner'), 'stranger');
        $this->project = Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Project', 'owner_company_id' => $this->ownerCompany, 'creator_customer_user_id' => $this->ceo->id, 'status' => 'active',
            'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:draft:v1'],
        ])->id;
        $this->tender = (string) Str::uuid();
        DB::table('tender_packages')->insert([
            'id' => $this->tender, 'project_id' => $this->project, 'owner_company_id' => $this->ownerCompany, 'package_number' => 'PKG-D', 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender']), 'state' => 'published', 'business_version' => 3, 'record_version' => 1,
            'published_by_customer_account_id' => $this->accounts['ceo'], 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'fixture-'.$this->tender,
            'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->loa = $this->letterOfAward('accepted');
        $this->grant('procurement', 'owner-procurement-manager', 'contract.draft.create', 'tender', $this->tender);
        $this->seedCompanyOperationalSubscription($this->ownerCompany, $this->accounts['procurement']);
        $this->seedCompanyOperationalSubscription($this->contractorCompany, $this->accounts['director']);
    }

    public function test_the_owner_drafts_the_contract_from_an_accepted_letter_and_enters_priced_boq_lines(): void
    {
        Passport::actingAs($this->ceo);
        $this->createRequest()->assertForbidden();

        Passport::actingAs($this->procurement);
        $created = $this->createRequest()->assertCreated();
        $contractId = $created->json('data.contract_id');
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        self::assertSame('Draft', $contract->state);
        self::assertSame($this->contractorCompany, $contract->awarded_company_id);
        self::assertSame('EGP', $contract->currency);
        self::assertSame(3, (int) $contract->tender_business_version);
        self::assertSame($this->loa, json_decode($contract->accepted_loa_ref, true)['recordId']);
        self::assertTrue(DB::table('controlled_file_versions')->where('file_version_id', $contract->terms_file_version_id)->where('owning_record_type', 'contract-terms')->exists());

        // Creating again returns the same contract instead of a second draft.
        $this->createRequest()->assertOk()->assertJsonPath('data.contract_id', $contractId);
        self::assertSame(1, DB::table('contracts')->count());

        $this->grant('procurement', 'owner-procurement-manager', 'contract.draft.manage', 'contract', $this->tender, $contractId);
        $this->grant('ceo', 'owner-ceo', 'contract.sign', 'contract', $this->tender, $contractId);
        $this->grant('director', 'contractor-director', 'contract.sign', 'contract', $this->tender, $contractId, $this->contractorCompany);

        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [
            $this->line('A-01', '10.5', 12345),
            $this->line('B-02', '2', 50000, 'structural'),
        ]])->assertOk()
            ->assertJsonPath('data.totals.contract_value_minor', 229623)
            ->assertJsonPath('data.items.0.line_amount_minor', 129623)
            ->assertJsonPath('data.viewer.can_edit', true);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/commercial-terms", [
            'retention_basis_points' => 500, 'payment_period_days' => 30, 'completion_date' => now()->addYear()->format('Y-m-d'),
        ])->assertOk()->assertJsonPath('data.totals.retention_minor', 11481)->assertJsonPath('data.payment_period_days', 30)
            ->assertJsonPath('data.signing_blockers', ['payment-rules-missing', 'inspection-sla-not-configured'])->assertJsonPath('data.payment_rules', null);

        // Replacing the lines is allowed while Draft; duplicates and bad quantities are refused.
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '1', 1), $this->line('A-01', '1', 1)]])->assertUnprocessable();
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '0', 1)]])->assertUnprocessable();
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '3', 100)]])->assertOk()->assertJsonPath('data.totals.contract_value_minor', 300);
        self::assertSame(1, DB::table('contract_work_items')->where('contract_id', $contractId)->count());

        // Others: the contractor director reads but cannot edit; the CEO cannot edit; a stranger sees nothing.
        Passport::actingAs($this->director);
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertOk()->assertJsonPath('data.viewer.can_edit', false);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('Z', '1', 1)]])->assertForbidden();
        Passport::actingAs($this->ceo);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/commercial-terms", ['retention_basis_points' => 0, 'payment_period_days' => 1, 'completion_date' => now()->addYear()->format('Y-m-d')])->assertForbidden();
        Passport::actingAs($this->stranger);
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertNotFound();

        // Once the inspection SLA has been configured the BOQ is locked, and a signed contract is immutable.
        Passport::actingAs($this->procurement);
        DB::table('contract_site_inspection_sla_terms')->insert(['id' => (string) Str::uuid(), 'contract_id' => $contractId, 'contract_business_version' => 1, 'terms_version' => 1, 'standard_hours' => 24, 'complex_hours' => 48, 'created_at' => now()]);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '3', 100)]])->assertStatus(409)->assertJsonPath('error.code', 'SLA_CONFIGURED');
        DB::table('contracts')->where('id', $contractId)->update(['state' => 'Active']);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/commercial-terms", ['retention_basis_points' => 0, 'payment_period_days' => 1, 'completion_date' => now()->addYear()->format('Y-m-d')])->assertStatus(409);
        $this->expectExceptionMessageMatches('/immutable/');
        DB::table('contract_work_items')->where('contract_id', $contractId)->update(['unit_rate_minor' => 5]);
    }

    public function test_both_parties_confirm_the_exact_content_and_the_second_signature_activates_the_contract(): void
    {
        Passport::actingAs($this->procurement);
        $contractId = $this->createRequest()->assertCreated()->json('data.contract_id');
        $this->grant('procurement', 'owner-procurement-manager', 'contract.draft.manage', 'contract', $this->tender, $contractId);
        $this->grant('ceo', 'owner-ceo', 'contract.sign', 'contract', $this->tender, $contractId);
        $this->grant('director', 'contractor-director', 'contract.sign', 'contract', $this->tender, $contractId, $this->contractorCompany);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '10', 1000)]])->assertOk();
        $this->putJson("/api/v1/contracts/{$contractId}/draft/payment-rules", ['advance_basis_points' => 1000, 'recovery_basis_points' => 1000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000, 'vat' => null, 'deductions' => []])->assertOk();
        $digest = $this->getJson("/api/v1/contracts/{$contractId}/draft")->json('data.content_digest');

        // Not ready: the inspection SLA has not been configured yet.
        Passport::actingAs($this->ceo);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])
            ->assertUnprocessable()->assertJsonPath('error.code', 'SIGNING_BLOCKED')->assertJsonPath('error.details.blockers', ['inspection-sla-not-configured']);
        DB::table('contract_site_inspection_sla_terms')->insert(['id' => (string) Str::uuid(), 'contract_id' => $contractId, 'contract_business_version' => 1, 'terms_version' => 1, 'standard_hours' => 24, 'complex_hours' => 48, 'created_at' => now()]);
        $digest = $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertJsonPath('data.signing_blockers', [])->json('data.content_digest');

        // The signer must name the exact content they reviewed; nobody else may sign.
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => str_repeat('0', 64)])->assertStatus(409)->assertJsonPath('error.code', 'CONTENT_CHANGED');
        Passport::actingAs($this->procurement);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])->assertForbidden();
        // A company with no subscription is stopped at the mutation gate; one with a subscription would get 404.
        Passport::actingAs($this->stranger);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])->assertForbidden();
        $this->seedCompanyOperationalSubscription((string) DB::table('customer_accounts')->where('id', $this->accounts['stranger'])->value('company_id'), $this->accounts['stranger']);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])->assertNotFound();

        Passport::actingAs($this->ceo);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])
            ->assertCreated()->assertJsonPath('data.outcome', 'pending')->assertJsonPath('data.missing_roles', ['contractor-director']);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])->assertOk()->assertJsonPath('data.outcome', 'unchanged');
        self::assertSame('Draft', DB::table('contracts')->where('id', $contractId)->value('state'));

        Passport::actingAs($this->director);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $digest])
            ->assertCreated()->assertJsonPath('data.outcome', 'activated')->assertJsonPath('data.state', 'Active');
        self::assertSame('Active', DB::table('contracts')->where('id', $contractId)->value('state'));
        self::assertSame(2, DB::table('contract_signatures')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'contracts.activated')->count());

        // Once signed, quantities and rates are immutable and the draft can no longer be edited or signed again.
        Passport::actingAs($this->procurement);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '10', 2000)]])->assertStatus(409);
        try {
            DB::table('contract_work_items')->where('contract_id', $contractId)->update(['unit_rate_minor' => 1]);
            self::fail('A signed contract rate must be immutable.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', $exception->getMessage());
        }
        try {
            DB::table('contract_signatures')->delete();
            self::fail('Signatures are append only.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('append only', $exception->getMessage());
        }
    }

    public function test_the_payment_rules_are_saved_in_the_draft_and_bad_answers_are_refused(): void
    {
        // Spec 363. The rates are round examples, not tax rates.
        $contractId = $this->readyDraft();
        $url = "/api/v1/contracts/{$contractId}/draft/payment-rules";
        $rules = $this->rules([
            'vat' => ['basis_points' => 1000, 'after_recovery' => true, 'after_retention' => false],
            'deductions' => [['name_en' => 'Example', 'name_ar' => 'مثال', 'basis_points' => 200, 'base' => 'net']],
        ]);

        Passport::actingAs($this->procurement);
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertOk()->assertJsonPath('data.payment_rules', null)->assertJsonPath('data.signing_blockers', ['payment-rules-missing']);
        $this->putJson($url, $rules)->assertOk()->assertJsonPath('data.payment_rules', $rules)->assertJsonPath('data.signing_blockers', []);
        // Saving again replaces the rules, also when nothing changed.
        $this->putJson($url, $rules)->assertOk();
        $this->putJson($url, $this->rules(['retention_limit_basis_points' => null]))->assertOk()->assertJsonPath('data.payment_rules.retention_limit_basis_points', null)->assertJsonPath('data.payment_rules.vat', null);
        self::assertSame(1, DB::table('contract_payment_rules')->count());

        $missingVat = $this->rules();
        unset($missingVat['vat']);
        foreach ([
            $missingVat,
            $this->rules(['vat' => []]),
            $this->rules(['vat' => ['basis_points' => 1000, 'after_recovery' => true]]),
            $this->rules(['vat' => ['basis_points' => 0, 'after_recovery' => true, 'after_retention' => true]]),
            $this->rules(['advance_basis_points' => 10001]),
            $this->rules(['advance_basis_points' => 10.5]),
            $this->rules(['advance_basis_points' => '']),
            $this->rules(['retention_limit_basis_points' => -1]),
            $this->rules(['recovery_basis_points' => 0]),
            $this->rules(['advance_basis_points' => 0]),
            $this->rules(['deductions' => [['name_en' => 'Example', 'name_ar' => '', 'basis_points' => 200, 'base' => 'net']]]),
            $this->rules(['deductions' => [['name_en' => 'Example', 'name_ar' => 'مثال', 'basis_points' => 200, 'base' => 'gross']]]),
            $this->rules(['penalty' => 1]),
        ] as $index => $bad) {
            self::assertSame(422, $this->putJson($url, $bad)->status(), "bad rules {$index}");
        }

        // 10% recovery and 5% retention leave room for 85% of deductions; more would pay less than nothing.
        $deduction = static fn (int $basisPoints): array => ['deductions' => [['name_en' => 'Example', 'name_ar' => 'مثال', 'basis_points' => $basisPoints, 'base' => 'work']]];
        $this->putJson($url, $this->rules($deduction(8501)))->assertUnprocessable()->assertJsonPath('error.code', 'PAYMENT_RULES_EXCEED_WORK');
        $this->putJson($url, $this->rules($deduction(8500)))->assertOk();
        $this->putJson("/api/v1/contracts/{$contractId}/draft/commercial-terms", ['retention_basis_points' => 501, 'payment_period_days' => 30, 'completion_date' => now()->addYear()->format('Y-m-d')])
            ->assertUnprocessable()->assertJsonPath('error.code', 'PAYMENT_RULES_EXCEED_WORK');
        self::assertSame(500, (int) DB::table('contracts')->where('id', $contractId)->value('retention_basis_points'));

        // Those who sign read the rules but do not write them; a stranger sees nothing.
        foreach ([$this->ceo, $this->director] as $signer) {
            Passport::actingAs($signer);
            $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertOk()->assertJsonPath('data.payment_rules.advance_basis_points', 1000);
            $this->putJson($url, $this->rules())->assertForbidden();
        }
        Passport::actingAs($this->stranger);
        $this->seedCompanyOperationalSubscription((string) DB::table('customer_accounts')->where('id', $this->accounts['stranger'])->value('company_id'), $this->accounts['stranger']);
        $this->putJson($url, $this->rules())->assertNotFound();

        Passport::actingAs($this->procurement);
        DB::table('contracts')->where('id', $contractId)->update(['state' => 'Active']);
        $this->putJson($url, $this->rules())->assertStatus(409)->assertJsonPath('error.code', 'CONTRACT_NOT_DRAFT');
    }

    public function test_a_rule_changed_after_a_signature_needs_that_signature_again(): void
    {
        $contractId = $this->readyDraft();
        $url = "/api/v1/contracts/{$contractId}/draft/payment-rules";
        Passport::actingAs($this->ceo);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $this->digest($contractId)])
            ->assertUnprocessable()->assertJsonPath('error.details.blockers', ['payment-rules-missing']);
        Passport::actingAs($this->procurement);
        $this->putJson($url, $this->rules())->assertOk();
        Passport::actingAs($this->ceo);
        $first = $this->digest($contractId);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $first])->assertCreated()->assertJsonPath('data.outcome', 'pending');

        Passport::actingAs($this->procurement);
        $this->putJson($url, $this->rules(['recovery_basis_points' => 1500]))->assertOk()
            ->assertJsonCount(1, 'data.signatures')->assertJsonPath('data.signatures.0.matches_current_content', false);
        self::assertNotSame($first, $this->digest($contractId));

        // The CEO's old signature does not count, so the director's alone does not activate the contract.
        Passport::actingAs($this->director);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $first])->assertStatus(409);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $this->digest($contractId)])
            ->assertCreated()->assertJsonPath('data.outcome', 'pending')->assertJsonPath('data.missing_roles', ['owner-ceo']);
        Passport::actingAs($this->ceo);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $this->digest($contractId)])
            ->assertCreated()->assertJsonPath('data.outcome', 'activated')->assertJsonPath('data.missing_roles', []);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $this->digest($contractId)])->assertOk()->assertJsonPath('data.outcome', 'unchanged');
        self::assertSame(3, DB::table('contract_signatures')->count());
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertOk()->assertJsonCount(2, 'data.signatures')
            ->assertJsonPath('data.signatures.0.matches_current_content', true)->assertJsonPath('data.signatures.1.matches_current_content', true);
    }

    public function test_commercial_terms_changed_after_a_signature_can_be_signed_again_without_a_new_contract_version(): void
    {
        $contractId = $this->readyDraft();
        $this->putJson("/api/v1/contracts/{$contractId}/draft/payment-rules", $this->rules())->assertOk();
        Passport::actingAs($this->ceo);
        $first = $this->digest($contractId);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $first])->assertCreated()->assertJsonPath('data.outcome', 'pending');

        Passport::actingAs($this->procurement);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/commercial-terms", ['retention_basis_points' => 500, 'payment_period_days' => 45, 'completion_date' => now()->addYear()->format('Y-m-d')])
            ->assertOk()->assertJsonPath('data.signatures.0.matches_current_content', false);

        // The same CEO signs the new terms: a new signature is recorded, not answered as "unchanged".
        Passport::actingAs($this->ceo);
        $second = $this->digest($contractId);
        self::assertNotSame($first, $second);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $second])
            ->assertCreated()->assertJsonPath('data.outcome', 'pending')->assertJsonPath('data.signed_roles', ['owner-ceo']);
        Passport::actingAs($this->director);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $second])->assertCreated()->assertJsonPath('data.outcome', 'activated');
        self::assertSame(1, (int) DB::table('contracts')->where('id', $contractId)->value('business_version'));
        self::assertSame(3, DB::table('contract_signatures')->count());
    }

    public function test_a_draft_one_party_signed_before_the_payment_rules_existed_finishes_without_them(): void
    {
        $contractId = $this->readyDraft();
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        // The fingerprint exactly as it was worked out before spec 363.
        $before = hash('sha256', json_encode([
            'contract_id' => $contractId, 'business_version' => 1, 'terms_file_version_id' => $contract->terms_file_version_id, 'currency' => 'EGP', 'retention_basis_points' => 500,
            'payment_period_days' => 30, 'completion_date' => substr((string) $contract->completion_date, 0, 10),
            'lines' => [['A-01', 'Item A-01', 'architectural', 'm2', (string) DB::table('contract_work_items')->where('contract_id', $contractId)->value('contracted_quantity'), 1000, null]],
        ], JSON_THROW_ON_ERROR));
        Passport::actingAs($this->director);
        self::assertSame($before, $this->digest($contractId));
        DB::table('contract_signatures')->insert([
            'id' => (string) Str::uuid(), 'contract_id' => $contractId, 'business_version' => 1, 'role_reference' => 'owner-ceo', 'customer_account_id' => $this->accounts['ceo'],
            'company_id' => $this->ownerCompany, 'content_digest' => $before, 'confirmed_at' => now(), 'created_at' => now(),
        ]);
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertJsonPath('data.signing_blockers', []);
        $this->postJson("/api/v1/contracts/{$contractId}/signatures", ['content_digest' => $before])->assertCreated()->assertJsonPath('data.outcome', 'activated');
        self::assertSame(0, DB::table('contract_payment_rules')->count());
    }

    public function test_an_unanswered_letter_cannot_start_a_contract(): void
    {
        DB::table('tender_letters_of_award')->update(['state' => 'issued']);
        Passport::actingAs($this->procurement);
        $this->createRequest()->assertStatus(409)->assertJsonPath('error.code', 'LOA_NOT_ACCEPTED');
        self::assertSame(0, DB::table('contracts')->count());
    }

    public function test_a_whole_company_role_covers_the_new_contract_and_goes_when_removed(): void
    {
        // Owner decision 19 Dec 2026: CEO for the whole company covers every project, tender and contract.
        $source = (string) Str::uuid();
        DB::table('scoped_access_grants')->insert([
            'id' => $source, 'customer_account_id' => $this->accounts['ceo'], 'company_id' => $this->ownerCompany, 'role_id' => 'owner-ceo',
            'permission_ids' => json_encode(['project.create']), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => 'company', 'scope_company_id' => $this->ownerCompany, 'effective_from' => now()->subHour(), 'effective_until' => now()->addYear(),
            'grantor_customer_account_id' => $this->accounts['ceo'], 'issuance_kind' => 'ordinary', 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);

        Passport::actingAs($this->procurement);
        $contractId = $this->createRequest()->assertCreated()->json('data.contract_id');

        // Creating the contract gave the CEO the role on it, on the tender and on the project, without anyone asking.
        $derived = DB::table('scoped_access_grants')->where('derived_from_grant_id', $source)->where('status', 'active');
        self::assertTrue((clone $derived)->where('scope_kind', 'contract')->where('scope_contract_id', $contractId)->where('role_id', 'owner-ceo')->exists());
        self::assertTrue((clone $derived)->where('scope_kind', 'tender')->where('scope_tender_id', $this->tender)->exists());
        self::assertTrue((clone $derived)->where('scope_kind', 'project')->where('scope_project_id', $this->project)->exists());
        $this->grant('procurement', 'owner-procurement-manager', 'contract.draft.manage', 'contract', $this->tender, $contractId);
        Passport::actingAs($this->ceo);
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertOk();

        // Running the sync again adds nothing twice; the contractor company's records are not touched.
        app(\App\Modules\IdentityAccess\Services\CompanyWideRoleSync::class)->syncAll();
        self::assertSame(1, (clone $derived)->where('scope_kind', 'contract')->count());
        self::assertFalse(DB::table('scoped_access_grants')->where('derived_from_grant_id', $source)->where('company_id', $this->contractorCompany)->exists());

        // Removing the whole-company role removes what it gave.
        DB::table('scoped_access_grants')->where('id', $source)->update(['status' => 'revoked', 'revoked_at' => now()]);
        app(\App\Modules\IdentityAccess\Services\CompanyWideRoleSync::class)->syncCompany($this->ownerCompany);
        self::assertSame(0, DB::table('scoped_access_grants')->where('derived_from_grant_id', $source)->where('status', 'active')->count());
        $this->getJson("/api/v1/contracts/{$contractId}/draft")->assertForbidden();
    }

    /** A priced draft with its inspection times set, so only the payment rules are missing. */
    private function readyDraft(): string
    {
        Passport::actingAs($this->procurement);
        $contractId = $this->createRequest()->assertCreated()->json('data.contract_id');
        $this->grant('procurement', 'owner-procurement-manager', 'contract.draft.manage', 'contract', $this->tender, $contractId);
        $this->grant('ceo', 'owner-ceo', 'contract.sign', 'contract', $this->tender, $contractId);
        $this->grant('director', 'contractor-director', 'contract.sign', 'contract', $this->tender, $contractId, $this->contractorCompany);
        $this->putJson("/api/v1/contracts/{$contractId}/draft/boq", ['items' => [$this->line('A-01', '10', 1000)]])->assertOk();
        DB::table('contract_site_inspection_sla_terms')->insert(['id' => (string) Str::uuid(), 'contract_id' => $contractId, 'contract_business_version' => 1, 'terms_version' => 1, 'standard_hours' => 24, 'complex_hours' => 48, 'created_at' => now()]);

        return $contractId;
    }

    private function digest(string $contractId): string
    {
        return (string) $this->getJson("/api/v1/contracts/{$contractId}/draft")->json('data.content_digest');
    }

    /**
     * @param  array<string,mixed>  $changes
     * @return array<string,mixed>
     */
    private function rules(array $changes = []): array
    {
        return [...[
            'advance_basis_points' => 1000, 'recovery_basis_points' => 1000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000, 'vat' => null, 'deductions' => [],
        ], ...$changes];
    }

    private function createRequest(): TestResponse
    {
        return $this->post("/api/v1/tenders/{$this->tender}/contract-draft", [
            'terms_file' => UploadedFile::fake()->createWithContent('contract-terms.pdf', "%PDF-1.4\nContract terms\n"),
            'retention_basis_points' => 500, 'payment_period_days' => 30, 'completion_date' => now()->addYear()->format('Y-m-d'),
        ], ['Accept' => 'application/json']);
    }

    /** @return array<string,mixed> */
    private function line(string $code, string $quantity, int $rate, string $discipline = 'architectural'): array
    {
        return ['item_code' => $code, 'description' => 'Item '.$code, 'discipline' => $discipline, 'unit' => 'm2', 'quantity' => $quantity, 'unit_rate_minor' => $rate, 'location' => null];
    }

    private function letterOfAward(string $state): string
    {
        $id = (string) Str::uuid();
        // The opening session, minutes and bid behind the letter are covered by the tender tests.
        Schema::disableForeignKeyConstraints();
        DB::table('tender_letters_of_award')->insert([
            'id' => $id, 'tender_package_id' => $this->tender, 'session_id' => (string) Str::uuid(), 'minutes_id' => (string) Str::uuid(), 'sealed_bid_id' => (string) Str::uuid(),
            'company_id' => $this->contractorCompany, 'amount_minor' => 99_000_000, 'currency' => 'EGP', 'reason' => 'Lowest compliant', 'awarded_by_customer_account_id' => $this->accounts['ceo'],
            'state' => $state, 'business_version' => 2, 'record_version' => 2, 'awarded_at' => now()->subDay(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        Schema::enableForeignKeyConstraints();

        return $id;
    }

    private function company(string $label, string $type): string
    {
        return Company::query()->create(['id' => (string) Str::uuid(), 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1])->id;
    }

    private function user(string $companyId, string $key): User
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $key, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->accounts[$key] = $account->id;

        return $user;
    }

    private function grant(string $key, string $role, string $permission, string $kind, string $tenderId, ?string $contractId = null, ?string $companyId = null): void
    {
        DB::table('scoped_access_grants')->insert([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$key], 'company_id' => $companyId ?? $this->ownerCompany, 'role_id' => $role,
            'permission_ids' => json_encode([$permission]), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => $kind, 'scope_project_id' => $this->project, 'scope_tender_id' => $kind === 'tender' ? $tenderId : null, 'scope_contract_id' => $contractId,
            'effective_from' => now()->subHour(), 'effective_until' => now()->addYear(), 'grantor_customer_account_id' => $this->accounts[$key], 'issuance_kind' => 'ordinary',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
