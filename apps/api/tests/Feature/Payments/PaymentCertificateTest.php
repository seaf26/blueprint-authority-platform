<?php

namespace Tests\Feature\Payments;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;

/** Spec 363, part 2: the certificate, both approvals, its number, and who sees the money. The rates are round examples. */
final class PaymentCertificateTest extends PaymentCertificateTestCase
{
    public function test_two_certificates_pay_the_example_to_the_piastre(): void
    {
        $this->advancePaid(4_000_000);
        $first = $this->certifiedClaim('120000');
        $second = $this->certifiedClaim('35000');

        $shown = $this->certificateFor('ceo', $first);
        self::assertSame(1, $shown['calculation']['certificate_number']);
        self::assertSame(10_560_000 * self::EGP, $shown['calculation']['this_certificate']['to_pay']);
        self::assertTrue($shown['can_approve']);
        $this->approve('ceo', $first)->assertCreated()->assertJsonPath('data.certificate_number', 1)->assertJsonPath('data.approved_minor', 10_560_000 * self::EGP);

        $calculation = $this->certificateFor('finance', $second)['calculation'];
        self::assertSame(2, $calculation['certificate_number']);
        self::assertSame([10_560_000 * self::EGP, 3_080_000 * self::EGP, 13_640_000 * self::EGP],
            [$calculation['before']['to_pay'], $calculation['this_certificate']['to_pay'], $calculation['to_date']['to_pay']]);
        self::assertSame(['120000', '35000', '155000'], [$calculation['lines'][0]['quantity_before'], $calculation['lines'][0]['quantity_this'], $calculation['lines'][0]['quantity_to_date']]);
        $this->approve('finance', $second)->assertCreated()->assertJsonPath('data.certificate_number', 2)->assertJsonPath('data.approved_minor', 3_080_000 * self::EGP);

        // No file is asked for: the frozen calculation is the evidence.
        self::assertSame([null, null], DB::table('payment_ipc_claim_approved_payables')->pluck('evidence_file_version_id')->all());
        self::assertSame('EGP', DB::table('payment_ipc_claim_approved_payables')->where('claim_id', $second)->value('currency'));
        self::assertSame(3_080_000 * self::EGP, (int) DB::table('payment_ipc_claim_approved_payables')->where('claim_id', $second)->value('amount_minor'));
    }

    public function test_the_approved_calculation_stays_as_it_was(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $shown = $this->certificateFor('ceo', $claim)['calculation'];
        $this->approve('ceo', $claim)->assertCreated();
        DB::table('contract_payment_rules')->update(['vat_basis_points' => 5000]);

        $saved = $this->certificateFor('ceo', $claim)['calculation'];
        self::assertEquals($shown, $saved);
    }

    public function test_the_same_approval_sent_twice_is_saved_once(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $command = $this->command('ceo', $claim);
        Passport::actingAs($this->users['ceo']);
        $this->postJson($this->path($claim).'/commands:approve', $command)->assertCreated()->assertJsonPath('data.outcome', 'committed');
        $this->postJson($this->path($claim).'/commands:approve', $command)->assertOk()->assertJsonPath('data.outcome', 'historical-result')->assertJsonPath('data.certificate_number', 1);
        $this->postJson($this->path($claim).'/commands:approve', ['different_amount_minor' => 500, 'reason' => 'Other'] + $command)->assertConflict();
        self::assertSame(1, DB::table('payment_certificate_calculations')->count());
    }

