<?php

namespace Tests\Feature\Design;

use App\Models\User;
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
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Stitch M5/M7 approval log and the owner's 2026-12-06 export rule: see it, export it, and every export is logged. */
final class DesignApprovalLogAndExportTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '59000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '59000000-0000-0000-0000-000000000002';

    private const PROJECT = '79000000-0000-0000-0000-000000000001';

    private string $keyPath;

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-06 10:00:00');
        $this->keyPath = sys_get_temp_dir().'/passport-design-exports-'.bin2hex(random_bytes(8));
        mkdir($this->keyPath, 0700, true);
        Passport::loadKeysFrom($this->keyPath);
        Artisan::call('passport:keys');

        Company::query()->create(['id' => self::OWNER, 'label' => 'Nile Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Delta Design', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $n = 0;
        foreach (['reviewer' => self::OWNER, 'structural' => self::OWNER, 'outsider' => self::OWNER, 'engineer' => self::CONSULTANT] as $key => $company) {
            $n++;
            $this->accounts[$key] = sprintf('69000000-0000-0000-0000-%012d', $n);
            $this->users[$key] = User::factory()->create();
            CustomerAccount::query()->create(['id' => $this->accounts[$key], 'company_id' => $company, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts[$key], 'user_id' => $this->users[$key]->id]);
        }
        Project::query()->create([
            'id' => self::PROJECT,
            'label' => 'Exports Project',
            'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->users['reviewer']->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
        $this->grant('reviewer', null);
        $this->grant('structural', ['structural']);

        Schema::disableForeignKeyConstraints();
        $s101 = $this->drawing('structural', 'S-101', 'approved');
        $this->transmittal([$s101], '2026-12-02 21:00:00');
        $this->ceoDecision($s101, 'approved', null, '2026-12-04 09:00:00');
        $this->ceoDecision($this->drawing('architectural', 'A-101', 'rejected'), 'rejected', 'Stair widths do not match the fire plan.', '2026-12-05 09:00:00');
        $this->drawing('structural', 'S-102', 'pending-ceo-approval');
        Schema::enableForeignKeyConstraints();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->keyPath);
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_the_approval_log_lists_decisions_newest_first_only_in_readable_disciplines(): void
    {
        Passport::actingAs($this->users['reviewer']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/approval-log')
            ->assertOk()
            ->assertJsonPath('data.projectId', self::PROJECT)
            ->assertJsonPath('data.disciplines', 5)
            ->assertJsonPath('data.truncated', false)
            ->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.drawingNumber', 'A-101')
            ->assertJsonPath('data.items.0.decision', 'rejected')
            ->assertJsonPath('data.items.0.reason', 'Stair widths do not match the fire plan.')
            ->assertJsonPath('data.items.0.decidedByLabel', 'Reviewer')
            ->assertJsonPath('data.items.0.technicalSignerLabel', 'Reviewer')
            ->assertJsonPath('data.items.0.decidedAt', '2026-12-05T09:00:00.000000Z')
            ->assertJsonPath('data.items.0.receivedAt', null)
            ->assertJsonPath('data.items.0.reviewDays', null)
            ->assertJsonPath('data.items.1.receivedAt', '2026-12-02T21:00:00.000000Z')
            ->assertJsonPath('data.items.1.reviewDays', 1.5)
            ->assertJsonPath('data.items.1.drawingNumber', 'S-101')
            ->assertJsonPath('data.items.1.decision', 'approved')
            ->assertJsonPath('data.items.1.reason', null);

        Passport::actingAs($this->users['structural']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/approval-log')
            ->assertOk()
            ->assertJsonPath('data.disciplines', 1)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.discipline', 'structural');

        Passport::actingAs($this->users['outsider']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/approval-log')->assertNotFound();
    }

    public function test_an_export_is_recorded_for_a_reader_and_shows_in_the_activity_log(): void
    {
        Passport::actingAs($this->users['reviewer']);
        $exportId = $this->postJson('/api/v1/projects/'.self::PROJECT.'/design/exports', ['list' => 'approval-log', 'format' => 'csv', 'rowCount' => 2])
            ->assertCreated()
            ->assertJsonPath('data.recordedAt', '2026-12-06T10:00:00.000000Z')
            ->json('data.exportId');
        $this->postJson('/api/v1/projects/'.self::PROJECT.'/design/exports', ['list' => 'comments', 'format' => 'print', 'rowCount' => 0])
            ->assertCreated();
        $this->postJson('/api/v1/projects/'.self::PROJECT.'/design/exports', ['list' => 'review-times', 'format' => 'print', 'rowCount' => 1])
            ->assertCreated();

        $audit = DB::table('design_audits')->where('action', 'design.export.approval-log')->sole();
        self::assertSame($exportId, $audit->record_id);
        self::assertSame($this->accounts['reviewer'], $audit->actor_customer_account_id);
        self::assertSame(self::OWNER, $audit->company_id);
        self::assertSame(['list' => 'approval-log', 'format' => 'csv', 'row_count' => 2], json_decode((string) $audit->metadata, true));

        $actions = collect($this->getJson('/api/v1/projects/'.self::PROJECT.'/activity')->assertOk()->json('data.items'))->pluck('action')->all();
        self::assertContains('design.export.approval-log', $actions);
        self::assertContains('design.export.comments', $actions);
        self::assertContains('design.export.review-times', $actions);
    }

    public function test_exports_are_refused_for_outsiders_and_malformed_records(): void
    {
        Passport::actingAs($this->users['outsider']);
        $this->postJson('/api/v1/projects/'.self::PROJECT.'/design/exports', ['list' => 'drawings', 'format' => 'csv', 'rowCount' => 1])
            ->assertNotFound();

        Passport::actingAs($this->users['reviewer']);
        foreach ([
            ['list' => 'drawings', 'format' => 'csv', 'rowCount' => 1, 'extra' => true],
            ['list' => 'bids', 'format' => 'csv', 'rowCount' => 1],
            ['list' => 'drawings', 'format' => 'print', 'rowCount' => 1],
            ['list' => 'approval-log', 'format' => 'print', 'rowCount' => 1],
            ['list' => 'drawings', 'format' => 'pdf', 'rowCount' => 1],
            ['list' => 'drawings', 'format' => 'csv', 'rowCount' => -1],
            ['list' => 'drawings', 'format' => 'csv', 'rowCount' => '3'],
            ['list' => 'drawings', 'format' => 'csv'],
        ] as $body) {
            $this->postJson('/api/v1/projects/'.self::PROJECT.'/design/exports', $body)->assertUnprocessable();
        }
        self::assertSame(0, DB::table('design_audits')->where('action', 'like', 'design.export.%')->count());
    }

    public function test_search_finds_only_what_the_reader_can_already_see(): void
    {
        $path = '/api/v1/projects/'.self::PROJECT.'/design/search';

        Passport::actingAs($this->users['reviewer']);
        $this->getJson($path.'?q=s-10')
            ->assertOk()
            ->assertJsonPath('data.query', 's-10')
            ->assertJsonPath('data.drawings.available', true)
            ->assertJsonCount(2, 'data.drawings.items')
            ->assertJsonPath('data.drawings.more', false)
            ->assertJsonPath('data.transmittals.available', true);
        $this->getJson($path.'?q='.urlencode('  ba-tr  '))
            ->assertOk()
            ->assertJsonPath('data.query', 'ba-tr')
            ->assertJsonCount(0, 'data.drawings.items')
            ->assertJsonCount(1, 'data.transmittals.items')
            ->assertJsonPath('data.transmittals.items.0.issueNumber', 'BA-TR-0001');

        Passport::actingAs($this->users['structural']);
        $numbers = collect($this->getJson($path.'?q=-10')->assertOk()->json('data.drawings.items'))->pluck('drawingNumber')->sort()->values()->all();
        self::assertSame(['S-101', 'S-102'], $numbers, 'the architectural drawing A-101 stays hidden');

        foreach (['?q=a', '?q='.str_repeat('x', 101), '', '?q=s-1&extra=1'] as $query) {
            $this->getJson($path.$query)->assertUnprocessable();
        }

        Passport::actingAs($this->users['outsider']);
        $this->getJson($path.'?q=s-10')->assertNotFound();
    }

    public function test_an_activity_log_download_is_recorded_under_the_project_phase_for_readers_only(): void
    {
        Passport::actingAs($this->users['engineer']);
        $this->postJson('/api/v1/projects/'.self::PROJECT.'/exports', ['list' => 'activity-log', 'rowCount' => 1])->assertNotFound();

        Passport::actingAs($this->users['reviewer']);
        foreach ([
            ['list' => 'activity-log', 'rowCount' => 1, 'extra' => true],
            ['list' => 'drawings', 'rowCount' => 1],
            ['list' => 'activity-log', 'rowCount' => -1],
            ['list' => 'activity-log', 'rowCount' => 1, 'phase' => 'bids'],
            ['list' => 'activity-log'],
        ] as $body) {
            $this->postJson('/api/v1/projects/'.self::PROJECT.'/exports', $body)->assertUnprocessable();
        }
        self::assertSame(0, DB::table('project_export_audits')->count());

        $exportId = $this->postJson('/api/v1/projects/'.self::PROJECT.'/exports', ['list' => 'activity-log', 'rowCount' => 7, 'phase' => 'design'])
            ->assertCreated()
            ->json('data.exportId');
        $audit = DB::table('project_export_audits')->sole();
        self::assertSame($exportId, $audit->record_id);
        self::assertSame('project', $audit->phase);
        self::assertSame('project.export.activity-log', $audit->action);
        self::assertEquals(['list' => 'activity-log', 'format' => 'csv', 'row_count' => 7, 'filter' => ['phase' => 'design']], json_decode((string) $audit->metadata, true));

        $project = collect($this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=project')->assertOk()->json('data.items'));
        self::assertSame(['project.export.activity-log'], $project->pluck('action')->unique()->values()->all());
        self::assertSame('project', $project->first()['phase']);
        $design = collect($this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=design')->assertOk()->json('data.items'));
        self::assertNotContains('project.export.activity-log', $design->pluck('action')->all());
    }

    public function test_a_payment_ledger_download_is_recorded_under_payments_for_contract_readers_only(): void
    {
        $contractId = '89000000-0000-0000-0000-000000000001';
        Schema::disableForeignKeyConstraints();
        DB::table('contracts')->insert([
            'id' => $contractId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONSULTANT,
            'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available',
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Schema::enableForeignKeyConstraints();
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts['reviewer'], 'company_id' => self::OWNER,
            'role_id' => 'execution-resident-engineer', 'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $this->accounts['reviewer'], 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        $path = '/api/v1/projects/'.self::PROJECT.'/exports';

        Passport::actingAs($this->users['engineer']);
        $this->postJson($path, ['list' => 'payment-ledger', 'rowCount' => 1, 'contractId' => $contractId])->assertNotFound();

        Passport::actingAs($this->users['reviewer']);
        $this->postJson($path, ['list' => 'payment-ledger', 'rowCount' => 1, 'contractId' => (string) Str::uuid()])->assertNotFound();
        foreach ([
            ['list' => 'payment-ledger', 'rowCount' => 1],
            ['list' => 'payment-ledger', 'rowCount' => 1, 'contractId' => 'nope'],
            ['list' => 'payment-ledger', 'rowCount' => 1, 'contractId' => $contractId, 'phase' => 'payments'],
            ['list' => 'activity-log', 'rowCount' => 1, 'contractId' => $contractId],
        ] as $body) {
            $this->postJson($path, $body)->assertUnprocessable();
        }
        self::assertSame(0, DB::table('project_export_audits')->count());

        $this->postJson($path, ['list' => 'payment-ledger', 'rowCount' => 2, 'contractId' => $contractId])->assertCreated();
        $audit = DB::table('project_export_audits')->sole();
        self::assertSame('payments', $audit->phase);
        self::assertSame('payments.export.payment-ledger', $audit->action);
        self::assertSame($contractId, $audit->contract_id);

        $payments = $this->getJson('/api/v1/projects/'.self::PROJECT.'/activity?phase=payments')->assertOk();
        $payments->assertJsonPath('data.items.0.action', 'payments.export.payment-ledger')
            ->assertJsonPath('data.items.0.phase', 'payments')
            ->assertJsonPath('data.items.0.contractId', $contractId);

        // The accounting file (gap plan step 1) follows the same reader rule and is logged under its own name.
        Passport::actingAs($this->users['engineer']);
        $this->postJson($path, ['list' => 'payment-accounting', 'rowCount' => 1, 'contractId' => $contractId])->assertNotFound();
        Passport::actingAs($this->users['reviewer']);
        $this->postJson($path, ['list' => 'payment-accounting', 'rowCount' => 1])->assertUnprocessable();
        $this->postJson($path, ['list' => 'payment-accounting', 'rowCount' => 3, 'contractId' => $contractId])->assertCreated();
        self::assertSame(2, DB::table('project_export_audits')->count());
        self::assertSame(1, DB::table('project_export_audits')->where('action', 'payments.export.payment-accounting')->where('contract_id', $contractId)->count());
    }

    /** @param list<string>|null $disciplines */
    private function grant(string $key, ?array $disciplines): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $this->accounts[$key],
            'company_id' => self::OWNER,
            'role_id' => 'owner-technical-reviewer',
            'permission_ids' => ['design.workspace.read'],
            'context' => $disciplines === null ? [] : ['phase' => 'Design', 'designDisciplines' => $disciplines],
            'restrictions' => $disciplines === null
                ? ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                : ['recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $this->accounts['reviewer'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }

    /** @return array{drawing:string,revision:string|null,discipline:string} */
    private function drawing(string $discipline, string $number, ?string $status, string $at = '2026-12-01 08:00:00'): array
    {
        $id = (string) Str::uuid();
        DB::table('design_drawings')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'discipline' => $discipline, 'drawing_number' => $number,
            'drawing_number_normalized' => $number, 'title' => $number, 'drawing_type' => 'plan', 'status' => 'registered',
            'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('a', 64),
            'registered_by_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1, 'business_revision' => 1,
            'registered_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        $drawing = ['drawing' => $id, 'revision' => null, 'discipline' => $discipline];

        return $status === null ? $drawing : $this->revision($drawing, $discipline, $status, $at);
    }

    /**
     * @param  array{drawing:string,revision:string|null,discipline:string}  $drawing
     * @return array{drawing:string,revision:string,discipline:string}
     */
    private function revision(array $drawing, string $discipline, string $status, string $at): array
    {
        $id = (string) Str::uuid();
        DB::table('design_drawing_revisions')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'], 'discipline' => $discipline,
            'revision_code' => 'P'.substr($id, 0, 4), 'revision_code_normalized' => 'P'.substr($id, 0, 4),
            'file_version_id' => (string) Str::uuid(), 'evidence_ref' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $this->accounts['engineer'], 'uploader_company_id' => self::CONSULTANT,
            'status' => $status, 'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(),
            'command_fingerprint' => str_repeat('b', 64), 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);

        return ['drawing' => $drawing['drawing'], 'revision' => $id, 'discipline' => $discipline];
    }

    /** @param list<array{drawing:string,revision:string|null,discipline:string}> $drawings */
    private function transmittal(array $drawings, string $receivedAt): void
    {
        $id = (string) Str::uuid();
        DB::table('design_transmittals')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT, 'recipient_company_id' => self::OWNER,
            'created_by_customer_account_id' => $this->accounts['engineer'],
            'included_revision_snapshot' => json_encode(array_map(static fn (array $d): array => [
                'revision_id' => $d['revision'], 'drawing_id' => $d['drawing'], 'discipline' => $d['discipline'], 'revision_code' => 'P01',
            ], $drawings), JSON_THROW_ON_ERROR),
            'status' => 'sent', 'issue_number' => 'BA-TR-0001', 'sent_at' => $receivedAt, 'create_command_id' => (string) Str::uuid(),
            'create_command_fingerprint' => str_repeat('d', 64), 'record_version' => 2, 'business_revision' => 2,
            'created_at' => $receivedAt, 'updated_at' => $receivedAt,
        ]);
        DB::table('design_transmittal_receipts')->insert([
            'id' => (string) Str::uuid(), 'transmittal_id' => $id, 'owner_company_id' => self::OWNER,
            'received_by_customer_account_id' => $this->accounts['reviewer'], 'source_business_version' => 2,
            'received_at' => $receivedAt, 'status' => 'received', 'record_version' => 1, 'created_at' => $receivedAt, 'updated_at' => $receivedAt,
        ]);
    }

    /** @param array{drawing:string,revision:string|null,discipline:string} $drawing */
    private function ceoDecision(array $drawing, string $decision, ?string $reason, string $at): void
    {
        DB::table('design_revision_ceo_decisions')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'], 'revision_id' => $drawing['revision'],
            'owner_company_id' => self::OWNER, 'technical_signer_customer_account_id' => $this->accounts['reviewer'],
            'decided_by_customer_account_id' => $this->accounts['reviewer'], 'decision' => $decision, 'reason' => $reason, 'source_business_version' => 3,
            'result_record_version' => 4, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('e', 64),
            'result' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR), 'decided_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
