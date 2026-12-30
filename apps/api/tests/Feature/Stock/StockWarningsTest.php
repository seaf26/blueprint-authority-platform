<?php

namespace Tests\Feature\Stock;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** Spec 380: lowest levels, days left, use-by dates, requests between stores and the daily notice. 23 Dec 2026 is a Wednesday. */
final class StockWarningsTest extends StockTestCase
{
    private function mainStore(): string
    {
        return $this->as('admin')->postJson(self::PATH.'/stores', ['kind' => 'main', 'contractId' => null, 'name' => 'Main store', 'location' => null])->assertOk()->json('data.id');
    }

    private function level(string $store, string $material, mixed $quantity, string $by = 'keeper', int $version = 0): TestResponse
    {
        return $this->as($by)->putJson(self::PATH."/stores/{$store}/levels", ['materialId' => $material, 'quantity' => $quantity, 'recordVersion' => $version]);
    }

    private function dateOn(string $store, string $material, mixed $useBy, string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/use-by-dates", ['id' => $this->id(), 'materialId' => $material, 'useBy' => $useBy]);
    }

    /** @param array<string,mixed> $extra */
    private function askStore(string $store, string $from, string $material, float|int $quantity, string $by = 'keeper', array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/move-requests", $extra + ['id' => $this->id(), 'fromStoreId' => $from, 'materialId' => $material, 'quantity' => $quantity]);
    }

