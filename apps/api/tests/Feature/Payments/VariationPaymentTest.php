<?php

namespace Tests\Feature\Payments;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;

/** Spec 363, part 4: paying an approved variation by the % done, on certificates of its own. */
final class VariationPaymentTest extends PaymentCertificateTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->advancePaid(4_000_000);
        $this->grant('engineer', 'contractor', 'contractor-site-engineer', ['payments.ipc.submit'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->grant('qs', 'consultant', 'execution-quantity-surveyor', ['payments.ipc.qs-certify'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->grant('re', 'consultant', 'execution-resident-engineer', ['payments.ipc.re-certify'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
    }

    public function test_a_variation_is_claimed_checked_certified_and_paid_by_percent_done(): void
    {
        $variation = $this->variation('1000000');
        $first = $this->claimVariation($variation, 5000)->assertCreated()->json('data.claim_id');
        self::assertSame('with-quantity-surveyor', $this->shown('qs')['claim']['stage']);
        self::assertTrue($this->shown('qs')['claim']['can_check']);
        self::assertFalse($this->shown('re')['claim']['can_certify']);
        $this->step('qs', $first, 'check', ['percent_basis_points' => 5000])->assertCreated();
        self::assertTrue($this->shown('re')['claim']['can_certify']);
        $this->step('re', $first, 'certify', ['percent_basis_points' => 5000])->assertCreated();
        self::assertTrue($this->shown('ceo')['claim']['can_approve']);

        $calculation = $this->certificateFor('ceo', $first)['calculation'];
        self::assertNull($calculation['blocked_reason']);
        self::assertSame([], $calculation['lines']);
        self::assertSame([500_000 * self::EGP, 5000, 'C-01'], [$calculation['variation_lines'][0]['amount_this_minor'], $calculation['variation_lines'][0]['basis_points_to_date'], $calculation['variation_lines'][0]['item_code']]);
        $line = $calculation['this_certificate'];
        self::assertSame([500_000 * self::EGP, 500_000 * self::EGP, 50_000 * self::EGP, 50_000 * self::EGP, 50_000 * self::EGP, 440_000 * self::EGP],
            [$line['variations'], $line['work'], $line['recovery'], $line['retention'], $line['vat'], $line['to_pay']]);
        $this->approve('ceo', $first)->assertCreated()->assertJsonPath('data.approved_minor', 440_000 * self::EGP);
        self::assertSame([5000, null], [$this->shown('ceo')['paid_basis_points'], $this->shown('ceo')['claim']]);

        $this->claimVariation($variation, 5000)->assertUnprocessable()->assertJsonPath('error.code', 'PERCENT_INVALID');
        $second = $this->certifiedVariationClaim($variation, 10000);
        $next = $this->certificateFor('ceo', $second)['calculation'];
        self::assertSame([5000, 10000, 500_000 * self::EGP, 440_000 * self::EGP], [$next['variation_lines'][0]['basis_points_before'], $next['variation_lines'][0]['basis_points_to_date'], $next['variation_lines'][0]['amount_this_minor'], $next['this_certificate']['to_pay']]);
    }

    public function test_bill_items_and_variations_add_up_over_their_certificates(): void
    {
        // The example of spec 363, section 4, spread over three certificates: the money to date is the same.
        $this->approve('ceo', $this->certifiedClaim('120000'))->assertCreated()->assertJsonPath('data.approved_minor', 10_560_000 * self::EGP);
        $variation = $this->certifiedVariationClaim($this->variation('1000000'), 5000);
        $this->approve('ceo', $variation)->assertCreated()->assertJsonPath('data.approved_minor', 440_000 * self::EGP);
        $last = $this->certifiedClaim('30000');
        $calculation = $this->certificateFor('ceo', $last)['calculation'];
        self::assertSame([500_000 * self::EGP, 0], [$calculation['variation_lines'][0]['amount_to_date_minor'], $calculation['variation_lines'][0]['amount_this_minor']]);
        self::assertSame([15_500_000 * self::EGP, 13_640_000 * self::EGP, 2_640_000 * self::EGP],
            [$calculation['to_date']['work'], $calculation['to_date']['to_pay'], $calculation['this_certificate']['to_pay']]);
        $this->approve('ceo', $last)->assertCreated();
        // A saved certificate reads back with the digest it was approved with.
        self::assertSame(3, $this->certificateFor('ceo', $last)['certificate_number']);
        self::assertEquals($calculation['variation_lines'], $this->certificateFor('ceo', $last)['calculation']['variation_lines']);
    }

    public function test_only_an_approved_variation_with_a_clear_value_can_be_claimed(): void
    {
        $this->claimVariation($this->variation('1000000', state: 're-scope-approved'), 1000)->assertConflict()->assertJsonPath('error.code', 'NOT_APPROVED');
        foreach ([['about a million', 'EGP'], ['1000000.005', 'EGP'], ['1,000,000', 'EGP'], ['1000000', 'USD'], ['-5', 'EGP'], ['0', 'EGP']] as [$value, $currency]) {
            $this->claimVariation($this->variation($value, $currency), 1000)->assertConflict()->assertJsonPath('error.code', 'VALUE_UNCLEAR');
        }
        $variation = $this->variation('250000.50', 'egp');
        foreach (['manager', 'director', 'ceo', 're', 'rival'] as $person) {
            $this->claimVariation($variation, 1000, $person)->assertForbidden();
        }
        $this->claimVariation($variation, 10001)->assertUnprocessable();
        $this->claimVariation((string) Str::uuid(), 1000)->assertNotFound();
        $command = ['command_id' => (string) Str::uuid(), 'variation_order_id' => $variation, 'percent_basis_points' => 1000];
        Passport::actingAs($this->users['engineer']);
        $claim = $this->postJson($this->base().'-claims', $command)->assertCreated()->json('data.claim_id');
        $this->postJson($this->base().'-claims', $command)->assertOk()->assertJsonPath('data.claim_id', $claim);
        $this->claimVariation($variation, 2000)->assertConflict()->assertJsonPath('error.code', 'CLAIM_OPEN');
        self::assertSame(1, DB::table('payment_ipc_claim_variation_lines')->count());

        DB::table('contract_payment_rules')->delete();
        $this->claimVariation($this->variation('1000'), 1000)->assertConflict()->assertJsonPath('error.code', 'NO_PAYMENT_RULES');
        self::assertSame([], $this->items('engineer'));
    }

    public function test_a_lower_percent_needs_a_reason_and_each_step_takes_its_own_person(): void
    {
        $variation = $this->variation('1000000');
        $claim = $this->claimVariation($variation, 6000)->assertCreated()->json('data.claim_id');
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 6000])->assertConflict()->assertJsonPath('error.code', 'CHECK_REQUIRED');
        foreach (['engineer', 'manager', 're', 'ceo'] as $person) {
            $this->step($person, $claim, 'check', ['percent_basis_points' => 6000])->assertForbidden();
        }
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 7000])->assertUnprocessable()->assertJsonPath('error.code', 'PERCENT_INVALID');
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 4000])->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 4000, 'reason' => 'Two rooms are not finished.'])->assertCreated();
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 4000, 'reason' => 'Two rooms are not finished.'])->assertOk();
        $this->step('qs', $claim, 'certify', ['percent_basis_points' => 4000])->assertForbidden();
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 6500, 'reason' => 'More.'])->assertUnprocessable()->assertJsonPath('error.code', 'PERCENT_INVALID');
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 5000])->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $this->step('re', $claim, 'certify', ['percent_basis_points' => 5000, 'reason' => 'One room was finished since.'])->assertCreated();

        $seen = $this->certificateFor('manager', $claim);
        self::assertSame([6000, 5000], [$seen['variation']['claimed_basis_points'], $seen['variation']['certified_basis_points']]);
        self::assertSame(['Two rooms are not finished.', 'One room was finished since.'], [$this->shown('engineer')['claim']['checked_reason'], $this->shown('engineer')['claim']['certified_reason']]);
    }

    public function test_a_claim_that_is_sent_back_is_never_paid(): void
    {
        $variation = $this->variation('1000000');
        $claim = $this->claimVariation($variation, 5000)->assertCreated()->json('data.claim_id');
        $this->step('re', $claim, 'send-back', ['reason' => 'No.'])->assertForbidden();
        $this->step('qs', $claim, 'send-back', ['reason' => 'The work has not started.'])->assertCreated();
        self::assertSame(['returned', 'The work has not started.'], [$this->shown('engineer')['claim']['stage'], $this->shown('engineer')['claim']['returned_reason']]);
        self::assertTrue($this->shown('engineer')['can_claim']);
        $this->step('qs', $claim, 'check', ['percent_basis_points' => 5000])->assertConflict();

        $again = $this->certifiedVariationClaim($variation, 3000);
        $digest = $this->certificateFor('ceo', $again)['calculation']['digest'];
        $this->step('qs', $again, 'send-back', ['reason' => 'Too late.'])->assertForbidden();
        $this->step('ceo', $again, 'send-back', ['reason' => 'The variation is on hold.'])->assertCreated();
        Passport::actingAs($this->users['ceo']);
        $this->postJson($this->path($again).'/commands:approve', $this->body($digest))->assertConflict();
        self::assertSame(0, DB::table('payment_certificate_calculations')->count());
        self::assertSame('returned', $this->certificateFor('ceo', $again)['stage']);
    }

    public function test_the_quantity_steps_do_not_take_a_variation_claim(): void
    {
        $claim = $this->claimVariation($this->variation('1000000'), 5000)->assertCreated()->json('data.claim_id');
        Passport::actingAs($this->users['qs']);
        $this->withHeaders(['Idempotency-Key' => (string) Str::uuid()])->postJson("/api/v1/contracts/{$this->contract}/payment-ipc-claims/{$claim}/commands:qs-certify", [
            'expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '0.000000000',
        ])->assertStatus(409);
        self::assertSame(0, DB::table('payment_ipc_claim_qs_decisions')->count());
    }

    public function test_each_role_sees_the_value_or_only_the_percent(): void
    {
        $this->claimVariation($this->variation('1000000'), 5000)->assertCreated();
        foreach (['ceo', 'finance', 're', 'qs', 'director', 'manager'] as $person) {
            self::assertSame(1_000_000 * self::EGP, $this->shown($person)['value_minor'], $person);
        }
        foreach (['owner-pm', 'auditor', 'engineer', 'site-engineer'] as $person) {
            self::assertArrayNotHasKey('value_minor', $this->shown($person), $person);
            self::assertSame(5000, $this->shown($person)['claim']['claimed_basis_points'], $person);
        }
        Passport::actingAs($this->users['rival']);
        $this->getJson($this->base().'s')->assertNotFound();
    }

    /** An approved variation whose value cannot be paid as written is revised and approved again. */
    public function test_an_approved_value_that_cannot_be_paid_may_be_revised(): void
    {
        $terms = DB::table('contracts')->where('id', $this->contract)->value('terms_file_version_id');
        DB::table('contract_work_items')->where('id', $this->item)->update(['source_file_version_id' => $terms]);
        $this->grant('manager', 'contractor', 'contractor-site-manager', ['payments.variation-order.propose'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        foreach ([['USD', 201], ['EGP', 409]] as [$currency, $status]) {
            $variation = $this->variation('1000', $currency);
            Passport::actingAs($this->users['manager']);
            $response = $this->postJson("/api/v1/contracts/{$this->contract}/variation-orders/{$variation}/commands:revise", ['command' => [
                'commandId' => (string) Str::uuid(), 'commandType' => 'payments.variation-order.revise', 'contractBusinessVersion' => 1,
                'target' => ['recordType' => 'variation-order', 'recordId' => $variation, 'businessVersion' => 1],
                'origin' => 'Site', 'reason' => 'Currency', 'changedScope' => 'Extra walls', 'estimatedValue' => '1000', 'currency' => 'EGP',
                'timeImpact' => 'None', 'evidenceFileVersionIds' => [(string) Str::uuid()],
            ]]);
            self::assertSame($status, $response->status(), $currency.' '.$response->getContent());
        }
    }

    private function base(): string
    {
        return "/api/v1/contracts/{$this->contract}/payment-variation";
    }

    /** @return list<array<string,mixed>> */
    private function items(string $person): array
    {
        Passport::actingAs($this->users[$person]);

        return $this->getJson($this->base().'s')->assertOk()->json('data.items');
    }

    /** @return array<string,mixed> */
    private function shown(string $person): array
    {
        return $this->items($person)[0];
    }

    private function claimVariation(string $variation, int $basisPoints, string $person = 'engineer'): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'-claims', ['command_id' => (string) Str::uuid(), 'variation_order_id' => $variation, 'percent_basis_points' => $basisPoints]);
    }

    /** @param array<string,mixed> $body */
    private function step(string $person, string $claim, string $command, array $body): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base()."-claims/{$claim}/commands:{$command}", $body);
    }

    private function certifiedVariationClaim(string $variation, int $basisPoints): string
    {
        $claim = $this->claimVariation($variation, $basisPoints)->assertCreated()->json('data.claim_id');
        $this->step('qs', $claim, 'check', ['percent_basis_points' => $basisPoints])->assertCreated();
        $this->step('re', $claim, 'certify', ['percent_basis_points' => $basisPoints])->assertCreated();

        return $claim;
    }

    private function variation(string $value, string $currency = 'EGP', string $state = 'approvals-recorded-work-start-unverified'): string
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
