<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\IdentityAccess\Mail\CompanyInvitationMail;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\Support\SeedsTechnicalAssessment;
use Tests\TestCase;

/**
 * The first-release cycle from the platform to an unlocked Site, driven through the real endpoints so that the seams between
 * modules are exercised: administrator-issued grants must carry exactly the roles and permissions that the tender, contract
 * and handover endpoints check. Design and the tender up to the sealed bids are fixtures (their own tests cover them); site
 * work and payment claims after the Site opens are covered by the Site and Payments tests and the money unit test.
 */
final class FirstReleaseCycleTest extends TestCase
{
    use RefreshDatabase;
    use SeedsTechnicalAssessment;

    private const PASSWORD = 'Correct-horse-battery-9';

    /** @var array<string,string> customer account id by key */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $companies = [];

    private string $project;

    private string $tender;

    private string $contractorBid;

    private string $rivalBid;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Storage::fake('local');
        config(['tender.financial_envelope_key' => base64_encode(random_bytes(32))]);
    }

    public function test_the_cycle_from_onboarding_to_an_unlocked_site(): void
    {
        $this->onboardCompanies();
        $this->inviteColleagues();
        $this->setUpProjectAndSealedBids();
        $this->issueTenderGrants();

        // --- Tender: open, minutes, award, Letter of Award --------------------------------------------------------
        $this->actAs('chair');
        $this->postJson("/api/v1/tenders/{$this->tender}/opening-session")->assertCreated();
        $this->get("/api/v1/tenders/{$this->tender}/opening-session/bids/{$this->contractorBid}/financial-offer")->assertOk();
        $entries = [
            ['bid_id' => $this->rivalBid, 'total_minor' => 100_000_000, 'currency' => 'EGP', 'remarks' => null],
            ['bid_id' => $this->contractorBid, 'total_minor' => 95_000_000, 'currency' => 'EGP', 'remarks' => null],
        ];
        $minutes = $this->postJson("/api/v1/tenders/{$this->tender}/opening-session/minutes", ['entries' => $entries])->assertCreated()->json('data.minutes_id');
        $this->postJson("/api/v1/tenders/{$this->tender}/opening-session/minutes/{$minutes}/commands:confirm")->assertOk();
        $this->actAs('member');
        $this->postJson("/api/v1/tenders/{$this->tender}/opening-session/minutes/{$minutes}/commands:confirm")->assertOk()->assertJsonPath('data.final', true);
        $this->actAs('ceo');
        $this->postJson("/api/v1/tenders/{$this->tender}/letter-of-award", ['bid_id' => $this->contractorBid, 'reason' => 'Lowest compliant price'])->assertCreated();
        $this->actAs('director');
        $this->postJson("/api/v1/tenders/{$this->tender}/letter-of-award/commands:respond", ['decision' => 'accept'])->assertOk()->assertJsonPath('data.state', 'accepted');

        // The project's tender list: each owner person sees what their role opens; bid counts only with status access.
        $this->actAs('chair');
        $this->getJson("/api/v1/projects/{$this->project}/tenders")->assertOk()
            ->assertJsonPath('data.items.0.tenderId', $this->tender)->assertJsonPath('data.items.0.awardState', 'accepted')
            ->assertJsonPath('data.items.0.links.openingSession', true);
        $this->actAs('ceo');
        $this->getJson("/api/v1/projects/{$this->project}/tenders")->assertOk()
            ->assertJsonPath('data.items.0.tenderId', $this->tender)->assertJsonPath('data.items.0.links.status', false)
            ->assertJsonPath('data.items.0.counts', null)->assertJsonPath('data.canCreate', false);
        $this->actAs('pm');
        $this->getJson("/api/v1/projects/{$this->project}/tenders")->assertOk()->assertJsonPath('data.items', []);
        $this->actAs('director');
        $this->getJson("/api/v1/projects/{$this->project}/tenders")->assertNotFound();

        // --- Contract: draft from the letter, BOQ with rates, SLA, signing -------------------------------------------
        $this->actAs('procurement');
        $contract = $this->post("/api/v1/tenders/{$this->tender}/contract-draft", [
            'terms_file' => UploadedFile::fake()->createWithContent('contract-terms.pdf', "%PDF-1.4\nContract terms\n"),
            'retention_basis_points' => 500, 'payment_period_days' => 30, 'completion_date' => now()->addYear()->format('Y-m-d'),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.contract_id');
        $this->issueContractGrants($contract);

        $this->actAs('procurement');
        $this->putJson("/api/v1/contracts/{$contract}/draft/boq", ['items' => [
            ['item_code' => 'C-01', 'description' => 'Concrete', 'discipline' => 'structural', 'unit' => 'm3', 'quantity' => '120.5', 'unit_rate_minor' => 250_000, 'location' => null],
            ['item_code' => 'P-01', 'description' => 'Paint', 'discipline' => 'architectural', 'unit' => 'm2', 'quantity' => '900', 'unit_rate_minor' => 4_500, 'location' => null],
        ]])->assertOk()->assertJsonPath('data.totals.contract_value_minor', 34_175_000);
        $this->putJson("/api/v1/contracts/{$contract}/draft/payment-rules", ['advance_basis_points' => 1000, 'recovery_basis_points' => 1000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000, 'vat' => null, 'deductions' => []])->assertOk();
        $items = DB::table('contract_work_items')->where('contract_id', $contract)->pluck('id', 'item_code');
        $this->withHeader('Idempotency-Key', 'e2e-sla')->postJson("/api/v1/contracts/{$contract}/commands:configure-site-inspection-sla", [
            'expected_contract_business_version' => 1, 'expected_contract_record_version' => (int) DB::table('contracts')->where('id', $contract)->value('record_version'),
            'standard_hours' => '24.000', 'complex_hours' => '48.000',
            'work_items' => [['work_item_id' => $items['C-01'], 'inspection_class' => 'complex'], ['work_item_id' => $items['P-01'], 'inspection_class' => 'standard']],
        ])->assertCreated();
        $workspace = $this->getJson("/api/v1/contracts/{$contract}/draft")->assertOk()->assertJsonPath('data.signing_blockers', []);
        $digest = $workspace->json('data.content_digest');
        $this->actAs('ceo');
        $this->postJson("/api/v1/contracts/{$contract}/signatures", ['content_digest' => $digest])->assertCreated()->assertJsonPath('data.outcome', 'pending');
        $this->actAs('director');
        $this->postJson("/api/v1/contracts/{$contract}/signatures", ['content_digest' => $digest])->assertCreated()->assertJsonPath('data.outcome', 'activated');
        self::assertSame('Active', DB::table('contracts')->where('id', $contract)->value('state'));

        // --- Consultant appointment, staffing by company administrators, handover sign-off --------------------------
        $this->actAs('pm');
        $this->postJson("/api/v1/contracts/{$contract}/execution-appointments", ['consultant_company_id' => $this->companies['consultant']])->assertCreated();
        $this->grantAs('consultantAdmin', 're', 'execution-resident-engineer', ['contract.read', 'contract.handover.create', 'contract.handover.sign'], 'contract', $contract);
        $this->grantAs('ownerAdmin', 'pm', 'owner-project-manager', ['contract.read', 'contract.handover.sign'], 'contract', $contract);
        $this->grantAs('contractorAdmin', 'siteManager', 'contractor-site-manager', ['contract.read', 'contract.handover.sign'], 'contract', $contract);

        $this->actAs('re');
        $contractRow = DB::table('contracts')->where('id', $contract)->first();
        $handover = $this->withHeader('Idempotency-Key', 'e2e-handover-create')->postJson("/api/v1/contracts/{$contract}/site-handovers", [
            'expected_contract_record_version' => (int) $contractRow->record_version, 'contract_business_version' => (int) $contractRow->business_version,
            'effective_date' => now()->format('Y-m-d'), 'inspection_date' => now()->subDay()->format('Y-m-d'),
            'site_conditions' => 'Access and boundary inspected.', 'constraints' => 'None.', 'observations' => 'Fenced.',
            'designated_owner_project_manager_id' => $this->accounts['pm'], 'designated_contractor_site_manager_id' => $this->accounts['siteManager'],
        ])->assertCreated()->json('data.ref.record_id');
        $this->post("/api/v1/contracts/{$contract}/site-handovers/{$handover}/attachments", [
            'file' => UploadedFile::fake()->createWithContent('handover-evidence.txt', 'synthetic evidence'),
        ], ['Idempotency-Key' => 'e2e-handover-evidence'])->assertCreated();
        foreach (['pm', 'siteManager', 're'] as $index => $who) {
            $this->actAs($who);
            $this->withHeader('Idempotency-Key', 'e2e-handover-sign-'.$index)->postJson("/api/v1/contracts/{$contract}/site-handovers/{$handover}/commands:sign", ['expected_handover_version' => 1])
                ->assertCreated()->assertJsonPath('data.site_activation', $index === 2 ? 'Available' : 'Locked');
        }
        self::assertSame('Available', DB::table('contracts')->where('id', $contract)->value('site_activation'));
        self::assertSame(3, DB::table('contract_site_handover_signatures')->count());
    }

    // --- Onboarding ---------------------------------------------------------------------------------------------------

    private function onboardCompanies(): void
    {
        $platform = Company::query()->create(['id' => (string) Str::uuid(), 'label' => 'Platform', 'company_types' => ['Platform'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create(['email' => 'root@platform.example.test']);
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $platform->id, 'label' => 'Root', 'status' => 'active', 'record_version' => 1, 'company_capabilities' => ['PLATFORM_ADMINISTRATOR'],
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->users['platform'] = $user;

        foreach (['owner' => ['Owner', 'Nile Developments'], 'consultant' => ['Consultant', 'Delta Consultants'], 'contractor' => ['Contractor', 'Giza Builders']] as $key => [$type, $label]) {
            $this->actAs('platform');
            $companyId = $this->postJson('/api/v1/platform/companies', [
                'label' => $label, 'company_types' => [$type], 'first_administrator_email' => "admin@{$key}.example.test", 'first_administrator_label' => ucfirst($key).' Admin',
            ])->assertCreated()->json('data.company_id');
            $this->companies[$key] = $companyId;
            $this->acceptInvitation("admin@{$key}.example.test", $key.'Admin');
            $this->actAs('platform');
            $this->postJson("/api/v1/platform/companies/{$companyId}/subscription:activate", ['valid_until' => CarbonImmutable::now()->addYear()->toAtomString()])->assertOk();
        }
    }

    private function inviteColleagues(): void
    {
        $team = [
            'ownerAdmin' => [
                'chair' => 'Committee Chair', 'member' => 'Committee Member', 'ceo' => 'Chief Executive', 'procurement' => 'Procurement Manager', 'pm' => 'Project Manager',
            ],
            'contractorAdmin' => ['director' => 'Contractor Director', 'siteManager' => 'Site Manager'],
            'consultantAdmin' => ['re' => 'Resident Engineer'],
        ];
        foreach ($team as $admin => $people) {
            foreach ($people as $key => $label) {
                $this->actAs($admin);
                $email = strtolower("{$key}@example.test");
                $this->postJson('/api/v1/company/invitations', ['email' => $email, 'account_label' => $label])->assertCreated();
                $this->acceptInvitation($email, $key);
            }
        }
    }

    private function acceptInvitation(string $email, string $key): void
    {
        $queued = Mail::queued(CompanyInvitationMail::class, fn (CompanyInvitationMail $mail): bool => $mail->hasTo($email))->last();
        self::assertNotNull($queued, "An invitation email must be queued for {$email}.");
        parse_str((string) parse_url($queued->acceptUrl, PHP_URL_QUERY), $query);
        // The public endpoint is throttled per address (covered elsewhere); this test accepts many invitations in a minute.
        Cache::flush();
        $this->postJson('/api/v1/invitations/accept', ['token' => $query['token'], 'password' => self::PASSWORD])->assertCreated();
        $user = User::query()->where('email', $email)->firstOrFail();
        $this->users[$key] = $user;
        $this->accounts[$key] = (string) CustomerAccountLoginIdentity::query()->where('user_id', $user->id)->value('customer_account_id');
    }

    // --- Fixtures up to the sealed bids ---------------------------------------------------------------------------------

    private function setUpProjectAndSealedBids(): void
    {
        $this->project = Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Tower', 'owner_company_id' => $this->companies['owner'], 'creator_customer_user_id' => $this->users['ceo']->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:cycle:v1'],
        ])->id;
        $this->tender = (string) Str::uuid();
        DB::table('tender_packages')->insert([
            'id' => $this->tender, 'project_id' => $this->project, 'owner_company_id' => $this->companies['owner'], 'package_number' => 'PKG-CYCLE', 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender']), 'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $this->accounts['procurement'], 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'fixture-'.$this->tender,
            'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now()->subDays(10), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => $this->tender, 'initial_deadline' => now()->subDays(8), 'resubmission_deadline' => now()->subDays(6),
            'configured_by_customer_account_id' => $this->accounts['procurement'], 'created_at' => now()->subDays(9),
            'bid_deadline' => now()->subDay(), 'opening_at' => now()->subHour(), 'bid_bond_required' => false,
        ]);
        $configuration = (string) Str::uuid();
        DB::table('tender_opening_configurations')->insert([
            'id' => $configuration, 'tender_package_id' => $this->tender, 'business_version' => 1, 'command_id' => 'cfg-1', 'command_fingerprint' => str_repeat('b', 64),
            'chair_customer_account_id' => $this->accounts['chair'], 'required_attendance' => 2, 'opening_at' => now()->subHour(),
            'configured_by_customer_account_id' => $this->accounts['procurement'], 'created_at' => now()->subDays(2),
        ]);
        foreach ([['chair', 'owner-tender-committee-chair'], ['member', 'owner-tender-committee-member']] as [$key, $role]) {
            DB::table('tender_opening_committee_members')->insert(['id' => (string) Str::uuid(), 'opening_configuration_id' => $configuration, 'customer_account_id' => $this->accounts[$key], 'role_reference' => $role, 'created_at' => now()]);
            DB::table('tender_opening_attendance')->insert([
                'id' => (string) Str::uuid(), 'opening_configuration_id' => $configuration, 'tender_package_id' => $this->tender, 'customer_account_id' => $this->accounts[$key],
                'checked_in_by_user_id' => $this->users[$key]->id, 'role_reference' => $role, 'command_id' => 'att-'.$key, 'command_fingerprint' => str_repeat('d', 64),
                'checked_in_at' => now(), 'created_at' => now(),
            ]);
        }
        $this->contractorBid = $this->bid($this->companies['contractor'], $this->accounts['director'], 'OFFER-CONTRACTOR
95,000,000.00');
        $this->rivalBid = $this->bid($this->rivalCompany(), $this->accounts['contractorAdmin'], 'OFFER-RIVAL
100,000,000.00');
    }

    private function rivalCompany(): string
    {
        return $this->companies['rival'] ??= Company::query()->create(['id' => (string) Str::uuid(), 'label' => 'Rival Builders', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1])->id;
    }

    private function bid(string $companyId, string $representative, string $plaintext): string
    {
        $registration = (string) Str::uuid();
        DB::table('tender_registrations')->insert([
            'id' => $registration, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'representative_customer_account_id' => $representative,
            'state' => 'registered', 'business_version' => 1, 'record_version' => 1, 'command_id' => 'reg-'.$registration, 'command_fingerprint' => str_repeat('e', 64),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $draft = (string) Str::uuid();
        DB::table('tender_bid_drafts')->insert([
            'id' => $draft, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'registration_id' => $registration,
            'created_by_customer_account_id' => $representative, 'package_business_version' => 1, 'status' => 'submitted', 'submitted_at' => now()->subDays(2), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $sealed = app(TenderFinancialEnvelopeCipher::class)->seal($plaintext, $this->tender, $this->project, $companyId, $draft, $registration);
        $envelope = (string) Str::uuid();
        DB::table('tender_bid_draft_financial_envelopes')->insert([
            'id' => $envelope, 'draft_id' => $draft, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'registration_id' => $registration,
            'created_by_customer_account_id' => $representative, 'command_id' => 'env-'.$envelope, 'content_sha256' => hash('sha256', $plaintext),
            'ciphertext' => $sealed->ciphertext, 'nonce' => $sealed->nonce, 'authentication_tag' => $sealed->authenticationTag, 'created_at' => now()->subDays(2),
        ]);
        $bid = (string) Str::uuid();
        DB::table('tender_sealed_bids')->insert([
            'id' => $bid, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'registration_id' => $registration, 'financial_envelope_id' => $envelope,
            'submitted_by_customer_account_id' => $representative, 'package_business_version' => 1, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now()->subDays(2),
            'command_id' => 'bid-'.$bid, 'command_fingerprint' => str_repeat('f', 64), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->seedTechnicalAssessment($this->tender, $bid, $representative);

        return $bid;
    }

    // --- Grants issued over HTTP by company administrators ---------------------------------------------------------------

    private function issueTenderGrants(): void
    {
        $this->grantAs('ownerAdmin', 'chair', 'owner-tender-committee-chair', ['tender.opening.attend'], 'tender', $this->tender);
        $this->grantAs('ownerAdmin', 'member', 'owner-tender-committee-member', ['tender.opening.attend'], 'tender', $this->tender);
        $this->grantAs('ownerAdmin', 'ceo', 'owner-ceo', ['tender.award.approve'], 'tender', $this->tender);
        $this->grantAs('ownerAdmin', 'procurement', 'owner-procurement-manager', ['contract.draft.create'], 'tender', $this->tender);
        $this->grantAs('contractorAdmin', 'director', 'contractor-director', ['tender.loa.respond'], 'tender', $this->tender);
    }

    private function issueContractGrants(string $contract): void
    {
        $this->grantAs('ownerAdmin', 'procurement', 'owner-procurement-manager', ['contract.draft.manage', 'contract.read', 'contract.site-inspection-sla.configure'], 'contract', $contract);
        $this->grantAs('ownerAdmin', 'ceo', 'owner-ceo', ['contract.sign', 'contract.read'], 'contract', $contract);
        $this->grantAs('ownerAdmin', 'pm', 'owner-project-manager', ['contract.execution-appointment.manage'], 'contract', $contract);
        $this->grantAs('contractorAdmin', 'director', 'contractor-director', ['contract.sign', 'contract.read'], 'contract', $contract);
    }

    /**
     * @param  list<string>  $permissions
     */
    private function grantAs(string $admin, string $target, string $role, array $permissions, string $kind, string $scopeId): void
    {
        $this->actAs($admin);
        $scope = $kind === 'tender' ? ['kind' => 'tender', 'project_id' => $this->project, 'tender_id' => $scopeId] : ['kind' => 'contract', 'project_id' => $this->project, 'contract_id' => $scopeId];
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/access-grants', [
            'target_account_id' => $this->accounts[$target], 'role_id' => $role, 'permission_ids' => $permissions, 'scope' => $scope,
            'effective_from' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'effective_until' => now()->addMonths(6)->format('Y-m-d\TH:i:sP'),
            'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'reason' => 'Staffing for the awarded work',
        ])->assertCreated();
    }

    private function actAs(string $key): void
    {
        Passport::actingAs($this->users[$key]);
    }
}