    public function test_the_second_of_two_approvals_at_the_same_moment_must_look_again(): void
    {
        $this->advancePaid(4_000_000);
        $first = $this->certifiedClaim('120000');
        $second = $this->certifiedClaim('35000');
        $firstCommand = $this->command('ceo', $first);
        $secondCommand = $this->command('finance', $second);

        Passport::actingAs($this->users['ceo']);
        $this->postJson($this->path($first).'/commands:approve', $firstCommand)->assertCreated();
        Passport::actingAs($this->users['finance']);
        $this->postJson($this->path($second).'/commands:approve', $secondCommand)->assertConflict()->assertJsonPath('error.code', 'CALCULATION_CHANGED');
        self::assertSame(1, DB::table('payment_certificate_calculations')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_owner_instructions')->count());

        $this->approve('finance', $second)->assertCreated()->assertJsonPath('data.approved_minor', 3_080_000 * self::EGP);
    }

    public function test_a_different_amount_needs_a_reason_that_the_contractor_sees_and_the_difference_does_not_come_back(): void
    {
        $this->advancePaid(4_000_000);
        $first = $this->certifiedClaim('120000');
        $different = 10_380_000 * self::EGP;
        $this->approve('ceo', $first, ['different_amount_minor' => $different])->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $this->approve('ceo', $first, ['different_amount_minor' => $different, 'reason' => '   '])->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $this->approve('ceo', $first, ['reason' => 'A reason without an amount'])->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $this->approve('ceo', $first, ['different_amount_minor' => 10_560_000 * self::EGP, 'reason' => 'Same'])->assertUnprocessable()->assertJsonPath('error.code', 'AMOUNT_NOT_DIFFERENT');
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());

        $this->approve('ceo', $first, ['different_amount_minor' => $different, 'reason' => 'Two columns are being tested again.'])->assertCreated()
            ->assertJsonPath('data.calculated_minor', 10_560_000 * self::EGP)->assertJsonPath('data.approved_minor', $different);
        $seen = $this->certificateFor('director', $first);
        self::assertSame('Two columns are being tested again.', $seen['reason']);
        self::assertSame(180_000 * self::EGP, $seen['difference_minor']);

        // The next certificate pays its own work only; the difference stays listed until the Owner settles it.
        $second = $this->certifiedClaim('35000');
        self::assertSame(3_080_000 * self::EGP, $this->certificateFor('ceo', $second)['calculation']['this_certificate']['to_pay']);
        $this->getJson("/api/v1/contracts/{$this->contract}/payment-certificates")->assertOk()->assertJsonPath('data.unsettled_minor', 180_000 * self::EGP);

        // Settling it: the Owner approves more on a later certificate, again with a reason.
        $this->approve('ceo', $second, ['different_amount_minor' => 3_260_000 * self::EGP, 'reason' => 'The columns passed; the 180,000 is added.'])->assertCreated();
        $this->getJson("/api/v1/contracts/{$this->contract}/payment-certificates")->assertOk()->assertJsonPath('data.unsettled_minor', 0);
    }

