<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;

/** Spec 363, part 6: rules for a contract that is already signed, and a later change of rules. */
final class PaymentRuleChangeTest extends PaymentCertificateTestCase
{
    private const FIGURES = ['work_minor' => 10_000_000 * self::EGP, 'advance_paid_minor' => 4_000_000 * self::EGP, 'advance_recovered_minor' => 1_000_000 * self::EGP, 'retention_held_minor' => 1_000_000 * self::EGP];

    private const RULES = [
        'advance_basis_points' => 0, 'recovery_basis_points' => 2000, 'retention_limit_basis_points' => 500, 'completion_release_basis_points' => 5000,
        'vat' => ['basis_points' => 1000, 'after_recovery' => false, 'after_retention' => false],
        'deductions' => [['name_en' => 'Example deduction', 'name_ar' => 'استقطاع للمثال', 'basis_points' => 200, 'base' => 'work']],
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->users['buyer'] = User::factory()->create();
        $this->accounts['buyer'] = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $this->accounts['buyer'], 'company_id' => $this->companies['owner'], 'label' => 'Synthetic buyer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts['buyer'], 'user_id' => $this->users['buyer']->id]);
        $this->grant('buyer', 'owner', 'owner-procurement-manager', ['contract.draft.manage', 'contract.draft.read'], $this->contract, 'Contracts', 'Active');
        $this->grant('ceo', 'owner', 'owner-ceo', ['contract.sign'], $this->contract, 'Contracts', 'Active');
        $this->grant('director', 'contractor', 'contractor-director', ['contract.sign'], $this->contract, 'Contracts', 'Active');
    }

    public function test_the_first_rules_of_a_signed_contract_count_from_the_starting_figures(): void
    {
        $old = $this->withoutRules();
        $signed = $this->contentDigest();
        self::assertSame(['certificates' => 1, 'work_minor' => 10_000_000 * self::EGP], $this->shown('buyer')['before_rules']);

        $proposal = $this->prepare()->assertCreated()->json('data.id');
        $next = $this->certifiedClaim('100000');
        self::assertNull($this->certificateFor('ceo', $next)['calculation']);
        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        self::assertNull($this->certificateFor('ceo', $next)['calculation'], 'one confirmation starts nothing');
        $this->answer('confirm', 'director', $proposal)->assertCreated();

        $shown = $this->shown('director');
        self::assertSame([1, true, self::FIGURES, 'in-force'], [$shown['rules_version'], $shown['agreed_after_signing'], $shown['starting_figures'], $shown['proposal']['status']]);
        // 20% of the new work is recovered; retention is 10% of the new work and the limit of 2,000,000 counts the 1,000,000 held before.
        $first = $this->certificateFor('ceo', $next)['calculation'];
        self::assertSame([10_000_000 * self::EGP, 2_000_000 * self::EGP, 1_000_000 * self::EGP, 7_800_000 * self::EGP], $this->money($first));
        self::assertSame([4_000_000 * self::EGP, self::FIGURES, null], [$first['advance_paid_minor'], $first['starting_figures'], $first['blocked_reason']]);
        $this->approve('ceo', $next)->assertCreated();

        // Only 1,000,000 of the advance is left, and the retention limit is reached.
        $last = $this->certifiedClaim('100000');
        self::assertSame([10_000_000 * self::EGP, 1_000_000 * self::EGP, 0, 9_800_000 * self::EGP], $this->money($this->certificateFor('ceo', $last)['calculation']));
        $this->approve('ceo', $last)->assertCreated();

        self::assertSame(['work_minor' => 30_000_000 * self::EGP, 'advance_paid_minor' => 4_000_000 * self::EGP, 'advance_recovered_minor' => 4_000_000 * self::EGP, 'retention_held_minor' => 2_000_000 * self::EGP], $this->shown('buyer')['so_far']);
        Passport::actingAs($this->users['ceo']);
        $payments = $this->getJson("/api/v1/contracts/{$this->contract}/contract-payments")->assertOk()->json('data');
        self::assertSame(['paid-before', false, null], [$payments['advance']['status'], $payments['advance']['can_approve'], $payments['advance']['due']]);
        self::assertSame([4_000_000 * self::EGP, 0, 2_000_000 * self::EGP], [$payments['position']['recovered_minor'], $payments['position']['left_to_recover_minor'], $payments['position']['retention_held_minor']]);

        // The certificate from before keeps its own way, and the two signatures still cover the same contract.
        self::assertSame(['amount-missing', null, null], [$this->certificateFor('ceo', $old)['stage'], $this->certificateFor('ceo', $old)['certificate_number'], $this->certificateFor('ceo', $old)['calculation']]);
        self::assertSame($signed, $this->contentDigest());
    }

