<?php

namespace Tests\Feature\Accounting;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\SeedsAccountingCompany;
use Tests\TestCase;

/** Spec 370 parts 1 and 2: the accounts list, bills, approval and payments. */
final class AccountingBillsTest extends TestCase
{
    use RefreshDatabase;
    use SeedsAccountingCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedAccounting();
    }

    public function test_the_accountant_starts_the_books_once_and_the_director_approves_the_list(): void
    {
        $this->read('accountant')->assertOk()->assertJsonPath('data.started', false)->assertJsonPath('data.canStart', true);
        $this->read('accountant', '/bills')->assertStatus(409)->assertJsonPath('error.code', 'NOT_STARTED');
        $this->send('director', '/commands:start', ['startDate' => '2026-11-01'])->assertForbidden();
        foreach (['2026-12-24', '2025-01-01', '2026-02-30', null, 5] as $date) {
            $this->send('accountant', '/commands:start', ['startDate' => $date])->assertStatus(422);
        }
        $this->startBooks();
        $this->send('accountant2', '/commands:start', ['startDate' => '2026-11-01'])->assertStatus(409);
        $this->read('accountant')->assertJsonCount(19, 'data.accounts')->assertJsonPath('data.settings.listApproved', false)->assertJsonPath('data.settings.canApproveList', false);

        // A new cost account, one language only.
        $new = ['nameAr' => 'أسمنت', 'nameEn' => null, 'code' => '5101', 'costLine' => 'materials', 'active' => true, 'recordVersion' => 0];
        $id = $this->send('accountant', '/accounts', $new)->assertOk()->json('data.id');
        $this->send('accountant', '/accounts', ['costLine' => 'profit'] + $new)->assertStatus(422);
        $this->send('director', '/accounts', $new)->assertForbidden();
        $this->send('accountant', '/accounts/'.$id, ['code' => '5102', 'recordVersion' => 5] + $new, 'PUT')->assertStatus(409);
        // An account the app posts to cannot be switched off.
        $this->send('accountant', '/accounts/'.$this->account('bank'), ['nameAr' => 'بنك', 'nameEn' => 'Bank', 'code' => null, 'costLine' => null, 'active' => false, 'recordVersion' => 1], 'PUT')->assertStatus(422);

        $this->send('accountant', '/accounts/commands:approve', ['listVersion' => 2])->assertForbidden();
        $this->send('director', '/accounts/commands:approve', ['listVersion' => 1])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->send('director', '/accounts/commands:approve', ['listVersion' => 2])->assertOk();
        $this->read('director')->assertJsonPath('data.settings.listApproved', true)->assertJsonPath('data.settings.listApprovedBy', 'Synthetic director');
        // Any change needs the Director again.
        $this->send('accountant', '/accounts/'.$id, ['code' => '5102', 'recordVersion' => 1] + $new, 'PUT')->assertOk();
        $this->read('director')->assertJsonPath('data.settings.listApproved', false);
    }

    public function test_bill_2211_of_the_design_gives_its_entry_to_the_piastre(): void
    {
        $this->startBooks();
        $id = $this->waitingBill();
        $this->read('director', '/bills/'.$id)->assertOk()->assertJsonPath('data.payableMinor', 64_800_000)->assertJsonPath('data.can.decide', true)->assertJsonPath('data.needsDirector', true);
        $this->assertSame([], $this->balances());
        $this->step('director', $id, 'approve', 2)->assertOk();
        $this->assertEquals(['cost-materials' => 60_000_000, 'vat-in' => 6_000_000, 'suppliers' => -64_800_000, 'deductions-due' => -1_200_000], $this->balances());
        $this->step('director', $id, 'approve', 3)->assertStatus(409);

        $pay = ['id' => (string) Str::uuid(), 'paidOn' => '2026-12-20', 'dueOn' => null, 'amountMinor' => 40_000_000, 'method' => 'transfer', 'reference' => 'T-9'];
        $this->send('accountant', "/bills/{$id}/payments", ['amountMinor' => 64_800_001] + $pay)->assertStatus(422)->assertJsonPath('error.code', 'TOO_MUCH');
        $this->send('director', "/bills/{$id}/payments", $pay)->assertForbidden();
        $this->send('accountant', "/bills/{$id}/payments", ['paidOn' => '2026-12-24'] + $pay)->assertStatus(422);
        $this->send('accountant', "/bills/{$id}/payments", $pay)->assertOk();
        $this->send('accountant', "/bills/{$id}/payments", $pay)->assertOk(); // sent twice, recorded once
        $this->read('accountant', '/bills/'.$id)->assertJsonPath('data.paidMinor', 40_000_000)->assertJsonPath('data.leftMinor', 24_800_000)->assertJsonPath('data.late', true)->assertJsonCount(1, 'data.payments');
        $this->send('accountant', "/bills/{$id}/payments", ['id' => (string) Str::uuid(), 'amountMinor' => 24_800_001] + $pay)->assertStatus(422);

        // An approved bill cannot be cancelled while money is recorded on it.
        $this->step('director', $id, 'cancel', 3, 'Wrong supplier')->assertStatus(409)->assertJsonPath('error.code', 'HAS_PAYMENTS');
        $this->send('accountant', "/bill-payments/{$pay['id']}/commands:cancel", ['reason' => ' '])->assertStatus(422)->assertJsonPath('error.code', 'REASON_NEEDED');
        $this->send('accountant', "/bill-payments/{$pay['id']}/commands:cancel", ['reason' => 'Typed twice'])->assertOk();
        $this->send('accountant', "/bill-payments/{$pay['id']}/commands:cancel", ['reason' => 'Typed twice'])->assertStatus(409);
        $this->step('accountant', $id, 'cancel', 3, 'Wrong supplier')->assertForbidden();
        $this->step('director', $id, 'cancel', 3, null)->assertStatus(422);
        $this->step('director', $id, 'cancel', 3, 'Wrong supplier')->assertOk();
        $this->assertSame([], $this->balances());
        $this->assertEveryEntryBalances();
        $this->assertSame(4, DB::table('accounting_entries')->count());
    }

    public function test_a_bill_needs_its_paper_its_checks_and_a_new_number(): void
    {
        $this->startBooks();
        $bill = $this->bill(['asOrdered' => false]);
        $this->send('director', '/bills', $bill)->assertForbidden();
        $this->send('accountant', '/bills', $bill)->assertOk()->assertJsonPath('data.recordVersion', 1);
        $this->send('accountant', '/bills', $bill)->assertOk();
        $this->assertSame(1, DB::table('accounting_bills')->count());
        $this->step('accountant', $bill['id'], 'send', 1)->assertStatus(422)->assertJsonPath('error.code', 'FILE_NEEDED');
        $this->paper('director', 'bill', $bill['id'])->assertForbidden();
        $paper = $this->paper('accountant', 'bill', $bill['id'])->assertOk()->json('data.id');
        $this->as('director')->get('/api/v1/company/accounting/papers/'.$paper)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        foreach (['director2', 'siteManager', 'owner', 'rival', 'plain'] as $who) {
            $this->read($who, '/papers/'.$paper)->assertNotFound();
        }
        $this->step('accountant', $bill['id'], 'send', 1)->assertStatus(422)->assertJsonPath('error.code', 'REASON_NEEDED');
        $this->send('accountant', '/bills', ['checkNote' => 'Urgent, no order', 'recordVersion' => 1] + $bill)->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->step('accountant', $bill['id'], 'send', 1)->assertStatus(409);
        $this->step('accountant', $bill['id'], 'send', 2)->assertOk();
        $this->send('accountant', '/bills', ['checkNote' => 'x', 'recordVersion' => 3] + $bill)->assertStatus(409);

        // The same number in other spellings is still the same bill.
        $this->send('accountant', '/bills', $this->bill(['supplierName' => 'DELTA  concrete', 'billNumber' => '٢٢١١']))->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_BILL');
        $this->step('director', $bill['id'], 'send-back', 3)->assertStatus(422);
        $this->step('director', $bill['id'], 'send-back', 3, 'Wrong total')->assertOk();
        $this->read('accountant', '/bills/'.$bill['id'])->assertJsonPath('data.reason', 'Wrong total')->assertJsonPath('data.can.edit', true);
        $this->step('accountant', $bill['id'], 'cancel', 4)->assertOk();
        $this->send('accountant', '/bills', $this->bill())->assertOk();
    }

    public function test_wrong_amounts_accounts_and_places_are_refused(): void
    {
        $this->startBooks();
        $line = ['accountId' => $this->account('cost-materials'), 'description' => 'Sand', 'amountMinor' => 100];
        foreach ([
            ['placeId' => self::uid(99)], ['placeId' => null], ['kind' => 'gift'], ['lines' => []], ['vatMinor' => -1], ['vatMinor' => 1.5], ['deductionMinor' => 70_000_000], ['dueDate' => '2026-11-19'],
            ['billDate' => '2026-12-24', 'dueDate' => '2026-12-30'], ['supplierName' => ' '], ['billNumber' => null], ['kind' => 'wages'], ['extra' => 1],
            ['lines' => [['amountMinor' => 0] + $line]], ['lines' => [['accountId' => $this->account('bank')] + $line]], ['lines' => [['accountId' => $this->account('cost-office')] + $line]],
        ] as $change) {
            $this->send('accountant', '/bills', $this->bill($change))->assertStatus(422);
        }
        $this->assertSame(0, DB::table('accounting_bills')->count());

        // Wages have no supplier, number or tax, and go to Wages owed.
        $wages = $this->waitingBill(['kind' => 'wages', 'supplierName' => null, 'billNumber' => null, 'vatMinor' => 0, 'deductionMinor' => 0, 'asOrdered' => false, 'hasArrived' => false,
            'lines' => [['accountId' => $this->account('cost-labour'), 'description' => 'November site staff', 'amountMinor' => 29_000_000]]]);
        $this->step('director', $wages, 'approve', 2)->assertOk();
        // A head office bill belongs to no project.
        $office = $this->waitingBill(['placeId' => null, 'billNumber' => '7', 'vatMinor' => 0, 'deductionMinor' => 0, 'lines' => [['accountId' => $this->account('cost-office'), 'description' => 'Rent', 'amountMinor' => 500]]]);
        $this->read('manager', '/bills/'.$office)->assertNotFound();
        $this->step('director2', $office, 'approve', 2)->assertOk();
        $this->assertEquals(['cost-labour' => 29_000_000, 'wages' => -29_000_000, 'cost-office' => 500, 'suppliers' => -500], $this->balances());
    }

    public function test_the_directors_limit_decides_who_may_approve_and_nobody_approves_their_own(): void
    {
        $this->startBooks();
        $small = $this->waitingBill();
        $this->step('manager', $small, 'approve', 2)->assertForbidden()->assertJsonPath('error.code', 'NEEDS_DIRECTOR');
        $this->send('accountant', '/limit', ['directorLimitMinor' => 100, 'recordVersion' => 1], 'PUT')->assertForbidden();
        $this->send('director', '/limit', ['directorLimitMinor' => 64_800_000, 'recordVersion' => 1], 'PUT')->assertOk();
        $this->send('director', '/limit', ['directorLimitMinor' => 1, 'recordVersion' => 1], 'PUT')->assertStatus(409);
        $this->step('accountant', $small, 'approve', 2)->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->step('manager', $small, 'approve', 2)->assertOk();

        $big = $this->waitingBill(['billNumber' => '2', 'vatMinor' => 6_000_001]);
        $this->step('accountant2', $big, 'approve', 2)->assertForbidden()->assertJsonPath('error.code', 'NEEDS_DIRECTOR');
        $this->step('director2', $big, 'approve', 2)->assertNotFound(); // Director of another contract
        $this->step('director', $big, 'approve', 2)->assertOk();

        // A Director who also keeps the books cannot approve their own bill either.
        $this->giveRole('director', 'contractor-accountant', 'company');
        $own = $this->bill(['billNumber' => '3']);
        $this->send('director', '/bills', $own)->assertOk();
        $this->paper('director', 'bill', $own['id'])->assertOk();
        $this->step('director', $own['id'], 'send', 1)->assertOk();
        $this->step('director', $own['id'], 'approve', 2)->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
    }
}
