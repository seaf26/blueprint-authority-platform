<?php

namespace Tests\Feature\Payments;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;

/** Spec 363, part 3: the advance, settling what is left, and the certificates that wait for and take back the advance. */
final class ContractPaymentTest extends PaymentCertificateTestCase
{
    /** VAT after advance recovery and a deduction on what is left: both are then due with the advance itself. */
    private const AFTER = [
        'vat_after_recovery' => true,
        'deductions' => '[{"name_en":"Example deduction","name_ar":"استقطاع للمثال","basis_points":200,"base":"net"}]',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('filesystems.default'));
        $this->grant('finance', 'owner', 'owner-finance', ['payment.installment.verify'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->grant('director', 'contractor', 'contractor-director', ['payment.receipt.confirm'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
    }

    public function test_the_certificate_waits_until_the_advance_is_paid_in_full_and_then_takes_it_back(): void
    {
        $claim = $this->certifiedClaim('120000');
        self::assertSame('advance-unpaid', $this->certificateFor('ceo', $claim)['calculation']['blocked_reason']);

        $shown = $this->payments('ceo')['advance'];
        self::assertSame('waiting-approval', $shown['status']);
        self::assertTrue($shown['can_approve']);
        self::assertSame(4_000_000 * self::EGP, $shown['due']['base_minor']);
        self::assertSame(4_000_000 * self::EGP, $shown['due']['to_pay_minor']);

        $id = $this->approveAdvance('ceo', 4_000_000)->assertCreated()->json('data.id');
        self::assertSame('approved', $this->payments('ceo')['advance']['status']);
        $this->approveAdvance('finance', 4_000_000)->assertConflict()->assertJsonPath('error.code', 'ALREADY_APPROVED');

        $this->transfer('finance', $id, 3_000_000, 'BANK-001')->assertCreated();
        self::assertSame('part-paid', $this->payments('ceo')['advance']['status']);
        self::assertSame('advance-unpaid', $this->certificateFor('ceo', $claim)['calculation']['blocked_reason']);
        $this->transfer('finance', $id, 2_000_000, 'BANK-002')->assertConflict()->assertJsonPath('error.code', 'AMOUNT_EXCEEDS_BALANCE');
        $this->transfer('finance', $id, 1_000_000, 'bank-001')->assertConflict()->assertJsonPath('error.code', 'DUPLICATE_TRANSFER');
        $this->transfer('finance', $id, 1_000_000, 'BANK-002')->assertCreated();

        self::assertSame('paid', $this->payments('ceo')['advance']['status']);
        $calculation = $this->certificateFor('ceo', $claim)['calculation'];
        self::assertNull($calculation['blocked_reason']);
        self::assertSame(1_200_000 * self::EGP, $calculation['this_certificate']['recovery']);
        $this->approve('ceo', $claim)->assertCreated()->assertJsonPath('data.approved_minor', 10_560_000 * self::EGP);
        $position = $this->payments('ceo')['position'];
        self::assertSame([4_000_000 * self::EGP, 1_200_000 * self::EGP, 2_800_000 * self::EGP, 1_200_000 * self::EGP, 2_000_000 * self::EGP],
            [$position['advance_paid_minor'], $position['recovered_minor'], $position['left_to_recover_minor'], $position['retention_held_minor'], $position['retention_limit_minor']]);
    }

    public function test_vat_and_deductions_left_off_the_certificates_are_paid_with_the_advance(): void
    {
        DB::table('contract_payment_rules')->update(self::AFTER);
        $due = $this->payments('ceo')['advance']['due'];

        // 4,000,000 + 10% VAT 400,000 - 2% deduction 80,000.
        self::assertSame([400_000 * self::EGP, 80_000 * self::EGP, 4_320_000 * self::EGP], [$due['vat_minor'], $due['deductions'][0]['minor'], $due['to_pay_minor']]);
        $id = $this->approveAdvance('ceo', 4_320_000)->assertCreated()->json('data.id');
        $this->transfer('finance', $id, 4_320_000, 'BANK-003')->assertCreated();
        $claim = $this->certifiedClaim('120000');
        // Recovery is capped by the advance itself, not by what was transferred.
        self::assertSame(4_000_000 * self::EGP, $this->certificateFor('ceo', $claim)['calculation']['advance_paid_minor']);
    }

    public function test_the_approval_is_refused_when_the_amount_changed_or_the_file_is_not_the_contracts(): void
    {
        $this->approveAdvance('ceo', 3_999_999)->assertConflict()->assertJsonPath('error.code', 'CALCULATION_CHANGED');
        $this->approveAdvance('ceo', 4_000_000, ['guarantee_file_version_id' => (string) Str::uuid()])->assertUnprocessable()->assertJsonPath('error.code', 'FILE_UNAVAILABLE');
        self::assertSame(0, DB::table('payment_contract_payables')->count());

        DB::table('contract_payment_rules')->update(['advance_basis_points' => 0, 'recovery_basis_points' => 0]);
        self::assertSame('not-needed', $this->payments('ceo')['advance']['status']);
        $this->approveAdvance('ceo', 4_000_000)->assertConflict()->assertJsonPath('error.code', 'NO_ADVANCE');
    }

    public function test_an_approval_sent_twice_is_saved_once(): void
    {
        $command = ['command_id' => (string) Str::uuid(), 'expected_to_pay_minor' => 4_000_000 * self::EGP];
        Passport::actingAs($this->users['ceo']);
        $first = $this->postJson($this->base().'/advance/commands:approve', $command)->assertCreated()->json('data.id');
        $this->postJson($this->base().'/advance/commands:approve', $command)->assertOk()->assertJsonPath('data.id', $first);
        $this->postJson($this->base().'/advance/commands:approve', ['expected_to_pay_minor' => 1] + $command)->assertConflict();
        self::assertSame(1, DB::table('payment_contract_payables')->count());
    }

    public function test_only_the_right_people_take_each_step_and_nobody_takes_two(): void
    {
        foreach (['owner-pm', 'auditor', 're', 'qs', 'director', 'manager', 'engineer', 'rival'] as $person) {
            $this->approveAdvance($person, 4_000_000)->assertForbidden();
        }
        $id = $this->approveAdvance('finance', 4_000_000)->assertCreated()->json('data.id');
        // The approver does not record the transfer; the CEO holds no right to record one.
        $this->transfer('finance', $id, 4_000_000, 'BANK-004')->assertForbidden();
        $this->transfer('ceo', $id, 4_000_000, 'BANK-004')->assertForbidden();
        self::assertSame(0, DB::table('payment_contract_transfers')->count());
    }

    public function test_the_contractor_director_confirms_each_transfer_once(): void
    {
        $id = $this->approveAdvance('ceo', 4_000_000)->assertCreated()->json('data.id');
        $transfer = $this->transfer('finance', $id, 4_000_000, 'BANK-005')->assertCreated()->json('data.id');
        $command = ['command_id' => (string) Str::uuid()];
        foreach (['ceo', 'finance', 'manager'] as $person) {
            Passport::actingAs($this->users[$person]);
            $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", $command)->assertForbidden();
        }
        self::assertTrue($this->payments('director')['advance']['payment']['transfers'][0]['can_confirm_receipt']);
        $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", $command)->assertCreated();
        $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", $command)->assertOk();
        $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", ['command_id' => (string) Str::uuid()])->assertConflict()->assertJsonPath('error.code', 'ALREADY_RECEIVED');
        self::assertNotNull($this->payments('director')['advance']['payment']['transfers'][0]['received_at']);
        self::assertSame(1, DB::table('payment_contract_receipts')->count());
    }

    public function test_each_role_sees_the_amounts_or_only_where_the_payment_stands(): void
    {
        $guarantee = $this->upload('ceo', 'guarantee')->assertCreated()->json('data.fileVersionId');
        $id = $this->approveAdvance('ceo', 4_000_000, ['guarantee_file_version_id' => $guarantee])->assertCreated()->json('data.id');
        $proof = $this->upload('finance', 'transfer')->assertCreated()->json('data.fileVersionId');
        $this->transfer('finance', $id, 4_000_000, 'BANK-006', [$proof])->assertCreated();

        foreach (['ceo', 'finance', 're', 'qs', 'director', 'manager'] as $person) {
            $seen = $this->payments($person);
            self::assertSame(4_000_000 * self::EGP, $seen['advance']['payment']['amount_minor'], $person);
            self::assertSame(4_000_000 * self::EGP, $seen['position']['advance_paid_minor'], $person);
            $this->get($this->base()."/files/{$guarantee}/content")->assertOk();
            $this->get($this->base()."/files/{$proof}/content")->assertStatus(in_array($person, ['re', 'qs'], true) ? 404 : 200);
        }
        foreach (['owner-pm', 'auditor', 'engineer', 'site-engineer'] as $person) {
            $seen = $this->payments($person);
            self::assertSame('paid', $seen['advance']['status'], $person);
            self::assertArrayNotHasKey('position', $seen, $person);
            self::assertArrayNotHasKey('unsettled_minor', $seen, $person);
            self::assertSame([], array_intersect(['amount_minor', 'base_minor', 'paid_minor', 'deductions', 'guarantee_file_version_id'], array_keys($seen['advance']['payment'])), $person);
            self::assertSame([], array_intersect(['amount_minor', 'transfer_reference', 'evidence_file_version_ids'], array_keys($seen['advance']['payment']['transfers'][0])), $person);
            self::assertFalse($seen['advance']['can_approve'], $person);
            $this->get($this->base()."/files/{$guarantee}/content")->assertNotFound();
        }
        Passport::actingAs($this->users['rival']);
        $this->getJson($this->base())->assertNotFound();
        $this->get($this->base()."/files/{$guarantee}/content")->assertNotFound();
    }

    public function test_only_the_right_person_can_add_a_file(): void
    {
        $this->upload('director', 'guarantee')->assertNotFound();
        $this->upload('ceo', 'transfer')->assertNotFound();
        $this->upload('finance', 'transfer')->assertCreated();
    }

    public function test_what_was_left_of_a_certificate_can_be_paid_on_its_own(): void
    {
        $id = $this->approveAdvance('ceo', 4_000_000)->assertCreated()->json('data.id');
        $this->transfer('finance', $id, 4_000_000, 'BANK-007')->assertCreated();
        $claim = $this->certifiedClaim('120000');
        $this->approve('ceo', $claim, ['different_amount_minor' => 10_380_000 * self::EGP, 'reason' => 'Two columns are being tested again.'])->assertCreated();
        $shown = $this->payments('ceo');
        self::assertSame(180_000 * self::EGP, $shown['unsettled_minor']);
        self::assertTrue($shown['can_settle']);

        $this->settle('ceo', 200_000, 180_000, 'Passed')->assertUnprocessable()->assertJsonPath('error.code', 'MORE_THAN_UNSETTLED');
        $this->settle('ceo', 100_000, 999_999, 'Passed')->assertConflict()->assertJsonPath('error.code', 'CALCULATION_CHANGED');
        $this->settle('ceo', 100_000, 180_000, '  ')->assertUnprocessable()->assertJsonPath('error.code', 'VALIDATION_FAILED');
        $settlement = $this->settle('ceo', 100_000, 180_000, 'The columns passed.')->assertCreated()->json('data.id');
        self::assertSame(80_000 * self::EGP, $this->payments('ceo')['unsettled_minor']);
        $this->getJson("/api/v1/contracts/{$this->contract}/payment-certificates")->assertOk()->assertJsonPath('data.unsettled_minor', 80_000 * self::EGP);
        $this->settle('ceo', 80_000, 80_000, 'The rest.')->assertCreated();
        self::assertSame(0, $this->payments('ceo')['unsettled_minor']);
        self::assertSame([1, 2], DB::table('payment_contract_payables')->where('kind', 'settlement')->orderBy('sequence')->pluck('sequence')->all());
        $this->transfer('finance', $settlement, 100_000, 'BANK-008')->assertCreated();
        self::assertSame('paid', $this->payments('director')['settlements'][0]['status']);
        self::assertSame('The columns passed.', $this->payments('director')['settlements'][0]['reason']);
    }

    public function test_a_contract_that_is_not_signed_yet_takes_no_payment(): void
    {
        DB::table('contracts')->where('id', $this->contract)->update(['state' => 'Draft']);
        $this->approveAdvance('ceo', 4_000_000)->assertForbidden();
    }

    public function test_the_advance_is_paid_before_the_site_is_handed_over(): void
    {
        DB::table('contracts')->where('id', $this->contract)->update(['site_activation' => 'Locked']);
        $this->approveAdvance('ceo', 4_000_000)->assertCreated();
    }

    private function base(): string
    {
        return "/api/v1/contracts/{$this->contract}/contract-payments";
    }

    /** @return array<string,mixed> */
    private function payments(string $person): array
    {
        Passport::actingAs($this->users[$person]);

        return $this->getJson($this->base())->assertOk()->json('data');
    }

    /** @param array<string,mixed> $extra */
    private function approveAdvance(string $person, int $egp, array $extra = []): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'/advance/commands:approve', $extra + ['command_id' => (string) Str::uuid(), 'expected_to_pay_minor' => $egp * self::EGP]);
    }

    /** @param list<string>|null $files */
    private function transfer(string $person, string $payment, int $egp, string $reference, ?array $files = null): TestResponse
    {
        $files ??= [$this->upload('finance', 'transfer')->json('data.fileVersionId') ?? (string) Str::uuid()];
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base()."/{$payment}/transfers", [
            'command_id' => (string) Str::uuid(), 'transfer_reference' => $reference, 'amount_minor' => $egp * self::EGP,
            'transferred_at' => now()->format('Y-m-d\TH:i:sP'), 'evidence_file_version_ids' => $files,
        ]);
    }

    private function settle(string $person, int $egp, int $unsettled, string $reason): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'/settlements/commands:approve', [
            'command_id' => (string) Str::uuid(), 'amount_minor' => $egp * self::EGP, 'expected_unsettled_minor' => $unsettled * self::EGP, 'reason' => $reason,
        ]);
    }

    private function upload(string $person, string $purpose): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->call('POST', $this->base().'/files', ['purpose' => $purpose], [], ['file' => UploadedFile::fake()->createWithContent("{$purpose}.pdf", "%PDF-1.4\n% {$purpose} ".Str::uuid())],
            $this->transformHeadersToServerVars(['Idempotency-Key' => (string) Str::uuid(), 'Accept' => 'application/json']));
    }
}
