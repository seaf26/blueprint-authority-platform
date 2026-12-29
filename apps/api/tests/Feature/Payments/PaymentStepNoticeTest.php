<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\ProjectNotifications\Services\DailyDigests;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use RuntimeException;

/** Spec 374: who is told about each payment step of spec 363, parts 3 to 6, and who is not. */
final class PaymentStepNoticeTest extends PaymentCertificateTestCase
{
    private const RULES = [
        'advance_basis_points' => 1000, 'recovery_basis_points' => 2000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000,
        'vat' => ['basis_points' => 1000, 'after_recovery' => false, 'after_retention' => false], 'deductions' => [],
    ];

    /** @var array<string,int> how many notices each person had when told() last looked */
    private array $seen = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('filesystems.default'));
        $this->person('buyer');
        $this->person('second-finance');
        $all = fn (string $person, string $company, string $role, array $permissions) => $this->grant($person, $company, $role, $permissions, $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $all('finance', 'owner', 'owner-finance', ['payment.installment.verify']);
        $all('second-finance', 'owner', 'owner-finance', ['contract.read', 'ipc.owner-approve', 'payment.installment.verify']);
        $all('director', 'contractor', 'contractor-director', ['payment.receipt.confirm', 'contract.sign']);
        $all('buyer', 'owner', 'owner-procurement-manager', ['contract.draft.manage', 'contract.draft.read']);
        $all('ceo', 'owner', 'owner-ceo', ['contract.sign']);
        $all('engineer', 'contractor', 'contractor-site-engineer', ['payments.ipc.submit']);
        $all('qs', 'consultant', 'execution-quantity-surveyor', ['payments.ipc.qs-certify']);
        $all('re', 'consultant', 'execution-resident-engineer', ['payments.ipc.re-certify']);
    }

    public function test_the_advance_goes_from_finance_to_the_contractor_and_back(): void
    {
        $id = $this->approveAdvance('ceo')->assertCreated()->json('data.id');
        $page = $this->payments()."/advance#payment-{$id}";
        $record = ['payment-transfer-to-record', $page];
        self::assertSame(['director' => ['payment-approved', $page], 'finance' => $record, 'second-finance' => $record], $this->told());

        $this->transfer('finance', $id, 'BANK-001')->assertCreated();
        self::assertSame(['director' => ['payment-receipt-to-confirm', $page]], $this->told());

        $this->confirmReceipt('director', DB::table('payment_contract_transfers')->value('id'))->assertCreated();
        self::assertSame(['ceo' => ['payment-receipt-confirmed', $page], 'finance' => ['payment-receipt-confirmed', $page]], $this->told());
    }

    public function test_the_approver_is_not_asked_to_pay_what_they_approved(): void
    {
        $this->approveAdvance('finance')->assertCreated();
        self::assertSame(['director', 'second-finance'], array_keys($this->told()));
    }

    public function test_a_settlement_and_a_return_of_retention_are_told_like_the_advance(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $this->approve('ceo', $claim, ['different_amount_minor' => 10_000_000 * self::EGP, 'reason' => 'Part is in dispute.'])->assertCreated();
        $this->told();
        Passport::actingAs($this->users['ceo']);
        $id = $this->postJson($this->base().'/settlements/commands:approve', ['command_id' => (string) Str::uuid(), 'amount_minor' => 100 * self::EGP, 'expected_unsettled_minor' => 560_000 * self::EGP, 'reason' => 'Agreed.'])->assertCreated()->json('data.id');
        self::assertSame(['payment-approved', $this->payments()."/advance#payment-{$id}"], $told = $this->told()['director']);
        self::assertStringNotContainsString('100', DailyDigests::TITLES[$told[0]][0]);

        $this->completed();
        Passport::actingAs($this->users['ceo']);
        $id = $this->postJson($this->base().'/retention/commands:approve', ['command_id' => (string) Str::uuid(), 'part' => 'completion', 'expected_to_pay_minor' => 600_000 * self::EGP])->assertCreated()->json('data.id');
        self::assertSame(['director', 'finance', 'second-finance'], array_keys($told = $this->told()));
        self::assertSame(['payment-transfer-to-record', $this->payments()."/advance#payment-{$id}"], $told['finance']);
    }

    public function test_a_variation_claim_moves_from_person_to_person(): void
    {
        $this->advancePaid(4_000_000);
        $variation = $this->variation();
        $claim = $this->claimVariation($variation)->assertCreated()->json('data.claim_id');
        $card = $this->payments()."#variation-payment-{$variation}";
        self::assertSame(['qs' => ['payment-variation-claim-to-check', $card]], $this->told());

        $this->step('qs', $claim, 'check', ['percent_basis_points' => 5000])->assertCreated();
        self::assertSame(['engineer' => ['payment-variation-claim-checked', $card], 're' => ['payment-variation-claim-to-certify', $card]], $this->told());

        $this->step('re', $claim, 'certify', ['percent_basis_points' => 5000])->assertCreated();
        $certificate = ['payment-variation-claim-to-approve', $this->payments()."/certificates/{$claim}"];
        self::assertSame(['ceo' => $certificate, 'engineer' => ['payment-variation-claim-certified', $card], 'finance' => $certificate, 'second-finance' => $certificate], $this->told());

        $this->approve('ceo', $claim)->assertCreated();
        $record = ['payment-transfer-to-record', $this->payments()."#ipc-payment-{$claim}"];
        self::assertSame(['engineer' => ['payment-variation-claim-approved', $card], 'finance' => $record, 'second-finance' => $record], $this->told());
    }

    public function test_a_variation_claim_sent_back_tells_everyone_who_passed_it_on(): void
    {
        $this->advancePaid(4_000_000);
        $variation = $this->variation();
        $back = ['payment-variation-claim-sent-back', $this->payments()."#variation-payment-{$variation}"];
        $claim = $this->claimVariation($variation)->assertCreated()->json('data.claim_id');
        $this->told();
        $this->step('qs', $claim, 'send-back', ['reason' => 'Not started.'])->assertCreated();
        self::assertSame(['engineer' => $back], $this->told());

        $claim = $this->claimVariation($variation)->assertCreated()->json('data.claim_id');
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 5000])->assertCreated();
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 5000])->assertCreated();
        $this->told();
        $this->step('ceo', $claim, 'send-back', ['reason' => 'On hold.'])->assertCreated();
        self::assertSame(['engineer' => $back, 'qs' => $back, 're' => $back], $this->told());
    }

    public function test_an_ordinary_claim_keeps_its_own_notice(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $this->approve('ceo', $claim)->assertCreated();
        self::assertSame(['manager' => ['payment-ipc-owner-instruction-recorded', $this->payments()."#ipc-claim-{$claim}"]], $this->told());
    }

    public function test_the_contractor_hears_of_new_rules_only_after_the_owner_ceo(): void
    {
        $page = $this->payments().'/rules';
        $proposal = $this->prepare();
        self::assertSame(['ceo' => ['payment-rules-to-confirm', $page]], $this->told());

        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        self::assertSame(['buyer' => ['payment-rules-owner-confirmed', $page], 'director' => ['payment-rules-to-confirm', $page]], $this->told());

        $this->answer('confirm', 'director', $proposal)->assertCreated();
        self::assertSame(['buyer' => ['payment-rules-started', $page], 'ceo' => ['payment-rules-started', $page]], $this->told());
    }

    public function test_refused_and_withdrawn_rules_are_told_only_to_those_who_knew(): void
    {
        $page = $this->payments().'/rules';
        $this->answer('refuse', 'ceo', $this->prepare(), ['reason' => 'Too high.'])->assertCreated();
        self::assertSame(['buyer' => ['payment-rules-refused', $page], 'ceo' => ['payment-rules-to-confirm', $page]], $this->told());

        $proposal = $this->prepare();
        $this->told();
        $this->answer('withdraw', 'buyer', $proposal)->assertCreated();
        self::assertSame(['ceo' => ['payment-rules-withdrawn', $page]], $this->told());

        $proposal = $this->prepare();
        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        $this->told();
        $this->answer('withdraw', 'buyer', $proposal)->assertCreated();
        self::assertSame(['ceo' => ['payment-rules-withdrawn', $page], 'director' => ['payment-rules-withdrawn', $page]], $this->told());

        $proposal = $this->prepare();
        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        $this->told();
        $this->answer('refuse', 'director', $proposal, ['reason' => 'Not agreed.'])->assertCreated();
        self::assertSame(['buyer' => ['payment-rules-refused', $page], 'ceo' => ['payment-rules-refused', $page]], $this->told());
    }

    public function test_a_repeated_request_sends_nothing_again(): void
    {
        $command = ['command_id' => (string) Str::uuid()];
        $id = $this->approveAdvance('ceo', $command)->assertCreated()->json('data.id');
        $body = $this->transferBody('BANK-001');
        Passport::actingAs($this->users['finance']);
        $this->postJson($this->base()."/{$id}/transfers", $body)->assertCreated();
        $transfer = DB::table('payment_contract_transfers')->value('id');
        $this->confirmReceipt('director', $transfer, $command['command_id'])->assertCreated();
        $proposal = $this->prepare();
        $answer = ['command_id' => (string) Str::uuid()];
        $this->answer('confirm', 'ceo', $proposal, $answer)->assertCreated();
        $variation = $this->variation();
        $claimed = ['command_id' => (string) Str::uuid(), 'variation_order_id' => $variation, 'percent_basis_points' => 5000];
        Passport::actingAs($this->users['engineer']);
        $claim = $this->postJson($this->variations().'-claims', $claimed)->assertCreated()->json('data.claim_id');
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 5000])->assertCreated();
        $this->told();

        $this->approveAdvance('ceo', $command)->assertOk();
        Passport::actingAs($this->users['finance']);
        $this->postJson($this->base()."/{$id}/transfers", $body)->assertOk();
        $this->confirmReceipt('director', $transfer, $command['command_id'])->assertOk();
        $this->answer('confirm', 'ceo', $proposal, $answer)->assertOk();
        Passport::actingAs($this->users['engineer']);
        $this->postJson($this->variations().'-claims', $claimed)->assertOk();
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 5000])->assertOk();
        self::assertSame([], $this->told());
    }

    public function test_a_step_that_fails_tells_nobody(): void
    {
        $this->approveAdvance('ceo', ['expected_to_pay_minor' => 1])->assertConflict();
        $this->approveAdvance('director')->assertForbidden();
        $this->transfer('finance', (string) Str::uuid(), 'BANK-001')->assertNotFound();
        $proposal = $this->prepare();
        $this->told();
        $this->answer('confirm', 'ceo', $proposal, ['content_digest' => str_repeat('0', 64)])->assertConflict();
        $this->answer('refuse', 'ceo', $proposal, ['reason' => ' '])->assertUnprocessable();
        $claim = $this->claimVariation($this->variation())->assertCreated()->json('data.claim_id');
        $this->told();
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 5000])->assertConflict();
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 4000])->assertUnprocessable();
        self::assertSame([], $this->told());
    }

    /** The notice is part of the step: when the save breaks after it, neither remains. */
    public function test_a_step_that_breaks_while_saving_leaves_no_notice(): void
    {
        $armed = true;
        DB::listen(static function ($query) use (&$armed): void {
            if ($armed && str_starts_with($query->sql, 'insert ignore into `project_notifications`')) {
                $armed = false;
                throw new RuntimeException('Synthetic failure after the notice.');
            }
        });
        $this->approveAdvance('ceo')->assertServerError();
        self::assertFalse($armed);
        self::assertSame([0, 0, 0], [DB::table('payment_contract_payables')->count(), DB::table('payment_contract_audits')->count(), DB::table('project_notifications')->count()]);
        $this->approveAdvance('ceo')->assertCreated();
        self::assertSame(['director', 'finance', 'second-finance'], array_keys($this->told()));
    }

    public function test_a_notice_goes_away_with_the_right_to_open_its_page(): void
    {
        $this->approveAdvance('ceo')->assertCreated();
        $this->claimVariation($this->variation())->assertCreated();
        $this->answer('confirm', 'ceo', $this->prepare())->assertCreated();
        foreach (['finance' => 1, 'qs' => 1, 'director' => 2] as $person => $count) {
            self::assertCount($count, $this->notices($person), $person);
            $id = $this->notices($person)[0]['id'];
            $this->getJson("/api/v1/projects/{$this->project}/notifications/{$id}")->assertOk()->assertJsonPath('data.item.id', $id);
            ScopedAccessGrant::query()->where('customer_account_id', $this->accounts[$person])->update(['status' => 'revoked']);
            self::assertSame([], $this->notices($person), $person);
            $this->getJson("/api/v1/projects/{$this->project}/notifications/{$id}")->assertNotFound();
        }
        // Somebody else's notice cannot be opened either.
        Passport::actingAs($this->users['rival']);
        $this->getJson("/api/v1/projects/{$this->project}/notifications/{$id}")->assertNotFound();
    }

    /** One unknown title or code would hide a person's whole list on the web, so each place must know every code. */
    public function test_every_notice_has_its_words_in_every_place(): void
    {
        $codes = [];
        foreach (['ContractPaymentStepNoticeResolver', 'VariationClaimStepNoticeResolver'] as $resolver) {
            preg_match_all("/'(payment-[a-z-]+)'/", (string) file_get_contents(app_path("Modules/Payments/Services/{$resolver}.php")), $found);
            $codes = [...$codes, ...$found[1]];
        }
        $codes = array_values(array_unique($codes));
        self::assertCount(16, $codes);
        $contract = (string) file_get_contents(base_path('../../contracts/openapi/phases/design.yaml'));
        foreach ($codes as $code) {
            self::assertArrayHasKey($code, DailyDigests::TITLES);
            self::assertMatchesRegularExpression('/[ ,\[]'.$code.'[,\]\s]/', $contract, $code);
        }
    }

    /** Whoever got a notice since the last look, by name: the code and the page it opens. @return array<string,array{string,string}> */
    private function told(): array
    {
        $told = [];
        foreach (array_keys($this->accounts) as $person) {
            $rows = DB::table('project_notifications')->where('recipient_customer_account_id', $this->accounts[$person])->count();
            $new = $rows - ($this->seen[$person] ?? 0);
            $this->seen[$person] = $rows;
            if ($new > 0) {
                $items = $this->notices($person);
                self::assertCount($rows, $items, "{$person} can open every notice they were sent");
                $told[$person] = [$items[0]['code'], $items[0]['targetPath']];
            }
            // Keeps the newest first even when the next step falls in the same second.
            DB::table('project_notifications')->where('recipient_customer_account_id', $this->accounts[$person])->update(['occurred_at' => DB::raw('occurred_at - INTERVAL 1 MINUTE')]);
        }
        ksort($told);

        return $told;
    }

    /** @return list<array{id:string,code:string,targetPath:string}> */
    private function notices(string $person): array
    {
        Passport::actingAs($this->users[$person]);

        return app(ProjectNotifications::class)->list($this->users[$person], $this->project)['items'];
    }

    private function person(string $key): void
    {
        $this->users[$key] = User::factory()->create();
        $this->accounts[$key] = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $this->accounts[$key], 'company_id' => $this->companies['owner'], 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts[$key], 'user_id' => $this->users[$key]->id]);
    }

    private function payments(): string
    {
        return "/dashboard/projects/{$this->project}/contracts/{$this->contract}/payments";
    }

    private function base(): string
    {
        return "/api/v1/contracts/{$this->contract}/contract-payments";
    }

    private function variations(): string
    {
        return "/api/v1/contracts/{$this->contract}/payment-variation";
    }

    /** @param array<string,mixed> $extra */
    private function approveAdvance(string $person, array $extra = []): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'/advance/commands:approve', $extra + ['command_id' => (string) Str::uuid(), 'expected_to_pay_minor' => 4_000_000 * self::EGP]);
    }

    private function transfer(string $person, string $payment, string $reference): TestResponse
    {
        $body = $this->transferBody($reference);
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base()."/{$payment}/transfers", $body);
    }

    /** @return array<string,mixed> */
    private function transferBody(string $reference): array
    {
        Passport::actingAs($this->users['finance']);
        $file = $this->call('POST', $this->base().'/files', ['purpose' => 'transfer'], [], ['file' => UploadedFile::fake()->createWithContent('transfer.pdf', "%PDF-1.4\n% ".Str::uuid())],
            $this->transformHeadersToServerVars(['Idempotency-Key' => (string) Str::uuid(), 'Accept' => 'application/json']))->assertCreated()->json('data.fileVersionId');

        return [
            'command_id' => (string) Str::uuid(), 'transfer_reference' => $reference, 'amount_minor' => 4_000_000 * self::EGP,
            'transferred_at' => now()->format('Y-m-d\TH:i:sP'), 'evidence_file_version_ids' => [$file],
        ];
    }

    private function confirmReceipt(string $person, string $transfer, ?string $command = null): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", ['command_id' => $command ?? (string) Str::uuid()]);
    }

    private function prepare(): string
    {
        Passport::actingAs($this->users['buyer']);

        return $this->postJson("/api/v1/contracts/{$this->contract}/payment-rules/commands:prepare", ['command_id' => (string) Str::uuid(), 'expected_rules_version' => 1, 'rules' => self::RULES, 'starting_figures' => null])->assertCreated()->json('data.id');
    }

    /** @param array<string,mixed> $extra */
    private function answer(string $command, string $person, string $proposal, array $extra = []): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson("/api/v1/contracts/{$this->contract}/payment-rules/proposals/{$proposal}/commands:{$command}", $extra + [
            'command_id' => (string) Str::uuid(), 'content_digest' => (string) DB::table('contract_payment_rule_proposals')->where('id', $proposal)->value('content_digest'),
        ]);
    }

    private function claimVariation(string $variation): TestResponse
    {
        Passport::actingAs($this->users['engineer']);

        return $this->postJson($this->variations().'-claims', ['command_id' => (string) Str::uuid(), 'variation_order_id' => $variation, 'percent_basis_points' => 5000]);
    }

    /** @param array<string,mixed> $body */
    private function step(string $person, string $claim, string $command, array $body): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->variations()."-claims/{$claim}/commands:{$command}", $body);
    }

    private function completed(): void
    {
        $id = (string) Str::uuid();
        DB::table('contract_completion_certificates')->insert(['id' => $id, 'contract_id' => $this->contract, 'project_id' => $this->project, 'certificate_version' => 1, 'contract_record_version' => 1, 'effective_date' => now()->subDays(10)->toDateString(), 'outstanding_items' => '[]', 'evidence_file_version_ids' => '[]', 'issuer_customer_account_id' => $this->accounts['re'], 'issuer_role_reference' => 'execution-resident-engineer', 'issued_at' => now()]);
        DB::table('contract_completion_certificate_approvals')->insert(['id' => (string) Str::uuid(), 'certificate_id' => $id, 'contract_id' => $this->contract, 'certificate_version' => 1, 'actor_customer_account_id' => $this->accounts['ceo'], 'role_reference' => 'owner-ceo', 'approved_at' => now()]);
        DB::table('contract_completion_configurations')->updateOrInsert(['contract_id' => $this->contract], ['defects_liability_duration_days' => 365, 'defect_closure_authority_role_id' => 'owner-ceo', 'updated_by_customer_account_id' => $this->accounts['ceo'], 'updated_at' => now()]);
    }

    private function variation(string $value = '1000000', string $currency = 'EGP', string $state = 'approvals-recorded-work-start-unverified'): string
    {
        $id = (string) Str::uuid();
        $source = DB::table('contract_work_items')->where('id', $this->item)->value('source_file_version_id');
        DB::table('payment_variation_orders')->insert(['id' => $id, 'project_id' => $this->project, 'contract_id' => $this->contract, 'contract_business_version' => 1, 'contract_work_item_id' => $this->item, 'current_business_version' => 1, 'state' => $state, 'created_by_customer_account_id' => $this->accounts['manager'], 'created_by_company_id' => $this->companies['contractor'], 'created_by_role_id' => 'contractor-site-manager', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_variation_order_versions')->insert(['id' => (string) Str::uuid(), 'variation_order_id' => $id, 'contract_id' => $this->contract, 'project_id' => $this->project, 'business_version' => 1, 'contract_business_version' => 1, 'contract_work_item_id' => $this->item, 'work_item_source_file_version_id' => $source, 'work_item_code' => 'C-01', 'origin' => 'Site', 'reason' => 'Extra work', 'changed_scope' => 'Extra walls', 'estimated_value' => $value, 'currency' => $currency, 'time_impact' => 'None', 'evidence_file_version_ids' => '[]', 'created_by_customer_account_id' => $this->accounts['manager'], 'created_by_company_id' => $this->companies['contractor'], 'created_by_role_id' => 'contractor-site-manager', 'created_at' => now()]);
        if ($state === 'approvals-recorded-work-start-unverified') {
            foreach ([['re-scope', 're', 'consultant', 'execution-resident-engineer'], ['owner-value', 'ceo', 'owner', 'owner-ceo']] as [$role, $person, $company, $actorRole]) {
                DB::table('payment_variation_order_decisions')->insert(['id' => (string) Str::uuid(), 'variation_order_id' => $id, 'contract_id' => $this->contract, 'project_id' => $this->project, 'target_business_version' => 1, 'contract_business_version' => 1, 'decision_role' => $role, 'decision' => 'approved', 'rationale' => 'Agreed', 'actor_customer_account_id' => $this->accounts[$person], 'actor_company_id' => $this->companies[$company], 'actor_role_id' => $actorRole, 'decided_at' => now()]);
            }
        }

        return $id;
    }
}