    public function test_a_certificate_approved_the_old_way_can_still_get_its_amount(): void
    {
        $old = $this->withoutRules();
        $this->agree($this->prepare()->assertCreated()->json('data.id'));
        $target = ['recordType' => 'ipc-version', 'recordId' => $old, 'businessVersion' => 1];
        Passport::actingAs($this->users['ceo']);
        $answer = $this->postJson("/api/v1/contracts/{$this->contract}/ipc-versions/{$old}/commands/set-approved-payable", ['command' => [
            'commandId' => (string) Str::uuid(), 'commandType' => 'ipc.approved-payable-set', 'target' => $target, 'businessVersion' => $target,
            'expectedConcurrencyVersion' => 1, 'retryKey' => 'payable.set.001', 'approvedPayableMinor' => 100, 'approvedPayableCurrency' => 'EGP',
            'approvedPayableEvidenceFileVersionId' => (string) Str::uuid(),
        ]]);
        // It gets as far as checking the file, which this test does not have.
        self::assertNotSame('PAYMENT_CERTIFICATE_REQUIRED', $answer->json('error.code'));
        self::assertGreaterThanOrEqual(400, $answer->status());
    }

    public function test_another_old_certificate_makes_the_typed_figures_out_of_date(): void
    {
        $this->withoutRules();
        $proposal = $this->prepare()->assertCreated()->json('data.id');
        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        $this->approvedTheOldWay('5000');

        self::assertSame(['outdated', false], [$this->shown('director')['proposal']['status'], $this->shown('director')['can_answer']]);
        $this->answer('confirm', 'director', $proposal)->assertConflict()->assertJsonPath('error.code', 'OUTDATED');
        self::assertSame(0, DB::table('contract_payment_rules')->count());
        $this->prepare()->assertConflict()->assertJsonPath('error.code', 'ALREADY_OPEN');
        $this->answer('withdraw', 'buyer', $proposal)->assertCreated();
        $this->agree($this->prepare()->assertCreated()->json('data.id'));
        self::assertSame(1, DB::table('contract_payment_rules')->count());
    }

