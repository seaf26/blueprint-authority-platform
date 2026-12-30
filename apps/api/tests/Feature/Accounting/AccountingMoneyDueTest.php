<?php

namespace Tests\Feature\Accounting;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\SeedsAccountingCompany;
use Tests\TestCase;

/** Spec 370 parts 3 and 6: what clients owe, and the monthly file. */
final class AccountingMoneyDueTest extends TestCase
{
    use RefreshDatabase;
    use SeedsAccountingCompany;

    /** Certificate No. 4 of the design: 3,500,000 work + 350,000 VAT - 350,000 - 350,000 - 70,000 = 3,080,000. */
    private const PARTS = ['workMinor' => 350_000_000, 'vatMinor' => 35_000_000, 'retentionMinor' => 35_000_000, 'advanceMinor' => 35_000_000, 'deductionMinor' => 7_000_000];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedAccounting();
        $this->startBooks();
    }

    public function test_certificates_of_the_app_appear_with_their_due_date_and_receipts(): void
    {
        // 100 certified of 500 claimed: 4,000,000 work less 10% retention is exactly what was approved.
        $simple = $this->certificate(1, '100', 360_000_000, 200_000_000);
        $other = $this->certificate(2, '87.5', 308_000_000);
        $this->certificate(3, '10', 36_000_000, null, 2);

        $data = $this->read('accountant', '/money-due')->assertOk()->json('data');
        $this->assertSame([$simple, $other], array_slice(array_column($data['certificates'], 'id'), 0, 2));
        $this->assertSame(160_000_000 + 308_000_000 + 36_000_000, $data['dueMinor']);
        $this->assertSame(1, $data['waitingForSplit']);
        $this->assertSame(['workMinor' => 400_000_000, 'vatMinor' => 0, 'retentionMinor' => 40_000_000, 'advanceMinor' => 0, 'deductionMinor' => 0], $data['certificates'][0]['split']);
        $this->assertSame('2027-01-04', $data['certificates'][0]['dueDate']);
        $this->assertNull($data['certificates'][1]['split']);
        // People see the certificates of their own contracts only, and only the Accountant may write.
        $this->read('manager', '/money-due')->assertJsonCount(2, 'data.certificates')->assertJsonPath('data.canEnter', false);
        $this->read('director2', '/money-due')->assertJsonCount(1, 'data.certificates');
        $this->read('siteManager', '/money-due')->assertNotFound();

        $path = "/certificates/{$other}/parts";
        $this->send('accountant', $path, ['workMinor' => 350_000_001, 'recordVersion' => 0] + self::PARTS, 'PUT')->assertStatus(422)->assertJsonPath('error.code', 'DOES_NOT_ADD_UP');
        $this->send('manager', $path, self::PARTS + ['recordVersion' => 0], 'PUT')->assertForbidden();
        $this->send('rival', $path, self::PARTS + ['recordVersion' => 0], 'PUT')->assertStatus(409); // its own books are not started
        $this->send('accountant', $path, self::PARTS + ['recordVersion' => 0], 'PUT')->assertOk();
        $this->send('accountant', $path, self::PARTS + ['recordVersion' => 0], 'PUT')->assertStatus(409);
        $this->send('accountant', "/certificates/{$simple}/parts", ['workMinor' => 360_000_000, 'vatMinor' => 0, 'retentionMinor' => 0, 'advanceMinor' => 0, 'deductionMinor' => 0, 'recordVersion' => 0], 'PUT')
            ->assertStatus(409)->assertJsonPath('error.code', 'LOCKED');
        $this->read('accountant', '/money-due')->assertJsonPath('data.waitingForSplit', 0)->assertJsonPath('data.retentionMinor', 40_000_000 + 35_000_000 + 4_000_000);
        // Looking writes nothing.
        $this->assertSame(0, DB::table('accounting_entries')->count());
    }

    public function test_certificates_of_clients_outside_the_app_are_typed(): void
    {
        $place = $this->send('accountant', '/outside-projects', ['name' => 'Villa 9', 'clientName' => 'Private client', 'contractValueMinor' => 1_000_000_000, 'active' => true, 'recordVersion' => 0])->assertOk()->json('data.id');
        $one = self::PARTS + ['id' => (string) Str::uuid(), 'placeId' => $place, 'number' => '4', 'approvedOn' => '2026-11-20', 'dueDate' => '2026-12-20'];
        $this->send('manager', '/outside-certificates', $one)->assertForbidden();
        $this->send('accountant', '/outside-certificates', ['placeId' => self::uid(31)] + $one)->assertStatus(422);
        $this->send('accountant', '/outside-certificates', $one)->assertOk();
        $this->send('accountant', '/outside-certificates', $one)->assertOk();
        $this->send('accountant', '/outside-certificates', ['id' => (string) Str::uuid(), 'number' => ' ٤ '] + $one)->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_CERTIFICATE');
        $this->assertEquals(['client' => 308_000_000, 'retention' => 35_000_000, 'advance' => 35_000_000, 'client-deductions' => 7_000_000, 'income' => -350_000_000, 'vat-out' => -35_000_000], $this->balances());

        $money = ['id' => (string) Str::uuid(), 'receivedOn' => '2026-12-21', 'amountMinor' => 300_000_000, 'reference' => null];
        $this->send('accountant', "/outside-certificates/{$one['id']}/receipts", ['amountMinor' => 308_000_001] + $money)->assertStatus(422)->assertJsonPath('error.code', 'TOO_MUCH');
        $this->send('accountant', "/outside-certificates/{$one['id']}/receipts", $money)->assertOk();
        $this->send('accountant', "/outside-certificates/{$one['id']}/receipts", $money)->assertOk();
        $this->read('director', '/money-due')->assertJsonPath('data.dueMinor', 8_000_000);
        $this->send('accountant', "/outside-certificates/{$one['id']}/commands:cancel", ['reason' => 'Wrong'])->assertStatus(409)->assertJsonPath('error.code', 'HAS_PAYMENTS');
        $this->assertSame(300_000_000, $this->balances()['bank']);

        $two = ['id' => (string) Str::uuid(), 'number' => '5'] + $one;
        $this->send('accountant', '/outside-certificates', $two)->assertOk();
        $this->send('accountant', "/outside-certificates/{$two['id']}/commands:cancel", ['reason' => 'Typed twice'])->assertOk();
        $this->assertSame(8_000_000, $this->balances()['client']);
        $this->assertEveryEntryBalances();
    }

    public function test_the_monthly_file_takes_every_entry_once_and_never_changes(): void
    {
        $bill = $this->waitingBill();
        $this->step('director', $bill, 'approve', 2)->assertOk();
        $certificate = $this->certificate(1, '87.5', 308_000_000, 308_000_000);
        $this->certificate(2, '10', 36_000_000, null, 1, '2026-10-15 10:00:00'); // before the start: never sent

        $next = $this->read('accountant', '/monthly-files?month=2026-12')->assertOk()->json('data.next');
        $this->assertSame([2, 1, false], [count($next['entries']), $next['unsplit'], $next['listApproved']]);
        $make = static fn (int $entries, int $total): array => ['month' => '2026-12', 'entries' => $entries, 'totalMinor' => $total];
        $this->send('accountant', '/monthly-files', $make(2, 66_000_000 + 308_000_000))->assertStatus(409)->assertJsonPath('error.code', 'NOT_READY');
        $this->send('accountant', "/certificates/{$certificate}/parts", self::PARTS + ['recordVersion' => 0], 'PUT')->assertOk();
        $total = 66_000_000 + 308_000_000 + 385_000_000;
        $this->send('accountant', '/monthly-files', $make(3, $total))->assertStatus(409)->assertJsonPath('error.code', 'NOT_READY'); // no codes, list not approved
        $this->finishList();
        $this->send('accountant', '/monthly-files', $make(2, 1))->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->send('director', '/monthly-files', $make(3, $total))->assertForbidden();
        $file = $this->send('accountant', '/monthly-files', $make(3, $total))->assertOk()->json('data.id');
        $this->send('accountant', '/monthly-files', $make(3, $total))->assertStatus(409)->assertJsonPath('error.code', 'NOTHING_TO_SEND');
        $this->assertEveryEntryBalances();

        $first = $this->read('accountant', '/monthly-files/'.$file)->assertOk()->assertJsonCount(3, 'data.entries')->json('data');
        $lines = array_merge(...array_column($first['entries'], 'lines'));
        $this->assertSame([$total, $total], [array_sum(array_column($lines, 'debitMinor')), array_sum(array_column($lines, 'creditMinor'))]);
        $this->assertNotContains(null, array_column($lines, 'code'));
        // Renaming an account later does not change a file that was sent.
        $this->send('accountant', '/accounts/'.$this->account('bank'), ['nameAr' => 'بنك مصر', 'nameEn' => 'Other bank', 'code' => 'NEW', 'costLine' => null, 'active' => true, 'recordVersion' => 1], 'PUT')->assertOk();
        $this->assertSame($first, $this->read('accountant', '/monthly-files/'.$file)->json('data'));
        $this->send('accountant', "/certificates/{$certificate}/parts", self::PARTS + ['recordVersion' => 1], 'PUT')->assertStatus(409)->assertJsonPath('error.code', 'LOCKED');

        // A correction goes in the next file.
        $this->step('director', $bill, 'cancel', 3, 'Wrong')->assertOk();
        $this->finishList();
        $this->assertSame(['reversal'], array_column($this->read('accountant', '/monthly-files?month=2026-12')->json('data.next.entries'), 'kind'));
        $this->send('accountant', '/monthly-files', $make(1, 66_000_000))->assertOk();
        $this->send('accountant', "/monthly-files/{$file}/commands:imported")->assertOk();

        // The Director sees which files were made, not every project's entries.
        $this->read('director', '/monthly-files')->assertOk()->assertJsonCount(2, 'data.files')->assertJsonPath('data.next', null)->assertJsonPath('data.files.1.number', 1);
        $this->read('director', '/monthly-files/'.$file)->assertNotFound();
        $this->read('manager', '/monthly-files')->assertNotFound();
        foreach (['2026-10', '2027-01', 'x', '2026-13'] as $month) {
            $this->read('accountant', '/monthly-files?month='.$month)->assertStatus(422);
        }
    }
}
