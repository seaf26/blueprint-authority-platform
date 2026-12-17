<?php

namespace Tests\Feature\CompanyRates;

use App\Models\User;
use App\Modules\CompanyRates\WorkItems\EgyptWorkItemStarterSet;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 359 part 1: the work-items library's Category → Subcategory tree, starter set, wider editors and grouped items. */
final class WorkItemsLibraryTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_ID = '5b000000-0000-0000-0000-000000000001';

    private const OTHER_ID = '5b000000-0000-0000-0000-000000000002';

    private User $procurement;

    private User $siteEngineer;

    private User $otherEstimator;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OTHER_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->procurement = $this->person('6b000000-0000-0000-0000-000000000001', self::OWNER_ID, 'owner-procurement-manager');
        $this->siteEngineer = $this->person('6b000000-0000-0000-0000-000000000002', self::OWNER_ID, 'owner-technical-reviewer');
        $this->otherEstimator = $this->person('6b000000-0000-0000-0000-000000000003', self::OTHER_ID, 'contractor-estimator');
    }

    public function test_the_starter_set_is_copied_once_per_company_and_kept_apart(): void
    {
        Passport::actingAs($this->procurement);
        $tree = $this->getJson('/api/v1/company/work-categories')->assertOk()->json('data');
        $this->assertCount(17, $tree['categories']);
        $this->assertSame(EgyptWorkItemStarterSet::rowCount(), 17 + array_sum(array_map(fn (array $c): int => count($c['subcategories']), $tree['categories'])));
        $this->assertTrue($tree['canEdit']);
        $concrete = collect($tree['categories'])->firstWhere('nameEn', 'Concrete works');
        $this->assertSame('أعمال الخرسانة', $concrete['nameAr']);
        $this->assertTrue($concrete['starter']);
        $this->assertContains('03 30 00', array_column($concrete['subcategories'], 'csiCode'));

        // A second read adds nothing.
        $this->getJson('/api/v1/company/work-categories')->assertOk();
        $this->assertSame(17, DB::table('company_work_categories')->where('company_id', self::OWNER_ID)->count());

        // The other company gets its own copy, with its own ids.
        Passport::actingAs($this->otherEstimator);
        $other = $this->getJson('/api/v1/company/work-categories')->assertOk()->json('data');
        $this->assertSame([], array_intersect(array_column($tree['categories'], 'id'), array_column($other['categories'], 'id')));
        $this->assertSame(34, DB::table('company_work_categories')->count());
    }

    public function test_a_later_copy_fills_gaps_but_never_overwrites_what_the_company_changed(): void
    {
        Passport::actingAs($this->procurement);
        $this->getJson('/api/v1/company/work-categories')->assertOk();
        DB::table('company_work_categories')->where('company_id', self::OWNER_ID)->where('starter_key', 'cat.masonry')
            ->update(['name_en' => 'Block and brick', 'is_active' => false]);
        DB::table('company_work_subcategories')->where('company_id', self::OWNER_ID)->where('starter_key', 'sub.03-10-00')->delete();

        $tree = $this->getJson('/api/v1/company/work-categories')->assertOk()->json('data');
        $masonry = collect($tree['categories'])->firstWhere('nameEn', 'Block and brick');
        $this->assertFalse($masonry['active']);
        $concrete = collect($tree['categories'])->firstWhere('nameEn', 'Concrete works');
        $this->assertContains('03 10 00', array_column($concrete['subcategories'], 'csiCode'));
        $this->assertSame(EgyptWorkItemStarterSet::rowCount() - 17,
            DB::table('company_work_subcategories')->where('company_id', self::OWNER_ID)->count());
    }

    public function test_owner_procurement_saves_a_grouped_bilingual_item_and_other_roles_only_read(): void
    {
        Passport::actingAs($this->procurement);
        $sub = $this->subcategory(self::OWNER_ID, '03 30 00');
        $saved = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($sub)])
            ->assertOk()->json('data');
        $this->assertSame($sub, $saved['subcategoryId']);
        $this->assertSame('خرسانة مسلحة للأعمدة', $saved['descriptionAr']);
        $this->assertSame('Reinforced concrete for columns', $saved['descriptionEn']);
        $this->assertSame('خرسانة مسلحة للأعمدة', $saved['description']);
        $this->assertEquals(12.5, $saved['defaultQuantity']);
        $tree = $this->getJson('/api/v1/company/work-categories')->json('data');
        $concrete = collect($tree['categories'])->firstWhere('nameEn', 'Concrete works');
        $this->assertSame(1, collect($concrete['subcategories'])->firstWhere('csiCode', '03 30 00')['itemCount']);

        Passport::actingAs($this->siteEngineer);
        $this->assertFalse($this->getJson('/api/v1/company/work-categories')->json('data.canEdit'));
        $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($sub, 'RC-02')])->assertForbidden();
    }

    public function test_a_new_subcategory_must_be_switched_on_and_in_the_company_but_an_item_keeps_one_switched_off_later(): void
    {
        Passport::actingAs($this->otherEstimator);
        $this->getJson('/api/v1/company/work-categories')->assertOk();
        $foreign = $this->subcategory(self::OTHER_ID, '03 30 00');

        Passport::actingAs($this->procurement);
        $sub = $this->subcategory(self::OWNER_ID, '03 30 00');
        $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($foreign)])->assertUnprocessable();
        $item = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($sub)])->assertOk()->json('data');

        DB::table('company_work_subcategories')->where('id', $sub)->update(['is_active' => false]);
        $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($sub, 'RC-02')])->assertUnprocessable();
        $this->putJson('/api/v1/company/rate-items/'.$item['id'], ['recordVersion' => 1, 'item' => ['notes' => 'Kept'] + $this->grouped($sub)])
            ->assertOk()->assertJsonPath('data.notes', 'Kept')->assertJsonPath('data.subcategoryId', $sub);

        $missing = $this->grouped($sub, 'RC-03');
        $missing['descriptionAr'] = null;
        $missing['descriptionEn'] = '  ';
        $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $missing])->assertUnprocessable();
    }

    public function test_the_older_one_description_form_still_saves_and_files_the_text_by_language(): void
    {
        Passport::actingAs($this->procurement);
        $legacy = [
            'code' => 'BW-20', 'description' => 'مباني بلوك 20 سم', 'unit' => 'm2', 'discipline' => null, 'crew' => null,
            'outputPerDay' => null, 'notes' => null, 'parts' => [],
        ];
        $saved = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $legacy])->assertOk()->json('data');
        $this->assertSame('مباني بلوك 20 سم', $saved['descriptionAr']);
        $this->assertNull($saved['descriptionEn']);
        $this->assertNull($saved['subcategoryId']);
        $this->assertTrue($saved['active']);
        $this->assertSame(1, $this->getJson('/api/v1/company/work-categories')->json('data.notGroupedCount'));
    }

    public function test_editors_add_rename_and_switch_off_groups_but_never_while_items_are_switched_on(): void
    {
        Passport::actingAs($this->procurement);
        $tree = $this->postJson('/api/v1/company/work-categories', ['recordVersion' => 0, 'category' => [
            'csiCode' => null, 'nameAr' => 'أعمال خاصة', 'nameEn' => 'Special works', 'notes' => null,
        ]])->assertOk()->json('data');
        $special = collect($tree['categories'])->firstWhere('nameEn', 'Special works');
        $this->assertFalse($special['starter']);
        $this->assertCount(18, $tree['categories']);

        // Same name again (any case) is refused; so is a category with no name.
        $this->postJson('/api/v1/company/work-categories', ['recordVersion' => 0, 'category' => [
            'csiCode' => null, 'nameAr' => null, 'nameEn' => 'special WORKS', 'notes' => null,
        ]])->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_NAME');
        $this->postJson('/api/v1/company/work-categories', ['recordVersion' => 0, 'category' => [
            'csiCode' => null, 'nameAr' => ' ', 'nameEn' => null, 'notes' => null,
        ]])->assertUnprocessable();

        $tree = $this->postJson('/api/v1/company/work-subcategories', ['recordVersion' => 0, 'subcategory' => [
            'categoryId' => $special['id'], 'csiCode' => '01 99 00', 'nameAr' => 'تشطيبات فندقية', 'nameEn' => 'Hotel fit-out', 'notes' => null,
        ]])->assertOk()->json('data');
        $hotel = collect($tree['categories'])->firstWhere('id', $special['id'])['subcategories'][0];
        $this->assertSame('01 99 00', $hotel['csiCode']);

        $item = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($hotel['id'])])->assertOk()->json('data');
        $this->putJson('/api/v1/company/work-subcategories/'.$hotel['id'], ['recordVersion' => 1, 'subcategory' => [
            'csiCode' => '01 99 00', 'nameAr' => 'تشطيبات فندقية', 'nameEn' => 'Hotel fit-out', 'notes' => null, 'active' => false,
        ]])->assertStatus(409)->assertJsonPath('error.code', 'IN_USE');
        $this->putJson('/api/v1/company/work-categories/'.$special['id'], ['recordVersion' => 1, 'category' => [
            'csiCode' => null, 'nameAr' => 'أعمال خاصة', 'nameEn' => 'Special works', 'notes' => null, 'active' => false,
        ]])->assertStatus(409)->assertJsonPath('error.code', 'IN_USE');

        // Move the item away, then both can be switched off; renaming keeps the version check.
        $concrete = $this->subcategory(self::OWNER_ID, '03 30 00');
        $moved = $this->postJson('/api/v1/company/rate-items/commands:move', ['itemIds' => [$item['id']], 'subcategoryId' => $concrete])
            ->assertOk()->json('data');
        $this->assertSame($concrete, collect($moved['items'])->firstWhere('id', $item['id'])['subcategoryId']);
        $this->assertSame(2, collect($moved['items'])->firstWhere('id', $item['id'])['recordVersion']);
        $this->putJson('/api/v1/company/work-subcategories/'.$hotel['id'], ['recordVersion' => 1, 'subcategory' => [
            'csiCode' => '01 99 00', 'nameAr' => 'تشطيبات فندقية', 'nameEn' => 'Hotel fit-out (old)', 'notes' => null, 'active' => false,
        ]])->assertOk();
        $this->putJson('/api/v1/company/work-subcategories/'.$hotel['id'], ['recordVersion' => 1, 'subcategory' => [
            'csiCode' => null, 'nameAr' => 'x', 'nameEn' => null, 'notes' => null, 'active' => true,
        ]])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->putJson('/api/v1/company/work-categories/'.$special['id'], ['recordVersion' => 1, 'category' => [
            'csiCode' => null, 'nameAr' => 'أعمال خاصة', 'nameEn' => 'Special works', 'notes' => null, 'active' => false,
        ]])->assertOk();

        // Nothing new goes under a switched-off category, and items cannot move into a switched-off subcategory.
        $this->postJson('/api/v1/company/work-subcategories', ['recordVersion' => 0, 'subcategory' => [
            'categoryId' => $special['id'], 'csiCode' => null, 'nameAr' => null, 'nameEn' => 'Lobby', 'notes' => null,
        ]])->assertUnprocessable();
        $this->postJson('/api/v1/company/rate-items/commands:move', ['itemIds' => [$item['id']], 'subcategoryId' => $hotel['id']])
            ->assertUnprocessable();
    }

    public function test_groups_and_moves_stay_inside_the_company_and_need_an_editor(): void
    {
        Passport::actingAs($this->otherEstimator);
        $foreignItem = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($this->subcategory(self::OTHER_ID, '03 30 00'))])
            ->assertOk()->json('data.id');
        $foreignCategory = (string) DB::table('company_work_categories')->where('company_id', self::OTHER_ID)->value('id');

        Passport::actingAs($this->procurement);
        $mine = $this->subcategory(self::OWNER_ID, '03 30 00');
        $this->putJson('/api/v1/company/work-categories/'.$foreignCategory, ['recordVersion' => 1, 'category' => [
            'csiCode' => null, 'nameAr' => null, 'nameEn' => 'Taken over', 'notes' => null, 'active' => true,
        ]])->assertNotFound();
        $this->postJson('/api/v1/company/work-subcategories', ['recordVersion' => 0, 'subcategory' => [
            'categoryId' => $foreignCategory, 'csiCode' => null, 'nameAr' => null, 'nameEn' => 'Sneaky', 'notes' => null,
        ]])->assertUnprocessable();
        $this->postJson('/api/v1/company/rate-items/commands:move', ['itemIds' => [$foreignItem], 'subcategoryId' => $mine])->assertUnprocessable();

        Passport::actingAs($this->siteEngineer);
        $this->postJson('/api/v1/company/work-categories', ['recordVersion' => 0, 'category' => [
            'csiCode' => null, 'nameAr' => null, 'nameEn' => 'Mine', 'notes' => null,
        ]])->assertForbidden();
    }

    /** @return array<string,mixed> */
    public function test_an_excel_import_is_checked_first_and_saved_all_or_nothing(): void
    {
        Passport::actingAs($this->procurement);
        $sub = $this->subcategory(self::OWNER_ID, '03 30 00');
        $old = $this->postJson('/api/v1/company/rate-items', ['recordVersion' => 0, 'item' => $this->grouped($sub)])->assertOk()->json('data');
        $columns = ['code', 'descriptionAr', 'descriptionEn', 'unit', 'defaultQuantity', 'categoryAr', 'categoryEn', 'subcategoryAr', 'subcategoryEn', 'csiCode', 'notes', 'key'];
        $rows = [
            // Updates the saved item by its key, moves it by CSI code inside its category name.
            $this->row(2, ['key' => $old['id'], 'code' => 'RC-01', 'descriptionEn' => 'RC columns C30', 'unit' => 'm3', 'defaultQuantity' => '1,250.5',
                'categoryEn' => 'concrete WORKS', 'csiCode' => '03 20 00']),
            // A new item in an existing subcategory, found by its Arabic name only.
            $this->row(3, ['code' => 'BLK-20', 'descriptionAr' => 'مباني بلوك 20 سم', 'unit' => 'م2', 'subcategoryAr' => 'مباني البلوك']),
            // A new category and subcategory.
            $this->row(4, ['code' => 'SOL-01', 'descriptionEn' => 'Solar panel 550 W', 'unit' => 'no', 'categoryEn' => 'Solar works',
                'subcategoryEn' => 'PV panels', 'csiCode' => '48 14 00']),
            // A second item into the planned subcategory: no second copy is planned.
            $this->row(5, ['code' => 'SOL-02', 'descriptionEn' => 'Inverter 10 kW', 'unit' => 'no', 'categoryEn' => 'Solar works', 'subcategoryEn' => 'pv panels']),
            // No group at all: not grouped.
            $this->row(6, ['code' => 'MISC-1', 'descriptionEn' => 'Site sign board', 'unit' => 'no']),
        ];

        $check = $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => $columns, 'rows' => $rows, 'save' => false])
            ->assertOk()->json('data');
        $this->assertSame(['rows' => 5, 'added' => 4, 'updated' => 1, 'newCategories' => 1, 'newSubcategories' => 1, 'notGrouped' => 1,
            'problemCount' => 0, 'problems' => [], 'saved' => false], $check);
        $this->assertSame(1, DB::table('company_rate_items')->where('company_id', self::OWNER_ID)->count(), 'a check saves nothing');

        // One bad row stops the whole file.
        $bad = [...$rows,
            $this->row(7, ['code' => 'BLK-20', 'descriptionEn' => 'Again', 'unit' => 'm2']),
            $this->row(8, ['code' => 'Q-1', 'descriptionEn' => 'Fill', 'unit' => 'm3', 'defaultQuantity' => 'twenty']),
            $this->row(9, ['code' => 'G-1', 'descriptionEn' => 'Glass', 'unit' => 'm2', 'categoryEn' => 'Concrete works']),
            $this->row(10, ['code' => 'G-2', 'unit' => 'm2']),
            $this->row(11, ['code' => 'G 3', 'descriptionEn' => 'Bad code', 'unit' => 'm2']),
            $this->row(12, ['key' => '7b000000-0000-0000-0000-000000000009', 'code' => 'G-4', 'descriptionEn' => 'Unknown key', 'unit' => 'm2']),
        ];
        $refused = $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => $columns, 'rows' => $bad, 'save' => true])
            ->assertOk()->json('data');
        $this->assertFalse($refused['saved']);
        $this->assertSame([
            ['line' => 7, 'problem' => 'codeTwice'], ['line' => 8, 'problem' => 'quantityBad'], ['line' => 9, 'problem' => 'subcategoryMissing'],
            ['line' => 10, 'problem' => 'descriptionMissing'], ['line' => 11, 'problem' => 'codeBad'], ['line' => 12, 'problem' => 'keyUnknown'],
        ], $refused['problems']);
        $this->assertSame(1, DB::table('company_rate_items')->where('company_id', self::OWNER_ID)->count());
        $this->assertSame(0, DB::table('company_work_categories')->where('company_id', self::OWNER_ID)->where('name_en', 'Solar works')->count());

        $saved = $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => $columns, 'rows' => $rows, 'save' => true])
            ->assertOk()->json('data');
        $this->assertTrue($saved['saved']);
        $this->assertCount(5, $saved['items']);
        $items = collect($saved['items'])->keyBy('code');
        $this->assertSame($this->subcategory(self::OWNER_ID, '03 20 00'), $items['RC-01']['subcategoryId']);
        $this->assertNull($items['RC-01']['descriptionAr'], 'a column the file has replaces the value, even when empty');
        $this->assertSame('RC columns C30', $items['RC-01']['description']);
        $this->assertEquals(1250.5, $items['RC-01']['defaultQuantity']);
        $this->assertSame('RC columns', $items['RC-01']['nameEn'], 'fields outside the Excel layout are kept');
        $this->assertSame(2, $items['RC-01']['recordVersion']);
        $this->assertSame($items['SOL-01']['subcategoryId'], $items['SOL-02']['subcategoryId']);
        $this->assertNull($items['MISC-1']['subcategoryId']);
        $solar = collect($saved['categories'])->firstWhere('nameEn', 'Solar works');
        $this->assertSame('48 14 00', $solar['subcategories'][0]['csiCode']);
        $this->assertFalse($solar['starter']);

        // A file without the group columns leaves an item's group as it is.
        $this->postJson('/api/v1/company/rate-items/commands:import', [
            'columns' => ['code', 'unit'], 'rows' => [$this->row(2, ['code' => 'rc-01', 'unit' => 'm³'])], 'save' => true,
        ])->assertOk()->assertJsonPath('data.updated', 1);
        $this->assertSame($items['RC-01']['subcategoryId'], DB::table('company_rate_items')->where('code', 'RC-01')->value('subcategory_id'));
        $this->assertSame('RC columns C30', DB::table('company_rate_items')->where('code', 'RC-01')->value('description_en'));
    }

    public function test_an_import_refuses_switched_off_groups_other_companies_and_readers(): void
    {
        Passport::actingAs($this->procurement);
        $this->subcategory(self::OWNER_ID, '03 30 00');
        DB::table('company_work_subcategories')->where('company_id', self::OWNER_ID)->where('csi_code', '03 40 00')->update(['is_active' => false]);
        $columns = ['code', 'descriptionEn', 'unit', 'categoryEn', 'subcategoryEn', 'csiCode'];
        $check = $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => $columns, 'rows' => [
            $this->row(2, ['code' => 'PC-1', 'descriptionEn' => 'Precast slab', 'unit' => 'm2', 'categoryEn' => 'Concrete works', 'csiCode' => '03 40 00']),
        ], 'save' => false])->assertOk()->json('data');
        $this->assertSame([['line' => 2, 'problem' => 'groupOff']], $check['problems']);

        // Another company's item with the same code is not touched: this company gets its own.
        Passport::actingAs($this->otherEstimator);
        $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => ['code', 'descriptionEn', 'unit'], 'rows' => [
            $this->row(2, ['code' => 'PC-1', 'descriptionEn' => 'Theirs', 'unit' => 'm2']),
        ], 'save' => true])->assertOk()->assertJsonPath('data.added', 1);
        $this->assertSame(0, DB::table('company_rate_items')->where('company_id', self::OWNER_ID)->count());

        Passport::actingAs($this->siteEngineer);
        $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => ['code', 'descriptionEn', 'unit'], 'rows' => [
            $this->row(2, ['code' => 'X-1', 'descriptionEn' => 'Reader', 'unit' => 'm2']),
        ], 'save' => false])->assertForbidden();

        // Shape checks: a code column is needed and rows carry every field.
        Passport::actingAs($this->procurement);
        $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => ['descriptionEn'], 'rows' => [
            $this->row(2, ['descriptionEn' => 'No code']),
        ], 'save' => false])->assertStatus(422);
        $this->postJson('/api/v1/company/rate-items/commands:import', ['columns' => ['code'], 'rows' => [['line' => 2, 'code' => 'A']], 'save' => false])
            ->assertStatus(422);
    }

    /** @param  array<string,mixed>  $values */
    private function row(int $line, array $values): array
    {
        return ['line' => $line] + $values + array_fill_keys([
            'key', 'code', 'descriptionAr', 'descriptionEn', 'unit', 'defaultQuantity', 'categoryAr', 'categoryEn',
            'subcategoryAr', 'subcategoryEn', 'csiCode', 'notes',
        ], null);
    }

    private function grouped(string $subcategoryId, string $code = 'RC-01'): array
    {
        return [
            'code' => $code, 'subcategoryId' => $subcategoryId, 'nameAr' => null, 'nameEn' => 'RC columns',
            'descriptionAr' => 'خرسانة مسلحة للأعمدة', 'descriptionEn' => 'Reinforced concrete for columns', 'unit' => 'm3',
            'defaultQuantity' => 12.5, 'discipline' => 'structural', 'crew' => null, 'outputPerDay' => null, 'notes' => null, 'parts' => [],
        ];
    }

    private function subcategory(string $companyId, string $csi): string
    {
        if (! DB::table('company_work_subcategories')->where('company_id', $companyId)->exists()) {
            $this->getJson('/api/v1/company/work-categories')->assertOk();
        }

        return (string) DB::table('company_work_subcategories')->where('company_id', $companyId)->where('csi_code', $csi)->value('id');
    }

    private function person(string $accountId, string $companyId, string $role): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => 'Synthetic '.$role, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => '9d000000-0000-0000-0000-'.substr($accountId, -12),
            'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => ['tender.clarification.submit'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company', 'scope_company_id' => $companyId, 'scope_project_id' => null, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        return $user;
    }
}