    /** @param array<string,mixed> $extra */
    private function send(string $from, string $to, string $material, float|int $quantity, string $by, array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$from}/moves", $extra + ['id' => $this->id(), 'toStoreId' => $to, 'materialId' => $material, 'quantity' => $quantity,
            'carrier' => null, 'savedOnSiteAt' => null]);
    }

    /** @return array<string,mixed> */
    private function page(string $store, string $who = 'keeper'): array
    {
        return $this->as($who)->getJson(self::PATH."/stores/{$store}")->assertOk()->json('data');
    }

    /** @return list<array<string,mixed>> */
    private function bell(string $who, string $code = 'stock-low'): array
    {
        return array_values(array_filter($this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), fn (array $item): bool => $item['code'] === $code));
    }

    /** 30 a day for the last 14 days out of 540 bags: 120 are left on 23 December. */
    private function usedEveryDay(): array
    {
        $store = $this->siteStore();
        $material = $this->material();
        Carbon::setTestNow('2026-12-08T09:00:00Z');
        $this->countIn($store, $material, 540)->assertOk();
        for ($day = 10; $day <= 23; $day++) {
            Carbon::setTestNow(sprintf('2026-12-%02dT08:00:00Z', $day));
            $this->issue($store, $material, 'give', 30, 'keeper')->assertOk();
        }
        Carbon::setTestNow('2026-12-23T09:00:00Z');

        return [$store, $material];
    }

    public function test_only_the_storekeeper_of_the_store_sets_its_lowest_level(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->countIn($store, $material, 100)->assertOk();
        foreach (['siteManager', 'siteEngineer', 'director', 'mainKeeper', 'admin'] as $who) {
            $this->level($store, $material, 150, $who)->assertForbidden();
        }
        foreach (['owner', 'residentEngineer', 'inspector', 'plain'] as $who) {
            $this->level($store, $material, 150, $who)->assertNotFound();
        }
        foreach ([0, -1, 1.2345, '150'] as $odd) {
            $this->level($store, $material, $odd)->assertUnprocessable();
        }
        $this->level($store, $material, 150)->assertOk()->assertJsonPath('data.recordVersion', 1);
        $this->level($store, $material, 160)->assertConflict();
        self::assertSame([['materialId' => $material, 'quantity' => 100, 'lowest' => 150]],
            array_map(fn (array $row): array => array_intersect_key($row, ['materialId' => 1, 'quantity' => 1, 'lowest' => 1]), $this->page($store)['low']));

        // Exactly on the level is not below it, and removing the level removes the warning.
        $this->level($store, $material, 100, version: 1)->assertOk();
        self::assertSame([], $this->page($store)['low']);
        $this->level($store, $material, 101, version: 2)->assertOk();
        self::assertCount(1, $this->page($store)['low']);
        $this->level($store, $material, null, version: 3)->assertOk();
        $page = $this->page($store);
        self::assertSame([[], null], [$page['low'], $page['materials'][0]['lowest']]);
    }

    public function test_the_warning_follows_the_balance_down_and_up(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->countIn($store, $material, 200)->assertOk();
        $this->level($store, $material, 150)->assertOk();
        $low = fn (): bool => $this->as('siteEngineer')->getJson(self::PATH)->assertOk()->json('data.materials.0.balances.0.low');
        self::assertFalse($low());
        $issue = $this->issue($store, $material, 'give', 60, 'keeper')->assertOk()->json('data.id');
        self::assertTrue($low());
        $this->step('keeper', 'issues', $issue, 'take-back', ['recordVersion' => 1, 'reason' => 'Wrong item'])->assertOk();
        self::assertFalse($low());
        $this->issue($store, $material, 'give', 60, 'keeper')->assertOk();
        $this->receive($store, $material, ['noteQuantity' => 50, 'countedQuantity' => 50, 'refusedQuantity' => 0, 'refusedReason' => null])->assertOk();
        self::assertFalse($low());
    }

    public function test_days_left_come_from_what_was_really_used_in_the_last_fourteen_days(): void
    {
        [$store, $material] = $this->usedEveryDay();
        $this->level($store, $material, 150)->assertOk();
        $row = $this->page($store)['low'][0];
        self::assertEquals([120, 30, 4, null], [$row['quantity'], $row['usedPerDay'], $row['daysLeft'], $row['useUnknown']]);

        // Leftovers that came back were not used; a truck that went straight to the work never lay in the store.
        $this->as('keeper')->postJson(self::PATH."/stores/{$store}/returns", ['id' => $this->id(), 'materialId' => $material, 'workItemId' => self::WORK_ITEM, 'quantity' => 14, 'savedOnSiteAt' => null])->assertOk();
        $this->receive($store, $material, ['noteQuantity' => 700, 'countedQuantity' => 700, 'refusedQuantity' => 0, 'refusedReason' => null,
            'direct' => ['issueId' => $this->id(), 'workItemId' => self::WORK_ITEM, 'workArea' => null, 'reason' => null]])->assertOk();
        $row = $this->page($store)['low'][0];
        self::assertEquals([134, 29, 4], [$row['quantity'], $row['usedPerDay'], $row['daysLeft']]);
    }

    public function test_no_number_is_invented_when_too_little_is_known(): void
    {
        [$store, $material, $sand] = [$this->siteStore(), $this->material(), $this->material('Sand', 'm3')];
        $this->countIn($store, $material, 100)->assertOk();
        $this->issue($store, $material, 'give', 50, 'keeper')->assertOk();
        $this->level($store, $material, 60)->assertOk();
        $this->level($store, $sand, 5)->assertOk();
        $rows = array_column($this->page($store)['low'], null, 'materialId');
        self::assertSame([null, null, 'new'], [$rows[$material]['usedPerDay'], $rows[$material]['daysLeft'], $rows[$material]['useUnknown']]);
        self::assertEquals([0, null, 'new'], [$rows[$sand]['quantity'], $rows[$sand]['daysLeft'], $rows[$sand]['useUnknown']]);

        // Three weeks later the material is no longer new, but it was given out on two days only.
        foreach (['2027-01-11', '2027-01-12'] as $day) {
            Carbon::setTestNow($day.'T09:00:00Z');
            $this->issue($store, $material, 'give', 10, 'keeper')->assertOk();
            $this->issue($store, $material, 'give', 1, 'keeper')->assertOk();
        }
        $row = array_column($this->page($store)['low'], null, 'materialId')[$material];
        self::assertSame([null, null, 'little'], [$row['usedPerDay'], $row['daysLeft'], $row['useUnknown']]);
        Carbon::setTestNow('2027-01-13T09:00:00Z');
        $this->issue($store, $material, 'give', 6, 'keeper')->assertOk();
        $row = array_column($this->page($store)['low'], null, 'materialId')[$material];
        self::assertEquals([22, 2, 11, null], [$row['quantity'], $row['usedPerDay'], $row['daysLeft'], $row['useUnknown']]);
    }

    public function test_a_low_store_sees_the_other_stores_first_and_asks_one_of_them(): void
    {
        [$main, $store, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($store, $material, 20)->assertOk();
        $this->level($store, $material, 150)->assertOk();
        self::assertSame([], $this->page($store)['low'][0]['others']);
        $this->countIn($main, $material, 600, 'mainKeeper')->assertOk();
        $other = $this->page($store)['low'][0]['others'][0];
        self::assertEquals([$main, 'main', 600, false, null], [$other['id'], $other['kind'], $other['quantity'], $other['low'], $other['asked']]);
        // The people who may not ask are not told what the other stores hold.
        self::assertSame([], $this->page($store, 'siteEngineer')['low'][0]['others']);
        self::assertSame([], $this->page($store, 'director')['low'][0]['others']);

        foreach (['siteEngineer', 'director', 'mainKeeper', 'admin'] as $who) {
            $this->askStore($store, $main, $material, 200, $who)->assertForbidden();
        }
        foreach (['owner', 'residentEngineer', 'plain'] as $who) {
            $this->askStore($store, $main, $material, 200, $who)->assertNotFound();
        }
        $this->askStore($store, $store, $material, 200)->assertUnprocessable();
        $this->askStore($store, $main, $material, 0)->assertUnprocessable();
        $id = $this->id();
        $this->askStore($store, $main, $material, 200, 'keeper', ['id' => $id])->assertOk();
        $this->askStore($store, $main, $material, 200, 'keeper', ['id' => $id])->assertOk();
        $this->askStore($store, $main, $material, 100, 'siteManager')->assertConflict()->assertJsonPath('error.code', 'ALREADY_ASKED');
        self::assertSame(1, DB::table('stock_move_requests')->count());
        self::assertEquals(['id' => $id, 'quantity' => 200], $this->page($store)['low'][0]['others'][0]['asked']);
        self::assertSame([600.0, 20.0], [$this->balance($main, $material), $this->balance($store, $material)]);

        $item = $this->bell('mainKeeper', 'stock-request-asked')[0];
        self::assertSame("/dashboard/company/stock/{$main}#stock-{$id}", $item['targetPath']);
        self::assertSame([], $this->bell('keeper', 'stock-request-asked'));
        // A request for something else, or to another store, is not answered by this move.
        $sand = $this->material('Sand', 'm3');
        $this->countIn($main, $sand, 5, 'mainKeeper')->assertOk();
        $this->send($main, $store, $sand, 1, 'mainKeeper', ['requestId' => $id])->assertConflict();
        self::assertSame(5.0, $this->balance($main, $sand));
        $move = $this->send($main, $store, $material, 180, 'mainKeeper', ['requestId' => $id])->assertOk()->json('data.id');
        self::assertSame(['sent', $move], array_values((array) DB::table('stock_move_requests')->first(['state', 'move_id'])));
        self::assertSame([], $this->bell('mainKeeper', 'stock-request-asked'));
        $row = $this->page($store)['low'][0];
        self::assertEquals([180, null], [$row['onRoad'], $row['others'][0]['asked']]);
        $this->send($main, $store, $material, 1, 'mainKeeper', ['requestId' => $id])->assertConflict();
    }

    public function test_the_other_store_can_say_no_and_the_asker_can_cancel(): void
    {
        [$main, $store, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 30, 'mainKeeper')->assertOk();
        $first = $this->askStore($store, $main, $material, 20, 'siteManager')->assertOk()->json('data.id');
        $this->step('keeper', 'move-requests', $first, 'decline', ['recordVersion' => 1, 'reason' => 'No'])->assertForbidden();
        $this->step('mainKeeper', 'move-requests', $first, 'cancel', ['recordVersion' => 1])->assertForbidden();
        $this->step('owner', 'move-requests', $first, 'decline', ['recordVersion' => 1, 'reason' => 'No'])->assertNotFound();
        $this->step('mainKeeper', 'move-requests', $first, 'decline', ['recordVersion' => 1, 'reason' => ' '])->assertUnprocessable();
        $this->step('mainKeeper', 'move-requests', $first, 'decline', ['recordVersion' => 1, 'reason' => 'Kept for Tower B'])->assertOk();
        self::assertCount(1, $this->bell('siteManager', 'stock-request-declined'));
        self::assertSame([], $this->bell('keeper', 'stock-request-declined'));
        self::assertSame('Kept for Tower B', $this->page($store)['moveRequests'][0]['declinedReason']);
        Carbon::setTestNow(now()->addDays(8));
        self::assertSame([], $this->bell('siteManager', 'stock-request-declined'));

        $second = $this->askStore($store, $main, $material, 20)->assertOk()->json('data.id');
        // A store with an open request stays open.
        DB::table('stock_balances')->update(['quantity' => 0]);
        $this->as('admin')->putJson(self::PATH."/stores/{$main}", ['name' => 'Main store', 'location' => null, 'active' => false, 'recordVersion' => 1])->assertConflict();
        $this->step('siteManager', 'move-requests', $second, 'cancel', ['recordVersion' => 1])->assertOk();
        // The truck had left before the phone had signal: the move is kept, only the request stays cancelled.
        $this->send($main, $store, $material, 5, 'mainKeeper', ['requestId' => $second, 'savedOnSiteAt' => now()->toIso8601ZuluString()])->assertOk();
        self::assertSame('cancelled', DB::table('stock_move_requests')->where('id', $second)->value('state'));
    }

    public function test_use_by_dates_warn_thirty_days_before_and_stop_when_none_is_left(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->dateOn($store, $material, '2027-01-10')->assertConflict()->assertJsonPath('error.code', 'NONE_IN_STORE');
        $receipt = $this->receive($store, $material, ['noteQuantity' => 100, 'countedQuantity' => 100, 'refusedQuantity' => 0, 'refusedReason' => null, 'useBy' => '2027-01-23'])->assertOk()->json('data.id');
        foreach (['2027-02-30', '0202-01-01', 'soon', 5] as $odd) {
            $this->dateOn($store, $material, $odd)->assertUnprocessable();
        }
        $this->dateOn($store, $material, '2027-01-22', 'siteManager')->assertForbidden();
        $second = $this->dateOn($store, $material, '2027-01-22')->assertOk()->json('data.id');
        self::assertSame([['2027-01-22', 30, true], ['2027-01-23', 31, false]],
            array_map(fn (array $row): array => [$row['useBy'], $row['daysLeft'], $row['near']], $this->page($store)['useBy']));

        $this->step('siteManager', 'use-by-dates', $second, 'close', ['recordVersion' => 1])->assertForbidden();
        $this->step('owner', 'use-by-dates', $second, 'close', ['recordVersion' => 1])->assertNotFound();
        $this->step('keeper', 'use-by-dates', $second, 'close', ['recordVersion' => 1])->assertOk();
        self::assertSame([1], array_column($this->page($store)['useBy'], 'receiptNumber'));
        // Undoing the delivery takes its date with it; so does giving out the last of the material.
        $this->step('keeper', 'receipts', $receipt, 'take-back', ['recordVersion' => 1, 'reason' => 'Wrong store'])->assertOk();
        self::assertSame([], $this->page($store)['useBy']);
        $this->receive($store, $material, ['noteQuantity' => 10, 'countedQuantity' => 10, 'refusedQuantity' => 0, 'refusedReason' => null, 'useBy' => '2026-12-20'])->assertOk();
        self::assertSame([-3], array_column($this->page($store)['useBy'], 'daysLeft'));
        $this->issue($store, $material, 'give', 10, 'keeper')->assertOk();
        $this->receive($store, $material, ['noteQuantity' => 10, 'countedQuantity' => 10, 'refusedQuantity' => 0, 'refusedReason' => null])->assertOk();
        self::assertSame([], $this->page($store)['useBy']);
    }

    public function test_a_date_waits_while_the_delivery_is_on_hold_and_can_come_with_a_move(): void
    {
        [$main, $store, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($store, $material, 5)->assertOk();
        $this->receive($store, $material, ['noteQuantity' => 10, 'countedQuantity' => 10, 'refusedQuantity' => 0, 'refusedReason' => null, 'needsInspection' => true, 'useBy' => '2026-12-30'])->assertOk();
        self::assertSame([], $this->page($store)['useBy']);
        self::assertSame([], $this->bell('keeper'));
        $this->countIn($main, $material, 50, 'mainKeeper')->assertOk();
        $move = $this->send($main, $store, $material, 20, 'mainKeeper')->assertOk()->json('data.id');
        $this->step('keeper', 'moves', $move, 'receive', ['commandId' => $this->id(), 'recordVersion' => 1, 'quantity' => 20, 'savedOnSiteAt' => null, 'useBy' => 'x'])->assertUnprocessable();
        $this->step('keeper', 'moves', $move, 'receive', ['commandId' => $this->id(), 'recordVersion' => 1, 'quantity' => 20, 'savedOnSiteAt' => null, 'useBy' => '2027-01-02'])->assertOk();
        self::assertSame(['2027-01-02'], array_column($this->page($store)['useBy'], 'useBy'));
    }

    public function test_the_bell_rings_once_a_day_in_working_hours_for_the_two_people_who_can_act(): void
    {
        [$store, $material, $sand] = [$this->siteStore(), $this->material(), $this->material('Sand', 'm3')];
        $this->countIn($store, $material, 100)->assertOk();
        $this->level($store, $material, 90)->assertOk();
        self::assertSame([], $this->bell('keeper'));
        $this->issue($store, $material, 'give', 20, 'keeper')->assertOk();
        foreach (['keeper', 'siteManager'] as $who) {
            [$item] = $this->bell($who);
            self::assertSame(['1', self::PROJECT, "/dashboard/company/stock/{$store}#stock-{$store}", null], [$item['drawingNumber'], $item['projectId'], $item['targetPath'], $item['readAt']]);
        }
        foreach (['siteEngineer', 'director', 'mainKeeper', 'owner', 'residentEngineer'] as $who) {
            self::assertSame([], $this->bell($who), $who);
        }
        // Read once, a second material going low the same day does not ring again.
        $this->as('keeper')->postJson('/api/v1/me/notifications/'.$store.'/commands:read')->assertOk();
        $this->countIn($store, $sand, 1)->assertOk();
        $this->level($store, $sand, 2)->assertOk();
        [$item] = $this->bell('keeper');
        self::assertSame('2', $item['drawingNumber']);
        self::assertNotNull($item['readAt']);

        // Thursday before eight it is still Wednesday's notice; at eight a new one starts. Friday and Saturday stay quiet.
        Carbon::setTestNow('2026-12-24T05:59:00Z');
        self::assertNotNull($this->bell('keeper')[0]['readAt']);
        Carbon::setTestNow('2026-12-24T06:00:00Z');
        self::assertNull($this->bell('keeper')[0]['readAt']);
        $this->as('keeper')->postJson('/api/v1/me/notifications/'.$store.'/commands:read')->assertOk();
        Carbon::setTestNow('2026-12-26T12:00:00Z');
        self::assertNotNull($this->bell('keeper')[0]['readAt']);
        Carbon::setTestNow('2026-12-27T06:00:00Z');
        self::assertNull($this->bell('keeper')[0]['readAt']);
    }

    public function test_what_starts_after_hours_waits_for_the_next_working_morning(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->countIn($store, $material, 100)->assertOk();
        $this->level($store, $material, 90)->assertOk();
        // Thursday 24 December, 18:30 in Cairo.
        Carbon::setTestNow('2026-12-24T16:30:00Z');
        $this->issue($store, $material, 'give', 20, 'keeper')->assertOk();
        self::assertCount(1, $this->page($store)['low']);
        self::assertSame([], $this->bell('siteManager'));
        Carbon::setTestNow('2026-12-27T05:30:00Z');
        self::assertSame([], $this->bell('siteManager'));
        Carbon::setTestNow('2026-12-27T07:00:00Z');
        self::assertSame('2026-12-27T06:00:00Z', $this->bell('siteManager')[0]['occurredAt']);
    }

    public function test_a_blind_count_is_not_given_away_by_a_warning(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->countIn($store, $material, 100)->assertOk();
        $this->level($store, $material, 150)->assertOk();
        $this->dateOn($store, $material, '2026-12-30')->assertOk();
        self::assertCount(1, $this->bell('keeper'));
        $this->as('keeper')->postJson(self::PATH."/stores/{$store}/stocktakes", ['id' => $this->id()])->assertOk();
        self::assertSame([], $this->page($store)['low']);
        self::assertSame([], $this->bell('keeper'));
        $this->dateOn($store, $material, '2027-01-30')->assertConflict()->assertJsonPath('error.code', 'COUNT_OPEN');
        self::assertFalse($this->as('keeper')->getJson(self::PATH)->json('data.materials.0.balances.0.low'));
        self::assertCount(1, $this->page($store, 'siteManager')['low']);
        self::assertCount(1, $this->bell('siteManager'));
    }

    public function test_a_store_with_no_project_uses_cairo_and_rings_only_for_its_storekeeper(): void
    {
        [$main, $material] = [$this->mainStore(), $this->material()];
        $this->countIn($main, $material, 10, 'mainKeeper')->assertOk();
        $this->level($main, $material, 20, 'mainKeeper')->assertOk();
        [$item] = $this->bell('mainKeeper');
        self::assertSame([null, 'Main store'], [$item['projectId'], $item['projectLabel']]);
        foreach (['keeper', 'siteManager', 'director', 'owner'] as $who) {
            self::assertSame([], $this->bell($who), $who);
        }
        // For the main store, use is what it sent to the sites.
        ScopedAccessGrant::query()->update(['effective_until' => '2028-12-31 00:00:00']);
        $store = $this->siteStore();
        $this->countIn($store, $material, 1)->assertOk();
        self::assertSame('new', $this->page($main, 'mainKeeper')['low'][0]['useUnknown']);
        foreach (['2027-01-11', '2027-01-12', '2027-01-13'] as $day) {
            Carbon::setTestNow($day.'T09:00:00Z');
            $this->send($main, $store, $material, 1, 'mainKeeper')->assertOk();
        }
        $row = $this->page($main, 'mainKeeper')['low'][0];
        self::assertEquals([7, 0.214, 32], [$row['quantity'], $row['usedPerDay'], $row['daysLeft']]);
    }
}
