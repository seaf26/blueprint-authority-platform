<?php

namespace Tests\Feature\Stock;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Stock\StockApproval;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** Spec 372: returns, moves between stores, counting and waste. */
final class StockControlTest extends StockTestCase
{
    private const SAVED = '2026-12-23T08:00:00.000Z';

    private function mainStore(): string
    {
        return $this->as('admin')->postJson(self::PATH.'/stores', ['kind' => 'main', 'contractId' => null, 'name' => 'Main store', 'location' => null])->assertOk()->json('data.id');
    }

    private function limit(float|int|null $pct, int $version = 0): TestResponse
    {
        return $this->as('admin')->putJson(self::PATH.'/settings', ['lossLimitPct' => $pct, 'recordVersion' => $version]);
    }

    /** @param array<string,mixed> $extra */
    private function giveBack(string $store, string $material, float|int $quantity, string $by = 'keeper', array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/returns", $extra + ['id' => $this->id(), 'materialId' => $material, 'workItemId' => self::WORK_ITEM,
            'quantity' => $quantity, 'savedOnSiteAt' => null]);
    }

    /** @param array<string,mixed> $extra */
    private function send(string $from, string $to, string $material, float|int $quantity, string $by, array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$from}/moves", $extra + ['id' => $this->id(), 'toStoreId' => $to, 'materialId' => $material, 'quantity' => $quantity,
            'carrier' => 'Truck 1', 'savedOnSiteAt' => null]);
    }

    private function arrive(string $by, string $move, float|int $quantity, int $version = 1): TestResponse
    {
        return $this->step($by, 'moves', $move, 'receive', ['commandId' => $this->id(), 'recordVersion' => $version, 'quantity' => $quantity, 'savedOnSiteAt' => null]);
    }

    private function settle(string $by, string $move, string $outcome, int $version = 2): TestResponse
    {
        return $this->step($by, 'moves', $move, 'settle', ['recordVersion' => $version, 'outcome' => $outcome, 'reason' => 'Asked the driver']);
    }

    private function startCount(string $store, string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/stocktakes", ['id' => $this->id()]);
    }

    /** @param array<string,float|int> $quantities material id => counted */
    private function submit(string $count, array $quantities, string $by = 'keeper', ?string $commandId = null, int $version = 1): TestResponse
    {
        return $this->step($by, 'stocktakes', $count, 'submit', ['commandId' => $commandId ?? $this->id(), 'recordVersion' => $version, 'savedOnSiteAt' => null,
            'lines' => array_map(fn (string $id, float|int $quantity): array => ['materialId' => $id, 'quantity' => $quantity], array_keys($quantities), $quantities)]);
    }

    /** @param array<string,float|int> $quantities */
    private function counted(string $store, array $quantities, string $by = 'keeper'): string
    {
        $count = $this->startCount($store, $by)->assertOk()->json('data.id');
        $this->submit($count, $quantities, $by)->assertOk();
        $this->step($by, 'stocktakes', $count, 'explain', ['recordVersion' => 2, 'reason' => 'Bags torn by rain'])->assertOk();

        return $count;
    }

    /** @param array<string,mixed> $extra */
    private function waste(string $store, string $material, float|int $quantity, string $by = 'keeper', array $extra = [], bool $photo = true): TestResponse
    {
        $saved = $this->as($by)->postJson(self::PATH."/stores/{$store}/waste", $extra + ['id' => $this->id(), 'place' => 'store', 'materialId' => $material, 'workItemId' => null,
            'workArea' => null, 'quantity' => $quantity, 'reason' => 'Wet bags', 'savedOnSiteAt' => null]);
        if ($photo && $saved->isOk()) {
            $this->post(self::PATH.'/waste/'.$saved->json('data.id').'/photo', ['file' => UploadedFile::fake()->image('waste.jpg', 30, 30)])->assertOk();
        }

        return $saved;
    }

    /** @return list<string> */
    private function waitingCodes(string $who, string $store): array
    {
        return array_column($this->as($who)->getJson(self::PATH."/stores/{$store}")->assertOk()->json('data.waitingOnMe'), 'code');
    }

    /** @return list<array<string,mixed>> */
    private function bell(string $who): array
    {
        return array_values(array_filter($this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), fn (array $item): bool => $item['kind'] === 'site-store'));
    }

    /** Every balance equals the sum of its movements, whatever happened. */
    private function assertLedgerAddsUp(): void
    {
        foreach (DB::table('stock_balances')->get() as $row) {
            $sum = DB::table('stock_movements')->where('store_id', $row->store_id)->where('material_id', $row->material_id)->sum('quantity');
            self::assertEqualsWithDelta((float) $row->quantity, (float) $sum, 0.0001);
        }
    }

    public function test_leftovers_come_back_to_the_store_and_off_the_boq_item(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $issue = $this->issue($store, $material, 'give', 60, 'keeper')->assertOk()->json('data.id');
        $this->giveBack($store, $material, 60.001)->assertUnprocessable()->assertJsonPath('error.code', 'MORE_THAN_GIVEN')->assertJsonPath('error.details.atWork', 60);
        $this->giveBack($store, $material, 5, 'siteEngineer')->assertForbidden();
        $id = $this->id();
        $this->giveBack($store, $material, 8, extra: ['id' => $id])->assertOk();
        $this->giveBack($store, $material, 8, extra: ['id' => $id])->assertOk();
        self::assertSame(48.0, $this->balance($store, $material));
        self::assertSame(1, DB::table('stock_returns')->count());
        $page = $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertOk();
        $page->assertJsonPath('data.work.0.uses.0.given', 52)->assertJsonPath('data.work.0.uses.0.atWork', 52)->assertJsonPath('data.returns.0.quantity', 8);

        // The hand-over cannot be undone while part of it is already back.
        $this->step('siteManager', 'issues', $issue, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_RETURNED');
        $this->step('siteEngineer', 'returns', $id, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertForbidden();
        $this->step('keeper', 'returns', $id, 'take-back', ['recordVersion' => 1, 'reason' => 'Wrong item'])->assertOk();
        $this->step('keeper', 'returns', $id, 'take-back', ['recordVersion' => 2, 'reason' => 'Again'])->assertStatus(409);
        self::assertSame(40.0, $this->balance($store, $material));
        $this->step('siteManager', 'issues', $issue, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertOk();
        self::assertSame(100.0, $this->balance($store, $material));
        $this->assertLedgerAddsUp();
    }

    public function test_a_return_makes_room_in_the_plan(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $this->as('siteManager')->putJson(self::PATH."/stores/{$store}/plans", ['workItemId' => self::WORK_ITEM, 'materialId' => $material, 'quantity' => 50, 'recordVersion' => 0])->assertOk();
        $this->issue($store, $material, 'give', 50, 'keeper')->assertOk();
        $this->issue($store, $material, 'give', 5, 'keeper')->assertUnprocessable()->assertJsonPath('error.code', 'REASON_NEEDED');
        $this->giveBack($store, $material, 5)->assertOk();
        $this->issue($store, $material, 'give', 5, 'keeper')->assertOk();
    }

    public function test_a_move_is_on_the_road_until_the_receiver_counts_it(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 200, 'mainKeeper')->assertOk();
        $this->send($main, $site, $material, 201, 'mainKeeper')->assertUnprocessable()->assertJsonPath('error.code', 'NOT_ENOUGH');
        $this->send($main, $site, $material, 50, 'keeper')->assertForbidden();
        $this->send($main, $main, $material, 50, 'mainKeeper')->assertUnprocessable();
        $this->send($main, $this->id(), $material, 50, 'mainKeeper')->assertUnprocessable();
        $id = $this->id();
        $this->send($main, $site, $material, 50, 'mainKeeper', ['id' => $id])->assertOk();
        $this->send($main, $site, $material, 50, 'mainKeeper', ['id' => $id])->assertOk();
        self::assertSame([150.0, 0.0], [$this->balance($main, $material), $this->balance($site, $material)]);
        $balances = collect($this->as('siteManager')->getJson(self::PATH)->json('data.materials.0.balances'))->keyBy('storeId');
        self::assertEquals([50, 0], [$balances[$site]['onRoad'], $balances[$main]['onRoad']]);
        self::assertSame(['stock-move-arrive'], $this->waitingCodes('keeper', $site));
        self::assertSame([], $this->waitingCodes('mainKeeper', $main));

        $this->arrive('mainKeeper', $id, 50)->assertForbidden();
        $command = ['commandId' => $this->id(), 'recordVersion' => 1, 'quantity' => 50, 'savedOnSiteAt' => self::SAVED];
        $this->step('keeper', 'moves', $id, 'receive', $command)->assertOk();
        $this->step('keeper', 'moves', $id, 'receive', $command)->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->arrive('keeper', $id, 50, 2)->assertStatus(409);
        $this->step('mainKeeper', 'moves', $id, 'take-back', ['recordVersion' => 2, 'reason' => 'Late'])->assertStatus(409);
        self::assertSame([150.0, 50.0], [$this->balance($main, $material), $this->balance($site, $material)]);
        self::assertSame('received', DB::table('stock_moves')->value('state'));
        $this->as('siteManager')->getJson(self::PATH."/stores/{$site}/materials/{$material}/movements")->assertJsonPath('data.movements.0.moveNumber', 1)
            ->assertJsonPath('data.movements.0.otherStore', 'Main store');
        $this->assertLedgerAddsUp();
    }

    public function test_a_move_still_on_the_road_can_be_undone_and_keeps_the_store_open(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 20, 'mainKeeper')->assertOk();
        $move = $this->send($main, $site, $material, 20, 'mainKeeper')->assertOk()->json('data.id');
        $close = ['name' => 'Site store', 'location' => null, 'active' => false, 'recordVersion' => 1];
        $this->as('admin')->putJson(self::PATH."/stores/{$site}", $close)->assertStatus(409)->assertJsonPath('error.code', 'IN_USE');
        $this->putJson(self::PATH."/materials/{$material}", ['nameAr' => null, 'nameEn' => 'Cement', 'unit' => 'bag', 'active' => false, 'recordVersion' => 1])->assertStatus(409);
        $this->step('keeper', 'moves', $move, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertForbidden();
        $this->step('mainKeeper', 'moves', $move, 'take-back', ['recordVersion' => 1, 'reason' => 'Truck came back'])->assertOk();
        self::assertSame(20.0, $this->balance($main, $material));
        $this->arrive('keeper', $move, 20, 2)->assertStatus(409);
        $this->as('admin')->putJson(self::PATH."/stores/{$site}", $close)->assertOk();
        $this->send($main, $site, $material, 1, 'mainKeeper')->assertUnprocessable();
    }

    public function test_the_site_manager_settles_a_difference_and_the_director_a_large_loss(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 1000, 'mainKeeper')->assertOk();
        $this->limit(5)->assertOk();
        $move = function (float|int $arrived) use ($main, $site, $material): string {
            $id = $this->send($main, $site, $material, 100, 'mainKeeper')->assertOk()->json('data.id');
            $this->arrive('keeper', $id, $arrived)->assertOk();

            return $id;
        };
        // Exactly the limit: the Site Manager is enough.
        $small = $move(95);
        self::assertSame(['stock-move-settle'], $this->waitingCodes('siteManager', $site));
        foreach (['keeper', 'mainKeeper', 'siteEngineer', 'director'] as $who) {
            $this->settle($who, $small, 'lost')->assertForbidden();
        }
        $this->settle('siteManager', $small, 'gone')->assertUnprocessable();
        $this->settle('siteManager', $small, 'lost')->assertOk();
        self::assertSame('settled', DB::table('stock_moves')->where('id', $small)->value('state'));
        self::assertSame([900.0, 95.0], [$this->balance($main, $material), $this->balance($site, $material)]);

        $large = $move(94);
        $this->settle('siteManager', $large, 'lost')->assertOk();
        self::assertSame('director', DB::table('stock_moves')->where('id', $large)->value('state'));
        self::assertSame(['stock-move-director'], $this->waitingCodes('director', $site));
        $this->step('siteManager', 'moves', $large, 'approve', ['recordVersion' => 3])->assertForbidden();
        $this->step('director', 'moves', $large, 'reopen', ['recordVersion' => 3, 'reason' => 'Count the truck again'])->assertOk();
        // It was the main store that loaded 94, not 100: the six go back there.
        $this->settle('siteManager', $large, 'sender', 4)->assertOk();
        self::assertSame([806.0, 189.0], [$this->balance($main, $material), $this->balance($site, $material)]);

        $lost = $move(0);
        $this->settle('siteManager', $lost, 'lost')->assertOk();
        $this->step('director', 'moves', $lost, 'approve', ['recordVersion' => 3])->assertOk();
        $this->step('director', 'moves', $lost, 'approve', ['recordVersion' => 3])->assertOk()->assertJsonPath('data.recordVersion', 4);

        // More than was sent is a counting mistake, never a loss.
        $more = $move(103);
        $this->settle('siteManager', $more, 'lost')->assertUnprocessable();
        $this->settle('siteManager', $more, 'receiver')->assertOk();
        self::assertSame([606.0, 289.0], [$this->balance($main, $material), $this->balance($site, $material)]);
        $this->assertLedgerAddsUp();
    }

    public function test_a_site_manager_who_keeps_the_store_never_settles_or_approves_their_own_record(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['keeper'][0])->firstOrFail()->replicate();
        $grant->forceFill(['id' => $this->id(), 'customer_account_id' => self::PEOPLE['siteManager'][0]])->save();
        $this->countIn($main, $material, 100, 'mainKeeper')->assertOk();
        $move = $this->send($main, $site, $material, 50, 'mainKeeper')->assertOk()->json('data.id');
        $this->arrive('siteManager', $move, 40)->assertOk();
        $this->settle('siteManager', $move, 'lost')->assertForbidden();
        self::assertSame(['stock-move-settle'], $this->waitingCodes('director', $site));
        $this->settle('director', $move, 'lost')->assertOk();
        self::assertSame('settled', DB::table('stock_moves')->value('state'));

        $count = $this->counted($site, [$material => 39], 'siteManager');
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->step('director', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertOk();
        self::assertSame(39.0, $this->balance($site, $material));
        $waste = $this->waste($site, $material, 1, 'siteManager')->assertOk()->json('data.id');
        $this->step('siteManager', 'waste', $waste, 'approve', ['recordVersion' => 2])->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->step('director', 'waste', $waste, 'approve', ['recordVersion' => 2])->assertOk();
        self::assertSame(38.0, $this->balance($site, $material));
    }

    public function test_a_storekeeper_counts_blind_and_somebody_else_approves(): void
    {
        $store = $this->siteStore();
        [$cement, $sand, $steel] = [$this->material(), $this->material('Sand', 'm3'), $this->material('Steel', 'kg')];
        foreach ([$cement => 100, $sand => 12.5, $steel => 7] as $id => $quantity) {
            $this->countIn($store, $id, $quantity)->assertOk();
        }
        $this->limit(5)->assertOk();
        $this->startCount($store, 'siteManager')->assertForbidden();
        $count = $this->startCount($store)->assertOk()->json('data.id');
        $this->startCount($store)->assertStatus(409)->assertJsonPath('error.code', 'COUNT_OPEN');

        // Nothing the counter opens tells them what the app expects.
        $page = $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertOk()->assertJsonPath('data.balancesHidden', true)->json('data');
        self::assertSame([null, null, null], array_column($page['materials'], 'quantity'));
        self::assertSame([true, true, true], array_column($page['materials'], 'held'));
        self::assertSame([null], array_column($this->getJson(self::PATH)->json('data.materials.0.balances'), 'quantity'));
        $this->getJson(self::PATH."/stores/{$store}/materials/{$cement}/movements")->assertStatus(409)->assertJsonPath('error.code', 'COUNT_OPEN');
        $this->issue($store, $cement, 'give', 500, 'keeper')->assertUnprocessable()->assertJsonMissingPath('error.details');
        $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.balancesHidden', false);
        $this->countIn($store, $cement, 90)->assertStatus(409)->assertJsonPath('error.code', 'COUNT_OPEN');

        $command = $this->id();
        $this->submit($count, [$cement => 97, $sand => 12.5], 'siteManager')->assertForbidden();
        $this->submit($count, [])->assertUnprocessable();
        $this->submit($count, [$cement => 97, $sand => 12.5], commandId: $command)->assertOk();
        $this->submit($count, [$cement => 97, $sand => 12.5], commandId: $command)->assertOk()->assertJsonPath('data.recordVersion', 2);
        self::assertSame(2, DB::table('stock_count_lines')->count());
        $seen = $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.stocktakes.0.state', 'explain')->assertJsonPath('data.stocktakes.0.leftOut', [$steel])->json('data');
        self::assertEquals([[100, 97], [12.5, 12.5]], collect($seen['stocktakes'][0]['lines'])->sortByDesc('appQuantity')->map(fn (array $line): array => [$line['appQuantity'], $line['countedQuantity']])->values()->all());
        self::assertSame(['stock-count-explain'], $this->waitingCodes('keeper', $store));
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 2])->assertStatus(409);
        $this->step('keeper', 'stocktakes', $count, 'explain', ['recordVersion' => 2, 'reason' => ' '])->assertUnprocessable();
        $this->step('keeper', 'stocktakes', $count, 'explain', ['recordVersion' => 2, 'reason' => 'Torn bags'])->assertOk();

        // Material keeps moving while it waits; only the difference is added.
        $this->issue($store, $cement, 'give', 10, 'keeper')->assertOk();
        $this->step('keeper', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->step('siteEngineer', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertForbidden();
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertOk();
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertOk()->assertJsonPath('data.recordVersion', 4);
        self::assertSame([87.0, 12.5, 7.0], [$this->balance($store, $cement), $this->balance($store, $sand), $this->balance($store, $steel)]);
        $this->countIn($store, $cement, 500)->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_COUNTED');
        $this->assertLedgerAddsUp();
    }

    public function test_a_large_difference_also_needs_the_director_and_a_new_count_can_be_asked(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $count = $this->counted($store, [$material => 80]);
        self::assertSame(['stock-count-approve'], $this->waitingCodes('siteManager', $store));
        self::assertSame([], $this->waitingCodes('director', $store));
        $this->step('director', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertForbidden();
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertOk();
        self::assertSame(100.0, $this->balance($store, $material));
        self::assertSame(['stock-count-approve'], $this->waitingCodes('director', $store));
        $this->step('siteManager', 'stocktakes', $count, 'recount', ['recordVersion' => 4, 'reason' => 'x'])->assertForbidden();
        $this->step('director', 'stocktakes', $count, 'recount', ['recordVersion' => 4, 'reason' => 'Look behind the shed'])->assertOk();
        $this->step('director', 'stocktakes', $count, 'approve', ['recordVersion' => 5])->assertStatus(409);
        self::assertSame(['stock-count-again'], $this->waitingCodes('keeper', $store));

        // Counting exactly what the app has closes the count by itself.
        $again = $this->startCount($store)->assertOk()->json('data.id');
        $this->submit($again, [$material => 100])->assertOk();
        self::assertSame('approved', DB::table('stock_counts')->where('id', $again)->value('state'));
        self::assertSame([], $this->waitingCodes('keeper', $store));

        $last = $this->startCount($store)->assertOk()->json('data.id');
        $this->step('siteEngineer', 'stocktakes', $last, 'cancel', ['recordVersion' => 1])->assertForbidden();
        $this->step('siteManager', 'stocktakes', $last, 'cancel', ['recordVersion' => 1])->assertOk();
        $this->submit($last, [$material => 1], version: 2)->assertStatus(409);
        self::assertSame(100.0, $this->balance($store, $material));
    }

    public function test_a_count_puts_right_a_store_that_went_below_zero(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 30)->assertOk();
        $this->issue($store, $material, 'give', 40, 'keeper', ['savedOnSiteAt' => self::SAVED])->assertOk();
        $count = $this->counted($store, [$material => 5]);
        foreach (['siteManager' => 3, 'director' => 4] as $who => $version) {
            $this->step($who, 'stocktakes', $count, 'approve', ['recordVersion' => $version])->assertOk();
        }
        self::assertSame(5.0, $this->balance($store, $material));
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.materials.0.needsCount', false);
    }

    public function test_broken_in_the_store_comes_off_once_approved_with_its_photo(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $this->limit(5)->assertOk();
        $this->waste($store, $material, 101)->assertUnprocessable()->assertJsonPath('error.code', 'NOT_ENOUGH');
        $this->waste($store, $material, 1, 'siteEngineer')->assertForbidden();
        $this->waste($store, $material, 1, extra: ['reason' => ' '])->assertUnprocessable();
        $first = $this->waste($store, $material, 3, photo: false)->assertOk()->json('data.id');
        self::assertSame(['stock-waste-photo'], $this->waitingCodes('keeper', $store));
        $this->step('siteManager', 'waste', $first, 'approve', ['recordVersion' => 1])->assertStatus(409)->assertJsonPath('error.code', 'PHOTO_NEEDED');
        $path = self::PATH."/waste/{$first}/photo";
        $photo = UploadedFile::fake()->image('a.jpg', 40, 40);
        $this->as('siteManager')->post($path, ['file' => $photo])->assertForbidden();
        $this->as('keeper')->post($path, ['file' => UploadedFile::fake()->createWithContent('a.html', '<p></p>')])->assertUnprocessable();
        $this->post($path, ['file' => $photo])->assertOk();
        $this->post($path, ['file' => $photo])->assertOk();
        $this->post($path, ['file' => UploadedFile::fake()->image('b.jpg', 50, 50)])->assertStatus(409);
        $this->as('siteManager')->get($path)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->as('owner')->get($path)->assertNotFound();
        $this->step('keeper', 'waste', $first, 'approve', ['recordVersion' => 2])->assertForbidden()->assertJsonPath('error.code', 'OWN_RECORD');
        $this->step('siteManager', 'waste', $first, 'approve', ['recordVersion' => 2])->assertOk();
        $this->step('siteManager', 'waste', $first, 'approve', ['recordVersion' => 2])->assertOk();
        self::assertSame(97.0, $this->balance($store, $material));

        // Three and three are more than five in the hundred, so the second one also needs the Director.
        $second = $this->waste($store, $material, 3)->assertOk()->json('data.id');
        $this->step('siteManager', 'waste', $second, 'approve', ['recordVersion' => 2])->assertOk();
        self::assertSame(97.0, $this->balance($store, $material));
        $this->step('director', 'waste', $second, 'approve', ['recordVersion' => 3])->assertOk();
        self::assertSame(94.0, $this->balance($store, $material));
        $this->step('siteManager', 'waste', $second, 'take-back', ['recordVersion' => 4, 'reason' => 'x'])->assertForbidden();
        $this->step('director', 'waste', $second, 'take-back', ['recordVersion' => 4, 'reason' => 'It was good'])->assertOk();
        self::assertSame(97.0, $this->balance($store, $material));

        $third = $this->waste($store, $material, 1)->assertOk()->json('data.id');
        $this->step('siteManager', 'waste', $third, 'refuse', ['recordVersion' => 2, 'reason' => 'Still good'])->assertOk();
        self::assertSame(97.0, $this->balance($store, $material));
        $this->assertLedgerAddsUp();
    }

    public function test_broken_at_the_work_explains_the_use_and_moves_nothing(): void
    {
        $store = $this->siteStore();
        $material = $this->material('Cement bricks', 'brick');
        $this->countIn($store, $material, 1000)->assertOk();
        $this->issue($store, $material, 'give', 400, 'keeper')->assertOk();
        $work = ['place' => 'work', 'workItemId' => self::WORK_ITEM, 'workArea' => 'Third floor'];
        $this->waste($store, $material, 401, 'siteEngineer', $work)->assertUnprocessable()->assertJsonPath('error.code', 'MORE_THAN_GIVEN');
        $this->waste($store, $material, 5, 'siteEngineer', ['workItemId' => null] + $work)->assertUnprocessable();
        $waste = $this->waste($store, $material, 30, 'siteEngineer', $work)->assertOk()->json('data.id');
        $this->giveBack($store, $material, 371)->assertUnprocessable()->assertJsonPath('error.details.atWork', 370);
        $this->step('siteManager', 'waste', $waste, 'approve', ['recordVersion' => 2])->assertOk();
        $this->step('director', 'waste', $waste, 'approve', ['recordVersion' => 3])->assertOk();
        self::assertSame(600.0, $this->balance($store, $material));
        self::assertSame(2, DB::table('stock_movements')->count());
        $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.work.0.uses.0.given', 400)->assertJsonPath('data.work.0.uses.0.broken', 30)
            ->assertJsonPath('data.work.0.uses.0.atWork', 370);
    }

    public function test_the_first_count_closes_with_the_first_movement(): void
    {
        [$store, $material] = [$this->siteStore(), $this->material()];
        $this->receive($store, $material)->assertOk();
        // Nobody counted it before: a lower figure now is a difference, and a difference needs approval.
        $this->countIn($store, $material, 5)->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_COUNTED');
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.materials.0.canCount', false);
        self::assertSame(19500.0, $this->balance($store, $material));
    }

    public function test_waste_that_waits_is_not_taken_off_twice_by_a_count(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $waste = $this->waste($store, $material, 4)->assertOk()->json('data.id');
        $count = $this->startCount($store)->assertOk()->json('data.id');
        // The four broken bags are not counted as stock: 96 good ones is no difference.
        $this->submit($count, [$material => 96])->assertOk();
        self::assertSame('approved', DB::table('stock_counts')->value('state'));
        self::assertSame(100.0, $this->balance($store, $material));
        foreach (['siteManager' => 2, 'director' => 3] as $who => $version) {
            $this->step($who, 'waste', $waste, 'approve', ['recordVersion' => $version])->assertOk();
        }
        self::assertSame(96.0, $this->balance($store, $material));
    }

    public function test_the_director_answers_for_the_main_store_and_the_bell_says_so(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 100, 'mainKeeper')->assertOk();
        $this->countIn($site, $material, 10)->assertOk();
        $count = $this->counted($main, [$material => 99], 'mainKeeper');
        $item = $this->bell('director')[0];
        self::assertSame(['stock-count-approve', null, 'Main store', "/dashboard/company/stock/{$main}#stock-{$count}"], [$item['code'], $item['projectId'], $item['projectLabel'], $item['targetPath']]);
        self::assertSame([], $this->bell('siteManager'));
        self::assertSame([], $this->bell('owner'));
        $this->step('siteManager', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertForbidden();
        $this->step('director', 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertOk();
        self::assertSame(99.0, $this->balance($main, $material));
        self::assertSame([], $this->bell('director'));

        // Going to the main store, the sending site's manager settles the difference.
        $move = $this->send($site, $main, $material, 10, 'keeper')->assertOk()->json('data.id');
        self::assertSame(['stock-move-arrive'], array_column($this->bell('mainKeeper'), 'code'));
        $this->arrive('mainKeeper', $move, 9)->assertOk();
        self::assertSame(['stock-move-settle'], array_column($this->bell('siteManager'), 'code'));
        $this->settle('siteManager', $move, 'receiver')->assertOk();
        self::assertSame([109.0, 0.0], [$this->balance($main, $material), $this->balance($site, $material)]);
    }

    public function test_nobody_outside_the_company_reaches_any_of_it_and_no_price_is_shown(): void
    {
        [$main, $site, $material] = [$this->mainStore(), $this->siteStore(), $this->material()];
        $this->countIn($main, $material, 100, 'mainKeeper')->assertOk();
        $this->countIn($site, $material, 100)->assertOk();
        $this->issue($site, $material, 'give', 50, 'keeper')->assertOk();
        $return = $this->giveBack($site, $material, 1)->assertOk()->json('data.id');
        $move = $this->send($main, $site, $material, 5, 'mainKeeper')->assertOk()->json('data.id');
        $waste = $this->waste($site, $material, 1)->assertOk()->json('data.id');
        $count = $this->counted($site, [$material => 40]);
        foreach (['owner', 'residentEngineer', 'inspector', 'plain'] as $who) {
            $this->giveBack($site, $material, 1, $who)->assertNotFound();
            $this->send($main, $site, $material, 1, $who)->assertNotFound();
            $this->startCount($site, $who)->assertNotFound();
            $this->waste($site, $material, 1, $who)->assertNotFound();
            $this->as($who)->putJson(self::PATH.'/settings', ['lossLimitPct' => 1, 'recordVersion' => 0])->assertNotFound();
            $this->step($who, 'returns', $return, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertNotFound();
            $this->arrive($who, $move, 5)->assertNotFound();
            $this->step($who, 'stocktakes', $count, 'approve', ['recordVersion' => 3])->assertNotFound();
            $this->step($who, 'waste', $waste, 'approve', ['recordVersion' => 2])->assertNotFound();
        }
        $body = json_encode($this->as('keeper')->getJson(self::PATH."/stores/{$site}")->assertOk()->json('data'), JSON_THROW_ON_ERROR);
        foreach (['price', 'cost', 'amount', 'currency'] as $word) {
            self::assertStringNotContainsStringIgnoringCase($word, $body);
        }
        self::assertStringNotContainsString('Wet bags', (string) $this->as('owner')->getJson('/api/v1/projects/'.self::PROJECT.'/activity-log')->getContent());
    }

    public function test_only_the_administrator_sets_the_limit(): void
    {
        $store = $this->siteStore();
        foreach (['keeper', 'siteManager', 'director'] as $who) {
            $this->as($who)->putJson(self::PATH.'/settings', ['lossLimitPct' => 5, 'recordVersion' => 0])->assertForbidden();
        }
        foreach ([-1, 100.5, 1.234, '5'] as $wrong) {
            $this->as('admin')->putJson(self::PATH.'/settings', ['lossLimitPct' => $wrong, 'recordVersion' => 0])->assertUnprocessable();
        }
        $this->limit(2.5)->assertOk()->assertJsonPath('data.recordVersion', 1);
        $this->limit(3)->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.lossLimitPct', 2.5);
        $this->limit(null, 1)->assertOk();
        $this->as('admin')->getJson(self::PATH)->assertJsonPath('data.settings', ['lossLimitPct' => null, 'recordVersion' => 2]);

        self::assertTrue(StockApproval::overLimit(1, 1000, null));
        self::assertFalse(StockApproval::overLimit(0, 1000, null));
        self::assertFalse(StockApproval::overLimit(-25, 1000, '2.50'));
        self::assertTrue(StockApproval::overLimit(26, 1000, '2.50'));
        self::assertTrue(StockApproval::overLimit(1, -5, '2.50'));
    }

    public function test_the_thirty_day_window_forgets_older_waste(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100)->assertOk();
        $this->limit(5)->assertOk();
        $first = $this->waste($store, $material, 4)->assertOk()->json('data.id');
        $this->step('siteManager', 'waste', $first, 'approve', ['recordVersion' => 2])->assertOk();
        DB::table('stock_waste')->where('id', $first)->update(['recorded_at' => now()->subDays(31)]);
        $this->waste($store, $material, 4)->assertOk();
        self::assertSame(0, DB::table('stock_waste')->where('needs_director', true)->count());
    }
}
