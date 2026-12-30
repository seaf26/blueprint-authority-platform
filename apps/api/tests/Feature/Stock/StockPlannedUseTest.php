<?php

namespace Tests\Feature\Stock;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;

/** Spec 381: planned against used. */
final class StockPlannedUseTest extends StockTestCase
{
    public function test_only_the_estimator_or_contracts_manager_links_and_the_figures_stay_when_the_library_changes(): void
    {
        [$store, $bricks] = $this->bricks();
        $rate = $this->rate();
        foreach (['siteManager', 'director'] as $reader) {
            $this->link($rate, [$bricks], $reader)->assertForbidden();
        }
        foreach (['siteEngineer', 'keeper', 'admin'] as $other) {
            $this->link($rate, [$bricks], $other)->assertForbidden();
            $this->as($other)->getJson($this->planPath())->assertForbidden();
        }
        foreach (['owner', 'residentEngineer', 'inspector', 'plain'] as $outsider) {
            $this->link($rate, [$bricks], $outsider)->assertNotFound();
            $this->as($outsider)->getJson($this->planPath())->assertNotFound();
        }
        $this->become('plain', 'contractor-estimator');
        $this->link($rate, [$bricks])->assertOk();
        $this->link($rate, [$bricks])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');

        DB::table('company_rate_items')->where('id', $rate)->update(['parts' => json_encode([$this->part(99, 50)]), 'code' => 'CHANGED', 'record_version' => 2]);
        $item = $this->plan('siteManager')->json('data.items.0');
        self::assertSame(['W-01', 'Synthetic plain'], [$item['link']['rateCode'], $item['link']['by']]);
        self::assertEquals([58, 5], [$item['link']['materials'][0]['perUnit'], $item['link']['materials'][0]['wastePct']]);

        // Made again on purpose, it copies the figures of that day.
        $this->link($rate, [$bricks], 'plain', ['rateItemVersion' => 1], 1)->assertConflict();
        $this->link($rate, [$bricks], 'plain', ['rateItemVersion' => 2], 1)->assertOk();
        self::assertEquals(99, $this->plan('siteManager')->json('data.items.0.link.materials.0.perUnit'));
        $this->as('admin')->putJson(self::PATH."/materials/{$bricks}", ['nameAr' => null, 'nameEn' => 'Cement bricks', 'unit' => 'pallet', 'active' => true, 'recordVersion' => 1])
            ->assertConflict()->assertJsonPath('error.code', 'UNIT_FIXED');
        self::assertNotEmpty($store);
    }

