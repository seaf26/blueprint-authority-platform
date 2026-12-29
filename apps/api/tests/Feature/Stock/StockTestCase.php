<?php

namespace Tests\Feature\Stock;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** One made-up contractor company with a site and its people, shared by the Stock tests. */
abstract class StockTestCase extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    protected const PATH = '/api/v1/company/stock';

    protected const WORK_ITEM = 'e7000000-0000-4000-8000-000000000040';

    protected const OWNER_COMPANY = 'e7000000-0000-4000-8000-000000000001';

    protected const CONTRACTOR_COMPANY = 'e7000000-0000-4000-8000-000000000002';

    protected const CONSULTANT_COMPANY = 'e7000000-0000-4000-8000-000000000003';

    protected const PROJECT = 'e7000000-0000-4000-8000-000000000004';

    protected const CONTRACT = 'e7000000-0000-4000-8000-000000000005';

    /** @var array<string,array{0:string,1:string,2:?string}> key => [account, company, role] */
    protected const PEOPLE = [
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
    protected array $users = [];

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

    protected function as(string $key): self
    {
        Passport::actingAs($this->users[$key]);

        return $this;
    }

    protected function id(): string
    {
        return (string) Str::uuid();
    }

    protected function siteStore(): string
    {
        return $this->as('admin')->postJson(self::PATH.'/stores', ['kind' => 'site', 'contractId' => self::CONTRACT, 'name' => 'Site store', 'location' => null])->assertOk()->json('data.id');
    }

    protected function material(string $name = 'Cement', string $unit = 'bag'): string
    {
        return $this->as('admin')->postJson(self::PATH.'/materials', ['nameAr' => null, 'nameEn' => $name, 'unit' => $unit, 'active' => true])->assertOk()->json('data.id');
    }

    protected function countIn(string $store, string $material, float|int $quantity, string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/counts", ['id' => $this->id(), 'materialId' => $material, 'quantity' => $quantity]);
    }

    /** @param array<string,mixed> $extra */
    protected function receive(string $store, string $material, array $extra = [], string $by = 'keeper'): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/receipts", $extra + [
            'id' => $this->id(), 'materialId' => $material, 'noteNumber' => 'DN-7', 'supplier' => 'Private Supplier', 'noteQuantity' => 20000, 'countedQuantity' => 19800,
            'refusedQuantity' => 300, 'refusedReason' => 'Broken', 'needsInspection' => false, 'direct' => null, 'savedOnSiteAt' => null,
        ]);
    }

    /** @param array<string,mixed> $extra */
    protected function issue(string $store, string $material, string $mode, float|int $quantity, string $by, array $extra = []): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/stores/{$store}/issues", $extra + [
            'id' => $this->id(), 'mode' => $mode, 'materialId' => $material, 'workItemId' => self::WORK_ITEM, 'workArea' => 'Third floor',
            'quantity' => $quantity, 'reason' => null, 'savedOnSiteAt' => null,
        ]);
    }

    /** @param array<string,mixed> $body */
    protected function step(string $by, string $kind, string $id, string $step, array $body): TestResponse
    {
        return $this->as($by)->postJson(self::PATH."/{$kind}/{$id}/commands:{$step}", $body);
    }

    protected function balance(string $store, string $material): float
    {
        return (float) DB::table('stock_balances')->where('store_id', $store)->where('material_id', $material)->value('quantity');
    }

    /** @return array<string,mixed> */
    protected function handOver(int $version, float|int $quantity, ?string $reason = null, ?string $savedAt = null): array
    {
        return ['commandId' => $this->id(), 'recordVersion' => $version, 'quantity' => $quantity, 'reason' => $reason, 'savedOnSiteAt' => $savedAt];
    }
}
