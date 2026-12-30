<?php

namespace Tests\Feature\Accounting;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Payments\Services\VariationClaims;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Feature\Payments\PaymentCertificateTestCase;
use Tests\Support\WatchesAccountingWrites;

/**
 * Spec 370 joined with spec 363: the books read the advance, the certificates, settlements and retention given back from
 * the payment records, taken through their real steps, and count each amount once.
 */
final class AccountingLivePaymentsTest extends PaymentCertificateTestCase
{
    use WatchesAccountingWrites;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('filesystems.default'));
        $this->grant('finance', 'owner', 'owner-finance', ['payment.installment.verify'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->grant('director', 'contractor', 'contractor-director', ['payment.receipt.confirm'], $this->contract, 'ALL_PHASES', 'ALL_RECORD_STATES');
        $this->users['accountant'] = User::factory()->create();
        $this->accounts['accountant'] = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $this->accounts['accountant'], 'company_id' => $this->companies['contractor'], 'label' => 'Synthetic accountant', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts['accountant'], 'user_id' => $this->users['accountant']->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts['accountant'], 'company_id' => $this->companies['contractor'], 'role_id' => 'contractor-accountant',
            'permission_ids' => ['accounting.books.keep'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company', 'scope_company_id' => $this->companies['contractor'], 'scope_project_id' => null, 'scope_tender_id' => null, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $this->accounts['director'], 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $this->books('POST', '/commands:start', ['startDate' => now('Africa/Cairo')->startOfMonth()->toDateString()])->assertOk();
    }

    public function test_every_payment_of_a_contract_reaches_the_books_once(): void
    {
        $advance = $this->money('/advance/commands:approve', ['expected_to_pay_minor' => 4_000_000 * self::EGP]);
        $this->receive($this->transfer($advance, 4_000_000, 'BANK-1'));
        $claim = $this->certifiedClaim('120000');
        // 12,000,000 + 1,200,000 VAT - 1,200,000 advance - 1,200,000 retention - 240,000 = 10,560,000; the owner approves 180,000 less.
        $this->approve('ceo', $claim, ['different_amount_minor' => 10_380_000 * self::EGP, 'reason' => 'Two columns are being tested again.'])->assertCreated();
        $this->money('/settlements/commands:approve', ['amount_minor' => 100_000 * self::EGP, 'expected_unsettled_minor' => 180_000 * self::EGP, 'reason' => 'The columns passed.']);
        $this->complete();
        $this->money('/retention/commands:approve', ['part' => 'completion', 'expected_to_pay_minor' => 600_000 * self::EGP]);

        Passport::actingAs($this->users['ceo']);
        $live = $this->getJson("/api/v1/contracts/{$this->contract}/contract-payments")->assertOk()->json('data');
        $due = $this->books('GET', '/money-due')->assertOk()->json('data');
        $this->assertSame(['workMinor' => 12_000_000 * self::EGP, 'vatMinor' => 1_200_000 * self::EGP, 'retentionMinor' => 1_200_000 * self::EGP, 'advanceMinor' => 1_200_000 * self::EGP, 'deductionMinor' => 240_000 * self::EGP], $due['certificates'][0]['split']);
        $this->assertSame(['certificate', '1', 180_000 * self::EGP], [$due['certificates'][0]['splitSource'], $due['certificates'][0]['number'], $due['certificates'][0]['unsettledMinor']]);
        $this->assertEqualsCanonicalizing(['advance', 'settlement', 'retention'], array_column($due['payments'], 'kind'));
        $this->assertSame((10_380_000 + 100_000 + 600_000) * self::EGP, $due['dueMinor']);
        $this->assertSame([$live['position']['retention_held_minor'], $live['unsettled_minor']], [$due['retentionMinor'], $due['unsettledMinor']]);
        // The certificate says its own parts: nobody types them again.
        $this->books('PUT', "/certificates/{$claim}/parts", ['workMinor' => 10_380_000 * self::EGP, 'vatMinor' => 0, 'retentionMinor' => 0, 'advanceMinor' => 0, 'deductionMinor' => 0, 'recordVersion' => 0])
            ->assertStatus(409)->assertJsonPath('error.code', 'LOCKED');

        $this->sendMonth(5);
        $books = $this->balances();
        $this->assertEquals(['client' => 11_080_000, 'client-unsettled' => 80_000, 'retention' => 600_000, 'advance' => -2_800_000, 'client-deductions' => 240_000, 'income' => -12_000_000, 'vat-out' => -1_200_000, 'bank' => 4_000_000],
            array_map(static fn (int $minor): int => intdiv($minor, self::EGP), $books));
        $this->assertSame($live['position']['left_to_recover_minor'], -$books['advance']);
        $this->assertSame(0, array_sum($books));

        // A second look, and money confirmed later, never send the same thing twice.
        $this->assertSame([], $this->next()['entries']);
        $settlement = (string) DB::table('payment_contract_payables')->where('kind', 'settlement')->value('id');
        $this->receive($this->transfer($settlement, 100_000, 'BANK-2'));
        $this->assertSame(['certificate-receipt'], array_column($this->next()['entries'], 'kind'));
    }

    public function test_vat_and_deductions_paid_with_the_advance_are_in_its_entry(): void
    {
        DB::table('contract_payment_rules')->update(['vat_after_recovery' => true, 'deductions' => '[{"name_en":"Example deduction","name_ar":"استقطاع للمثال","basis_points":200,"base":"net"}]']);
        $this->money('/advance/commands:approve', ['expected_to_pay_minor' => 4_320_000 * self::EGP]);
        $this->sendMonth(1);
        $this->assertEquals(['client' => 4_320_000, 'client-deductions' => 80_000, 'advance' => -4_000_000, 'vat-out' => -400_000], array_map(static fn (int $minor): int => intdiv($minor, self::EGP), $this->balances()));
    }

    public function test_work_done_starts_from_the_agreed_figures_and_counts_variations(): void
    {
        $this->advancePaid(4_000_000);
        $this->oldCertificate('50000', 5_000_000);
        $this->assertSame([null, null], $this->workDone());
        // The rules agreed later start after that certificate, with its work inside the figures.
        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        DB::table('contract_payment_rules')->update(['proposal_id' => (string) Str::uuid(), 'start_work_minor' => 5_000_000 * self::EGP, 'start_advance_paid_minor' => 4_000_000 * self::EGP,
            'start_advance_recovered_minor' => 500_000 * self::EGP, 'start_retention_held_minor' => 500_000 * self::EGP, 'after_certificate_number' => 0]);
        DB::statement('SET FOREIGN_KEY_CHECKS=1');
        $this->assertSame([5_000_000 * self::EGP, 13], $this->workDone());
        $this->assertSame(500_000 * self::EGP, $this->books('GET', '/money-due')->json('data.retentionMinor'));

        $this->approve('ceo', $this->certifiedClaim('70000'))->assertCreated();
        $this->assertSame([12_000_000 * self::EGP, 30], $this->workDone());
        Passport::actingAs($this->users['ceo']);
        $held = $this->getJson("/api/v1/contracts/{$this->contract}/contract-payments")->json('data.position.retention_held_minor');
        $this->assertSame($held, $this->books('GET', '/money-due')->json('data.retentionMinor'));

        // 8,000,000 of approved variations make the contract 48,000,000; one still waiting, or in words, adds nothing.
        $this->variation('8000000', VariationClaims::APPROVED);
        $this->variation('9000000', 'submitted');
        $this->variation('about nine million', VariationClaims::APPROVED);
        $this->assertSame([12_000_000 * self::EGP, 25], $this->workDone());
    }

    /** @param  array<string,mixed>  $body */
    private function books(string $method, string $path, array $body = []): TestResponse
    {
        Passport::actingAs($this->users['accountant']);

        return $this->watched(fn (): TestResponse => $this->json($method, '/api/v1/company/accounting'.$path, $body));
    }

    /** @return array<string,mixed> */
    private function next(): array
    {
        return $this->books('GET', '/monthly-files?month='.now('Africa/Cairo')->format('Y-m'))->assertOk()->json('data.next');
    }

    private function sendMonth(int $entries): void
    {
        DB::table('accounting_accounts')->update(['code' => DB::raw('sort_order')]);
        DB::table('accounting_settings')->update(['list_approved_at' => now()]);
        $next = $this->next();
        $this->assertCount($entries, $next['entries']);
        $this->books('POST', '/monthly-files', ['month' => now('Africa/Cairo')->format('Y-m'), 'entries' => $entries, 'totalMinor' => $next['totalMinor']])->assertOk();
    }

    /** @return array{?int,?int} work done and its percentage of the contract */
    private function workDone(): array
    {
        $project = $this->books('GET', '/costs')->assertOk()->json('data.projects.0');

        return [$project['workMinor'], $project['workPercent']];
    }

    /** @return array<string,int> account key => debit less credit */
    private function balances(): array
    {
        return DB::table('accounting_entry_lines as line')->join('accounting_accounts as account', 'account.id', '=', 'line.account_id')->groupBy('account.account_key')
            ->selectRaw('account.account_key, CAST(SUM(line.debit_minor) AS SIGNED) - CAST(SUM(line.credit_minor) AS SIGNED) as total')->pluck('total', 'account_key')
            ->map(static fn (mixed $total): int => (int) $total)->filter()->all();
    }

    /** @param  array<string,mixed>  $body */
    private function money(string $path, array $body): string
    {
        Passport::actingAs($this->users['ceo']);

        return $this->postJson("/api/v1/contracts/{$this->contract}/contract-payments{$path}", ['command_id' => (string) Str::uuid()] + $body)->assertCreated()->json('data.id');
    }

    private function transfer(string $payment, int $egp, string $reference): string
    {
        Passport::actingAs($this->users['finance']);
        $base = "/api/v1/contracts/{$this->contract}/contract-payments";
        $file = $this->call('POST', $base.'/files', ['purpose' => 'transfer'], [], ['file' => UploadedFile::fake()->createWithContent('transfer.pdf', "%PDF-1.4\n% ".Str::uuid())],
            $this->transformHeadersToServerVars(['Idempotency-Key' => (string) Str::uuid(), 'Accept' => 'application/json']))->assertCreated()->json('data.fileVersionId');

        return $this->postJson("{$base}/{$payment}/transfers", ['command_id' => (string) Str::uuid(), 'transfer_reference' => $reference, 'amount_minor' => $egp * self::EGP,
            'transferred_at' => now()->format('Y-m-d\TH:i:sP'), 'evidence_file_version_ids' => [$file]])->assertCreated()->json('data.id');
    }

    private function receive(string $transfer): void
    {
        Passport::actingAs($this->users['director']);
        $this->postJson("/api/v1/contracts/{$this->contract}/contract-payments/transfers/{$transfer}/commands:confirm-receipt", ['command_id' => (string) Str::uuid()])->assertCreated();
    }

    private function complete(): void
    {
        $id = (string) Str::uuid();
        DB::table('contract_completion_certificates')->insert(['id' => $id, 'contract_id' => $this->contract, 'project_id' => $this->project, 'certificate_version' => 1, 'contract_record_version' => 1,
            'effective_date' => now()->subDays(10)->toDateString(), 'outstanding_items' => '[]', 'evidence_file_version_ids' => '[]', 'issuer_customer_account_id' => $this->accounts['re'], 'issuer_role_reference' => 'execution-resident-engineer', 'issued_at' => now()]);
        DB::table('contract_completion_certificate_approvals')->insert(['id' => (string) Str::uuid(), 'certificate_id' => $id, 'contract_id' => $this->contract, 'certificate_version' => 1,
            'actor_customer_account_id' => $this->accounts['ceo'], 'role_reference' => 'owner-ceo', 'approved_at' => now()]);
        DB::table('contract_completion_configurations')->insert(['contract_id' => $this->contract, 'defects_liability_duration_days' => 365, 'defect_closure_authority_role_id' => 'owner-ceo',
            'updated_by_customer_account_id' => $this->accounts['ceo'], 'updated_at' => now()]);
    }

    /** A certificate approved before the contract had payment rules: an amount, and nothing about its parts. */
    private function oldCertificate(string $quantity, int $approvedEgp): void
    {
        $claim = $this->certifiedClaim($quantity);
        $instruction = (string) Str::uuid();
        $yesterday = now()->subDay();
        DB::table('payment_ipc_claim_owner_instructions')->insert(['id' => $instruction, 'claim_id' => $claim, 'qs_decision_id' => DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim)->value('id'),
            're_certification_id' => DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $claim)->value('id'), 'contract_id' => $this->contract, 'target_business_version' => 1, 'target_concurrency_version' => 1,
            'owner_customer_account_id' => $this->accounts['ceo'], 'owner_role_id' => 'owner-ceo', 'issued_at' => $yesterday, 'created_at' => $yesterday, 'updated_at' => $yesterday]);
        DB::table('payment_ipc_claim_approved_payables')->insert(['id' => (string) Str::uuid(), 'instruction_id' => $instruction, 'claim_id' => $claim, 'claim_business_version' => 1, 'amount_minor' => $approvedEgp * self::EGP,
            'currency' => 'EGP', 'evidence_file_version_id' => (string) Str::uuid(), 'owner_customer_account_id' => $this->accounts['ceo'], 'approved_at' => $yesterday, 'created_at' => $yesterday, 'updated_at' => $yesterday]);
    }

    private function variation(string $value, string $state): void
    {
        $id = (string) Str::uuid();
        $times = ['created_by_customer_account_id' => $this->accounts['ceo'], 'created_by_company_id' => $this->companies['owner'], 'created_by_role_id' => 'owner-ceo', 'created_at' => now()];
        $scope = ['project_id' => $this->project, 'contract_id' => $this->contract, 'contract_business_version' => 1, 'contract_work_item_id' => $this->item];
        DB::table('payment_variation_orders')->insert(['id' => $id, 'current_business_version' => 1, 'state' => $state, 'updated_at' => now()] + $scope + $times);
        DB::table('payment_variation_order_versions')->insert(['id' => (string) Str::uuid(), 'variation_order_id' => $id, 'business_version' => 1, 'work_item_source_file_version_id' => (string) Str::uuid(), 'work_item_code' => 'C-01',
            'origin' => 'Synthetic', 'reason' => 'Synthetic', 'changed_scope' => 'Synthetic', 'estimated_value' => $value, 'currency' => 'EGP', 'time_impact' => 'None', 'evidence_file_version_ids' => '[]'] + $scope + $times);
    }
}
