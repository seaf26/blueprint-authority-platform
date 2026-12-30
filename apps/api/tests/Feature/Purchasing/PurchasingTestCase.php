<?php

namespace Tests\Feature\Purchasing;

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
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** One contractor, its owner and its consultant on one active contract with a signed BOQ (spec 364). */
abstract class PurchasingTestCase extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    protected const OWNER_COMPANY = 'e7000000-0000-4000-8000-000000000001';

    protected const CONTRACTOR_COMPANY = 'e7000000-0000-4000-8000-000000000002';

    protected const CONSULTANT_COMPANY = 'e7000000-0000-4000-8000-000000000003';

    protected const PROJECT = 'e7000000-0000-4000-8000-000000000004';

    protected const CONTRACT = 'e7000000-0000-4000-8000-000000000005';

    protected const STEEL = 'e7000000-0000-4000-8000-000000000041';

    protected const BRICKS = 'e7000000-0000-4000-8000-000000000042';

    protected const LIBRARY_STEEL = 'e7000000-0000-4000-8000-000000000051';

    /** @var array<string,array{0:string,1:string,2:list<string>}> key => [account, company, roles] */
    protected const PEOPLE = [
        'owner' => ['e7000000-0000-4000-8000-000000000011', self::OWNER_COMPANY, ['owner-project-manager']],
        'siteManager' => ['e7000000-0000-4000-8000-000000000012', self::CONTRACTOR_COMPANY, ['contractor-site-manager']],
        'siteEngineer' => ['e7000000-0000-4000-8000-000000000013', self::CONTRACTOR_COMPANY, ['contractor-site-engineer']],
        'director' => ['e7000000-0000-4000-8000-000000000014', self::CONTRACTOR_COMPANY, ['contractor-director']],
        'buyer' => ['e7000000-0000-4000-8000-000000000015', self::CONTRACTOR_COMPANY, ['contractor-buyer']],
        'residentEngineer' => ['e7000000-0000-4000-8000-000000000016', self::CONSULTANT_COMPANY, ['execution-resident-engineer']],
        'documentController' => ['e7000000-0000-4000-8000-000000000019', self::CONTRACTOR_COMPANY, ['contractor-document-controller']],
        // A small company: one person holds two jobs.
        'engineerDirector' => ['e7000000-0000-4000-8000-000000000017', self::CONTRACTOR_COMPANY, ['contractor-site-engineer', 'contractor-director']],
        'colleague' => ['e7000000-0000-4000-8000-000000000018', self::CONTRACTOR_COMPANY, []],
    ];

    /** @var array<string,User> */
    protected array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-23T09:00:00Z');
        foreach ([[self::OWNER_COMPANY, 'Synthetic Owner', ['Client']], [self::CONTRACTOR_COMPANY, 'Synthetic Contractor', ['Contractor']], [self::CONSULTANT_COMPANY, 'Synthetic Consultant', ['Consultant']]] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }
        foreach (static::PEOPLE as $key => [$accountId, $companyId, $roles]) {
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
            $this->users[$key] = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $this->users[$key]->id]);
            foreach ($roles as $role) {
                $this->grant($accountId, $companyId, $role);
            }
        }
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::PEOPLE['owner'][0]);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::PEOPLE['siteManager'][0]);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::PEOPLE['residentEngineer'][0]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Purchasing', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users['owner']->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1,
            'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:purchasing:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY, 'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => 'e7000000-0000-4000-8000-000000000021', 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'e7000000-0000-4000-8000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'e7000000-0000-4000-8000-000000000023', 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => 'e7000000-0000-4000-8000-000000000031', 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONSULTANT_COMPANY,
            'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([[self::STEEL, 'C-06', 'Reinforcement steel', 'ton', '120.000'], [self::BRICKS, 'M-02', 'Cement brick walls', 'm2', '500.000']] as [$id, $code, $description, $unit, $quantity]) {
            DB::table('contract_work_items')->insert([
                'id' => $id, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
                'source_file_version_id' => 'e7000000-0000-4000-8000-000000000023', 'source_locator' => 'boq:'.$code, 'item_code' => $code, 'description' => $description,
                'discipline' => 'Structural', 'unit' => $unit, 'contracted_quantity' => $quantity, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->libraryItem(self::LIBRARY_STEEL, 'ST-01', 'ton', [
            ['kind' => 'material', 'name' => 'Steel bars', 'unit' => 'ton', 'quantity' => 1, 'wastePct' => 5, 'unitCost' => 42000],
            ['kind' => 'labour', 'name' => 'Steel fixer', 'unit' => 'day', 'quantity' => 2, 'wastePct' => 0, 'unitCost' => 777],
        ]);
    }

    protected function grant(string $accountId, string $companyId, string $role): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => [$role === 'contractor-buyer' ? 'purchasing.read' : 'contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT,
            'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }

    /** @param list<array<string,mixed>> $parts */
    protected function libraryItem(string $id, string $code, string $unit, array $parts, string $companyId = self::CONTRACTOR_COMPANY): void
    {
        DB::table('company_rate_items')->insert([
            'id' => $id, 'company_id' => $companyId, 'code' => $code, 'description' => $code.' item', 'name_en' => 'Reinforcement', 'name_ar' => 'حديد التسليح', 'unit' => $unit,
            'parts' => json_encode($parts, JSON_THROW_ON_ERROR), 'created_by_account_id' => self::PEOPLE['director'][0], 'updated_by_account_id' => self::PEOPLE['director'][0], 'is_active' => true, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    protected function as(string $key): static
    {
        Passport::actingAs($this->users[$key]);

        return $this;
    }

    protected function path(string $rest = ''): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/material-requests'.$rest;
    }
}
