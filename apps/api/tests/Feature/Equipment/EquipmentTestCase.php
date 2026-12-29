<?php

namespace Tests\Feature\Equipment;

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
use Tests\TestCase;

/** A contractor with two contracts on one project, its people, and the companies around it. */
abstract class EquipmentTestCase extends TestCase
{
    use RefreshDatabase;

    protected const OWNER = 'e7000000-0000-4000-8000-000000000001';

    protected const CONTRACTOR = 'e7000000-0000-4000-8000-000000000002';

    protected const CONSULTANT = 'e7000000-0000-4000-8000-000000000003';

    protected const RIVAL = 'e7000000-0000-4000-8000-000000000004';

    protected const PROJECT = 'e7000000-0000-4000-8000-000000000005';

    protected const CONTRACT = 'e7000000-0000-4000-8000-000000000006';

    protected const OTHER_CONTRACT = 'e7000000-0000-4000-8000-000000000007';

    /** @var array<string,array{0:string,1:string}> key => [company, role] */
    protected const PEOPLE = [
        'manager' => [self::CONTRACTOR, 'contractor-equipment-manager'],
        'director' => [self::CONTRACTOR, 'contractor-director'],
        'siteManager' => [self::CONTRACTOR, 'contractor-site-manager'],
        'siteEngineer' => [self::CONTRACTOR, 'contractor-site-engineer'],
        'owner' => [self::OWNER, 'owner-ceo'],
        'residentEngineer' => [self::CONSULTANT, 'execution-resident-engineer'],
        'inspector' => [self::CONSULTANT, 'execution-site-engineer'],
        'rival' => [self::RIVAL, 'contractor-equipment-manager'],
    ];

    /** @var array<string,User> */
    protected array $users = [];

    /** @var array<string,string> */
    protected array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-23T09:00:00Z');
        foreach ([[self::OWNER, 'Client'], [self::CONTRACTOR, 'Contractor'], [self::CONSULTANT, 'Consultant'], [self::RIVAL, 'Contractor']] as $i => [$id, $type]) {
            Company::query()->create(['id' => $id, 'label' => "Synthetic {$type} {$i}", 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        foreach (self::PEOPLE as $key => [$companyId, $role]) {
            $this->person($key, $companyId);
            $this->grant($key, $companyId, $role, $role === 'contractor-equipment-manager' ? 'company' : 'contract');
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $this->users['owner']->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:equipment:v1'],
        ]);
        foreach ([self::CONTRACT => 21, self::OTHER_CONTRACT => 24] as $id => $n) {
            DB::table('contracts')->insert([
                'id' => $id, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR,
                'tender_package_id' => "e7000000-0000-4000-8000-0000000000{$n}", 'tender_business_version' => 1,
                'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'e7000000-0000-4000-8000-0000000000'.($n + 1), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                'terms_file_version_id' => 'e7000000-0000-4000-8000-0000000000'.($n + 2), 'state' => 'Active', 'programme_status' => 'PendingApproval',
                'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('execution_appointments')->insert([
                'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'contract_id' => $id, 'company_id' => self::CONSULTANT,
                'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'status' => 'active', 'record_version' => 1,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function person(string $key, string $companyId): void
    {
        $this->accounts[$key] = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $this->accounts[$key], 'company_id' => $companyId, 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
        $this->users[$key] = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts[$key], 'user_id' => $this->users[$key]->id]);
    }

    protected function grant(string $key, string $companyId, string $role, string $kind): void
    {
        foreach ($kind === 'company' ? [null] : [self::CONTRACT, self::OTHER_CONTRACT] as $contractId) {
            if ($contractId === self::OTHER_CONTRACT && $key !== 'residentEngineer') {
                continue;
            }
            ScopedAccessGrant::query()->create([
                'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$key], 'company_id' => $companyId, 'role_id' => $role,
                'permission_ids' => [$kind === 'company' ? 'equipment.manage' : 'contract.read'], 'context' => [],
                'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_kind' => $kind, 'scope_company_id' => $kind === 'company' ? $companyId : null,
                'scope_project_id' => $contractId === null ? null : self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => $contractId,
                'effective_from' => '2026-10-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'grantor_customer_account_id' => $this->accounts[$key],
                'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null, 'created_at' => '2026-10-01 00:00:00',
            ]);
        }
        DB::table('scoped_access_grants')->update(['created_at' => '2026-10-01 00:00:00']);
    }

    protected function as(string $key): void
    {
        Passport::actingAs($this->users[$key]);
    }

    protected function overview(string $key): TestResponse
    {
        $this->as($key);

        return $this->getJson('/api/v1/company/equipment');
    }

    /** @return list<array<string,mixed>> */
    protected function bell(string $key, string $kind = 'equipment-paper'): array
    {
        $this->as($key);

        return array_values(array_filter($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), fn (array $item): bool => $item['kind'] === $kind));
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    protected function machine(array $changes = []): array
    {
        return array_replace(['code' => 'EX-01', 'name' => 'Excavator', 'ownership' => 'owned', 'rentedFrom' => null, 'rentEndsOn' => null,
            'contractId' => null, 'placeNote' => null, 'status' => 'free', 'onList' => true], $changes);
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    protected function addMachine(array $changes = []): array
    {
        $this->as('manager');

        return $this->postJson('/api/v1/company/equipment', ['recordVersion' => 0, 'machine' => $this->machine($changes)])->assertOk()->json('data');
    }

    /** @param array<string,string> $changes */
    protected function addPaper(string $machineId, array $changes = [], ?UploadedFile $file = null): TestResponse
    {
        $this->as('manager');

        return $this->post("/api/v1/company/equipment/{$machineId}/papers", array_replace([
            'paper_type' => 'inspection', 'title' => '', 'holder_name' => '', 'valid_until' => '2027-01-04', 'must_have' => '1', 'replaces_paper_id' => '',
        ], $changes) + ['file' => $file ?? UploadedFile::fake()->createWithContent('Delta Rentals paper.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF")], ['Accept' => 'application/json']);
    }
}