    public function test_the_steps_belong_to_their_people_in_their_order(): void
    {
        $this->withoutRules();
        foreach (['ceo', 'finance', 'owner-pm', 'auditor', 'director', 'manager'] as $person) {
            $this->prepare(person: $person)->assertForbidden();
        }
        foreach (['re', 'rival'] as $person) {
            $this->prepare(person: $person)->assertNotFound();
        }
        $proposal = $this->prepare()->assertCreated()->json('data.id');
        $this->answer('confirm', 'buyer', $proposal)->assertForbidden();
        $this->answer('confirm', 'finance', $proposal)->assertForbidden();
        // The contractor sees nothing of it, and cannot answer, before the Owner CEO agreed.
        self::assertNull($this->shown('director')['proposal']);
        $this->answer('confirm', 'director', $proposal)->assertNotFound();
        $this->answer('confirm', 'ceo', $proposal, ['content_digest' => str_repeat('0', 64)])->assertConflict()->assertJsonPath('error.code', 'CONTENT_CHANGED');

        $command = ['command_id' => (string) Str::uuid()];
        $id = $this->answer('confirm', 'ceo', $proposal, $command)->assertCreated()->json('data.id');
        $this->answer('confirm', 'ceo', $proposal, $command)->assertOk()->assertJsonPath('data.id', $id);
        $this->answer('confirm', 'ceo', $proposal)->assertConflict()->assertJsonPath('error.code', 'ALREADY_ANSWERED');
        self::assertSame(['waiting-contractor', true], [$this->shown('director')['proposal']['status'], $this->shown('director')['can_answer']]);

        $this->answer('refuse', 'director', $proposal, ['reason' => ' '])->assertUnprocessable();
        $this->answer('refuse', 'director', $proposal, ['reason' => 'The advance recovered is wrong.'])->assertCreated();
        // Both answers in the same second, with the later one's id sorting first: still owner, then contractor.
        DB::table('contract_payment_rule_answers')->where('answer', 'refused')->update(['id' => '00000000-0000-4000-8000-000000000000']);
        DB::table('contract_payment_rule_answers')->update(['answered_at' => now()]);
        self::assertSame(['refused', 'The advance recovered is wrong.', true], [$this->shown('buyer')['proposal']['status'], $this->shown('buyer')['proposal']['answers'][1]['reason'], $this->shown('buyer')['can_prepare']]);
        $this->answer('confirm', 'director', $proposal)->assertConflict();
        self::assertSame(0, DB::table('contract_payment_rules')->count());
        self::assertSame(['payments.contract.rules.prepare', 'payments.contract.rules.confirm', 'payments.contract.rules.refuse'], DB::table('payment_contract_audits')->orderBy('created_at')->orderBy('occurred_at')->pluck('action')->sortBy(static fn (string $action): int => array_search(Str::afterLast($action, '.'), ['prepare', 'confirm', 'refuse'], true))->values()->all());
    }

    public function test_only_the_people_who_agree_or_see_certificates_see_the_figures(): void
    {
        $this->withoutRules();
        $this->agree($this->prepare()->assertCreated()->json('data.id'));
        foreach (['buyer', 'ceo', 'finance', 'director', 'manager', 're', 'qs'] as $person) {
            self::assertSame(self::FIGURES, $this->shown($person)['starting_figures'], $person);
        }
        foreach (['owner-pm', 'auditor', 'engineer', 'site-engineer'] as $person) {
            self::assertSame(['contract_id' => $this->contract, 'contract_active' => true, 'has_payment_rules' => true, 'sees_rules' => false], $this->shown($person), $person);
        }
        Passport::actingAs($this->users['rival']);
        $this->getJson($this->base())->assertNotFound();
    }

    public function test_figures_and_percentages_that_cannot_be_right_are_refused(): void
    {
        $this->withoutRules();
        $this->prepare(figures: ['advance_recovered_minor' => 5_000_000 * self::EGP])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_FIGURES');
        $this->prepare(figures: ['work_minor' => 100])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_FIGURES');
        $this->prepare(['advance_basis_points' => 1000])->assertUnprocessable()->assertJsonPath('error.code', 'ADVANCE_TWICE');
        $this->prepare(['recovery_basis_points' => 0])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_RECOVERY');
        $this->prepare(figures: ['advance_recovered_minor' => 4_000_000 * self::EGP])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_RECOVERY');
        $this->prepare(['recovery_basis_points' => 9000])->assertUnprocessable()->assertJsonPath('error.code', 'RULES_EXCEED_WORK');
        $this->prepare(['vat' => []])->assertUnprocessable()->assertJsonPath('error.code', 'VALIDATION_FAILED');
        $this->send($this->rulesBody() + ['starting_figures' => null])->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_FIGURES');
        $this->send(['expected_rules_version' => 1] + $this->rulesBody() + ['starting_figures' => self::FIGURES])->assertConflict()->assertJsonPath('error.code', 'CONTENT_CHANGED');
        DB::table('contracts')->where('id', $this->contract)->update(['state' => 'Draft']);
        self::assertContains($this->prepare()->status(), [403, 409]);
        self::assertSame(0, DB::table('contract_payment_rule_proposals')->count());
    }

