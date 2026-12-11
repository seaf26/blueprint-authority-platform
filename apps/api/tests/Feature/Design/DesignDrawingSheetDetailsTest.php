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

/** Optional sheet details on design drawings (owner decision 10 Dec 2026). */
final class DesignDrawingSheetDetailsTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const OWNER_COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '50000000-0000-0000-0000-000000000002';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    private const DRAWING_ID = '92000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-11 09:00:00');
        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-design-sheet-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        $this->createActorsAndProject();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);
        parent::tearDown();
    }

    public function test_registration_accepts_optional_sheet_details_and_lists_them(): void
    {
        Passport::actingAs($this->designer());

        $this->postJson($this->registerUrl(), $this->payload([
            'sheet_size' => ' A1 ',
            'projection' => 'first-angle',
            'cad_reference' => 'SRB-ARC-101.dwg',
        ]))
            ->assertCreated()
            ->assertJsonPath('data.scale', '1:100')
            ->assertJsonPath('data.sheet_size', 'A1')
            ->assertJsonPath('data.projection', 'first-angle')
            ->assertJsonPath('data.cad_reference', 'SRB-ARC-101.dwg');

        $this->getJson($this->registerUrl())
            ->assertOk()
            ->assertJsonPath('data.drawings.0.sheet_size', 'A1')
            ->assertJsonPath('data.drawings.0.projection', 'first-angle')
            ->assertJsonPath('data.drawings.0.cad_reference', 'SRB-ARC-101.dwg');
    }

    public function test_registration_without_sheet_details_keeps_them_empty_and_replays_with_the_old_fingerprint(): void
    {
        Passport::actingAs($this->designer());

        $first = $this->postJson($this->registerUrl(), $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.sheet_size', null)
            ->assertJsonPath('data.projection', null)
            ->assertJsonPath('data.cad_reference', null);

        $legacyFingerprint = hash('sha256', json_encode([
            'projectId' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawingNumber' => 'ARC-101',
            'title' => 'North Elevation',
            'drawingType' => 'elevation',
            'scale' => '1:100',
        ], JSON_THROW_ON_ERROR));
        $this->assertDatabaseHas('design_drawings', ['id' => $first->json('data.id'), 'command_fingerprint' => $legacyFingerprint]);

        $this->postJson($this->registerUrl(), $this->payload())->assertOk()->assertJsonPath('data.id', $first->json('data.id'));
        $this->postJson($this->registerUrl(), $this->payload(['sheet_size' => 'A1']))
            ->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
    }

    public function test_registration_rejects_an_unknown_projection(): void
    {
        Passport::actingAs($this->designer());

        $this->postJson($this->registerUrl(), $this->payload(['projection' => 'isometric']))
            ->assertUnprocessable();
        $this->assertDatabaseCount('design_drawings', 0);
    }

    public function test_assigned_designer_updates_sheet_details_with_version_check_and_audit(): void
    {
        Passport::actingAs($this->designer());
        $this->insertDrawing();

        $this->putJson($this->sheetUrl(), [
            'expected_record_version' => 1,
            'scale' => '1:50',
            'sheet_size' => 'A0',
            'projection' => 'third-angle',
            'cad_reference' => '',
        ])
            ->assertOk()
            ->assertJsonPath('data.scale', '1:50')
            ->assertJsonPath('data.sheet_size', 'A0')
            ->assertJsonPath('data.projection', 'third-angle')
            ->assertJsonPath('data.cad_reference', null)
            ->assertJsonPath('data.record_version', 2);

        $audit = DB::table('design_audits')->where('action', 'design.drawing.sheet-details.update')->first();
        self::assertNotNull($audit);
        $metadata = json_decode((string) $audit->metadata, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('1:100', $metadata['before']['scale']);
        self::assertSame('A0', $metadata['after']['sheet_size']);

        // Same values again: nothing changes and no second audit row.
        $this->putJson($this->sheetUrl(), [
            'expected_record_version' => 1,
            'scale' => '1:50',
            'sheet_size' => 'A0',
            'projection' => 'third-angle',
        ])->assertOk()->assertJsonPath('data.record_version', 2);
        $this->assertDatabaseCount('design_audits', 1);

        // Different values against the old version: refused as stale.
        $this->putJson($this->sheetUrl(), ['expected_record_version' => 1, 'sheet_size' => 'A3'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'STALE_RECORD_VERSION')
            ->assertJsonPath('error.current_record_version', 2);
    }

    public function test_designer_without_discipline_assignment_cannot_update(): void
    {
        $user = $this->designer(withAssignment: false);
        Passport::actingAs($user);
        $this->insertDrawing();

        $this->putJson($this->sheetUrl(), ['expected_record_version' => 1, 'sheet_size' => 'A1'])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'DISCIPLINE_ASSIGNMENT_REQUIRED');
        $this->assertDatabaseHas('design_drawings', ['id' => self::DRAWING_ID, 'sheet_size' => null]);
    }

    public function test_frozen_discipline_refuses_changes(): void
    {
        Passport::actingAs($this->designer());
        $this->insertDrawing();
        DB::table('design_project_disciplines')->insert([
            'id' => '94000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'state' => 'frozen',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => '94000000-0000-0000-0000-000000000002',
            'command_fingerprint' => str_repeat('a', 64),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->putJson($this->sheetUrl(), ['expected_record_version' => 1, 'sheet_size' => 'A1'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'DISCIPLINE_FROZEN');
    }

    public function test_unknown_fields_and_foreign_drawings_are_refused(): void
    {
        Passport::actingAs($this->designer());
        $this->insertDrawing();

        $this->putJson($this->sheetUrl(), ['expected_record_version' => 1, 'title' => 'Renamed'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/92000000-0000-0000-0000-000000000099/sheet-details', [
            'expected_record_version' => 1,
            'sheet_size' => 'A1',
        ])->assertNotFound()->assertJsonPath('error.code', 'DRAWING_NOT_FOUND');
    }

    private function registerUrl(): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings';
    }

    private function sheetUrl(): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/design/drawings/'.self::DRAWING_ID.'/sheet-details';
    }

    /** @param array<string, mixed> $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'command_id' => 'a0000000-0000-0000-0000-000000000001',
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-101',
            'title' => 'North Elevation',
            'drawing_type' => 'elevation',
            'scale' => '1:100',
        ], $overrides);
    }

    private function insertDrawing(): void
    {
        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'architectural',
            'drawing_number' => 'ARC-010',
            'drawing_number_normalized' => 'ARC-010',
            'title' => 'Ground floor plan',
            'drawing_type' => 'plan',
            'scale' => '1:100',
            'status' => 'draft',
            'command_id' => '93000000-0000-0000-0000-000000000001',
            'command_fingerprint' => hash('sha256', 'ARC-010'),
            'registered_by_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function designer(bool $withAssignment = true): User
    {
        $user = User::query()->firstOrFail();
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'consultant-discipline-engineer',
            'permission_ids' => ['design.drawing.register', 'design.revision.upload', 'design.workspace.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DesignAppointment::query()->create([
            'id' => '90000000-0000-0000-0000-000000000001',
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'agreement:design-consultancy',
            'source_ref' => 'fixture:appointment:v1',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'authorised_role_ids' => ['consultant-discipline-engineer'],
            'record_version' => 1,
        ]);
        if ($withAssignment) {
            DB::table('design_discipline_assignments')->insert([
                'id' => '91000000-0000-0000-0000-000000000001',
                'project_id' => self::PROJECT_ID,
                'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
                'discipline' => 'architectural',
                'status' => 'active',
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        return $user;
    }

    private function createActorsAndProject(): void
    {
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Company', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Consultant Company', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CUSTOMER_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Discipline Engineer', 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CUSTOMER_ACCOUNT_ID, 'user_id' => $user->id]);
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Design Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $user->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }
}
