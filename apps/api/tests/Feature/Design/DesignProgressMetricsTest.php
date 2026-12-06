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

/** Stitch diagram M6/M7 design numbers: counted only over the disciplines the caller can read. */
final class DesignProgressMetricsTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '58000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '58000000-0000-0000-0000-000000000002';

    private const PROJECT = '78000000-0000-0000-0000-000000000001';

    private string $keyPath;

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-06 10:00:00');
        $this->keyPath = sys_get_temp_dir().'/passport-design-metrics-'.bin2hex(random_bytes(8));
        mkdir($this->keyPath, 0700, true);
        Passport::loadKeysFrom($this->keyPath);
        Artisan::call('passport:keys');

        Company::query()->create(['id' => self::OWNER, 'label' => 'Nile Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Delta Design', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $n = 0;
        foreach (['reviewer' => self::OWNER, 'structural' => self::OWNER, 'outsider' => self::OWNER, 'engineer' => self::CONSULTANT] as $key => $company) {
            $n++;
            $this->accounts[$key] = sprintf('68000000-0000-0000-0000-%012d', $n);
            $this->users[$key] = User::factory()->create();
            CustomerAccount::query()->create(['id' => $this->accounts[$key], 'company_id' => $company, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $this->accounts[$key], 'user_id' => $this->users[$key]->id]);
        }
        Project::query()->create([
            'id' => self::PROJECT,
            'label' => 'Metrics Project',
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
        // Structural: approved, waiting for the CEO, rejected, submitted, registered only.
        $s1 = $this->drawing('structural', 'S-101', 'approved');
        $this->drawing('structural', 'S-102', 'pending-ceo-approval');
        $this->drawing('structural', 'S-103', 'rejected');
        $s4 = $this->drawing('structural', 'S-104', 'draft');
        $this->submission($s4, '2026-12-05 08:00:00');
        $this->drawing('structural', 'S-105', null);
        // Architectural: an older revision superseded, the current one under review.
        $a1 = $this->drawing('architectural', 'A-101', 'superseded', '2026-12-01 09:00:00');
        $this->revision($a1, 'architectural', 'under-review', '2026-12-02 09:00:00');

        // S-101 was received on 1 Dec 09:00 and approved by the CEO on 4 Dec 09:00: three days.
        $this->transmittal([$s1], '2026-12-01 09:00:00');
        $this->ceoDecision($s1, '2026-12-04 09:00:00');

        $this->comment($s1, 'structural', 'major', 'open');
        $this->comment($s1, 'structural', 'minor', 'responded');
        $this->comment($s1, 'structural', 'minor', 'closed');
        $this->comment($a1, 'architectural', 'minor', 'open');
        Schema::enableForeignKeyConstraints();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->keyPath);
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_numbers_cover_every_readable_discipline_with_review_days_from_receipt_to_ceo_decision(): void
    {
        Passport::actingAs($this->users['reviewer']);
        $response = $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/metrics')
            ->assertOk()
            ->assertJsonPath('data.projectId', self::PROJECT)
            ->assertJsonPath('data.totals.disciplines', 5)
            ->assertJsonPath('data.totals.drawings', 6)
            ->assertJsonPath('data.totals.approved', 1)
            ->assertJsonPath('data.totals.inReview', 3)
            ->assertJsonPath('data.totals.awaitingCeo', 1)
            ->assertJsonPath('data.totals.needsResubmission', 1)
            ->assertJsonPath('data.totals.inProgress', 1)
            ->assertJsonPath('data.totals.approvedPercent', 16)
            ->assertJsonPath('data.totals.openComments', 3)
            ->assertJsonPath('data.totals.openMajorComments', 1)
            ->assertJsonPath('data.totals.decidedReviews', 1)
            ->assertJsonPath('data.totals.averageReviewDays', 3)
            ->assertJsonPath('data.totals.lastSubmissionAt', '2026-12-05T08:00:00.000000Z');

        $byDiscipline = collect($response->json('data.disciplines'))->keyBy('discipline');
        self::assertSame(['architectural', 'structural', 'mep', 'low-current', 'civil'], $byDiscipline->keys()->all());
        self::assertSame(5, $byDiscipline['structural']['drawings']);
        self::assertSame(20, $byDiscipline['structural']['approvedPercent']);
        self::assertSame(1, $byDiscipline['architectural']['inReview']);
        self::assertSame(0, $byDiscipline['architectural']['approved']);
        self::assertNull($byDiscipline['mep']['approvedPercent'], 'no drawings means no percentage, not zero');
        self::assertNull($byDiscipline['mep']['averageReviewDays']);
    }

    public function test_a_discipline_limited_reader_only_counts_its_disciplines_and_outsiders_get_not_found(): void
    {
        Passport::actingAs($this->users['structural']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/metrics')
            ->assertOk()
            ->assertJsonPath('data.totals.disciplines', 1)
            ->assertJsonPath('data.totals.drawings', 5)
            ->assertJsonPath('data.totals.openComments', 2)
            ->assertJsonCount(1, 'data.disciplines')
            ->assertJsonPath('data.disciplines.0.discipline', 'structural');

        Passport::actingAs($this->users['outsider']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/metrics')->assertNotFound();

        Passport::actingAs($this->users['engineer']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/design/metrics')->assertNotFound();

        Passport::actingAs($this->users['reviewer']);
        $this->getJson('/api/v1/projects/78000000-0000-0000-0000-000000000099/design/metrics')->assertNotFound();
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

    /** @param array{drawing:string,revision:string|null,discipline:string} $drawing */
    private function submission(array $drawing, string $at): void
    {
        DB::table('design_drawing_submissions')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'],
            'revision_id' => $drawing['revision'], 'file_version_id' => (string) Str::uuid(), 'business_version' => 1,
            'expected_concurrency_version' => 1, 'submitted_by_customer_account_id' => $this->accounts['engineer'],
            'company_id' => self::CONSULTANT, 'role_reference' => 'consultant-discipline-engineer', 'command_id' => (string) Str::uuid(),
            'command_fingerprint' => str_repeat('c', 64), 'result_id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(),
            'submitted_at' => $at,
        ]);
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
    private function ceoDecision(array $drawing, string $at): void
    {
        DB::table('design_revision_ceo_decisions')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'], 'revision_id' => $drawing['revision'],
            'owner_company_id' => self::OWNER, 'technical_signer_customer_account_id' => $this->accounts['reviewer'],
            'decided_by_customer_account_id' => $this->accounts['reviewer'], 'decision' => 'approve', 'source_business_version' => 3,
            'result_record_version' => 4, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('e', 64),
            'result' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR), 'decided_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @param array{drawing:string,revision:string|null,discipline:string} $drawing */
    private function comment(array $drawing, string $discipline, string $classification, string $state): void
    {
        DB::table('design_comments')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'drawing_id' => $drawing['drawing'], 'revision_id' => $drawing['revision'],
            'discipline' => $discipline, 'classification' => $classification, 'text' => 'Synthetic comment', 'state' => $state,
            'author_customer_account_id' => $this->accounts['reviewer'], 'assigned_reviewer_customer_account_id' => $this->accounts['reviewer'],
            'assigned_engineer_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1, 'business_revision' => 1,
            'create_command_id' => (string) Str::uuid(), 'create_command_fingerprint' => str_repeat('f', 64),
            'recorded_at' => '2026-12-03 09:00:00', 'created_at' => '2026-12-03 09:00:00', 'updated_at' => '2026-12-03 09:00:00',
        ]);
    }
}