    public function test_an_unpaid_advance_blocks_the_certificate(): void
    {
        $claim = $this->certifiedClaim('120000');
        self::assertSame('advance-unpaid', $this->certificateFor('ceo', $claim)['calculation']['blocked_reason']);
        $this->approve('ceo', $claim)->assertConflict()->assertJsonPath('error.code', 'ADVANCE_UNPAID');
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());
    }

    public function test_a_certificate_of_zero_is_recorded_as_nothing_to_pay(): void
    {
        DB::table('contract_payment_rules')->update(['advance_basis_points' => 0, 'recovery_basis_points' => 0]);
        $claim = $this->certifiedClaim('10', certified: '0');
        $this->approve('ceo', $claim)->assertCreated()->assertJsonPath('data.approved_minor', 0)->assertJsonPath('data.certificate_number', 1);
        self::assertSame(0, DB::table('payment_ipc_claim_approved_payables')->count());
        self::assertSame('nothing-to-pay', $this->certificateFor('manager', $claim)['stage']);

        // No amount can be added to it afterwards.
        Passport::actingAs($this->users['ceo']);
        $target = ['recordType' => 'ipc-version', 'recordId' => $claim, 'businessVersion' => 1];
        $this->postJson("/api/v1/contracts/{$this->contract}/ipc-versions/{$claim}/commands/set-approved-payable", ['command' => [
            'commandId' => (string) Str::uuid(), 'commandType' => 'ipc.approved-payable-set', 'target' => $target, 'businessVersion' => $target,
            'expectedConcurrencyVersion' => 1, 'retryKey' => 'payable.set.001', 'approvedPayableMinor' => 100, 'approvedPayableCurrency' => 'EGP',
            'approvedPayableEvidenceFileVersionId' => (string) Str::uuid(),
        ]])->assertConflict()->assertJsonPath('error.code', 'PAYMENT_CERTIFICATE_REQUIRED');
    }

    public function test_the_quantity_surveyors_reduced_quantity_is_what_counts(): void
    {
        DB::table('contract_payment_rules')->update(['advance_basis_points' => 0, 'recovery_basis_points' => 0]);
        $claim = $this->certifiedClaim('100', certified: '80.5');
        self::assertSame('80.5', $this->certificateFor('qs', $claim)['calculation']['lines'][0]['quantity_this']);
        self::assertSame(8_050 * self::EGP, $this->certificateFor('qs', $claim)['calculation']['this_certificate']['work']);
    }

    public function test_only_an_owner_approver_who_did_not_prepare_the_claim_may_approve(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $digest = $this->certificateFor('ceo', $claim)['calculation']['digest'];
        foreach (['owner-pm', 'auditor', 're', 'qs', 'director', 'manager', 'engineer', 'rival'] as $person) {
            Passport::actingAs($this->users[$person]);
            $this->postJson($this->path($claim).'/commands:approve', $this->body($digest))->assertForbidden();
        }
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());

        $own = $this->claim('5', by: 'ceo');
        $this->check($own, '5', '5');
        $this->certify($own);
        self::assertFalse($this->certificateFor('ceo', $own)['can_approve']);
        $this->approve('ceo', $own)->assertForbidden();
        self::assertTrue($this->certificateFor('finance', $own)['can_approve']);
    }

    public function test_each_role_sees_the_amounts_or_only_the_stage(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $this->approve('ceo', $claim)->assertCreated();
        $position = "/api/v1/contracts/{$this->contract}/ipc-versions/{$claim}/payment-position";

        foreach (['ceo', 'finance', 're', 'qs', 'director', 'manager'] as $person) {
            $seen = $this->certificateFor($person, $claim);
            self::assertSame(10_560_000 * self::EGP, $seen['approved_minor'], $person);
            self::assertNotNull($seen['calculation'], $person);
            $this->getJson($position)->assertOk()->assertJsonPath('data.approvedPayableMinor', 10_560_000 * self::EGP);
        }
        foreach (['owner-pm', 'auditor', 'engineer', 'site-engineer'] as $person) {
            $seen = $this->certificateFor($person, $claim);
            self::assertSame('approved', $seen['stage'], $person);
            self::assertSame(1, $seen['certificate_number'], $person);
            self::assertNull($seen['calculation'], $person);
            self::assertSame([], array_intersect(self::AMOUNT_FIELDS, array_keys($seen)), $person);
            $list = $this->getJson("/api/v1/contracts/{$this->contract}/payment-certificates")->assertOk()->assertJsonPath('data.sees_amounts', false)
                ->assertJsonMissingPath('data.unsettled_minor')->assertJsonMissingPath('data.currency')->json('data.items.0');
            self::assertSame([], array_intersect(self::AMOUNT_FIELDS, array_keys($list)), $person);
            $this->getJson($position)->assertNotFound();
        }
        // The losing bidder's director holds the same role on another contract of the same project.
        Passport::actingAs($this->users['rival']);
        $this->getJson("/api/v1/contracts/{$this->contract}/payment-certificates")->assertNotFound();
        $this->getJson($this->path($claim))->assertNotFound();
        $this->getJson($position)->assertNotFound();
    }

    public function test_an_appointment_that_ended_takes_the_consultants_view_away(): void
    {
        $claim = $this->certifiedClaim('120000');
        DB::table('execution_appointments')->update(['effective_until' => now()->subSecond()]);
        Passport::actingAs($this->users['re']);
        $this->getJson($this->path($claim))->assertNotFound();
    }

    public function test_a_contract_with_rules_refuses_the_typed_amount_and_one_without_keeps_it(): void
    {
        $this->advancePaid(4_000_000);
        $claim = $this->certifiedClaim('120000');
        $target = ['recordType' => 'ipc-version', 'recordId' => $claim, 'businessVersion' => 1];
        $old = fn (string $id): array => ['command' => [
            'commandId' => $id, 'commandType' => 'ipc.owner-approve', 'target' => $target, 'expectedConcurrencyVersion' => 1, 'businessVersion' => $target,
            'evidenceFileVersionIds' => [], 'retryKey' => 'owner.approve.001',
        ]];
        Passport::actingAs($this->users['ceo']);
        $this->postJson("/api/v1/ipc-versions/{$claim}/commands/owner-approve", $old((string) Str::uuid()))->assertConflict()->assertJsonPath('error.code', 'PAYMENT_CERTIFICATE_REQUIRED');

        DB::table('contract_payment_rules')->delete();
        $seen = $this->certificateFor('ceo', $claim);
        self::assertNull($seen['calculation']);
        self::assertFalse($seen['can_approve']);
        $this->postJson($this->path($claim).'/commands:approve', $this->body(str_repeat('a', 64)))->assertConflict();
        $this->postJson("/api/v1/ipc-versions/{$claim}/commands/owner-approve", $old((string) Str::uuid()))->assertAccepted();
        self::assertSame('amount-missing', $this->certificateFor('ceo', $claim)['stage']);
    }

    public function test_the_stage_follows_the_claim(): void
    {
        $claim = $this->claim('5');
        self::assertSame('with-quantity-surveyor', $this->certificateFor('engineer', $claim)['stage']);
        self::assertNull($this->certificateFor('ceo', $claim)['calculation']);
        $this->check($claim, '5', '5');
        self::assertSame('with-resident-engineer', $this->certificateFor('engineer', $claim)['stage']);
        $this->certify($claim);
        self::assertSame('with-owner', $this->certificateFor('engineer', $claim)['stage']);
        self::assertSame(now()->addDays(30)->toDateString(), $this->certificateFor('engineer', $claim)['payment_due_date']);
    }
}
