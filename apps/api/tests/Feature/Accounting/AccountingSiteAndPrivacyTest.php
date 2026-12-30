<?php

namespace Tests\Feature\Accounting;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\SeedsAccountingCompany;
use Tests\TestCase;

/** Spec 370 parts 4 and 5, and who sees what. */
final class AccountingSiteAndPrivacyTest extends TestCase
{
    use RefreshDatabase;
    use SeedsAccountingCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedAccounting();
        $this->startBooks();
    }

    private function openCash(string $holder = 'siteManager'): string
    {
        return $this->send('accountant', '/petty-cash', ['placeId' => self::uid(31), 'holderAccountId' => self::uid(self::people()[$holder][0])])->assertOk()->json('data.id');
    }

    /** @param  array<string,mixed>  $changes */
    private function move(string $who, string $float, string $kind, int $amount, array $changes = []): TestResponse
    {
        return $this->send($who, "/petty-cash/{$float}/moves", $changes + ['id' => (string) Str::uuid(), 'kind' => $kind, 'on' => '2026-12-20', 'amountMinor' => $amount,
            'description' => $kind === 'receipt' ? 'Nails' : null, 'reference' => null, 'savedOnSiteAt' => null]);
    }

    private function decide(string $who, string $move, string $step, ?string $reason = null, ?string $account = 'cost-site', int $version = 1): TestResponse
    {
        return $this->send($who, "/petty-moves/{$move}/commands:{$step}", ['recordVersion' => $version, 'accountId' => $account === null ? null : $this->account($account), 'on' => '2026-12-21', 'reference' => null, 'reason' => $reason]);
    }

    public function test_petty_cash_always_says_what_should_be_in_hand(): void
    {
        $this->send('accountant', '/petty-cash', ['placeId' => self::uid(31), 'holderAccountId' => self::uid(13)])->assertStatus(422); // a Director is not on site
        $float = $this->openCash();
        $this->send('accountant', '/petty-cash', ['placeId' => self::uid(31), 'holderAccountId' => self::uid(16)])->assertStatus(409);
        $this->move('accountant', $float, 'top-up', 5_000_000)->assertOk();
        $receipt = ['id' => (string) Str::uuid(), 'savedOnSiteAt' => '2026-12-20T08:00:00Z'];
        $this->move('siteManager', $float, 'receipt', 1_160_000, $receipt)->assertOk();
        $this->move('siteManager', $float, 'receipt', 1_160_000, $receipt)->assertOk(); // the phone sent it twice
        $this->move('siteManager', $float, 'receipt', 999, $receipt)->assertStatus(409);
        $hand = fn (): array => array_intersect_key($this->read('siteManager', '/petty-cash')->assertOk()->json('data.floats.0'), array_flip(['givenMinor', 'spentMinor', 'waitingMinor', 'inHandMinor']));
        $this->assertSame(['givenMinor' => 5_000_000, 'spentMinor' => 0, 'waitingMinor' => 1_160_000, 'inHandMinor' => 3_840_000], $hand());

        $this->decide('siteManager', $receipt['id'], 'approve')->assertForbidden();
        $this->decide('accountant', $receipt['id'], 'approve')->assertStatus(422)->assertJsonPath('error.code', 'REASON_NEEDED'); // no photo
        $this->paper('accountant', 'petty', $receipt['id'])->assertForbidden();
        $this->paper('siteManager', 'petty', $receipt['id'])->assertOk();
        $this->decide('accountant', $receipt['id'], 'approve', null, 'cost-office')->assertStatus(422);
        $this->decide('accountant', $receipt['id'], 'approve')->assertOk();
        $refused = $this->move('siteManager', $float, 'receipt', 40_000)->assertOk()->json('data.id');
        $this->decide('accountant', $refused, 'refuse')->assertStatus(422);
        $this->decide('accountant', $refused, 'refuse', 'Private expense', null)->assertOk();
        $asked = $this->move('siteManager', $float, 'top-up', 2_000_000)->assertOk()->json('data.id');
        $this->assertSame(3_840_000, $hand()['inHandMinor']); // asking for money is not having it
        $this->decide('accountant', $asked, 'approve', null, null)->assertOk();
        $this->move('siteManager', $float, 'return', 100)->assertForbidden();
        $this->move('accountant', $float, 'return', 5_840_001)->assertStatus(422);
        $this->move('accountant', $float, 'return', 840_000)->assertOk();
        $this->move('siteManager', $float, 'count', 4_990_000)->assertOk();
        $this->read('accountant', '/petty-cash')->assertJsonPath('data.floats.0.moves.0.expectedMinor', 5_000_000)->assertJsonPath('data.floats.0.inHandMinor', 5_000_000);
        $this->assertEquals(['bank' => -6_160_000, 'petty' => 5_000_000, 'cost-site' => 1_160_000], $this->balances());
        $this->assertEveryEntryBalances();

        $this->send('accountant', '/petty-cash/'.$float, ['active' => false, 'recordVersion' => 1], 'PUT')->assertStatus(409)->assertJsonPath('error.code', 'FLOAT_IN_USE');
        $this->move('accountant', $float, 'return', 5_000_000)->assertOk();
        $this->send('accountant', '/petty-cash/'.$float, ['active' => false, 'recordVersion' => 1], 'PUT')->assertOk();
        $this->move('siteManager', $float, 'receipt', 100)->assertStatus(409);
    }

    public function test_only_the_holder_and_those_who_see_the_money_see_petty_cash(): void
    {
        $this->read('siteManager', '/petty-cash')->assertOk()->assertJsonCount(0, 'data.floats');
        $float = $this->openCash('siteEngineer');
        $this->read('siteEngineer')->assertOk()->assertJsonPath('data.can.seePetty', true)->assertJsonPath('data.can.seeCosts', false)->assertJsonPath('data.accounts', []);
        $this->read('siteManager', '/petty-cash')->assertJsonCount(0, 'data.floats'); // someone else's cash
        $this->move('siteManager', $float, 'receipt', 100)->assertNotFound();
        $this->read('manager', '/petty-cash')->assertJsonCount(1, 'data.floats');
        $this->read('director2', '/petty-cash')->assertJsonCount(0, 'data.floats');
        // An Accountant who holds cash cannot approve it.
        $this->giveRole('siteEngineer', 'contractor-accountant', 'company');
        $receipt = $this->move('siteEngineer', $float, 'receipt', 100)->assertOk()->json('data.id');
        $this->decide('siteEngineer', $receipt, 'approve', 'Lost')->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->move('siteEngineer', $float, 'return', 100)->assertForbidden();
        $this->decide('accountant', $receipt, 'approve', 'Lost')->assertOk();
    }

    /** @return array<string,array{budgetMinor:int,beforeMinor:int}> the design's budget of 34,000,000 */
    private function lines(): array
    {
        return array_map(static fn (int $budget): array => ['budgetMinor' => $budget, 'beforeMinor' => 0],
            ['materials' => 1_600_000_000, 'labour' => 700_000_000, 'equipment' => 320_000_000, 'subcontractors' => 540_000_000, 'site' => 240_000_000]);
    }

    public function test_the_site_manager_gets_percentages_and_no_amount_anywhere(): void
    {
        $budget = ['lines' => $this->lines(), 'note' => null, 'lastVersion' => 0];
        $budget['lines']['materials']['beforeMinor'] = 620_000_000;
        $path = '/costs/'.self::uid(31).'/budgets';
        $this->send('siteManager', $path, $budget)->assertNotFound();
        $this->send('director', $path, $budget)->assertForbidden();
        $id = $this->send('manager', $path, $budget)->assertOk()->json('data.id');
        $this->send('accountant', $path, ['lastVersion' => 1] + $budget)->assertStatus(409);
        $this->read('manager', '/costs')->assertJsonPath('data.projects.0.budgetMinor', null)->assertJsonPath('data.projects.0.lastBudget.state', 'waiting');
        $this->send('manager', "/budgets/{$id}/commands:approve", ['reason' => null])->assertForbidden();
        $this->send('director2', "/budgets/{$id}/commands:approve", ['reason' => null])->assertNotFound();
        $this->send('director', "/budgets/{$id}/commands:send-back", ['reason' => null])->assertStatus(422);
        $this->send('director', "/budgets/{$id}/commands:approve", ['reason' => null])->assertOk();
        $bill = $this->waitingBill();
        $this->step('director', $bill, 'approve', 2)->assertOk();
        $this->certificate(1, '100', 360_000_000);

        // Materials: 6,200,000 before the start + 600,000 without VAT = 6,800,000 of 16,000,000 = 42.5%.
        $full = $this->read('director', '/costs')->assertOk()->assertJsonCount(1, 'data.projects')->assertJsonCount(0, 'data.shares')->json('data.projects.0');
        $this->assertSame([4_000_000_000, 400_000_000, 3_400_000_000, 680_000_000, -280_000_000, 600_000_000], [$full['contractValueMinor'], $full['workMinor'], $full['budgetMinor'], $full['spentMinor'], $full['soFarMinor'], $full['expectedMinor']]);
        $this->assertSame([10, 20], [$full['workPercent'], $full['spentPercent']]);
        $this->assertSame(680_000_000, $full['lines'][0]['spentMinor']);

        $answer = $this->read('siteManager', '/costs')->assertOk()->json('data');
        $this->assertSame([], $answer['projects']);
        $this->assertSame([['placeId' => self::uid(31), 'label' => 'Synthetic Tower', 'workPercent' => 10, 'spentPercent' => 20, 'lines' => [
            ['line' => 'materials', 'percent' => 43], ['line' => 'labour', 'percent' => 0], ['line' => 'equipment', 'percent' => 0], ['line' => 'subcontractors', 'percent' => 0], ['line' => 'site', 'percent' => 0],
        ]]], $answer['shares']);
        $this->assertDoesNotMatchRegularExpression('/[Mm]inor/', (string) $this->read('siteManager', '/costs')->getContent());
        $this->assertDoesNotMatchRegularExpression('/[Mm]inor/', (string) $this->read('siteManager')->getContent());
        $this->read('siteEngineer', '/costs')->assertNotFound();

        // A certificate whose parts are unknown makes the work done unknown, not smaller.
        $this->certificate(2, '50', 1);
        $this->read('director', '/costs')->assertJsonPath('data.projects.0.workMinor', null)->assertJsonPath('data.projects.0.soFarMinor', null);
    }

    public function test_everyone_outside_the_company_and_without_a_role_gets_not_found(): void
    {
        $bill = $this->waitingBill();
        $float = $this->openCash();
        $claim = $this->certificate(1, '87.5', 308_000_000);
        $reads = ['', '/bills', '/bills/'.$bill, '/money-due', '/petty-cash', '/costs', '/monthly-files'];
        foreach (['owner', 'ownerFinance', 'engineer', 'consultantWithRole', 'plain', 'admin'] as $who) {
            foreach ($reads as $path) {
                $this->read($who, $path)->assertNotFound();
            }
            $this->step($who, $bill, 'approve', 2)->assertNotFound();
            $this->send($who, '/bills', $this->bill())->assertNotFound();
            $this->move($who, $float, 'top-up', 1)->assertNotFound();
            $this->send($who, '/commands:start', ['startDate' => '2026-11-01'])->assertNotFound();
        }
        // The Accountant of another contractor has books of their own and cannot reach these.
        $this->send('rival', '/commands:start', ['startDate' => '2026-11-01'])->assertOk();
        $this->read('rival', '/bills')->assertOk()->assertJsonCount(0, 'data.bills')->assertJsonCount(0, 'data.places');
        $this->read('rival', '/money-due')->assertJsonCount(0, 'data.certificates');
        foreach (['/bills/'.$bill] as $path) {
            $this->read('rival', $path)->assertNotFound();
        }
        $this->step('rival', $bill, 'approve', 2)->assertNotFound();
        $this->move('rival', $float, 'top-up', 1)->assertNotFound();
        $this->send('rival', "/certificates/{$claim}/parts", ['workMinor' => 308_000_000, 'vatMinor' => 0, 'retentionMinor' => 0, 'advanceMinor' => 0, 'deductionMinor' => 0, 'recordVersion' => 0], 'PUT')->assertNotFound();
        $this->send('rival', '/accounts/'.$this->account('bank'), ['nameAr' => 'x', 'nameEn' => 'x', 'code' => null, 'costLine' => null, 'active' => true, 'recordVersion' => 1], 'PUT')->assertNotFound();
        // A bill id of another company says nothing about it.
        $this->send('rival', '/bills', $this->bill(['id' => $bill, 'placeId' => null]))->assertStatus(422);
        $this->getJson('/api/v1/projects/'.self::uid(30).'/activity')->assertStatus(404);
        // An ended role opens nothing.
        DB::table('scoped_access_grants')->where('customer_account_id', self::uid(11))->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->read('accountant')->assertNotFound();
    }

    public function test_the_bell_names_the_work_without_amounts_and_the_administrator_can_give_the_role(): void
    {
        $bill = $this->waitingBill();
        $float = $this->openCash();
        $this->move('siteManager', $float, 'receipt', 1_160_000)->assertOk();
        $codes = fn (string $who): array => array_column(array_filter($this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), static fn (array $item): bool => $item['kind'] === 'accounting'), 'code');
        // The codes come first; then the Director is asked to check the list.
        $this->assertEqualsCanonicalizing(['write-codes', 'petty-waiting'], $codes('accountant'));
        $this->assertSame(['approve-bills'], $codes('director'));
        DB::table('accounting_accounts')->where('id', $this->account('bank'))->update(['code' => '121']);
        $this->assertEqualsCanonicalizing(['approve-list', 'approve-bills'], $codes('director'));
        $this->assertSame(['approve-list'], $codes('director2'));
        $this->assertSame(['petty-waiting'], $codes('accountant'));
        $this->assertSame([], $codes('siteManager'));
        $this->assertSame([], $codes('owner'));
        $this->step('director', $bill, 'send-back', 2, 'Wrong')->assertOk();
        $this->assertEqualsCanonicalizing(['petty-waiting', 'bills-sent-back'], $codes('accountant'));

        $places = $this->as('admin')->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data.places');
        $companies = array_values(array_filter($places, static fn (array $place): bool => $place['kind'] === 'company'));
        $this->assertCount(1, $companies);
        $this->assertContains('contractor-accountant', $companies[0]['role_ids']);
        foreach ($places as $place) {
            $this->assertSame($place['kind'] === 'company', in_array('contractor-accountant', $place['role_ids'], true));
        }
    }
}
