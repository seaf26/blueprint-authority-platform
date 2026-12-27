<?php

namespace Tests\Feature\Payments;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;

/** Spec 363, part 5: the retention goes back in two parts, and only when completion and the defects allow it. */
final class RetentionReleaseTest extends PaymentCertificateTestCase
{
    private const DAYS = 365;

    private string $completion = '';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('filesystems.default'));
        $this->grant('finance', 'owner', 'owner-finance', ['payment.installment.verify'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->grant('director', 'contractor', 'contractor-director', ['payment.receipt.confirm'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->advancePaid(4_000_000);
    }

    public function test_the_first_part_waits_for_a_completion_certificate_in_force(): void
    {
        $this->certificate('120000');
        self::assertSame(['completion-certificate', 'defects-period'], $this->retention()['completion']['missing']);
        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');

        $this->complete(daysAgo: 10, countersigned: false, days: null);
        self::assertSame(['completion-countersign', 'defects-period'], $this->retention()['completion']['missing']);
        $this->countersign();
        self::assertSame(['defects-period'], $this->retention()['completion']['missing']);
        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');
        $this->defectsPeriod(self::DAYS);

        $shown = $this->retention();
        self::assertSame(['waiting-approval', [], true], [$shown['completion']['status'], $shown['completion']['missing'], $shown['completion']['can_approve']]);
        self::assertSame(600_000 * self::EGP, $shown['completion']['due']['to_pay_minor']);
        self::assertSame(['blocked', ['defects-period-running'], null], [$shown['rest']['status'], $shown['rest']['missing'], $shown['rest']['due']]);
        self::assertSame([now()->subDays(10)->toDateString(), now()->subDays(10)->addDays(self::DAYS)->toDateString()], [$shown['completed_on'], $shown['period_ends_on']]);
        $this->release('rest', 1_200_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');
        self::assertSame(0, DB::table('payment_contract_payables')->count());
    }

    public function test_a_completion_date_still_ahead_opens_nothing(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: -3);
        self::assertSame(['completion-date'], $this->retention()['completion']['missing']);
        $this->release('completion', 600_000)->assertConflict();
    }

    public function test_both_parts_return_all_that_was_held_and_the_limit_counts_all_ever_taken(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        $this->release('completion', 600_000)->assertCreated();
        self::assertSame([600_000 * self::EGP, 600_000 * self::EGP], $this->held());
        $this->release('completion', 300_000)->assertConflict()->assertJsonPath('error.code', 'ALREADY_APPROVED');

        // 32,000,000 of work to date would hold 3,200,000. The limit is 2,000,000 over the whole contract, not of what is left.
        $second = $this->certificate('200000');
        self::assertSame(800_000 * self::EGP, $second['this_certificate']['retention']);
        self::assertSame([1_400_000 * self::EGP, 600_000 * self::EGP], $this->held());

        $this->endDefectsPeriod();
        $defect = $this->defect();
        self::assertSame(['open-defects'], $this->retention()['rest']['missing']);
        self::assertSame(1, $this->retention()['open_defects']);
        $this->release('rest', 1_400_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');
        DB::table('contract_defects')->where('id', $defect)->update(['status' => 'closed']);
        self::assertSame(1_400_000 * self::EGP, $this->retention()['rest']['due']['to_pay_minor']);
        $this->release('rest', 1_400_000)->assertCreated();
        self::assertSame([0, 2_000_000 * self::EGP], $this->held());
        $this->release('rest', 1)->assertConflict()->assertJsonPath('error.code', 'ALREADY_APPROVED');
    }

    public function test_no_retention_is_taken_once_the_rest_has_gone_back(): void
    {
        DB::table('contract_payment_rules')->update(['retention_limit_basis_points' => null]);
        $before = $this->certificate('120000');
        self::assertArrayNotHasKey('retention_closed', $before);
        $this->complete(daysAgo: 400);
        // The defects period is over, so the first part goes back with the rest.
        self::assertSame(['with-rest', 'waiting-approval'], [$this->retention()['completion']['status'], $this->retention()['rest']['status']]);
        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');
        $this->release('rest', 1_200_000)->assertCreated();

        $after = $this->certificate('10000');
        self::assertTrue($after['retention_closed']);
        self::assertSame([0, 1_200_000 * self::EGP], [$after['this_certificate']['retention'], $after['to_date']['retention']]);
        // 1,000,000 of work - 100,000 recovery + 100,000 VAT - 20,000 deduction, and nothing held.
        self::assertSame(980_000 * self::EGP, $after['this_certificate']['to_pay']);
        self::assertSame([0, 1_200_000 * self::EGP], $this->held());
        self::assertSame(['with-rest', 'approved'], [$this->retention()['completion']['status'], $this->retention()['rest']['status']]);
    }

    public function test_vat_and_deductions_left_off_the_certificates_are_paid_with_the_release(): void
    {
        DB::table('contract_payment_rules')->update(['vat_after_retention' => true, 'deductions' => '[{"name_en":"Example deduction","name_ar":"استقطاع للمثال","basis_points":200,"base":"net"}]']);
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        $due = $this->retention()['completion']['due'];

        // 600,000 + 10% VAT 60,000 - 2% deduction 12,000.
        self::assertSame([600_000 * self::EGP, 60_000 * self::EGP, 12_000 * self::EGP, 648_000 * self::EGP], [$due['base_minor'], $due['vat_minor'], $due['deductions'][0]['minor'], $due['to_pay_minor']]);
        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'CALCULATION_CHANGED');
        $this->release('completion', 648_000)->assertCreated();
        // What is held goes down by the retention itself, not by what was paid for it.
        self::assertSame([600_000 * self::EGP, 600_000 * self::EGP], $this->held());
    }

    public function test_the_contracts_own_share_decides_what_goes_back_at_completion(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        DB::table('contract_payment_rules')->update(['completion_release_basis_points' => 0]);
        self::assertSame('not-needed', $this->retention()['completion']['status']);
        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'RETENTION_NOT_OPEN');

        DB::table('contract_payment_rules')->update(['completion_release_basis_points' => 10000]);
        $this->release('completion', 1_200_000)->assertCreated();
        self::assertSame([0, 1_200_000 * self::EGP], $this->held());
        $this->endDefectsPeriod();
        self::assertSame('nothing-held', $this->retention()['rest']['status']);
        $this->release('rest', 1)->assertConflict()->assertJsonPath('error.code', 'NOTHING_HELD');
    }

    public function test_only_the_owners_approvers_release_it_and_another_person_pays_it(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        foreach (['owner-pm', 'auditor', 're', 'qs', 'director', 'manager', 'engineer', 'rival'] as $person) {
            $this->release('completion', 600_000, $person)->assertForbidden();
        }
        $command = ['command_id' => (string) Str::uuid(), 'part' => 'completion', 'expected_to_pay_minor' => 600_000 * self::EGP];
        Passport::actingAs($this->users['finance']);
        $id = $this->postJson($this->base().'/retention/commands:approve', $command)->assertCreated()->json('data.id');
        $this->postJson($this->base().'/retention/commands:approve', $command)->assertOk()->assertJsonPath('data.id', $id);
        $this->postJson($this->base().'/retention/commands:approve', ['part' => 'other'] + $command)->assertUnprocessable();
        $this->transfer($id, 'finance')->assertForbidden();

        $this->release('completion', 600_000)->assertConflict()->assertJsonPath('error.code', 'ALREADY_APPROVED');
        self::assertSame(['payments.contract.retention.approve'], DB::table('payment_contract_audits')->pluck('action')->all());
    }

    public function test_the_release_is_paid_and_received_like_the_advance(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        $id = $this->release('completion', 600_000)->assertCreated()->json('data.id');
        $transfer = $this->transfer($id, 'finance')->assertCreated()->json('data.id');
        self::assertSame('paid', $this->retention()['completion']['status']);
        Passport::actingAs($this->users['director']);
        $this->postJson($this->base()."/transfers/{$transfer}/commands:confirm-receipt", ['command_id' => (string) Str::uuid()])->assertCreated();
        self::assertNotNull($this->retention('director')['completion']['payment']['transfers'][0]['received_at']);
    }

    public function test_others_see_where_it_stands_without_amounts(): void
    {
        $this->certificate('120000');
        $this->complete(daysAgo: 10);
        self::assertNull($this->retention('owner-pm')['completion']['due']);
        $this->release('completion', 600_000)->assertCreated();
        foreach (['re', 'qs', 'manager'] as $person) {
            self::assertSame(600_000 * self::EGP, $this->retention($person)['completion']['payment']['amount_minor'], $person);
            self::assertFalse($this->retention($person)['completion']['can_approve'], $person);
        }
        foreach (['owner-pm', 'auditor', 'engineer', 'site-engineer'] as $person) {
            $seen = $this->retention($person)['completion'];
            self::assertSame(['approved', null], [$seen['status'], $seen['due']], $person);
            self::assertSame([], array_intersect(['amount_minor', 'base_minor', 'vat_minor', 'paid_minor', 'deductions'], array_keys($seen['payment'])), $person);
        }
    }

    private function base(): string
    {
        return "/api/v1/contracts/{$this->contract}/contract-payments";
    }

    /** @return array<string,mixed> */
    private function retention(string $person = 'ceo'): array
    {
        Passport::actingAs($this->users[$person]);

        return $this->getJson($this->base())->assertOk()->json('data.retention');
    }

    /** @return array{int,int} held now, returned so far */
    private function held(): array
    {
        Passport::actingAs($this->users['ceo']);
        $position = $this->getJson($this->base())->assertOk()->json('data.position');

        return [$position['retention_held_minor'], $position['retention_returned_minor']];
    }

    private function release(string $part, int $egp, string $person = 'ceo'): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'/retention/commands:approve', ['command_id' => (string) Str::uuid(), 'part' => $part, 'expected_to_pay_minor' => $egp * self::EGP]);
    }

    /** An approved certificate for this quantity at EGP 100. @return array<string,mixed> */
    private function certificate(string $quantity): array
    {
        $claim = $this->certifiedClaim($quantity);
        $calculation = $this->certificateFor('ceo', $claim)['calculation'];
        $this->approve('ceo', $claim)->assertCreated();

        return $calculation;
    }

    private function transfer(string $payment, string $person): TestResponse
    {
        Passport::actingAs($this->users[$person]);
        $file = $this->call('POST', $this->base().'/files', ['purpose' => 'transfer'], [], ['file' => UploadedFile::fake()->createWithContent('transfer.pdf', "%PDF-1.4\n% ".Str::uuid())],
            $this->transformHeadersToServerVars(['Idempotency-Key' => (string) Str::uuid(), 'Accept' => 'application/json']))->assertCreated()->json('data.fileVersionId');

        return $this->postJson($this->base()."/{$payment}/transfers", [
            'command_id' => (string) Str::uuid(), 'transfer_reference' => 'BANK-R1', 'amount_minor' => 600_000 * self::EGP,
            'transferred_at' => now()->format('Y-m-d\TH:i:sP'), 'evidence_file_version_ids' => [$file],
        ]);
    }

    private function complete(int $daysAgo, bool $countersigned = true, ?int $days = self::DAYS): void
    {
        $this->completion = (string) Str::uuid();
        DB::table('contract_completion_certificates')->insert(['id' => $this->completion, 'contract_id' => $this->contract, 'project_id' => $this->project, 'certificate_version' => 1, 'contract_record_version' => 1, 'effective_date' => now()->subDays($daysAgo)->toDateString(), 'outstanding_items' => '[]', 'evidence_file_version_ids' => '[]', 'issuer_customer_account_id' => $this->accounts['re'], 'issuer_role_reference' => 'execution-resident-engineer', 'issued_at' => now()]);
        if ($countersigned) {
            $this->countersign();
        }
        if ($days !== null) {
            $this->defectsPeriod($days);
        }
    }

    private function countersign(): void
    {
        DB::table('contract_completion_certificate_approvals')->insert(['id' => (string) Str::uuid(), 'certificate_id' => $this->completion, 'contract_id' => $this->contract, 'certificate_version' => 1, 'actor_customer_account_id' => $this->accounts['ceo'], 'role_reference' => 'owner-ceo', 'approved_at' => now()]);
    }

    private function defectsPeriod(int $days): void
    {
        DB::table('contract_completion_configurations')->updateOrInsert(['contract_id' => $this->contract], ['defects_liability_duration_days' => $days, 'defect_closure_authority_role_id' => 'owner-ceo', 'updated_by_customer_account_id' => $this->accounts['ceo'], 'updated_at' => now()]);
    }

    /** The certificate is 10 days old: a period of 9 days ended yesterday, one of 10 still has today. */
    private function endDefectsPeriod(): void
    {
        $this->defectsPeriod(10);
        self::assertSame(['defects-period-running'], $this->retention()['rest']['missing']);
        $this->defectsPeriod(9);
    }

    private function defect(): string
    {
        $id = (string) Str::uuid();
        DB::table('contract_defects')->insert(['id' => $id, 'contract_id' => $this->contract, 'project_id' => $this->project, 'certificate_id' => $this->completion, 'certificate_version' => 1, 'description' => 'Synthetic crack.', 'responsible_party_reference' => $this->companies['contractor'], 'evidence_file_version_ids' => '[]', 'reported_by_customer_account_id' => $this->accounts['re'], 'reported_at' => now(), 'status' => 'open']);

        return $id;
    }
}
