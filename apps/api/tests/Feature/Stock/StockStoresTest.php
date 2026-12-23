<?php

namespace Tests\Feature\Stock;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** Spec 366 parts 1 to 3: stores, receiving and giving out. */
final class StockStoresTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const PATH = '/api/v1/company/stock';

    private const WORK_ITEM = 'e7000000-0000-4000-8000-000000000040';

    private const OWNER_COMPANY = 'e7000000-0000-4000-8000-000000000001';

    private const CONTRACTOR_COMPANY = 'e7000000-0000-4000-8000-000000000002';

    private const CONSULTANT_COMPANY = 'e7000000-0000-4000-8000-000000000003';

    private const PROJECT = 'e7000000-0000-4000-8000-000000000004';

    private const CONTRACT = 'e7000000-0000-4000-8000-000000000005';

    /** @var array<string,array{0:string,1:string,2:?string}> key => [account, company, role] */
    private const PEOPLE = [
        'owner' => ['e7000000-0000-4000-8000-000000000011', self::OWNER_COMPANY, 'owner-project-manager'],
        'siteManager' => ['e7000000-0000-4000-8000-000000000012', self::CONTRACTOR_COMPANY, 'contractor-site-manager'],
        'siteEngineer' => ['e7000000-0000-4000-8000-000000000013', self::CONTRACTOR_COMPANY, 'contractor-site-engineer'],
        'director' => ['e7000000-0000-4000-8000-000000000014', self::CONTRACTOR_COMPANY, 'contractor-director'],
        'keeper' => ['e7000000-0000-4000-8000-000000000017', self::CONTRACTOR_COMPANY, 'contractor-storekeeper'],
        'mainKeeper' => ['e7000000-0000-4000-8000-000000000018', self::CONTRACTOR_COMPANY, 'contractor-storekeeper'],
        'admin' => ['e7000000-0000-4000-8000-000000000019', self::CONTRACTOR_COMPANY, null],
        'plain' => ['e7000000-0000-4000-8000-000000000020', self::CONTRACTOR_COMPANY, null],
        'residentEngineer' => ['e7000000-0000-4000-8000-000000000015', self::CONSULTANT_COMPANY, 'execution-resident-engineer'],
        'inspector' => ['e7000000-0000-4000-8000-000000000016', self::CONSULTANT_COMPANY, 'execution-site-engineer'],
    ];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-23T09:00:00Z');
        foreach ([
            [self::OWNER_COMPANY, 'Synthetic Owner', ['Client']],
            [self::CONTRACTOR_COMPANY, 'Synthetic Contractor', ['Contractor']],
            [self::CONSULTANT_COMPANY, 'Synthetic Consultant', ['Consultant']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }
        $index = 0;
        foreach (self::PEOPLE as $key => [$accountId, $companyId, $role]) {
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
            $this->users[$key] = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $this->users[$key]->id]);
            if ($role === null) {
                continue;
            }
            $main = $key === 'mainKeeper';
            ScopedAccessGrant::query()->create([
                'id' => sprintf('e7000000-0000-4000-8000-%012d', 100 + $index++), 'customer_account_id' => $accountId,
                'company_id' => $companyId, 'role_id' => $role, 'permission_ids' => [$role === 'contractor-storekeeper' ? 'stock.store.keep' : 'contract.read'], 'context' => [],
                'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_kind' => $main ? 'company' : 'contract', 'scope_company_id' => $main ? $companyId : null, 'scope_project_id' => $main ? null : self::PROJECT,
                'scope_tender_id' => null, 'scope_contract_id' => $main ? null : self::CONTRACT, 'effective_from' => '2026-12-01 00:00:00',
                'effective_until' => '2028-12-31 00:00:00', // The Site Manager gave the storekeeper the role, so the storekeeper gets a welcome message.
                'grantor_customer_account_id' => $key === 'keeper' ? self::PEOPLE['siteManager'][0] : $accountId,
                'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            ]);
        }
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::PEOPLE['owner'][0]);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::PEOPLE['siteManager'][0]);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::PEOPLE['residentEngineer'][0]);

        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Stock Project', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users['owner']->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:stock:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY, 'tender_package_id' => 'e7000000-0000-4000-8000-000000000021',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'e7000000-0000-4000-8000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'e7000000-0000-4000-8000-000000000023', 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => 'e7000000-0000-4000-8000-000000000031', 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY, 'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00',
            'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('customer_accounts')->where('id', self::PEOPLE['admin'][0])->update(['company_capabilities' => json_encode(['COMPANY_ADMINISTRATOR'])]);
        DB::table('contract_work_items')->insert([
            'id' => self::WORK_ITEM, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
            'source_file_version_id' => 'e7000000-0000-4000-8000-000000000041', 'source_locator' => 'row:1', 'item_code' => 'D-02',
            'description' => 'Internal walls', 'discipline' => 'architectural', 'unit' => 'm2', 'contracted_quantity' => 2000,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function as(string $key): self
    {
        Passport::actingAs($this->users[$key]);

        return $this;
    }

    private function id(): string
    {
        return (string) Str::uuid();
    }

    private function siteStore(): string
    {
        return $this->as('admin')->postJson(self::PATH.'/stores', ['kind' => 'site', 'contractId' => self::CONTRACT, 'name' => 'Site store', 'location' => null])->assertOk()->json('data.id');
    }

    private function material(string $name = 'Cement', string $unit = 'bag'): string
    {
        return $this->as('admin')->postJson(self::PATH.'/materials', ['nameAr' => null, 'nameEn' => $name, 'unit' => $unit, 'active' => true])->assertOk()->json('data.id');
    }

    private function countIn(string $store, string $material, float|int $quantity, string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/counts", ['id' => $this->id(), 'materialId' => $material, 'quantity' => $quantity]);
    }

    /** @param array<string,mixed> $extra */
    private function receive(string $store, string $material, array $extra = [], string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/receipts", $extra + [
            'id' => $this->id(), 'materialId' => $material, 'noteNumber' => 'DN-7', 'supplier' => 'Private Supplier', 'noteQuantity' => 20000, 'countedQuantity' => 19800,
            'refusedQuantity' => 300, 'refusedReason' => 'Broken', 'needsInspection' => false, 'direct' => null, 'savedOnSiteAt' => null,
        ]);
    }

    /** @param array<string,mixed> $extra */
    private function issue(string $store, string $material, string $mode, float|int $quantity, string $by, array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/issues", $extra + [
            'id' => $this->id(), 'mode' => $mode, 'materialId' => $material, 'workItemId' => self::WORK_ITEM, 'workArea' => 'Third floor',
            'quantity' => $quantity, 'reason' => null, 'savedOnSiteAt' => null,
        ]);
    }

    /** @param array<string,mixed> $body */
    private function step(string $by, string $kind, string $id, string $step, array $body): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/{$kind}/{$id}/commands:{$step}", $body);
    }

    private function balance(string $store, string $material): float
    {
        return (float) DB::table('stock_balances')->where('store_id', $store)->where('material_id', $material)->value('quantity');
    }

    /** @return array<string,mixed> */
    private function handOver(int $version, float|int $quantity, ?string $reason = null, ?string $savedAt = null): array
    {
        return ['commandId' => $this->id(), 'recordVersion' => $version, 'quantity' => $quantity, 'reason' => $reason, 'savedOnSiteAt' => $savedAt];
    }

    public function test_nobody_outside_the_contractor_company_or_without_a_role_ever_sees_a_store(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $receipt = $this->receive($store, $material)->assertOk()->json('data.id');
        $issue = $this->issue($store, $material, 'give', 10, 'keeper')->assertOk()->json('data.id');
        foreach (['owner', 'residentEngineer', 'inspector', 'plain'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
            $this->getJson(self::PATH."/stores/{$store}")->assertNotFound();
            $this->getJson(self::PATH."/stores/{$store}/materials/{$material}/movements")->assertNotFound();
            $this->getJson(self::PATH."/receipts/{$receipt}/photo")->assertNotFound();
            $this->countIn($store, $material, 5, $who)->assertNotFound();
            $this->receive($store, $material, [], $who)->assertNotFound();
            $this->issue($store, $material, 'ask', 1, $who)->assertNotFound();
            $this->step($who, 'issues', $issue, 'confirm', ['received' => true, 'recordVersion' => 1, 'reason' => null])->assertNotFound();
            $this->step($who, 'receipts', $receipt, 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertNotFound();
        }
        $this->as('owner')->postJson(self::PATH.'/stores', ['kind' => 'main', 'contractId' => null, 'name' => 'Mine', 'location' => null])->assertNotFound();
        self::assertStringNotContainsString('Private Supplier', (string) $this->as('owner')->getJson('/api/v1/projects/'.self::PROJECT.'/activity-log')->getContent());
    }

    public function test_the_administrator_opens_one_store_for_each_place_and_closes_only_an_empty_one(): void
    {
        $places = $this->as('admin')->getJson(self::PATH)->assertOk()->json('data.places');
        self::assertSame(['main', 'site'], array_column($places, 'kind'));
        $store = $this->siteStore();
        $body = ['kind' => 'site', 'contractId' => self::CONTRACT, 'name' => 'Again', 'location' => null];
        $this->postJson(self::PATH.'/stores', $body)->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_STORE');
        $this->postJson(self::PATH.'/stores', ['contractId' => $this->id()] + $body)->assertNotFound();
        $this->as('keeper')->postJson(self::PATH.'/stores', $body)->assertForbidden();

        $material = $this->material();
        $this->countIn($store, $material, 5)->assertOk();
        $change = ['name' => 'Site store', 'location' => 'Gate 2', 'active' => false, 'recordVersion' => 1];
        $this->as('admin')->putJson(self::PATH."/stores/{$store}", $change)->assertStatus(409)->assertJsonPath('error.code', 'IN_USE');
        $this->putJson(self::PATH."/stores/{$store}", ['active' => true] + $change)->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->putJson(self::PATH."/stores/{$store}", ['active' => true] + $change)->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->getJson(self::PATH."/stores/{$store}")->assertOk()->assertJsonPath('data.store.keepers', ['Synthetic keeper']);
    }

    public function test_each_storekeeper_keeps_only_their_own_store(): void
    {
        $site = $this->siteStore();
        $main = $this->as('admin')->postJson(self::PATH.'/stores', ['kind' => 'main', 'contractId' => null, 'name' => 'Main store', 'location' => null])->assertOk()->json('data.id');
        $material = $this->material();
        $this->countIn($main, $material, 600, 'mainKeeper')->assertOk();
        $this->countIn($main, $material, 1, 'keeper')->assertForbidden();
        $this->countIn($site, $material, 1, 'mainKeeper')->assertForbidden();
        $this->countIn($site, $material, 120, 'keeper')->assertOk();
        $this->countIn($site, $material, 1, 'siteEngineer')->assertForbidden();
        $this->receive($site, $material, [], 'siteManager')->assertForbidden();
        $this->issue($main, $material, 'give', 1, 'mainKeeper')->assertUnprocessable();

        $row = $this->as('siteEngineer')->getJson(self::PATH)->assertOk()->json('data');
        self::assertEqualsCanonicalizing([600, 120], array_column($row['materials'][0]['balances'], 'quantity'));
        self::assertSame([], $row['places']);
        self::assertStringNotContainsStringIgnoringCase('price', json_encode($row, JSON_THROW_ON_ERROR));
    }

    public function test_materials_have_one_name_and_a_unit_that_stays_once_used(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $body = ['nameAr' => 'أسمنت', 'nameEn' => 'Cement', 'unit' => 'bag', 'active' => true];
        $this->as('keeper')->postJson(self::PATH.'/materials', $body)->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_NAME');
        $this->postJson(self::PATH.'/materials', ['nameAr' => null, 'nameEn' => ' ', 'unit' => 'bag', 'active' => true])->assertUnprocessable();
        $this->as('siteEngineer')->postJson(self::PATH.'/materials', ['nameEn' => 'Sand'] + $body)->assertForbidden();
        $this->as('keeper')->putJson(self::PATH."/materials/{$material}", ['unit' => 't', 'recordVersion' => 1] + $body)->assertOk();
        $this->countIn($store, $material, 4)->assertOk();
        $this->putJson(self::PATH."/materials/{$material}", ['recordVersion' => 2] + $body)->assertStatus(409)->assertJsonPath('error.code', 'UNIT_FIXED');
        $this->putJson(self::PATH."/materials/{$material}", ['unit' => 't', 'active' => false, 'recordVersion' => 2] + $body)->assertStatus(409)->assertJsonPath('error.code', 'IN_USE');
    }

    public function test_the_opening_count_closes_with_the_first_delivery(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 100.125)->assertOk()->assertJsonPath('data.quantity', 100.125);
        $this->countIn($store, $material, 120)->assertOk();
        $this->countIn($store, $material, 1.2345)->assertUnprocessable();
        $this->countIn($store, $material, -1)->assertUnprocessable();
        self::assertSame(120.0, $this->balance($store, $material));
        $this->receive($store, $material, ['noteQuantity' => 10, 'countedQuantity' => 10, 'refusedQuantity' => 0, 'refusedReason' => null])->assertOk();
        $this->countIn($store, $material, 50)->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_COUNTED');
        self::assertSame(130.0, $this->balance($store, $material));
        $this->as('director')->getJson(self::PATH."/stores/{$store}/materials/{$material}/movements")->assertOk()
            ->assertJsonPath('data.movements.0.balanceAfter', 130)->assertJsonCount(3, 'data.movements');
    }

    public function test_only_the_good_quantity_enters_and_sending_twice_changes_nothing(): void
    {
        $store = $this->siteStore();
        $material = $this->material('Cement bricks', 'brick');
        $id = $this->id();
        $this->receive($store, $material, ['id' => $id])->assertOk();
        $this->receive($store, $material, ['id' => $id])->assertOk();
        self::assertSame(19500.0, $this->balance($store, $material));
        self::assertSame(1, DB::table('stock_receipts')->count());
        $this->receive($store, $material, ['refusedReason' => null])->assertUnprocessable();
        $this->receive($store, $material, ['refusedQuantity' => 19801])->assertUnprocessable();
        $this->receive($store, $material, ['price' => 5])->assertUnprocessable();

        $this->step('keeper', 'receipts', $id, 'take-back', ['recordVersion' => 1, 'reason' => ' '])->assertUnprocessable();
        $this->issue($store, $material, 'give', 100, 'keeper')->assertOk();
        $this->step('keeper', 'receipts', $id, 'take-back', ['recordVersion' => 1, 'reason' => 'Wrong store'])->assertUnprocessable()->assertJsonPath('error.code', 'NOT_ENOUGH');
        $second = $this->receive($store, $material)->assertOk()->json('data.id');
        $this->step('keeper', 'receipts', $second, 'take-back', ['recordVersion' => 1, 'reason' => 'Written twice'])->assertOk();
        self::assertSame(19400.0, $this->balance($store, $material));
        $this->step('keeper', 'receipts', $second, 'take-back', ['recordVersion' => 2, 'reason' => 'Again'])->assertStatus(409);
    }

    public function test_material_waits_on_hold_until_the_consultant_accepts_and_never_shows_the_supplier(): void
    {
        $store = $this->siteStore();
        $material = $this->material('Steel 12 mm', 'kg');
        $receipt = $this->receive($store, $material, ['needsInspection' => true])->assertOk()->json('data.id');
        self::assertSame(0.0, $this->balance($store, $material));
        $this->step('keeper', 'receipts', $receipt, 'settle', ['recordVersion' => 1])->assertStatus(409)->assertJsonPath('error.code', 'NOT_ANSWERED');
        $this->step('keeper', 'receipts', $receipt, 'inspect', ['recordVersion' => 1])->assertForbidden();
        // Just after midnight in Cairo, still the day before in UTC.
        DB::table('stock_receipts')->where('id', $receipt)->update(['received_at' => '2026-12-22 23:34:00']);
        $form = $this->step('siteEngineer', 'receipts', $receipt, 'inspect', ['recordVersion' => 1])->assertOk()->json('data.formId');
        $this->step('siteEngineer', 'receipts', $receipt, 'inspect', ['recordVersion' => 2])->assertOk()->assertJsonPath('data.formId', $form);

        $path = '/api/v1/contracts/'.self::CONTRACT."/site/forms/{$form}";
        $sent = $this->getJson($path)->assertOk()->assertJsonPath('data.content.supplier', null)->assertJsonPath('data.content.receivedDate', '2026-12-23')->json('data');
        self::assertStringContainsString('Steel 12 mm: 19500 kg', $sent['content']['description']);
        DB::table('site_forms')->where('id', $form)->update(['state' => 'submitted', 'form_number' => 1]);
        $this->step('keeper', 'receipts', $receipt, 'settle', ['recordVersion' => 2])->assertStatus(409);
        self::assertStringNotContainsString('Private Supplier', (string) $this->as('inspector')->getJson($path)->assertOk()->getContent());

        DB::table('site_forms')->where('id', $form)->update(['state' => 'answered', 'reply' => json_encode(['decision' => 'approved-with-comments'])]);
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertOk()->assertJsonPath('data.receipts.0.inspection', 'accepted')
            ->assertJsonPath('data.receipts.0.formId', null)->assertJsonPath('data.waitingOnMe.0.code', 'stock-settle');
        $this->step('keeper', 'receipts', $receipt, 'settle', ['recordVersion' => 2])->assertOk();
        self::assertSame(19500.0, $this->balance($store, $material));

        $other = $this->receive($store, $material, ['needsInspection' => true])->json('data.id');
        $form = $this->step('siteManager', 'receipts', $other, 'inspect', ['recordVersion' => 1])->assertOk()->json('data.formId');
        DB::table('site_forms')->where('id', $form)->update(['state' => 'answered', 'reply' => json_encode(['decision' => 'not-approved'])]);
        $this->step('keeper', 'receipts', $other, 'settle', ['recordVersion' => 2])->assertOk();
        self::assertSame('refused', DB::table('stock_receipts')->where('id', $other)->value('state'));
        self::assertSame(19500.0, $this->balance($store, $material));
    }

    public function test_a_request_is_handed_over_and_confirmed_by_two_people(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 160)->assertOk();
        $this->issue($store, $material, 'ask', 40, 'keeper')->assertForbidden();
        $this->issue($store, $material, 'give', 40, 'siteEngineer')->assertForbidden();
        $issue = $this->issue($store, $material, 'ask', 40, 'siteEngineer')->assertOk()->json('data.id');
        self::assertSame(160.0, $this->balance($store, $material));
        $this->as('keeper')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['kind' => 'site-store', 'code' => 'stock-asked']);
        // The welcome message opens the stores, because the project's own pages are closed to a storekeeper.
        $this->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['kind' => 'added-to-project', 'targetPath' => '/dashboard/company/stock']);

        $body = $this->handOver(1, 200);
        $this->step('keeper', 'issues', $issue, 'hand-over', $body)->assertUnprocessable()->assertJsonPath('error.details.inStore', 160);
        $body = $this->handOver(1, 40);
        $this->step('keeper', 'issues', $issue, 'hand-over', $body)->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->step('keeper', 'issues', $issue, 'hand-over', $body)->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->step('keeper', 'issues', $issue, 'hand-over', $this->handOver(2, 40))->assertStatus(409);
        self::assertSame(120.0, $this->balance($store, $material));

        $yes = ['received' => true, 'recordVersion' => 2, 'reason' => null];
        $this->step('keeper', 'issues', $issue, 'confirm', $yes)->assertForbidden();
        $this->as('siteEngineer')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['code' => 'stock-confirm']);
        $this->step('siteEngineer', 'issues', $issue, 'confirm', $yes)->assertOk();
        $this->step('siteEngineer', 'issues', $issue, 'confirm', $yes)->assertOk();
        $this->step('keeper', 'issues', $issue, 'take-back', ['recordVersion' => 3, 'reason' => 'Mistake'])->assertForbidden();
        $this->step('siteManager', 'issues', $issue, 'take-back', ['recordVersion' => 3, 'reason' => 'Mistake'])->assertOk();
        self::assertSame(160.0, $this->balance($store, $material));
        self::assertSame(3, DB::table('stock_movements')->count());
    }

    public function test_a_site_engineer_who_keeps_the_store_cannot_confirm_for_themself(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 50)->assertOk();
        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['keeper'][0])->first()->replicate();
        $grant->id = $this->id();
        $grant->customer_account_id = self::PEOPLE['siteEngineer'][0];
        $grant->save();
        $issue = $this->issue($store, $material, 'give', 5, 'siteEngineer')->assertOk()->json('data.id');
        $this->step('siteEngineer', 'issues', $issue, 'confirm', ['received' => true, 'recordVersion' => 1, 'reason' => null])
            ->assertForbidden()->assertJsonPath('error.code', 'SAME_PERSON');
        $this->step('siteManager', 'issues', $issue, 'confirm', ['received' => false, 'recordVersion' => 1, 'reason' => null])->assertUnprocessable();
        $this->step('siteManager', 'issues', $issue, 'confirm', ['received' => false, 'recordVersion' => 1, 'reason' => 'Nothing came'])->assertOk();
        self::assertSame('questioned', DB::table('stock_issues')->where('id', $issue)->value('state'));
    }

    public function test_more_than_planned_needs_a_reason_and_tells_the_site_manager_without_stopping_the_work(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 500)->assertOk();
        $plan = ['workItemId' => self::WORK_ITEM, 'materialId' => $material, 'quantity' => 100, 'recordVersion' => 0];
        $this->as('siteEngineer')->putJson(self::PATH."/stores/{$store}/plans", $plan)->assertForbidden();
        $this->as('siteManager')->putJson(self::PATH."/stores/{$store}/plans", $plan)->assertOk();
        $this->putJson(self::PATH."/stores/{$store}/plans", $plan)->assertStatus(409);
        $this->issue($store, $material, 'give', 100, 'keeper')->assertOk();
        $this->issue($store, $material, 'ask', 1, 'siteEngineer')->assertUnprocessable()
            ->assertJsonPath('error.code', 'REASON_NEEDED')->assertJsonPath('error.details.planned', 100)->assertJsonPath('error.details.given', 100);
        $this->issue($store, $material, 'ask', 1, 'siteEngineer', ['reason' => 'Rework on axis 4'])->assertOk();
        $this->as('siteManager')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonFragment(['code' => 'stock-over-plan']);
        $this->as('owner')->getJson('/api/v1/me/notifications')->assertOk()->assertJsonMissing(['kind' => 'site-store']);
        $work = $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertOk()->json('data.work.0');
        self::assertEquals(100, $work['uses'][0]['planned']);
        self::assertEquals(100, $work['uses'][0]['given']);
    }

    public function test_the_plan_is_suggested_from_the_rate_library(): void
    {
        $store = $this->siteStore();
        $material = $this->material('Cement bricks', 'brick');
        DB::table('company_rate_items')->insert(['id' => $this->id(), 'company_id' => self::CONTRACTOR_COMPANY, 'code' => 'd-02', 'description' => 'Walls', 'unit' => 'm2',
            'parts' => json_encode([['kind' => 'material', 'name' => 'cement bricks', 'unit' => 'brick', 'quantity' => 58, 'wastePct' => 5, 'unitCost' => 2.5]]),
            'record_version' => 1, 'created_by_account_id' => self::PEOPLE['admin'][0], 'updated_by_account_id' => self::PEOPLE['admin'][0], 'created_at' => now(), 'updated_at' => now()]);
        $content = $this->as('siteManager')->getJson(self::PATH."/stores/{$store}")->assertOk();
        self::assertEquals([['materialId' => $material, 'planned' => null, 'planVersion' => 0, 'given' => 0, 'suggested' => 121800]], $content->json('data.work.0.uses'));
        self::assertStringNotContainsString('unitCost', (string) $content->getContent());
    }

    public function test_a_storekeeper_never_sees_the_company_prices_but_still_gets_the_suggested_quantity(): void
    {
        $store = $this->siteStore();
        $this->material('Cement bricks', 'brick');
        $item = $this->id();
        DB::table('company_rate_items')->insert(['id' => $item, 'company_id' => self::CONTRACTOR_COMPANY, 'code' => 'd-02', 'description' => 'Walls', 'unit' => 'm2',
            'parts' => json_encode([['kind' => 'material', 'name' => 'cement bricks', 'unit' => 'brick', 'quantity' => 58, 'wastePct' => 5, 'unitCost' => 2.5]]),
            'record_version' => 1, 'created_by_account_id' => self::PEOPLE['admin'][0], 'updated_by_account_id' => self::PEOPLE['admin'][0], 'created_at' => now(), 'updated_at' => now()]);
        $pages = ['rate-items', 'work-categories', 'price-buildups', 'rate-items/output-check', 'price-buildups/'.$this->id()];
        foreach (['keeper', 'mainKeeper'] as $keeper) {
            foreach ($pages as $page) {
                $this->as($keeper)->getJson("/api/v1/company/{$page}")->assertNotFound();
            }
            $this->as($keeper)->postJson("/api/v1/company/rate-items/{$item}/commands:remove", ['recordVersion' => 1])->assertNotFound();
            $page = $this->as($keeper)->getJson(self::PATH."/stores/{$store}")->assertOk();
            self::assertEquals(121800, $page->json('data.work.0.uses.0.suggested'));
            self::assertStringNotContainsString('unitCost', (string) $page->getContent());
        }
        // Everyone else in the company reads the library as before, also a person with no role at all.
        foreach (['siteManager', 'siteEngineer', 'director', 'admin', 'plain'] as $other) {
            $this->as($other)->getJson('/api/v1/company/rate-items')->assertOk()->assertJsonCount(1, 'data.items');
        }
        // A Site Engineer who also keeps the store sees prices because of the first job, not after that job ends.
        $engineer = ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['siteEngineer'][0])->firstOrFail();
        $second = $engineer->replicate()->forceFill(['id' => $this->id(), 'role_id' => 'contractor-storekeeper', 'permission_ids' => ['stock.store.keep']]);
        $second->save();
        $this->as('siteEngineer')->getJson('/api/v1/company/rate-items')->assertOk();
        DB::table('scoped_access_grants')->where('id', $engineer->id)->update(['effective_until' => now()->subMinute()]);
        $this->as('siteEngineer')->getJson('/api/v1/company/rate-items')->assertNotFound();
        // The company administrator who also keeps a store still runs the library.
        $keeping = $second->replicate()->forceFill(['id' => $this->id(), 'customer_account_id' => self::PEOPLE['admin'][0]]);
        $keeping->save();
        $this->as('admin')->getJson('/api/v1/company/rate-items')->assertOk()->assertJsonPath('data.canEdit', true);
    }

    public function test_work_saved_with_no_signal_is_kept_and_asks_for_a_count(): void
    {
        $store = $this->siteStore();
        $material = $this->material();
        $this->countIn($store, $material, 30)->assertOk();
        $saved = ['savedOnSiteAt' => '2026-12-23T08:00:00.000Z'];
        $this->issue($store, $material, 'give', 40, 'keeper')->assertUnprocessable();
        $this->issue($store, $material, 'give', 40, 'keeper', $saved)->assertOk();
        self::assertSame(-10.0, $this->balance($store, $material));
        $this->as('keeper')->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.materials.0.needsCount', true)->assertJsonPath('data.materials.0.canCount', true);
        $this->countIn($store, $material, 5)->assertOk();
        self::assertSame(5.0, $this->balance($store, $material));
        $this->getJson(self::PATH."/stores/{$store}")->assertJsonPath('data.materials.0.needsCount', false);
    }

    public function test_a_delivery_straight_to_the_work_comes_in_and_goes_out_in_one_step(): void
    {
        $store = $this->siteStore();
        $material = $this->material('Sand', 'm3');
        $direct = ['issueId' => $this->id(), 'workItemId' => self::WORK_ITEM, 'workArea' => null, 'reason' => null];
        $small = ['noteQuantity' => 10, 'countedQuantity' => 10, 'refusedQuantity' => 0, 'refusedReason' => null];
        $this->receive($store, $material, $small + ['needsInspection' => true, 'direct' => $direct])->assertUnprocessable();
        $receipt = $this->receive($store, $material, $small + ['direct' => $direct])->assertOk()->json('data.id');
        self::assertSame(0.0, $this->balance($store, $material));
        self::assertSame(['receipt', 'issue'], DB::table('stock_movements')->orderBy('id')->pluck('kind')->all());
        $page = $this->as('keeper')->getJson(self::PATH.'/stores/'.$store)->assertOk();
        $page->assertJsonPath('data.issues.0.delivery', ['id' => $receipt, 'number' => 1])->assertJsonPath('data.issues.0.can.takeBack', false);
        $this->step('keeper', 'issues', $direct['issueId'], 'take-back', ['recordVersion' => 1, 'reason' => 'x'])->assertStatus(409);
        $this->step('keeper', 'receipts', $receipt, 'take-back', ['recordVersion' => 1, 'reason' => 'Other site'])->assertOk();
        self::assertSame(0.0, $this->balance($store, $material));
        self::assertSame('taken-back', DB::table('stock_issues')->value('state'));
    }

    public function test_the_delivery_note_photo_is_kept_once_and_opened_only_inside_the_company(): void
    {
        $store = $this->siteStore();
        $receipt = $this->receive($store, $this->material())->json('data.id');
        $photo = UploadedFile::fake()->image('note.jpg', 40, 40);
        $path = self::PATH."/receipts/{$receipt}/photo";
        $this->as('siteEngineer')->post($path, ['file' => $photo])->assertForbidden();
        $this->as('keeper')->post($path, ['file' => UploadedFile::fake()->createWithContent('note.html', '<script></script>')])->assertUnprocessable();
        $this->post($path, ['file' => $photo])->assertOk();
        $this->post($path, ['file' => $photo])->assertOk();
        $this->post($path, ['file' => UploadedFile::fake()->image('other.jpg', 60, 60)])->assertStatus(409);
        $this->as('siteManager')->get($path)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->as('owner')->get($path)->assertNotFound();
        self::assertSame(0, DB::table('controlled_file_versions')->count());
    }

    public function test_the_administrator_can_give_the_storekeeper_role_for_the_main_store(): void
    {
        $store = $this->siteStore();
        $data = $this->as('admin')->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data');
        $company = collect($data['places'])->firstWhere('kind', 'company');
        self::assertContains('contractor-storekeeper', $company['role_ids']);
        self::assertNotContains('contractor-site-manager', $company['role_ids'], 'a role with no whole-company set is not offered');
        $this->postJson('/api/v1/access-grants', [
            'target_account_id' => self::PEOPLE['plain'][0], 'role_id' => 'contractor-storekeeper', 'permission_ids' => ['stock.store.keep'],
            'scope' => ['kind' => 'company', 'company_id' => self::CONTRACTOR_COMPANY],
            'effective_from' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'effective_until' => now()->addYear()->format('Y-m-d\TH:i:sP'),
            'context' => [], 'restrictions' => $data['restrictions'], 'reason' => 'Keeps the main store.',
        ], ['Idempotency-Key' => $this->id()])->assertCreated();
        $this->as('plain')->getJson(self::PATH)->assertOk()->assertJsonPath('data.can.editMaterials', true);
        // Owner rule of 19 Dec 2026: a role for the whole company covers every contract, so every site store too.
        $this->getJson(self::PATH.'/stores/'.$store)->assertOk()->assertJsonPath('data.store.can.keep', true);
    }
}