    public function test_a_contracts_manager_whose_role_ended_can_no_longer_link(): void
    {
        [, $bricks] = $this->bricks();
        $rate = $this->rate();
        $this->become('plain', 'contractor-contracts-manager');
        $this->as('plain')->getJson(self::PATH.'/planned-use')->assertOk()->assertJsonPath('data.contracts.0.id', self::CONTRACT);
        $this->link($rate, [$bricks])->assertOk();
        ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['plain'][0])->update(['effective_until' => '2026-12-20 00:00:00']);
        $this->link($rate, [$bricks], 'plain', [], 1)->assertNotFound();
        $this->as('plain')->getJson(self::PATH.'/planned-use')->assertNotFound();
    }

    public function test_a_link_needs_matching_units_or_how_much_one_store_unit_holds(): void
    {
        [, $bricks] = $this->bricks();
        $cement = $this->material('Cement');
        $this->become('plain', 'contractor-estimator');
        $metres = $this->rate(['code' => 'W-02', 'unit' => 'm3']);
        $this->link($metres, [$bricks])->assertUnprocessable()->assertJsonPath('error.code', 'UNIT_DIFFERS');
        $mortar = $this->rate(['code' => 'W-03', 'unit' => 'م٢', 'parts' => json_encode([$this->part(), ['kind' => 'material', 'name' => 'Cement', 'unit' => 'kg', 'quantity' => 12, 'wastePct' => 0, 'unitCost' => 4],
            ['kind' => 'labour', 'name' => 'Mason', 'unit' => 'day', 'quantity' => 1, 'wastePct' => 0, 'unitCost' => 500]])]);
        $this->link($mortar, [$bricks, $cement])->assertUnprocessable()->assertJsonPath('error.code', 'UNIT_DIFFERS');
        $this->link($mortar, [$bricks])->assertUnprocessable();
        $this->link($mortar, [null, null])->assertUnprocessable();
        $this->link($mortar, [$bricks, null], 'plain', ['materials' => [['materialId' => $bricks, 'holds' => null], ['materialId' => $cement, 'holds' => 0]]])->assertUnprocessable();
        $this->link($mortar, [], 'plain', ['materials' => [['materialId' => $bricks, 'holds' => null], ['materialId' => $cement, 'holds' => 50]]])->assertOk();
        // 12 kg for one m2 is 0.24 of a 50 kg bag, so 1,000 m2 need 240 bags.
        $this->report(1000);
        $uses = collect($this->plan('director')->json('data.items.0.uses'))->keyBy('materialId');
        self::assertEquals([60900, 240], [$uses[$bricks]['planned'], $uses[$cement]['planned']]);
    }

    public function test_planned_is_compared_with_used_less_returns_and_recorded_waste_is_shown_apart(): void
    {
        [$store, $bricks] = $this->bricks();
        $this->become('plain', 'contractor-estimator');
        $this->link($this->rate(), [$bricks])->assertOk();
        $this->use($store, $bricks, 66000);
        $before = $this->plan('siteManager')->json('data.items.0');
        self::assertNull($before['built']);
        self::assertEquals([null, 66000, null, null], [$before['uses'][0]['planned'], $before['uses'][0]['used'], $before['uses'][0]['difference'], $before['uses'][0]['notExplained']]);

        $this->returned($store, $bricks, 1000);
        $this->broken($store, $bricks, 1500);
        $this->report(1000);
        $this->accepted(800);
        foreach (['siteManager', 'director'] as $reader) {
            $item = $this->plan($reader)->json('data.items.0');
            self::assertEquals([1000, 800], [$item['built'], $item['accepted']]);
            self::assertEquals(['materialId' => $bricks, 'inLink' => true, 'planned' => 60900, 'used' => 65000, 'difference' => 4100, 'broken' => 1500, 'notExplained' => 2600], $item['uses'][0]);
        }
        // Who links sees the links, not what the store gave out.
        $linker = $this->plan('plain');
        self::assertSame([[], [], null], [$linker->json('data.items.0.uses'), $linker->json('data.questions'), $linker->json('data.storeId')]);
        self::assertSame([], $this->plan('siteManager')->json('data.library'));
    }

    public function test_built_counts_only_issued_lines_that_name_the_item_and_only_the_newest_version_of_a_correction(): void
    {
        $this->siteStore();
        $first = $this->report(400);
        $this->report(100, ['itemCode' => null]);
        $this->report(100, ['unit' => 'm3']);
        $this->report(100, [], 'draft');
        $this->report(100, [], 'issued', null, self::CONSULTANT_COMPANY);
        self::assertEquals([400, 1], [$this->plan('siteManager')->json('data.items.0.built'), $this->plan('siteManager')->json('data.items.0.otherUnitLines')]);
        $this->report(350, ['unit' => 'م²'], 'issued', $first);
        self::assertEquals(350, $this->plan('siteManager')->json('data.items.0.built'));
    }

    public function test_the_plan_of_a_linked_item_is_its_whole_boq_quantity_and_more_warns_but_never_stops_the_work(): void
    {
        [$store, $bricks] = $this->bricks();
        $this->as('siteManager')->putJson(self::PATH."/stores/{$store}/plans", ['workItemId' => self::WORK_ITEM, 'materialId' => $bricks, 'quantity' => 10, 'recordVersion' => 0])->assertOk();
        $this->become('plain', 'contractor-estimator');
        $this->link($this->rate(), [$bricks])->assertOk();
        $uses = $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertOk()->json('data.work.0.uses.0');
        self::assertEquals([121800, true], [$uses['planned'], $uses['linked']]);
        $this->countIn($store, $bricks, 200000)->assertOk();
        $this->issue($store, $bricks, 'give', 121800, 'keeper')->assertOk();
        $this->issue($store, $bricks, 'ask', 1, 'siteEngineer')->assertUnprocessable()->assertJsonPath('error.code', 'REASON_NEEDED')->assertJsonPath('error.details.planned', 121800);
        $this->issue($store, $bricks, 'ask', 1, 'siteEngineer', ['reason' => 'Rework on axis 4'])->assertOk();
        $this->as('siteManager')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['code' => 'stock-over-plan']);
    }

    public function test_the_site_engineer_is_asked_why_and_the_answer_goes_back(): void
    {
        [$store, $bricks] = $this->bricks();
        $this->become('plain', 'contractor-estimator');
        $this->link($this->rate(), [$bricks])->assertOk();
        $ask = fn (string $by, ?string $id = null): TestResponse => $this->as($by)->postJson(self::PATH."/stores/{$store}/use-questions", ['id' => $id ?? $this->id(), 'workItemId' => self::WORK_ITEM, 'materialId' => $bricks]);
        $ask('siteManager')->assertConflict()->assertJsonPath('error.code', 'NOTHING_TO_ASK');
        $this->use($store, $bricks, 65000);
        $this->report(1000);
        foreach (['siteEngineer', 'keeper'] as $other) {
            $ask($other)->assertForbidden();
        }
        $ask('owner')->assertNotFound();
        $id = $this->id();
        $ask('siteManager', $id)->assertOk();
        $ask('siteManager', $id)->assertOk();
        $ask('director')->assertConflict()->assertJsonPath('error.code', 'QUESTION_OPEN');

        $this->as('siteEngineer')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['code' => 'stock-use-asked']);
        $this->as('siteManager')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonMissing(['code' => 'stock-use-asked']);
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertOk()->assertJsonPath('data.useQuestions', [])->assertJsonPath('data.canSeePlan', false);
        $question = $this->as('siteEngineer')->getJson(self::PATH."/stores/{$store}")->assertOk()->json('data.useQuestions.0');
        self::assertEquals([4100, true, false], [$question['notExplained'], $question['can']['answer'], $question['can']['withdraw']]);

        $this->step('siteManager', 'use-questions', $id, 'answer', ['recordVersion' => 1, 'answer' => 'x'])->assertForbidden();
        $this->step('siteEngineer', 'use-questions', $id, 'answer', ['recordVersion' => 1, 'answer' => ' '])->assertUnprocessable();
        $this->step('siteEngineer', 'use-questions', $id, 'answer', ['recordVersion' => 1, 'answer' => 'Two walls were built again'])->assertOk();
        $this->step('siteEngineer', 'use-questions', $id, 'answer', ['recordVersion' => 2, 'answer' => 'Again'])->assertConflict();
        $this->as('siteManager')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['code' => 'stock-use-answered']);
        $this->as('director')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonMissing(['code' => 'stock-use-answered']);
        self::assertSame('Two walls were built again', $this->plan('director')->json('data.questions.0.answer'));

        $second = $this->id();
        $ask('director', $second)->assertOk();
        $this->step('siteEngineer', 'use-questions', $second, 'withdraw', ['recordVersion' => 1])->assertForbidden();
        $this->step('siteManager', 'use-questions', $second, 'withdraw', ['recordVersion' => 1])->assertOk();
        self::assertCount(1, $this->plan('director')->json('data.questions'));
    }

    public function test_no_page_shows_a_price_or_cost(): void
    {
        [$store, $bricks] = $this->bricks();
        $this->become('plain', 'contractor-estimator');
        $rate = $this->rate();
        $this->link($rate, [$bricks])->assertOk();
        $this->use($store, $bricks, 500);
        foreach (['plain', 'siteManager', 'director'] as $person) {
            $text = (string) $this->plan($person)->getContent();
            foreach (['unitCost', '2.75', 'price', 'cost', 'EGP'] as $word) {
                self::assertStringNotContainsString($word, $text);
            }
        }
        self::assertSame(['id', 'code', 'name', 'unit', 'unitKey', 'recordVersion', 'materials'], array_keys($this->plan('plain')->json('data.library.0')));
        self::assertStringNotContainsString('unitCost', (string) DB::table('stock_item_links')->value('materials'));
    }

    public function test_a_daily_report_line_may_name_a_boq_item_of_its_own_contract_and_older_lines_stay_valid(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['siteEngineer'][0])->update(['permission_ids' => ['site.daily-report.submit']]);
        $line = ['activity' => 'Walls', 'location' => null, 'hours' => null];
        $save = fn (array $line): TestResponse => $this->as('siteEngineer')->putJson('/api/v1/contracts/'.self::CONTRACT.'/site/daily-reports/'.$this->id().'/sheet', ['recordVersion' => 0,
            'sheet' => ['weatherCondition' => null, 'temperature' => null, 'humidity' => null, 'notes' => null, 'activities' => [$line], 'materials' => [], 'staff' => [], 'workers' => [], 'equipment' => []]]);
        $save($line)->assertOk();
        $save($line + ['itemCode' => 'D-02', 'quantityDone' => 12.5, 'unit' => 'm2'])->assertOk()->assertJsonPath('data.sheet.activities.0.itemCode', 'D-02');
        foreach (['X-99', 'd-02'] as $unknown) {
            $save($line + ['itemCode' => $unknown])->assertUnprocessable();
        }
    }

    /** @return array{0:string,1:string} the site store and its bricks */
    private function bricks(): array
    {
        return [$this->siteStore(), $this->material('Cement bricks', 'brick')];
    }

    private function planPath(): string
    {
        return self::PATH.'/planned-use/'.self::CONTRACT;
    }

    private function plan(string $by): TestResponse
    {
        return $this->as($by)->getJson($this->planPath())->assertOk();
    }

    /** Gives a person without a role one that is held on a tender, as the Estimator and the Contracts Manager do. */
    private function become(string $key, string $role): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $this->id(), 'customer_account_id' => self::PEOPLE[$key][0], 'company_id' => self::CONTRACTOR_COMPANY, 'role_id' => $role, 'permission_ids' => ['tender.read'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => 'e7000000-0000-4000-8000-000000000021', 'scope_contract_id' => null,
            'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'grantor_customer_account_id' => self::PEOPLE[$key][0], 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
    }

    /** @return array<string,mixed> */
    private function part(float $quantity = 58, float $waste = 5): array
    {
        return ['kind' => 'material', 'name' => 'Cement bricks', 'unit' => 'brick', 'quantity' => $quantity, 'wastePct' => $waste, 'unitCost' => 2.75];
    }

    /** @param  array<string,mixed>  $extra */
    private function rate(array $extra = []): string
    {
        $id = $this->id();
        DB::table('company_rate_items')->insert($extra + ['id' => $id, 'company_id' => self::CONTRACTOR_COMPANY, 'code' => 'W-01', 'description' => 'Brick walls', 'unit' => 'm2', 'parts' => json_encode([$this->part()]),
            'record_version' => 1, 'created_by_account_id' => self::PEOPLE['admin'][0], 'updated_by_account_id' => self::PEOPLE['admin'][0], 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /**
     * @param  list<?string>  $materials
     * @param  array<string,mixed>  $extra
     */
    private function link(string $rate, array $materials, string $by = 'plain', array $extra = [], int $version = 0): TestResponse
    {
        return $this->as($by)->putJson($this->planPath().'/links', $extra + ['workItemId' => self::WORK_ITEM, 'rateItemId' => $rate, 'rateItemVersion' => 1,
            'materials' => array_map(fn (?string $id): array => ['materialId' => $id, 'holds' => null], $materials), 'recordVersion' => $version]);
    }

    private function use(string $store, string $material, float $quantity): void
    {
        $this->countIn($store, $material, $quantity + 100000)->assertOk();
        $this->issue($store, $material, 'give', $quantity, 'keeper')->assertOk();
    }

    private function returned(string $store, string $material, float $quantity): void
    {
        $this->as('keeper')->postJson(self::PATH."/stores/{$store}/returns", ['id' => $this->id(), 'materialId' => $material, 'workItemId' => self::WORK_ITEM, 'quantity' => $quantity, 'savedOnSiteAt' => null])->assertOk();
    }

    private function broken(string $store, string $material, float $quantity): void
    {
        $this->as('siteEngineer')->postJson(self::PATH."/stores/{$store}/waste", ['id' => $this->id(), 'place' => 'work', 'materialId' => $material, 'workItemId' => self::WORK_ITEM, 'workArea' => null, 'quantity' => $quantity, 'reason' => 'Broken', 'savedOnSiteAt' => null])->assertOk();
    }

    /** @param  array<string,mixed>  $line */
    private function report(float $done, array $line = [], string $state = 'issued', ?string $corrects = null, string $company = self::CONTRACTOR_COMPANY): string
    {
        $id = $this->id();
        DB::table('site_daily_reports')->insert(['id' => $id, 'root_report_id' => $corrects, 'corrects_report_id' => $corrects, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'contract_business_version' => 1, 'author_customer_account_id' => self::PEOPLE['siteEngineer'][0], 'author_company_id' => $company, 'report_date' => '2026-12-22', 'content' => '{}', 'state' => $state,
            'submitted_at' => $state === 'issued' ? now() : null, 'business_version' => $corrects === null ? 1 : 2, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_daily_report_sheets')->insert(['daily_report_id' => $id, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'author_customer_account_id' => self::PEOPLE['siteEngineer'][0],
            'author_company_id' => $company, 'content' => json_encode(['activities' => [$line + ['activity' => 'Walls', 'location' => null, 'hours' => null, 'quantityDone' => $done, 'unit' => 'm2', 'itemCode' => 'D-02']]]),
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** The accepted quantity itself; the inspection steps before it have their own tests. */
    private function accepted(float $quantity): void
    {
        Schema::withoutForeignKeyConstraints(fn () => DB::table('site_accepted_quantities')->insert(['id' => $this->id(), 'grade_ab_decision_id' => $this->id(), 'inspection_request_id' => $this->id(),
            'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1, 'contract_work_item_id' => self::WORK_ITEM, 'source_file_version_id' => 'e7000000-0000-4000-8000-000000000041',
            'source_locator' => 'row:1', 'contracted_quantity' => 2000, 'verified_quantity' => $quantity, 'unit' => 'm2', 'accepted_by_customer_account_id' => self::PEOPLE['residentEngineer'][0], 'accepted_at' => now(),
            'business_version' => 1, 'created_at' => now(), 'updated_at' => now()]));
    }
}