    public function test_an_advance_still_to_be_paid_goes_through_the_app(): void
    {
        $this->withoutRules();
        $this->agree($this->prepare(['advance_basis_points' => 1000, 'recovery_basis_points' => 1000], ['advance_paid_minor' => 0, 'advance_recovered_minor' => 0])->assertCreated()->json('data.id'));
        self::assertSame('advance-unpaid', $this->certificateFor('ceo', $this->certifiedClaim('100000'))['calculation']['blocked_reason']);
    }

    public function test_a_later_change_applies_to_the_work_after_it_and_leaves_old_certificates_alone(): void
    {
        $this->advancePaid(4_000_000);
        $old = $this->certifiedClaim('120000');
        $this->approve('ceo', $old)->assertCreated();
        $before = $this->certificateFor('ceo', $old);
        $rules = ['advance_basis_points' => 1000, 'recovery_basis_points' => 2000, 'retention_limit_basis_points' => null, 'vat' => ['basis_points' => 500, 'after_recovery' => false, 'after_retention' => false],
            'deductions' => [['name_en' => 'New deduction', 'name_ar' => 'استقطاع جديد', 'basis_points' => 100, 'base' => 'work']]] + self::RULES;

        $this->prepare($rules)->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_FIGURES');
        $this->agree($this->send(['expected_rules_version' => 1, 'starting_figures' => null, 'rules' => $rules] + $this->rulesBody())->assertCreated()->json('data.id'));

        self::assertSame($before, $this->certificateFor('ceo', $old));
        $claim = $this->certifiedClaim('10000');
        $next = $this->certificateFor('ceo', $claim)['calculation'];
        // 1,000,000 of work: 20% recovery, 10% retention, 5% VAT, 1% of the new deduction and nothing of the old one.
        self::assertSame([1_000_000 * self::EGP, 200_000 * self::EGP, 100_000 * self::EGP, 740_000 * self::EGP], $this->money($next));
        self::assertSame([2, 2, [10_000 * self::EGP, 0], [0, 240_000 * self::EGP]], [$next['rules_version'], $next['certificate_number'], $next['this_certificate']['deductions'], $next['before']['deductions']]);
        self::assertSame([13_000_000 * self::EGP, 1_400_000 * self::EGP, 1_300_000 * self::EGP], [$next['to_date']['work'], $next['to_date']['recovery'], $next['to_date']['retention']]);
        self::assertArrayNotHasKey('starting_figures', $next);
        $this->approve('ceo', $claim)->assertCreated();

        // Back to the first deduction: it goes on from what was already taken for it.
        $this->agree($this->send(['expected_rules_version' => 2, 'starting_figures' => null, 'rules' => ['advance_basis_points' => 1000, 'recovery_basis_points' => 1000] + self::RULES] + $this->rulesBody())->assertCreated()->json('data.id'));
        $third = $this->certificateFor('ceo', $this->certifiedClaim('10000'))['calculation'];
        self::assertSame([[20_000 * self::EGP, 0], [260_000 * self::EGP, 10_000 * self::EGP]], [$third['this_certificate']['deductions'], $third['to_date']['deductions']]);
        // The limit of 2,000,000 counts everything held so far, and 10% of this work still fits under it.
        self::assertSame(100_000 * self::EGP, $third['this_certificate']['retention']);
    }

