<?php

namespace Tests\Feature\Accounting;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\SeedsAccountingCompany;
use Tests\TestCase;

/** Spec 384: the bank statement, its pairs, the two balances, and dated cheques. */
final class AccountingBankTest extends TestCase
{
    use RefreshDatabase;
    use SeedsAccountingCompany;

    /** The bank account in the old books on 31 October 2026: EGP 7,440,800. */
    private const OPENING = 744_080_000;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedAccounting();
        Carbon::setTestNow('2026-12-01T09:00:00Z');
        $this->startBooks();
    }

    public function test_the_example_of_the_design_agrees_to_the_piastre(): void
    {
        [$steel, $blockwork, $crane] = $this->designPayments();
        $this->startBank();
        $id = $this->upload([['2026-11-21', 'Transfer to Delta Steel', 'T-900', -32_400_000], ['2026-11-30', 'Account keeping', null, -40_000]], 711_640_000);

        $page = $this->read('accountant', '/bank')->assertOk()->assertJsonPath('data.statement.figures', fn (array $figures): bool => $figures['bankMinor'] === 711_640_000 && $figures['waitingMinor'] === -54_000_000
            && $figures['correctedBankMinor'] === 657_640_000 && $figures['bookMinor'] === 690_080_000 && $figures['openLines'] === 2);
        $page->assertJsonPath('data.statement.lines.0.suggestion', ['key' => 'payment:'.$steel, 'sure' => true, 'choices' => 1])->assertJsonPath('data.statement.lines.1.suggestion', null);
        $lines = array_column($page->json('data.statement.lines'), 'id');
        // A suggestion counts for nothing until it is accepted.
        $this->assertSame(0, DB::table('accounting_bank_matches')->count());
        $this->statementStep('accountant', $id, 'send', 1, 657_640_000)->assertStatus(422)->assertJsonPath('error.code', 'NOT_BALANCED');

        $this->send('accountant', "/bank-statements/{$id}/commands:accept", ['pairs' => [['lineId' => $lines[0], 'bookKey' => 'payment:'.$steel]], 'recordVersion' => 1])->assertOk();
        $this->answer($lines[1], [], $this->account('bank-charges'), 2)->assertOk();
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.figures.toEnterMinor', -40_000)->assertJsonPath('data.statement.figures.waitingMinor', -21_600_000)
            ->assertJsonPath('data.statement.figures.correctedBankMinor', 690_040_000)->assertJsonPath('data.statement.figures.correctedBookMinor', 690_040_000)
            ->assertJsonPath('data.statement.figures.differenceMinor', 0)->assertJsonPath('data.statement.figures.waiting.0.key', 'payment:'.$blockwork);
        $this->statementStep('accountant', $id, 'send', 3, 690_040_000)->assertOk();

        // The charge is written only when another person confirms.
        $this->assertSame(0, DB::table('accounting_entries')->where('kind', 'bank')->count());
        $this->statementStep('accountant', $id, 'confirm', 4, 690_040_000)->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->statementStep('accountant2', $id, 'confirm', 4, 690_040_001)->assertStatus(409);
        $this->read('accountant2')->assertJsonPath('data.waiting', fn (array $lines): bool => in_array(['code' => 'confirm-bank', 'count' => 1, 'path' => '/dashboard/company/accounting/bank'], $lines, true));
        $this->statementStep('accountant2', $id, 'confirm', 4, 690_040_000)->assertOk();
        $this->statementStep('accountant2', $id, 'confirm', 5, 690_040_000)->assertStatus(409);
        $entry = DB::table('accounting_entries')->where('kind', 'bank')->get();
        $this->assertCount(1, $entry);
        $this->assertSame(['bank:'.$lines[1], '2026-11-30'], [$entry[0]->source_key, $entry[0]->entry_date]);
        $this->assertSame(40_000, $this->balances()['bank-charges']);
        $this->assertEveryEntryBalances();

        // What was confirmed is kept as it was seen, also after the books go on.
        $this->read('accountant', '/bank')->assertJsonPath('data.statement', null)->assertJsonPath('data.statements.0.confirmedBy', 'Synthetic accountant2')->assertJsonPath('data.canUpload', true)
            ->assertJsonPath('data.cheques', fn (array $cheques): bool => array_column($cheques, 'state') === ['not-cashed', 'later'] && array_column($cheques, 'id') === [$blockwork, $crane]);
        $this->read('accountant', '/bank?statement='.$id)->assertJsonPath('data.statement.figures.bookMinor', 690_080_000)->assertJsonPath('data.statement.lines.1.entered.nameEn', 'Bank charges');

        // The charge goes into the monthly file, once.
        $this->finishList();
        $kinds = array_column($this->read('accountant', '/monthly-files?month=2026-11')->json('data.next.entries'), 'kind');
        $this->assertSame(1, count(array_keys($kinds, 'bank', true)));
    }

    public function test_a_row_is_never_imported_twice_and_no_day_is_lost(): void
    {
        $this->startBank();
        $rows = [['2026-11-05', 'Fee', null, -100], ['2026-11-05', 'Fee', null, -100], ['2026-11-20', 'Deposit', 'D1', 5_000]];
        // The rows must lead from the opening to the closing balance.
        $this->check($rows, self::OPENING + 4_900)->assertOk()->assertJsonPath('data.problem', 'rowsDiffer')->assertJsonPath('data.differenceMinor', 100);
        $this->save($rows, self::OPENING + 4_900)->assertStatus(422)->assertJsonPath('error.code', 'ROWS_DIFFER');
        $this->check($rows, self::OPENING + 4_800)->assertJsonPath('data', ['problem' => null, 'differenceMinor' => 0, 'newRows' => 3, 'known' => 0, 'beforeStart' => 0, 'startsLate' => false]);
        $this->assertSame(0, DB::table('accounting_bank_lines')->count());

        // Two equal rows on one day are two rows. Sent twice, the statement is saved once.
        $body = $this->statement($rows, self::OPENING + 4_800);
        $this->send('accountant', '/bank-statements', $body)->assertOk();
        $this->send('accountant', '/bank-statements', $body)->assertOk()->assertJsonPath('data.id', $body['id']);
        $this->assertSame(3, DB::table('accounting_bank_lines')->count());
        // The same rows again under another name, with other spaces and letters.
        $again = [['2026-11-05', ' fee ', null, -100], ['2026-11-05', 'FEE', null, -100], ['2026-11-20', 'deposit', 'd-1', 5_000]];
        $this->save($again, self::OPENING + 4_800)->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_IMPORTED');
        $this->save([['2026-12-01', 'New', null, 7]], self::OPENING + 4_807, self::OPENING + 4_800, '2026-12-01', '2026-12-01')->assertStatus(409)->assertJsonPath('error.code', 'STATEMENT_OPEN');
        $this->finish($body['id']);

        // A file that overlaps keeps only what is new.
        $overlap = [['2026-11-20', 'Deposit', 'D1', 5_000], ['2026-12-01', 'Fee', null, -100]];
        $this->check($overlap, self::OPENING + 4_700, self::OPENING - 200, '2026-11-20', '2026-12-01')->assertJsonPath('data.newRows', 1)->assertJsonPath('data.known', 1)->assertJsonPath('data.problem', null);
        // The same rows in the bank's other language are recognised by day and amount, also when their sum is zero and no balance shows it.
        $this->save([['2026-11-05', 'رسوم', null, -100], ['2026-11-05', 'رسوم', null, -100], ['2026-11-20', 'إيداع', 'D1', 5_000]], self::OPENING + 4_800)->assertStatus(409)->assertJsonPath('error.code', 'SAME_ROWS');
        $this->check([['2026-11-20', 'إيداع', null, 5_000], ['2026-12-01', 'Transfer', null, -5_000]], self::OPENING + 4_800, self::OPENING + 4_800, '2026-11-20', '2026-12-01')->assertJsonPath('data.problem', 'sameRows');
        // A further equal row on a saved day is new when the file also holds the saved one.
        $this->check([['2026-11-20', 'Deposit', 'D1', 5_000], ['2026-11-20', 'Second', 'D2', 5_000], ['2026-12-01', 'Fee', null, -100]], self::OPENING + 9_700, self::OPENING - 200, '2026-11-20', '2026-12-01')
            ->assertJsonPath('data.problem', null)->assertJsonPath('data.newRows', 2);
        // One that starts from another balance has a hole before it.
        $this->save([['2026-12-01', 'Fee', null, -100]], self::OPENING + 9_900, self::OPENING + 10_000, '2026-12-01', '2026-12-01')->assertStatus(409)->assertJsonPath('error.code', 'STATEMENT_GAP');
        $this->save($overlap, self::OPENING + 4_700, self::OPENING - 200, '2026-11-20', '2026-12-01')->assertOk();
        $this->assertSame(4, DB::table('accounting_bank_lines')->count());
        $this->assertSame(self::OPENING + 4_800, (int) DB::table('accounting_bank_statements')->orderByDesc('to_date')->value('opening_minor'));

        // The database itself refuses the same line and the same pair.
        $line = (array) DB::table('accounting_bank_lines')->first();
        $this->expectException(UniqueConstraintViolationException::class);
        DB::table('accounting_bank_lines')->insert(['id' => (string) Str::uuid()] + $line);
    }

    public function test_rows_from_before_the_books_are_left_out(): void
    {
        $this->startBank();
        $rows = [['2026-10-20', 'Old', null, -500], ['2026-11-02', 'Fee', null, -100]];
        $this->check($rows, self::OPENING - 100, self::OPENING + 500, '2026-10-15')->assertJsonPath('data.beforeStart', 1)->assertJsonPath('data.newRows', 1);
        $this->save([$rows[0]], self::OPENING, self::OPENING + 500, '2026-10-15')->assertStatus(422)->assertJsonPath('error.code', 'BEFORE_START');
        $this->check([$rows[1]], self::OPENING - 100, self::OPENING, '2026-11-02')->assertJsonPath('data.startsLate', true);
        $id = $this->save($rows, self::OPENING - 100, self::OPENING + 500, '2026-10-15')->assertOk()->json('data.id');
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.openingMinor', self::OPENING)->assertJsonPath('data.statement.from', '2026-11-01')->assertJsonCount(1, 'data.statement.lines');

        // A wrongly read statement can be taken out and uploaded again, until it is confirmed.
        $this->statementStep('accountant', $id, 'remove', 1)->assertOk();
        $this->assertSame(0, DB::table('accounting_bank_lines')->count());
        $this->finish($this->save($rows, self::OPENING - 100, self::OPENING + 500, '2026-10-15')->assertOk()->json('data.id'));
        $this->statementStep('accountant', (string) DB::table('accounting_bank_statements')->value('id'), 'remove', 4)->assertStatus(409);
    }

    public function test_odd_bodies_are_refused(): void
    {
        $good = $this->statement([['2026-11-05', 'Fee', null, -100]], self::OPENING - 100);
        $this->send('accountant', '/bank-statements', $good)->assertStatus(409); // no starting balance yet
        $this->startBank();
        $line = $good['lines'][0];
        foreach ([
            ['extra' => 1], ['id' => 'x'], ['fromDate' => '2026-12-02'], ['toDate' => '2026-12-02'], ['openingMinor' => 1.5], ['closingMinor' => '5'], ['lines' => []], ['lines' => [['amountMinor' => 0] + $line]],
            ['lines' => [['amountMinor' => -1.5] + $line]], ['lines' => [['on' => '2026-10-31'] + $line]], ['lines' => [['on' => '05/11/2026'] + $line]], ['lines' => [['description' => str_repeat('a', 301)] + $line]],
            ['lines' => [['balance' => 1] + $line]], ['lines' => array_fill(0, 2001, $line)],
        ] as $change) {
            $this->send('accountant', '/bank-statements', $change + $good)->assertStatus(422)->assertJsonPath('error.code', 'VALIDATION_FAILED');
        }
        foreach ([['lastDigits' => '123'], ['lastDigits' => '12345'], ['openingMinor' => null], ['items' => [['id' => (string) Str::uuid(), 'on' => '2026-11-01', 'party' => 'Late', 'reference' => null, 'amountMinor' => -5]]]] as $change) {
            $this->startBank($change, 1)->assertStatus(422);
        }
        $this->assertSame(0, DB::table('accounting_bank_lines')->count());
    }

    public function test_an_account_number_is_cut_everywhere_before_it_is_saved(): void
    {
        $long = '100200300400';
        $cheque = $this->pay($this->approvedBill('501', 1_000), 1_000, '2026-11-10', 'cheque', null, '000123456789');
        $this->startBank(['bankName' => 'Bank of Synthetic '.$long, 'lastDigits' => '0400', 'items' => [['id' => (string) Str::uuid(), 'on' => '2026-10-30', 'party' => 'Old '.$long, 'reference' => $long, 'amountMinor' => -5]]]);
        $id = $this->upload([
            ['2026-11-10', 'Cheque 000123456789', '000123456789', -1_000], ['2026-11-11', "From EG380019000500000000{$long} ref 77", $long, 20], ['2026-11-12', 'Account 1002-0030-0400', '١٠٠٢٠٠٣٠٠٤٠٠', 20], ['2026-11-13', 'On 2026-11-13 14:22', '12345678', 20],
        ], self::OPENING - 940);
        $lines = $this->read('accountant', '/bank')->json('data.statement.lines');
        $this->assertSame(['Cheque 000123456789', '000123456789'], [$lines[0]['description'], $lines[0]['reference']]); // the company's own cheque number
        $this->assertSame(['key' => 'payment:'.$cheque, 'sure' => true, 'choices' => 1], $lines[0]['suggestion']);
        $this->assertSame(['From EG••••0400 ref 77', '••••0400'], [$lines[1]['description'], $lines[1]['reference']]);
        $this->assertSame(['Account ••••0400', '••••0400'], [$lines[2]['description'], $lines[2]['reference']]);
        $this->assertSame(['On 2026-11-13 14:22', '12345678'], [$lines[3]['description'], $lines[3]['reference']]);

        $this->answer($lines[1]['id'], [], $this->account('bank-other'), 1, 'From account '.$long)->assertOk();
        foreach (['accounting_bank_settings', 'accounting_bank_opening_items', 'accounting_bank_lines', 'accounting_bank_statements', 'accounting_events', 'accounting_entries'] as $table) {
            $this->assertStringNotContainsString($long, (string) json_encode(DB::table($table)->get()), $table);
        }
        // The history says who did what. No amounts, no words of the bank.
        $this->assertSame(['imported'], DB::table('accounting_events')->where('record_id', $id)->pluck('action')->all());
    }

    public function test_a_pair_needs_the_exact_amount_and_is_used_once(): void
    {
        $bill = $this->approvedBill('601', 10_000);
        $first = $this->pay($bill, 3_000, '2026-11-10');
        $second = $this->pay($bill, 2_000, '2026-11-10');
        $third = $this->pay($bill, 3_000, '2026-11-12');
        $undone = $this->pay($bill, 500, '2026-11-12');
        $this->send('accountant', "/bill-payments/{$undone}/commands:cancel", ['reason' => 'Typed twice'])->assertOk();
        $this->startBank();
        $id = $this->upload([['2026-11-10', 'Two bills', null, -5_000], ['2026-11-12', 'Transfer', null, -3_000], ['2026-11-12', 'Unknown', null, -500]], self::OPENING - 8_500);
        $page = $this->read('accountant', '/bank')->json('data.statement');
        [$both, $one, $unknown] = array_column($page['lines'], 'id');
        // Two payments fit, so the app does not choose.
        $this->assertSame(['key' => null, 'sure' => false, 'choices' => 2], $page['lines'][1]['suggestion']);
        $this->assertNotContains('payment:'.$undone, array_column($page['free'], 'key'));

        foreach ([['payment:'.$first], ['payment:'.$first, 'payment:'.$first], ['payment:'.$second, 'payment:'.$undone], ['payment:'.self::uid(99)]] as $keys) {
            $this->answer($both, $keys, null, 1)->assertStatus(422)->assertJsonPath('error.code', 'PAIR_DIFFERS');
        }
        $this->answer($both, ['payment:'.$first, 'payment:'.$second], null, 1)->assertOk();
        $this->answer($one, ['payment:'.$first], null, 2)->assertStatus(422);
        $this->answer($one, ['payment:'.$third], null, 1)->assertStatus(409);
        $this->answer($one, ['payment:'.$third], null, 2)->assertOk();
        // The same answer again is no quarrel with itself.
        $this->answer($one, ['payment:'.$third], null, 3)->assertOk();
        $this->answer($unknown, ['payment:'.$third], $this->account('bank-charges'), 4)->assertStatus(422);
        $this->answer($unknown, [], $this->account('income'), 4)->assertStatus(422);
        $this->answer($unknown, [], $this->account('bank-other'), 4)->assertStatus(422)->assertJsonPath('error.code', 'REASON_NEEDED');
        $this->answer($unknown, [], $this->account('bank-other'), 4, 'Asked the bank')->assertOk();
        $this->answer($unknown, [], null, 5)->assertOk(); // open again
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.figures.openLines', 1)->assertJsonPath('data.statement.figures.differenceMinor', -500);

        // A paired payment cannot be undone before the pair is.
        $this->send('accountant', "/bill-payments/{$third}/commands:cancel", ['reason' => 'Wrong'])->assertStatus(409)->assertJsonPath('error.code', 'ON_STATEMENT');
        $this->answer($one, [], null, 6)->assertOk();
        $this->send('accountant', "/bill-payments/{$third}/commands:cancel", ['reason' => 'Wrong'])->assertOk();
        $this->assertSame(2, DB::table('accounting_bank_matches')->where('statement_id', $id)->count());
    }

    public function test_the_confirmer_confirms_what_was_on_the_screen(): void
    {
        $bill = $this->approvedBill('701', 10_000);
        $this->startBank();
        $id = $this->upload([['2026-11-05', 'Fee', null, -100]], self::OPENING - 100);
        $line = $this->read('accountant', '/bank')->json('data.statement.lines.0.id');
        // Whoever answered a line cannot confirm, also when another person sent it.
        $this->answer($line, [], $this->account('bank-charges'), 1, null, 'accountant2')->assertOk();
        $this->statementStep('accountant', $id, 'send', 2, self::OPENING - 100)->assertOk();
        $this->statementStep('accountant2', $id, 'confirm', 3, self::OPENING - 100)->assertForbidden();
        $this->answer($line, [], null, 3)->assertStatus(409);
        $this->read('director', '/bank')->assertJsonPath('data.statement.canConfirm', true)->assertJsonPath('data.statement.nobodyCanConfirm', false);
        // A cheque from November written in the meantime changes both balances.
        $this->pay($bill, 4_000, '2026-11-20', 'cheque');
        $this->statementStep('director', $id, 'confirm', 3, self::OPENING - 100)->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->statementStep('director', $id, 'send-back', 3)->assertStatus(422)->assertJsonPath('error.code', 'REASON_NEEDED');
        $this->statementStep('director', $id, 'send-back', 3, null, 'What is this fee?')->assertOk();
        $this->read('accountant')->assertJsonPath('data.waiting', fn (array $lines): bool => in_array('bank-sent-back', array_column($lines, 'code'), true));
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.reason', 'What is this fee?');
        $this->statementStep('accountant', $id, 'send', 4, self::OPENING - 4_100)->assertOk();
        $this->statementStep('director', $id, 'confirm', 5, self::OPENING - 4_100)->assertOk();
    }

    public function test_what_waited_at_the_start_and_what_the_books_date_later(): void
    {
        $old = (string) Str::uuid();
        $this->startBank(['items' => [['id' => $old, 'on' => '2026-10-28', 'party' => 'Old supplier', 'reference' => '4411', 'amountMinor' => -9_000]]]);
        $payment = $this->pay($this->approvedBill('801', 2_000), 2_000, '2026-12-01');
        // The bank still held the old cheque's money when the books started.
        $id = $this->upload([['2026-11-03', 'Cheque 4411', null, -9_000], ['2026-11-30', 'Transfer', null, -2_000]], self::OPENING - 2_000, self::OPENING + 9_000);
        $lines = $this->read('accountant', '/bank')->assertJsonPath('data.statement.lines.0.suggestion.key', 'opening:'.$old)->assertJsonPath('data.statement.lines.0.suggestion.sure', true)
            ->assertJsonPath('data.statement.lines.1.suggestion', ['key' => 'payment:'.$payment, 'sure' => false, 'choices' => 1])->json('data.statement.lines');
        $this->send('accountant', "/bank-statements/{$id}/commands:accept", ['pairs' => [['lineId' => $lines[0]['id'], 'bookKey' => 'opening:'.$old], ['lineId' => $lines[1]['id'], 'bookKey' => 'payment:'.$payment]], 'recordVersion' => 1])->assertOk();
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.figures.earlyMinor', -2_000)->assertJsonPath('data.statement.figures.differenceMinor', 0)->assertJsonPath('data.statement.figures.waiting', []);
        // The paired old cheque stays in the starting list.
        $this->startBank(['items' => []], 1)->assertStatus(409)->assertJsonPath('error.code', 'ON_STATEMENT');
        $this->finish($id, 2);
        $this->startBank([], 1)->assertStatus(409)->assertJsonPath('error.code', 'WRONG_STATE');

        // Next month the books have caught up.
        $this->upload([['2026-12-01', 'Fee', null, -50]], self::OPENING - 2_050, self::OPENING - 2_000, '2026-12-01', '2026-12-01');
        $this->read('accountant', '/bank')->assertJsonPath('data.statement.figures.earlyMinor', 0)->assertJsonPath('data.statement.figures.bookMinor', self::OPENING - 2_000)->assertJsonPath('data.statement.figures.differenceMinor', -50);
    }

    public function test_a_bill_paid_by_a_dated_cheque_stays_unpaid_until_that_day(): void
    {
        $bill = $this->approvedBill('901', 27_000);
        foreach ([['dueOn' => '2026-11-30'], ['dueOn' => '2026-12-05', 'method' => 'transfer'], ['dueOn' => '2062-12-05'], ['dueOn' => 'soon']] as $change) {
            $this->send('accountant', "/bills/{$bill}/payments", $change + ['id' => (string) Str::uuid(), 'paidOn' => '2026-11-30', 'amountMinor' => 27_000, 'method' => 'cheque', 'reference' => '88'])->assertStatus(422);
        }
        $cheque = $this->pay($bill, 20_000, '2026-12-01', 'cheque', '2026-12-05', '5512');
        $this->read('accountant', '/bills/'.$bill)->assertJsonPath('data.paidMinor', 0)->assertJsonPath('data.leftMinor', 27_000)->assertJsonPath('data.chequeMinor', 20_000)->assertJsonPath('data.can.pay', true)
            ->assertJsonPath('data.payments.0.dueOn', '2026-12-05');
        // The promised amount cannot be paid a second time, and the bill cannot be cancelled under it.
        $this->send('accountant', "/bills/{$bill}/payments", ['id' => (string) Str::uuid(), 'paidOn' => '2026-12-01', 'dueOn' => null, 'amountMinor' => 7_001, 'method' => 'transfer', 'reference' => null])->assertStatus(422)->assertJsonPath('error.code', 'TOO_MUCH');
        $this->step('director', $bill, 'cancel', 3, 'Wrong')->assertStatus(409)->assertJsonPath('error.code', 'HAS_PAYMENTS');
        $this->assertSame('2026-12-05', DB::table('accounting_entries')->where('source_key', 'payment:'.$cheque)->value('entry_date'));
        // The monthly file of December, made today, does not hold it yet.
        $keys = fn (): array => array_column($this->read('accountant', '/monthly-files?month=2026-12')->json('data.next.entries'), 'kind');
        $this->assertNotContains('bill-payment', $keys());

        Carbon::setTestNow('2026-12-04T21:59:00Z'); // one minute before midnight in Cairo
        $this->read('accountant', '/bills/'.$bill)->assertJsonPath('data.paidMinor', 0);
        Carbon::setTestNow('2026-12-04T22:01:00Z');
        $this->read('accountant', '/bills/'.$bill)->assertJsonPath('data.paidMinor', 20_000)->assertJsonPath('data.leftMinor', 7_000)->assertJsonPath('data.chequeMinor', 0);
        $this->assertContains('bill-payment', $keys());
        $this->read('accountant', '/bank')->assertJsonPath('data.cheques.0.state', 'not-cashed');

        // A dated cheque taken back before its day leaves nothing behind on any day.
        $second = $this->pay($bill, 7_000, '2026-12-05', 'cheque', '2026-12-20');
        $this->send('accountant', "/bill-payments/{$second}/commands:cancel", ['reason' => 'Returned'])->assertOk();
        $this->assertSame(['2026-12-20', '2026-12-20'], DB::table('accounting_entries')->where('source_key', 'like', '%payment:'.$second)->pluck('entry_date')->all());
        $this->read('accountant', '/bills/'.$bill)->assertJsonPath('data.leftMinor', 7_000);
        $this->assertEveryEntryBalances();
    }

    public function test_only_the_companys_money_people_get_in_and_a_director_sees_no_other_contract(): void
    {
        $own = $this->pay($this->approvedBill('1001', 1_000), 1_000, '2026-11-10', 'cheque', null, '7001');
        $other = $this->pay($this->approvedBill('1002', 2_000, self::uid(32), 'director2'), 2_000, '2026-11-10', 'cheque', null, '7002');
        $waiting = $this->pay($this->approvedBill('1003', 4_000, self::uid(32), 'director2'), 4_000, '2026-11-11', 'cheque', null, '7003');
        $this->startBank();
        $id = $this->upload([['2026-11-12', 'Cheque 7001', null, -1_000], ['2026-11-12', 'Cheque 7002', null, -2_000], ['2026-11-13', 'Fee', null, -100]], self::OPENING - 3_100);
        $lines = array_column($this->read('accountant', '/bank')->json('data.statement.lines'), 'id');
        foreach (['manager', 'siteManager', 'siteEngineer', 'admin', 'plain', 'owner', 'ownerFinance', 'engineer', 'rival', 'consultantWithRole'] as $who) {
            $page = $this->read($who, '/bank');
            // The rival has books of its own to start, and learns nothing here.
            $this->assertContains($page->status(), $who === 'rival' ? [409] : [404], $who);
            foreach ([['/bank-statements/'.$id.'/commands:remove', 'POST', ['recordVersion' => 1, 'correctedMinor' => null, 'reason' => null]], ['/bank-lines/'.$lines[0], 'PUT', ['bookKeys' => [], 'accountId' => null, 'note' => null, 'recordVersion' => 1]],
                ['/bank-statements/'.$id.'/commands:accept', 'POST', ['pairs' => [], 'recordVersion' => 1]], ['/bank-statements', 'POST', []], ['/bank', 'PUT', []]] as [$path, $method, $body]) {
                $this->assertContains($this->send($who, $path, $body, $method)->status(), $who === 'rival' ? [409] : [404], $who.' '.$path);
            }
        }
        // Another contractor with books of its own.
        $this->send('rival', '/commands:start', ['startDate' => '2026-11-01'])->assertOk();
        $this->read('rival', '/bank')->assertOk()->assertJsonPath('data.bank', null)->assertJsonPath('data.cheques', []);
        $this->read('rival', '/bank?statement='.$id)->assertNotFound();
        $this->statementStep('rival', $id, 'remove', 1)->assertNotFound();

        $this->send('accountant', "/bank-statements/{$id}/commands:accept", ['pairs' => [['lineId' => $lines[0], 'bookKey' => 'payment:'.$own], ['lineId' => $lines[1], 'bookKey' => 'payment:'.$other]], 'recordVersion' => 1])->assertOk();
        $this->answer($lines[2], [], $this->account('bank-charges'), 2)->assertOk();
        $this->statementStep('accountant', $id, 'send', 3, self::OPENING - 7_100)->assertOk();
        // The Director of contract 1 sees the totals, their own cheque and the charge. The other contract is only a sum.
        $page = $this->read('director', '/bank')->assertOk()->assertJsonPath('data.statement.hidden', ['lines' => 1, 'linesMinor' => -2_000, 'waiting' => 1, 'waitingMinor' => -4_000])
            ->assertJsonPath('data.statement.figures.differenceMinor', 0)->assertJsonPath('data.statement.figures.waiting', [])->assertJsonPath('data.canKeep', false)->assertJsonPath('data.accounts', [])->assertJsonPath('data.statement.free', []);
        $this->assertSame([$lines[0], $lines[2]], array_column($page->json('data.statement.lines'), 'id'));
        foreach (['7002', '7003', $other, $waiting, 'Supplier 1002'] as $secret) {
            $this->assertStringNotContainsString($secret, (string) $page->getContent());
        }
        $this->statementStep('director', $id, 'send', 4, self::OPENING - 7_100)->assertForbidden();
        $this->startBank([], 1, 'director')->assertForbidden();
        $this->statementStep('director', $id, 'confirm', 4, self::OPENING - 7_100)->assertOk();
    }

    /** @return array{0:string,1:string,2:string} */
    private function designPayments(): array
    {
        return [
            $this->pay($this->approvedBill('11', 32_400_000), 32_400_000, '2026-11-20', 'transfer', null, 'T-900'),
            $this->pay($this->approvedBill('12', 21_600_000), 21_600_000, '2026-11-25', 'cheque', '2026-11-28', '3301'),
            $this->pay($this->approvedBill('13', 27_000_000), 27_000_000, '2026-11-26', 'cheque', '2026-12-05', '3302'),
        ];
    }

    private function approvedBill(string $number, int $amount, ?string $placeId = null, string $director = 'director'): string
    {
        $id = $this->waitingBill(['placeId' => $placeId ?? self::uid(31), 'supplierName' => 'Supplier '.$number, 'billNumber' => $number, 'billDate' => '2026-11-02', 'vatMinor' => 0, 'deductionMinor' => 0,
            'lines' => [['accountId' => $this->account('cost-materials'), 'description' => 'Works', 'amountMinor' => $amount]]]);
        $this->step($director, $id, 'approve', 2)->assertOk();

        return $id;
    }

    private function pay(string $bill, int $amount, string $on, string $method = 'transfer', ?string $dueOn = null, ?string $reference = null): string
    {
        $id = (string) Str::uuid();
        $this->send('accountant', "/bills/{$bill}/payments", ['id' => $id, 'paidOn' => $on, 'dueOn' => $dueOn, 'amountMinor' => $amount, 'method' => $method, 'reference' => $reference])->assertOk();

        return $id;
    }

    /** @param  array<string,mixed>  $changes */
    private function startBank(array $changes = [], int $version = 0, string $who = 'accountant'): TestResponse
    {
        $answer = $this->send($who, '/bank', $changes + ['bankName' => 'Synthetic Bank', 'lastDigits' => null, 'openingMinor' => self::OPENING, 'items' => [], 'recordVersion' => $version], 'PUT');

        return $version === 0 ? $answer->assertOk() : $answer;
    }

    /**
     * @param  list<array{0:string,1:?string,2:?string,3:int}>  $rows
     * @return array<string,mixed>
     */
    private function statement(array $rows, int $closing, int $opening = self::OPENING, string $from = '2026-11-01', string $to = '2026-11-30'): array
    {
        return ['id' => (string) Str::uuid(), 'fromDate' => $from, 'toDate' => $to, 'openingMinor' => $opening, 'closingMinor' => $closing,
            'lines' => array_map(static fn (array $row): array => ['on' => $row[0], 'description' => $row[1], 'reference' => $row[2], 'amountMinor' => $row[3]], $rows)];
    }

    /** @param  list<array{0:string,1:?string,2:?string,3:int}>  $rows */
    private function check(array $rows, int $closing, int $opening = self::OPENING, string $from = '2026-11-01', string $to = '2026-11-30'): TestResponse
    {
        return $this->send('accountant', '/bank-statements/commands:check', $this->statement($rows, $closing, $opening, $from, $to));
    }

    /** @param  list<array{0:string,1:?string,2:?string,3:int}>  $rows */
    private function save(array $rows, int $closing, int $opening = self::OPENING, string $from = '2026-11-01', string $to = '2026-11-30'): TestResponse
    {
        return $this->send('accountant', '/bank-statements', $this->statement($rows, $closing, $opening, $from, $to));
    }

    /** @param  list<array{0:string,1:?string,2:?string,3:int}>  $rows */
    private function upload(array $rows, int $closing, int $opening = self::OPENING, string $from = '2026-11-01', string $to = '2026-11-30'): string
    {
        return $this->save($rows, $closing, $opening, $from, $to)->assertOk()->json('data.id');
    }

    /** @param  list<string>  $keys */
    private function answer(string $lineId, array $keys, ?string $accountId, int $version, ?string $note = null, string $who = 'accountant'): TestResponse
    {
        return $this->send($who, '/bank-lines/'.$lineId, ['bookKeys' => $keys, 'accountId' => $accountId, 'note' => $note, 'recordVersion' => $version], 'PUT');
    }

    private function statementStep(string $who, string $id, string $step, int $version, ?int $corrected = null, ?string $reason = null): TestResponse
    {
        return $this->send($who, "/bank-statements/{$id}/commands:{$step}", ['recordVersion' => $version, 'correctedMinor' => $corrected, 'reason' => $reason]);
    }

    /** Enters every open line as a charge, sends the statement and has the second Accountant confirm it. */
    private function finish(string $id, int $version = 1): void
    {
        foreach (DB::table('accounting_bank_lines')->where('statement_id', $id)->whereNull('answered_by_account_id')->pluck('id') as $line) {
            $this->answer((string) $line, [], $this->account('bank-charges'), $version++)->assertOk();
        }
        $corrected = $this->read('accountant', '/bank')->json('data.statement.figures.correctedBankMinor');
        $this->statementStep('accountant', $id, 'send', $version, $corrected)->assertOk();
        $this->statementStep('accountant2', $id, 'confirm', $version + 1, $corrected)->assertOk();
    }
}
