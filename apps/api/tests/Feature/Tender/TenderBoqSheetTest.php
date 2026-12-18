<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 358 part 1: the owner procurement manager builds the project's BOQ sheet; nobody else can see it. */
final class TenderBoqSheetTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '58000000-0000-0000-0000-000000000001';

    private const CONTRACTOR = '58000000-0000-0000-0000-000000000002';

    private const PROJECT = '58100000-0000-0000-0000-000000000001';

    private const OTHER_PROJECT = '58100000-0000-0000-0000-000000000002';

    private string $passportTestKeyPath;

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-boq-sheet-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');

        Company::query()->create(['id' => self::OWNER, 'label' => 'Owner Co', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Builder Co', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        foreach (['procurement' => self::OWNER, 'ceo' => self::OWNER, 'estimator' => self::CONTRACTOR] as $key => $company) {
            $this->account($key, $company);
        }
        $this->project(self::PROJECT);
        $this->project(self::OTHER_PROJECT);
        $this->grant('procurement', self::OWNER, 'owner-procurement-manager', ['tender.publish', 'project.read']);
        $this->grant('ceo', self::OWNER, 'owner-ceo', ['project.read']);
        $this->grant('estimator', self::CONTRACTOR, 'contractor-estimator', ['project.read']);
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_the_procurement_manager_creates_reads_and_saves_a_sheet(): void
    {
        Passport::actingAs($this->users['procurement']);

        $created = $this->postJson($this->base(), ['sheet' => $this->sheet(), 'recordVersion' => 0])
            ->assertOk()
            ->assertJsonPath('data.sheet.recordVersion', 1)
            ->assertJsonPath('data.sheet.lineCount', 3)
            ->assertJsonPath('data.sheet.sectionCount', 2)
            ->assertJsonPath('data.sheet.provisionalTotal', '450000.50')
            ->assertJsonPath('data.sheet.sections.0.lines.0.quantity', '1250.5')
            ->assertJsonPath('data.sheet.sections.0.lines.0.amount', null)
            ->assertJsonPath('data.sheet.sections.1.lines.1.quantity', null)
            ->assertJsonPath('data.sheet.sections.0.lines.0.description', 'حفر في أي نوع تربة')
            ->json('data.sheet');

        $this->getJson($this->base())->assertOk()->assertJsonCount(1, 'data.sheets')
            ->assertJsonMissingPath('data.sheets.0.sections');

        $changed = $this->sheet();
        $changed['title'] = 'BOQ rev B';
        $this->putJson($this->base().'/'.$created['id'], ['sheet' => $changed, 'recordVersion' => 1])
            ->assertOk()->assertJsonPath('data.sheet.title', 'BOQ rev B')->assertJsonPath('data.sheet.recordVersion', 2);

        // Saving over an old version is refused.
        $this->putJson($this->base().'/'.$created['id'], ['sheet' => $changed, 'recordVersion' => 1])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
    }

    public function test_a_deleted_sheet_moves_to_recently_deleted_and_can_be_restored(): void
    {
        Passport::actingAs($this->users['procurement']);
        $id = $this->postJson($this->base(), ['sheet' => $this->sheet(), 'recordVersion' => 0])->json('data.sheet.id');

        $this->postJson($this->base().'/'.$id.'/commands:delete', ['recordVersion' => 1])
            ->assertOk()->assertJsonPath('data.sheet.recordVersion', 2);
        $this->assertNotNull(DB::table('tender_boq_sheets')->where('id', $id)->value('deleted_at'));
        $this->getJson($this->base())->assertOk()
            ->assertJsonCount(0, 'data.sheets')->assertJsonCount(1, 'data.deleted')
            ->assertJsonPath('data.deleted.0.id', $id);
        // A deleted sheet cannot be opened, saved or deleted again.
        $this->getJson($this->base().'/'.$id)->assertNotFound();
        $this->putJson($this->base().'/'.$id, ['sheet' => $this->sheet(), 'recordVersion' => 2])->assertNotFound();
        $this->postJson($this->base().'/'.$id.'/commands:delete', ['recordVersion' => 2])->assertNotFound();

        // An old version is refused; the right one brings it back unchanged.
        $this->postJson($this->base().'/'.$id.'/commands:restore', ['recordVersion' => 1])->assertStatus(409);
        $this->postJson($this->base().'/'.$id.'/commands:restore', ['recordVersion' => 2])->assertOk();
        $this->getJson($this->base())->assertOk()
            ->assertJsonCount(1, 'data.sheets')->assertJsonCount(0, 'data.deleted');
        $this->getJson($this->base().'/'.$id)->assertOk()->assertJsonPath('data.sheet.lineCount', 3);

        // Others still get not found.
        Passport::actingAs($this->users['ceo']);
        $this->postJson($this->base().'/'.$id.'/commands:delete', ['recordVersion' => 3])->assertNotFound();
        $this->assertNull(DB::table('tender_boq_sheets')->where('id', $id)->value('deleted_at'));
    }

    public function test_bad_values_are_refused(): void
    {
        Passport::actingAs($this->users['procurement']);

        $negative = $this->sheet();
        $negative['sections'][0]['lines'][0]['quantity'] = '-3';
        $this->postJson($this->base(), ['sheet' => $negative, 'recordVersion' => 0])->assertStatus(422);

        $duplicateId = $this->sheet();
        $duplicateId['sections'][1]['lines'][0]['id'] = $duplicateId['sections'][0]['lines'][0]['id'];
        $this->postJson($this->base(), ['sheet' => $duplicateId, 'recordVersion' => 0])->assertStatus(422);

        $extra = $this->sheet();
        $extra['sections'][0]['lines'][0]['rate'] = '100';
        $this->postJson($this->base(), ['sheet' => $extra, 'recordVersion' => 0])->assertStatus(422);

        $this->postJson($this->base(), ['sheet' => $this->sheet()])->assertStatus(422);
        $this->assertSame(0, DB::table('tender_boq_sheets')->count());
    }

    public function test_other_owner_staff_contractors_and_other_projects_get_not_found(): void
    {
        Passport::actingAs($this->users['procurement']);
        $id = $this->postJson($this->base(), ['sheet' => $this->sheet(), 'recordVersion' => 0])->json('data.sheet.id');
        $this->getJson('/api/v1/projects/'.self::OTHER_PROJECT.'/boq-sheets/'.$id)->assertNotFound();

        foreach (['ceo', 'estimator'] as $key) {
            Passport::actingAs($this->users[$key]);
            $this->getJson($this->base())->assertNotFound();
            $this->getJson($this->base().'/'.$id)->assertNotFound();
            $this->postJson($this->base(), ['sheet' => $this->sheet(), 'recordVersion' => 0])->assertNotFound();
            $this->putJson($this->base().'/'.$id, ['sheet' => $this->sheet(), 'recordVersion' => 1])->assertNotFound();
        }
        $this->assertSame(1, DB::table('tender_boq_sheets')->count());
    }

    public function test_issue_records_the_current_boq_file_and_later_edits_show_as_changed(): void
    {
        Passport::actingAs($this->users['procurement']);
        $id = $this->postJson($this->base(), ['sheet' => $this->sheet(), 'recordVersion' => 0])->json('data.sheet.id');
        $file = $this->boqFile(self::PROJECT, 'boq');
        $specFile = $this->boqFile(self::PROJECT, 'specifications');
        $otherProjectFile = $this->boqFile(self::OTHER_PROJECT, 'boq');

        $this->postJson($this->base().'/'.$id.'/commands:issue', ['fileVersionId' => $specFile, 'recordVersion' => 1])->assertStatus(422);
        $this->postJson($this->base().'/'.$id.'/commands:issue', ['fileVersionId' => $otherProjectFile, 'recordVersion' => 1])->assertStatus(422);

        $this->postJson($this->base().'/'.$id.'/commands:issue', ['fileVersionId' => $file, 'recordVersion' => 1])
            ->assertOk()
            ->assertJsonPath('data.sheet.issuedFileVersionId', $file)
            ->assertJsonPath('data.sheet.changedSinceIssued', false)
            ->assertJsonPath('data.sheet.recordVersion', 2);

        $changed = $this->sheet();
        $changed['sections'][0]['lines'][0]['quantity'] = '1300';
        $this->putJson($this->base().'/'.$id, ['sheet' => $changed, 'recordVersion' => 2])
            ->assertOk()->assertJsonPath('data.sheet.changedSinceIssued', true)->assertJsonPath('data.sheet.issuedFileVersionId', $file);

        // The issued copy keeps the old quantity.
        $issued = json_decode((string) DB::table('tender_boq_sheets')->where('id', $id)->value('issued_sections'), true);
        $this->assertSame('1250.5', $issued[0]['lines'][0]['quantity']);
    }

    private function base(): string
    {
        return '/api/v1/projects/'.self::PROJECT.'/boq-sheets';
    }

    /** @return array<string,mixed> */
    private function sheet(): array
    {
        return [
            'title' => 'Villa BOQ',
            'currency' => 'EGP',
            'sections' => [
                ['id' => '58200000-0000-0000-0000-000000000001', 'title' => 'Earthworks', 'lines' => [
                    ['id' => '58300000-0000-0000-0000-000000000001', 'ref' => '1.01', 'description' => 'حفر في أي نوع تربة', 'unit' => 'm3',
                        'quantity' => '1250.500', 'kind' => 'item', 'amount' => '99'],
                ]],
                ['id' => '58200000-0000-0000-0000-000000000002', 'title' => 'Provisional', 'lines' => [
                    ['id' => '58300000-0000-0000-0000-000000000002', 'ref' => '2.01', 'description' => 'Utility connections', 'unit' => 'LS',
                        'quantity' => '1', 'kind' => 'provisional', 'amount' => '450000.50'],
                    ['id' => '58300000-0000-0000-0000-000000000003', 'ref' => '2.02', 'description' => 'Day-work labour', 'unit' => 'hour',
                        'quantity' => '5', 'kind' => 'rateOnly', 'amount' => null],
                ]],
            ],
        ];
    }

    private function boqFile(string $projectId, string $kind): string
    {
        $documentId = (string) Str::uuid();
        $fileVersionId = (string) Str::uuid();
        // The file storage itself is covered by the Project Documents tests.
        Schema::disableForeignKeyConstraints();
        DB::table('project_documents')->insert([
            'id' => $documentId, 'project_id' => $projectId, 'owner_company_id' => self::OWNER, 'document_kind' => $kind,
            'title' => 'BOQ', 'current_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('project_document_versions')->insert([
            'id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 1, 'file_version_id' => $fileVersionId,
            'uploaded_by_customer_account_id' => $this->accounts['procurement'], 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        Schema::enableForeignKeyConstraints();

        return $fileVersionId;
    }

    /** @param list<string> $permissions */
    private function grant(string $key, string $companyId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$key], 'company_id' => $companyId, 'role_id' => $roleId,
            'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $this->accounts[$key], 'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);
    }

    private function account(string $key, string $companyId): void
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $key, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->accounts[$key] = $account->id;
        $this->users[$key] = $user;
    }

    private function project(string $id): void
    {
        Project::query()->create([
            'id' => $id, 'label' => 'Project '.$id, 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::query()->firstOrFail()->id,
            'status' => 'fixture-active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1,
            'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }
}
