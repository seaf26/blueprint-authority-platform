<?php

namespace Tests\Feature\Notifications;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\ProjectNotifications\Mail\DailyDigestMail;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Stitch daily digest; owner decision 2026-12-06: opt-in, counts and titles only, 08:00 project time, never empty. */
final class DailyDigestTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT = '74000000-0000-0000-0000-000000000001';

    private const OWNER = '54000000-0000-0000-0000-000000000001';

    private const CONSULTANT = '54000000-0000-0000-0000-000000000002';

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-06 05:30:00'); // 07:30 in Cairo
        foreach ([self::OWNER => ['Nile', 'Owner'], self::CONSULTANT => ['Delta', 'Consultant']] as $id => [$label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Digest Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:digest:v1'],
        ]);
        DB::table('design_appointments')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT, 'source_agreement_ref' => 'fixture:agreement',
            'source_ref' => 'fixture:appointment', 'effective_from' => now()->subDay(), 'effective_until' => now()->addDays(5), 'status' => 'active',
            'authorised_role_ids' => json_encode(['consultant-discipline-engineer'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->person('engineer', self::CONSULTANT, 'consultant-discipline-engineer', ['design.workspace.read', 'design.comment.respond', 'project.read']);
        $this->person('reviewer', self::OWNER, 'owner-technical-reviewer', ['design.workspace.read', 'project.read']);
        $this->person('ceo', self::OWNER, 'owner-ceo', ['design.workspace.read', 'project.read']);

        Schema::disableForeignKeyConstraints();
        $drawing = (string) Str::uuid();
        $revision = (string) Str::uuid();
        $comment = (string) Str::uuid();
        $at = '2026-12-05 12:00:00';
        DB::table('design_drawings')->insert([
            'id' => $drawing, 'project_id' => self::PROJECT, 'discipline' => 'structural', 'drawing_number' => 'S-101', 'drawing_number_normalized' => 'S-101',
            'title' => 'Secret core layout', 'drawing_type' => 'plan', 'status' => 'registered', 'command_id' => (string) Str::uuid(),
            'command_fingerprint' => str_repeat('a', 64), 'registered_by_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1,
            'business_revision' => 1, 'registered_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_drawing_revisions')->insert([
            'id' => $revision, 'project_id' => self::PROJECT, 'drawing_id' => $drawing, 'discipline' => 'structural', 'revision_code' => 'P01',
            'revision_code_normalized' => 'P01', 'file_version_id' => (string) Str::uuid(), 'evidence_ref' => json_encode(['synthetic' => true], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => $this->accounts['engineer'], 'uploader_company_id' => self::CONSULTANT, 'status' => 'under-review',
            'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => str_repeat('b', 64),
            'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('design_comments')->insert([
            'id' => $comment, 'project_id' => self::PROJECT, 'drawing_id' => $drawing, 'revision_id' => $revision, 'discipline' => 'structural',
            'classification' => 'major', 'text' => 'Confidential: the core wall is too thin.', 'state' => 'open',
            'author_customer_account_id' => $this->accounts['reviewer'], 'assigned_reviewer_customer_account_id' => $this->accounts['reviewer'],
            'assigned_engineer_customer_account_id' => $this->accounts['engineer'], 'record_version' => 1, 'business_revision' => 1,
            'create_command_id' => (string) Str::uuid(), 'create_command_fingerprint' => str_repeat('d', 64), 'recorded_at' => $at,
            'created_at' => $at, 'updated_at' => $at,
        ]);
        Schema::enableForeignKeyConstraints();
        DB::table('project_notifications')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'recipient_customer_account_id' => $this->accounts['engineer'],
            'source_type' => 'design.comment.assignment', 'source_record_id' => $comment, 'source_business_version' => 1,
            'source_event_id' => (string) Str::uuid(), 'dedupe_key' => str_repeat('f', 64), 'read_at' => null,
            'occurred_at' => '2026-12-06 03:00:00', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_each_person_turns_the_digest_on_for_themselves(): void
    {
        Passport::actingAs($this->users['engineer']);
        $this->getJson('/api/v1/me/daily-digest')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data', ['enabled' => false, 'record_version' => 0, 'email_on_file' => true, 'send_hour' => 8]);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => true, 'expected_record_version' => 0])->assertOk()
            ->assertJsonPath('data.enabled', true)->assertJsonPath('data.record_version', 1);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => false, 'expected_record_version' => 0])->assertStatus(409);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => true, 'expected_record_version' => 1])->assertOk()->assertJsonPath('data.record_version', 1);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => 'yes', 'expected_record_version' => 1])->assertStatus(422);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => true, 'expected_record_version' => 1, 'email' => 'x@example.test'])->assertStatus(422);

        // Another person's switch is untouched.
        Passport::actingAs($this->users['ceo']);
        $this->getJson('/api/v1/me/daily-digest')->assertOk()->assertJsonPath('data.enabled', false);
    }

    public function test_the_digest_goes_once_a_day_after_eight_and_never_when_empty(): void
    {
        Mail::fake();
        $this->enable('engineer');
        $this->enable('reviewer');

        $this->artisan('notifications:send-daily-digests')->assertSuccessful();
        Mail::assertNothingQueued();
        self::assertSame(0, DB::table('daily_digest_deliveries')->count());

        Carbon::setTestNow('2026-12-06 06:15:00'); // 08:15 in Cairo
        $this->artisan('notifications:send-daily-digests')->assertSuccessful();
        $this->artisan('notifications:send-daily-digests')->assertSuccessful();
        Mail::assertQueuedCount(1);
        Mail::assertQueued(DailyDigestMail::class, function (DailyDigestMail $mail): bool {
            $html = $mail->render();

            return $mail->hasTo($this->users['engineer']->email)
                && $mail->newItems === [['code' => 'design-comment-assigned', 'count' => 1, 'en' => 'A Design comment was assigned to you.', 'ar' => 'تم إسناد تعليق تصميم إليك.']]
                && $mail->waiting === ['comments_to_answer' => 1, 'comments_to_close' => 0, 'reviews_waiting' => 0, 'ceo_decisions' => 0]
                && str_contains($html, 'Comments waiting for your reply: 1')
                && str_contains($html, 'ملاحظات تنتظر ردك: ١')
                && str_contains($html, '/dashboard/projects/'.self::PROJECT)
                && ! str_contains($html, 'Confidential') && ! str_contains($html, 'Secret core') && ! str_contains($html, 'S-101');
        });
        self::assertSame('empty', DB::table('daily_digest_deliveries')->where('customer_account_id', $this->accounts['reviewer'])->value('status'));
        self::assertFalse(DB::table('daily_digest_deliveries')->where('customer_account_id', $this->accounts['ceo'])->exists());

        // Next morning: the notification was already summarised, the comment is still waiting.
        Carbon::setTestNow('2026-12-07 06:15:00');
        $this->artisan('notifications:send-daily-digests')->assertSuccessful();
        Mail::assertQueuedCount(2);
        Mail::assertQueued(DailyDigestMail::class, static fn (DailyDigestMail $mail): bool => $mail->localDate === '2026-12-07' && $mail->newItems === []
            && $mail->waiting['comments_to_answer'] === 1);
    }

    public function test_turning_it_off_stops_the_next_digest(): void
    {
        Mail::fake();
        $this->enable('engineer');
        Passport::actingAs($this->users['engineer']);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => false, 'expected_record_version' => 1])->assertOk();
        Carbon::setTestNow('2026-12-06 06:15:00');
        $this->artisan('notifications:send-daily-digests')->assertSuccessful();
        Mail::assertNothingQueued();
    }

    private function enable(string $key): void
    {
        Passport::actingAs($this->users[$key]);
        $this->putJson('/api/v1/me/daily-digest', ['enabled' => true, 'expected_record_version' => 0])->assertOk();
    }

    /** @param list<string> $permissions */
    private function person(string $key, string $companyId, string $role, array $permissions): void
    {
        $user = User::factory()->create(['email' => $key.'@digest.example.test']);
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        $this->accounts[$key] = $accountId;
        $this->users[$key] = $user;
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role, 'permission_ids' => $permissions,
            'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(5), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active',
        ]);
    }
}