    public function test_the_percentage_of_an_advance_already_paid_cannot_change(): void
    {
        $this->withoutRules();
        $this->agree($this->prepare()->assertCreated()->json('data.id'));
        self::assertTrue($this->shown('buyer')['advance_fixed']);
        $change = fn (array $rules): TestResponse => $this->send(['expected_rules_version' => 1, 'starting_figures' => null, 'rules' => $rules + self::RULES] + $this->rulesBody());
        $change(['advance_basis_points' => 500])->assertUnprocessable()->assertJsonPath('error.code', 'ADVANCE_FIXED');
        $this->agree($change(['recovery_basis_points' => 3000])->assertCreated()->json('data.id'));
        // The first starting figures stay with the contract.
        self::assertSame([2, self::FIGURES], [$this->shown('buyer')['rules_version'], $this->shown('buyer')['starting_figures']]);
        self::assertSame(3_000_000 * self::EGP, $this->certificateFor('ceo', $this->certifiedClaim('100000'))['calculation']['this_certificate']['recovery']);
    }

    private function base(): string
    {
        return "/api/v1/contracts/{$this->contract}/payment-rules";
    }

    /** The contract as it was signed before spec 363, with one certificate approved then. */
    private function withoutRules(): string
    {
        DB::table('contract_payment_rules')->delete();

        return $this->approvedTheOldWay('100000');
    }

    private function approvedTheOldWay(string $quantity): string
    {
        $claim = $this->certifiedClaim($quantity);
        DB::table('payment_ipc_claim_owner_instructions')->insert(['id' => (string) Str::uuid(), 'claim_id' => $claim, 'qs_decision_id' => DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim)->value('id'), 're_certification_id' => DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $claim)->value('id'), 'contract_id' => $this->contract, 'target_business_version' => 1, 'target_concurrency_version' => 1, 'owner_customer_account_id' => $this->accounts['ceo'], 'owner_role_id' => 'owner-ceo', 'business_version' => 1, 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now()]);

        return $claim;
    }

    private function contentDigest(): string
    {
        return ContractDraftAdministration::contentDigest(DB::table('contracts')->where('id', $this->contract)->first())['digest'];
    }

    /** @return array<string,mixed> */
    private function shown(string $person): array
    {
        Passport::actingAs($this->users[$person]);

        return $this->getJson($this->base())->assertOk()->json('data');
    }

    /** @return array<string,mixed> */
    private function rulesBody(): array
    {
        return ['command_id' => (string) Str::uuid(), 'expected_rules_version' => 0, 'rules' => self::RULES];
    }

    /** @param array<string,mixed> $rules @param array<string,int> $figures */
    private function prepare(array $rules = [], array $figures = [], string $person = 'buyer'): TestResponse
    {
        return $this->send(['expected_rules_version' => DB::table('contract_payment_rules')->count(), 'rules' => $rules + self::RULES, 'starting_figures' => [...self::FIGURES, ...$figures]] + $this->rulesBody(), $person);
    }

    /** @param array<string,mixed> $body */
    private function send(array $body, string $person = 'buyer'): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base().'/commands:prepare', $body);
    }

    /** @param array<string,mixed> $extra */
    private function answer(string $command, string $person, string $proposal, array $extra = []): TestResponse
    {
        Passport::actingAs($this->users[$person]);

        return $this->postJson($this->base()."/proposals/{$proposal}/commands:{$command}", $extra + [
            'command_id' => (string) Str::uuid(), 'content_digest' => (string) DB::table('contract_payment_rule_proposals')->where('id', $proposal)->value('content_digest'),
        ]);
    }

    private function agree(string $proposal): void
    {
        $this->answer('confirm', 'ceo', $proposal)->assertCreated();
        $this->answer('confirm', 'director', $proposal)->assertCreated();
    }

    /** @param array<string,mixed> $calculation @return array{int,int,int,int} work, recovery, retention, to pay */
    private function money(array $calculation): array
    {
        $now = $calculation['this_certificate'];

        return [$now['work'], $now['recovery'], $now['retention'], $now['to_pay']];
    }
}
