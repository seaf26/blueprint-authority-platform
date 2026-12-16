<?php

namespace Tests\Feature\Design;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Edit a drawing; delete it with the consultant project director's approval (owner decision 16 Dec 2026). */
final class DesignDrawingManagementTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000002';

    private const DESIGNER_ID = '60000000-0000-0000-0000-000000000001';

    private const DIRECTOR_ID = '60000000-0000-0000-0000-000000000002';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    private const DRAWING_ID = '92000000-0000-0000-0000-000000000001';

    private User $designer;

    private User $director;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-16 09:00:00');
        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-manage-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        $this->createWorld();
        $this->insertDrawing();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);
        parent::tearDown();
    }

    public function test_designer_edits_details_with_version_check_and_audit(): void
    {
        Passport::actingAs($this->designer);

        $this->getJson($this->url('/manage'))
            ->assertOk()
            ->assertJsonPath('data.can_edit', true)
            ->assertJsonPath('data.can_request_removal', true)
            ->assertJsonPath('data.can_decide_removal', false);

        $this->putJson($this->url(), $this->edit(['drawing_number' => 'ARC-011', 'title' => 'Ground floor plan rev']))
            ->assertOk()
            ->assertJsonPath('data.drawing_number', 'ARC-011')
            ->assertJsonPath('data.title', 'Ground floor plan rev')
            ->assertJsonPath('data.record_version', 2);
        $this->assertDatabaseHas('design_drawings', ['id' => self::DRAWING_ID, 'drawing_number_normalized' => 'ARC-011', 'discipline' => 'architectural']);
        $this->assertDatabaseHas('design_audits', ['action' => 'design.drawing.edit', 'record_id' => self::DRAWING_ID]);

        $this->putJson($this->url(), $this->edit(['title' => 'Other']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'STALE_RECORD_VERSION');
    }

    public function test_edit_refuses_a_number_used_by_another_drawing_and_an_approved_drawing(): void
    {
        Passport::actingAs($this->designer);
        $this->insertDrawing('92000000-0000-0000-0000-000000000002', 'ARC-020');

        $this->putJson($this->url(), $this->edit(['drawing_number' => 'arc-020']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'DRAWING_NUMBER_ALREADY_EXISTS');

        $this->approveRevision();
        $this->putJson($this->url(), $this->edit(['title' => 'Late change']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'DRAWING_APPROVED');
        $this->getJson($this->url('/manage'))->assertOk()->assertJsonPath('data.can_edit', false)->assertJsonPath('data.lock_reason', 'approved');
    }

    public function test_designer_asks_and_director_approves_the_delete(): void
    {
        Passport::actingAs($this->designer);
        $this->postJson($this->url('/commands/request-removal'), ['expected_record_version' => 1, 'reason' => 'Registered twice by mistake'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'requested')
            ->assertJsonPath('data.removal_request.reason', 'Registered twice by mistake')
            ->assertJsonPath('data.removal_request.requested_by_label', 'Synthetic Discipline Engineer');
        $this->assertDatabaseHas('design_drawings', ['id' => self::DRAWING_ID, 'removed_at' => null]);

        // The designer cannot approve their own request.
        $this->postJson($this->url('/commands/decide-removal'), ['expected_record_version' => 2, 'decision' => 'approve'])
            ->assertForbidden();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-removals')
            ->assertOk()
            ->assertJsonPath('data.requests.0.id', self::DRAWING_ID)
            ->assertJsonPath('data.requests.0.can_decide_removal', false);

        Passport::actingAs($this->director);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawing-removals')
            ->assertOk()
            ->assertJsonPath('data.requests.0.can_decide_removal', true);
        $this->postJson($this->url('/commands/decide-removal'), ['expected_record_version' => 2, 'decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'removed');

        $this->assertDatabaseHas('design_drawings', ['id' => self::DRAWING_ID, 'status' => 'removed']);
        $this->assertDatabaseHas('design_audits', ['action' => 'design.drawing.removal.approve', 'record_id' => self::DRAWING_ID]);
        $this->getJson($this->url('/manage'))->assertNotFound();

        // Hidden from the register, and its number can be used again.
        Passport::actingAs($this->designer);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings')
            ->assertOk()
            ->assertJsonCount(0, 'data.drawings');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings', [
            'command_id' => 'a0000000-0000-0000-0000-000000000009',
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-010',
            'title' => 'Ground floor plan',
            'drawing_type' => 'Plan',
            'scale' => null,
        ])->assertCreated();
    }

    public function test_director_rejects_a_request_and_can_delete_directly(): void
    {
        Passport::actingAs($this->designer);
        $this->postJson($this->url('/commands/request-removal'), ['expected_record_version' => 1, 'reason' => 'Not needed'])->assertOk();

        Passport::actingAs($this->director);
        $this->postJson($this->url('/commands/decide-removal'), ['expected_record_version' => 2, 'decision' => 'reject'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'rejected')
            ->assertJsonPath('data.removal_request', null);

        $this->postJson($this->url('/commands/request-removal'), ['expected_record_version' => 3, 'reason' => 'Director clean-up'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'removed');
    }

    public function test_approved_or_transmitted_drawings_cannot_be_deleted(): void
    {
        Passport::actingAs($this->designer);
        DB::table('design_transmittals')->insert($this->transmittalRow());
        $this->postJson($this->url('/commands/request-removal'), ['expected_record_version' => 1, 'reason' => 'x'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'DRAWING_TRANSMITTED');

        DB::table('design_transmittals')->delete();
        $this->approveRevision();
        $this->postJson($this->url('/commands/request-removal'), ['expected_record_version' => 1, 'reason' => 'x'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'DRAWING_APPROVED');
    }

    private function url(string $suffix = ''): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.$suffix;
    }

    /** @param array<string, mixed> $overrides
     * @return array<string, mixed>
     */
    private function edit(array $overrides = []): array
    {
        return array_merge([
            'expected_record_version' => 1,
            'drawing_number' => 'ARC-010',
            'title' => 'Ground floor plan',
            'drawing_type' => 'plan',
            'scale' => '1:100',
        ], $overrides);
    }

    private function approveRevision(): void
    {
        $columns = DB::getSchemaBuilder()->getColumnListing('design_drawing_revisions');
        $row = [
            'id' => '95000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'status' => 'approved',
        ];
        foreach ($columns as $column) {
            if (array_key_exists($column, $row)) {
                continue;
            }
            $type = DB::getSchemaBuilder()->getColumnType('design_drawing_revisions', $column);
            $nullable = collect(DB::select('SHOW COLUMNS FROM design_drawing_revisions WHERE Field = ?', [$column]))->first()?->Null === 'YES';
            if ($nullable) {
                continue;
            }
            $row[$column] = match (true) {
                str_contains($type, 'int') => 1,
                str_contains($type, 'time') || str_contains($type, 'date') => now(),
                str_contains($type, 'json') => '[]',
                str_ends_with($column, '_id') => self::DESIGNER_ID,
                default => 'P01',
            };
        }
        DB::table('design_drawing_revisions')->insert($row);
    }

    /** @return array<string, mixed> */
    private function transmittalRow(): array
    {
        $columns = DB::getSchemaBuilder()->getColumnListing('design_transmittals');
        $row = [
            'id' => '96000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'included_revision_snapshot' => json_encode([['drawing_id' => self::DRAWING_ID, 'revision_id' => '95000000-0000-0000-0000-000000000001']]),
        ];
        foreach ($columns as $column) {
            if (array_key_exists($column, $row)) {
                continue;
            }
            $info = collect(DB::select('SHOW COLUMNS FROM design_transmittals WHERE Field = ?', [$column]))->first();
            if ($info === null || $info->Null === 'YES' || $info->Default !== null) {
                continue;
            }
            $type = strtolower((string) $info->Type);
            $row[$column] = match (true) {
                str_contains($type, 'int') => 1,
                str_contains($type, 'time') || str_contains($type, 'date') => now(),
                str_contains($type, 'json') => '[]',
                str_ends_with($column, 'company_id') => self::CONSULTANT_COMPANY_ID,
                str_ends_with($column, '_id') => self::DESIGNER_ID,
                default => 'T-'.substr($column, 0, 8),
            };
        }

        return $row;
    }

    private function insertDrawing(string $id = self::DRAWING_ID, string $number = 'ARC-010'): void
    {
        DB::table('design_drawings')->insert([
            'id' => $id,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => $number,
            'drawing_number_normalized' => $number,
            'title' => 'Ground floor plan',
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => str_replace('92', '93', $id),
            'command_fingerprint' => hash('sha256', $number),
            'registered_by_customer_account_id' => self::DESIGNER_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function grant(string $id, string $accountId, string $role, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id,
            'customer_account_id' => $accountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => $role,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    private function createWorld(): void
    {
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Company', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Consultant Company', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::DESIGNER_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Discipline Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::DIRECTOR_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Project Director', 'status' => 'active', 'record_version' => 1]);
        $this->designer = User::factory()->create();
        $this->director = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DESIGNER_ID, 'user_id' => $this->designer->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DIRECTOR_ID, 'user_id' => $this->director->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->designer->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
        $this->grant('80000000-0000-0000-0000-000000000001', self::DESIGNER_ID, 'consultant-discipline-engineer', ['design.drawing.register', 'design.revision.upload', 'design.workspace.read']);
        $this->grant('80000000-0000-0000-0000-000000000002', self::DIRECTOR_ID, 'consultant-project-director', ['design.discipline.configure', 'design.workspace.read']);
        DesignAppointment::query()->create([
            'id' => '90000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:design-consultancy',
            'source_ref' => 'fixture:appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer', 'consultant-project-director'],
            'record_version' => 1,
        ]);
        DB::table('design_discipline_assignments')->insert([
            'id' => '91000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => self::DESIGNER_ID,
            'discipline' => 'architectural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
