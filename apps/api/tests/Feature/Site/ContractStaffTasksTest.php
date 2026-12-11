<?php

namespace Tests\Feature\Site;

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
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** Staff tasks on a contract's site (owner decision 11 Dec 2026). */
final class ContractStaffTasksTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = 'e6000000-0000-4000-8000-000000000001';

    private const CONTRACTOR_COMPANY = 'e6000000-0000-4000-8000-000000000002';

    private const CONSULTANT_COMPANY = 'e6000000-0000-4000-8000-000000000003';

    private const PROJECT = 'e6000000-0000-4000-8000-000000000004';

    private const CONTRACT = 'e6000000-0000-4000-8000-000000000005';

    /** @var array<string,array{0:string,1:string,2:?string}> key => [account, company, role] */
    private const PEOPLE = [
        'owner' => ['e6000000-0000-4000-8000-000000000011', self::OWNER_COMPANY, 'owner-project-manager'],
        'siteManager' => ['e6000000-0000-4000-8000-000000000012', self::CONTRACTOR_COMPANY, 'contractor-site-manager'],
        'siteEngineer' => ['e6000000-0000-4000-8000-000000000013', self::CONTRACTOR_COMPANY, 'contractor-site-engineer'],
        'director' => ['e6000000-0000-4000-8000-000000000014', self::CONTRACTOR_COMPANY, 'contractor-director'],
        'residentEngineer' => ['e6000000-0000-4000-8000-000000000015', self::CONSULTANT_COMPANY, 'execution-resident-engineer'],
        'inspector' => ['e6000000-0000-4000-8000-000000000016', self::CONSULTANT_COMPANY, 'execution-site-engineer'],
    ];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-11T09:00:00Z');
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
            ScopedAccessGrant::query()->create([
                'id' => sprintf('e6000000-0000-4000-8000-%012d', 100 + $index++), 'customer_account_id' => $accountId,
                'company_id' => $companyId, 'role_id' => $role, 'permission_ids' => ['contract.read'], 'context' => [],
                'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
                'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT, 'effective_from' => '2026-12-01 00:00:00',
                'effective_until' => '2028-12-31 00:00:00', 'grantor_customer_account_id' => $accountId,
                'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            ]);
        }
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::PEOPLE['owner'][0]);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::PEOPLE['siteManager'][0]);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::PEOPLE['residentEngineer'][0]);

        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Staff Tasks', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users['owner']->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:staff-tasks:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY, 'tender_package_id' => 'e6000000-0000-4000-8000-000000000021',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'e6000000-0000-4000-8000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'e6000000-0000-4000-8000-000000000023', 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => 'e6000000-0000-4000-8000-000000000031', 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY, 'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00',
            'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function as(string $key): void
    {
        Passport::actingAs($this->users[$key]);
    }

    private function list(string $key): TestResponse
    {
        $this->as($key);

        return $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/staff-tasks');
    }

    /** @param array<string,mixed> $extra */
    private function give(string $by, string $to, array $extra = []): TestResponse
    {
        $this->as($by);

        return $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/staff-tasks', $extra + [
            'title' => 'Prepare the method statement for ground floor columns',
            'notes' => 'Use the approved template.',
            'dueDate' => '2026-12-12',
            'assigneeAccountId' => self::PEOPLE[$to][0],
        ]);
    }

    /** @param array<string,mixed> $body */
    private function change(string $by, string $taskId, array $body): TestResponse
    {
        $this->as($by);

        return $this->putJson('/api/v1/contracts/'.self::CONTRACT."/site/staff-tasks/{$taskId}", $body);
    }

    public function test_the_site_manager_gives_a_task_to_own_staff_who_sees_it_and_marks_it_done(): void
    {
        $this->list('siteManager')->assertOk()->assertJsonPath('data.canGive', true)->assertJsonPath('data.side', 'contractor')
            ->assertJsonCount(2, 'data.staff');
        $taskId = $this->give('siteManager', 'siteEngineer', ['link' => ['label' => 'IR 5', 'href' => '/dashboard/site?projectId=x#site-inspection-queue']])
            ->assertCreated()->assertJsonPath('data.tasks.0.number', 1)->json('data.taskId');

        $this->list('siteEngineer')->assertOk()
            ->assertJsonPath('data.canGive', false)
            ->assertJsonPath('data.staff', [])
            ->assertJsonPath('data.tasks.0.id', $taskId)
            ->assertJsonPath('data.tasks.0.canComplete', true)
            ->assertJsonPath('data.tasks.0.dueAt', '2026-12-12T21:59:59.000000Z')
            ->assertJsonPath('data.tasks.0.link.label', 'IR 5');

        $this->change('siteManager', $taskId, ['action' => 'done', 'recordVersion' => 1])->assertForbidden();
        $this->change('siteEngineer', $taskId, ['action' => 'done', 'recordVersion' => 1, 'note' => 'Sent to the RE.'])
            ->assertOk()->assertJsonPath('data.tasks.0.status', 'done')->assertJsonPath('data.tasks.0.doneNote', 'Sent to the RE.');
        $this->change('siteEngineer', $taskId, ['action' => 'done', 'recordVersion' => 2])->assertForbidden();

        $this->list('siteManager')->assertOk()->assertJsonPath('data.tasks.0.status', 'done')
            ->assertJsonPath('data.tasks.0.history.1.action', 'done');
    }

    public function test_tasks_stay_inside_the_company_and_only_managers_give_them(): void
    {
        $taskId = $this->give('siteManager', 'siteEngineer')->assertCreated()->json('data.taskId');

        // The consultant's resident engineer gives tasks only to consultant staff.
        $this->give('residentEngineer', 'siteEngineer')->assertUnprocessable();
        $this->give('residentEngineer', 'inspector')->assertCreated()->assertJsonPath('data.side', 'consultant')
            ->assertJsonCount(1, 'data.tasks');
        // Neither side sees the other's tasks; the owner and a director with no site role see no list at all.
        $this->list('residentEngineer')->assertOk()->assertJsonMissing(['id' => $taskId]);
        $this->list('inspector')->assertOk()->assertJsonCount(1, 'data.tasks');
        $this->list('owner')->assertNotFound();
        $this->list('director')->assertNotFound();
        $this->change('residentEngineer', $taskId, ['action' => 'cancel', 'recordVersion' => 1])->assertNotFound();

        // Site staff cannot give tasks.
        $this->give('siteEngineer', 'siteManager')->assertForbidden();
        $this->give('inspector', 'residentEngineer')->assertForbidden();
    }

    public function test_bad_input_and_outside_links_are_refused(): void
    {
        $this->give('siteManager', 'siteEngineer', ['title' => '  '])->assertUnprocessable();
        $this->give('siteManager', 'siteEngineer', ['dueDate' => '2026-02-30'])->assertUnprocessable();
        $this->give('siteManager', 'siteEngineer', ['link' => ['label' => 'Evil', 'href' => 'https://example.com']])->assertUnprocessable();
        $this->give('siteManager', 'siteEngineer', ['link' => ['label' => 'Evil', 'href' => '/dashboard//example.com']])->assertUnprocessable();
        $this->as('siteManager');
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site/staff-tasks', ['title' => 'x', 'assigneeAccountId' => 'e6000000-0000-4000-8000-000000000099'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('contract_staff_tasks', 0);
    }

    public function test_the_manager_moves_the_due_date_cancels_and_reopens_and_stale_versions_conflict(): void
    {
        $taskId = $this->give('siteManager', 'siteEngineer')->assertCreated()->json('data.taskId');
        $this->change('siteEngineer', $taskId, ['action' => 'due', 'recordVersion' => 1, 'dueDate' => '2026-12-20'])->assertForbidden();
        $this->change('siteManager', $taskId, ['action' => 'due', 'recordVersion' => 1, 'dueDate' => '2026-12-20'])
            ->assertOk()->assertJsonPath('data.tasks.0.dueDate', '2026-12-20');
        $this->change('siteManager', $taskId, ['action' => 'cancel', 'recordVersion' => 1])->assertConflict();
        $this->change('siteEngineer', $taskId, ['action' => 'cancel', 'recordVersion' => 2])->assertForbidden();
        $this->change('siteManager', $taskId, ['action' => 'cancel', 'recordVersion' => 2])->assertOk()->assertJsonPath('data.tasks.0.status', 'cancelled');
        // A cancelled task is closed to its assignee; only a manager reopens it.
        $this->change('siteEngineer', $taskId, ['action' => 'reopen', 'recordVersion' => 3])->assertForbidden();
        $this->change('siteManager', $taskId, ['action' => 'reopen', 'recordVersion' => 3])->assertOk()->assertJsonPath('data.tasks.0.status', 'open');
        $this->change('siteManager', $taskId, ['action' => 'archive', 'recordVersion' => 4])->assertUnprocessable();
    }

    public function test_files_go_with_the_task_and_with_the_result_and_only_task_people_open_them(): void
    {
        $taskId = $this->give('siteManager', 'siteEngineer')->assertCreated()->json('data.taskId');
        $upload = function (string $by, string $key, string $name) use ($taskId): TestResponse {
            $this->as($by);

            return $this->withHeader('Idempotency-Key', $key)->post(
                '/api/v1/contracts/'.self::CONTRACT."/site/staff-tasks/{$taskId}/files",
                ['file' => UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n% synthetic\n")],
                ['Accept' => 'application/json'],
            );
        };
        $brief = $upload('siteManager', 'task-brief-1', 'template.pdf')->assertCreated()->json('data.fileVersionId');
        $result = $upload('siteEngineer', 'task-result-1', 'method-statement.pdf')->assertCreated()->json('data.fileVersionId');
        $upload('residentEngineer', 'task-rival-1', 'x.pdf')->assertNotFound();

        $this->list('siteManager')->assertOk()
            ->assertJsonPath('data.tasks.0.files.0.kind', 'brief')
            ->assertJsonPath('data.tasks.0.files.1.kind', 'result');
        $this->as('siteEngineer');
        $this->get('/api/v1/contracts/'.self::CONTRACT."/site/staff-tasks/{$taskId}/files/{$brief}")->assertOk();
        $this->as('residentEngineer');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT."/site/staff-tasks/{$taskId}/files/{$result}")->assertNotFound();

        // Once done, no more files.
        $this->change('siteEngineer', $taskId, ['action' => 'done', 'recordVersion' => 1])->assertOk();
        $upload('siteEngineer', 'task-result-2', 'late.pdf')->assertNotFound();
    }
}
