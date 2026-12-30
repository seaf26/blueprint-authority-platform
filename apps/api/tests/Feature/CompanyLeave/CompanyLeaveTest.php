<?php

namespace Tests\Feature\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 377: leave. Who must not read a reason, who must not answer, and that no number of days comes from the app. */
final class CompanyLeaveTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '77000000-0000-0000-0000-000000000001';

    private const OWNER = '77000000-0000-0000-0000-000000000002';

    private const PROJECT = '77000000-0000-0000-0000-000000000004';

    private const PATH = '/api/v1/company/leave';

    private const ATTENDANCE = '/api/v1/company/attendance';

    /** A Sunday. The Friday of its week is the 18th. */
    private const TODAY = '2026-12-13';

    private const REASON = 'Synthetic knee operation';

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,string> */
    private array $people = [];

    private string $contract;

    protected function setUp(): void
    {
        parent::setUp();
        $this->clock('09:00');
        foreach ([self::CONTRACTOR => 'Contractor', self::OWNER => 'Owner'] as $id => $type) {
            Company::query()->create(['id' => $id, 'label' => 'Synthetic '.$type, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Nile Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => [],
        ]);
        $this->contract = (string) Str::uuid();
        DB::table('contracts')->insert([
            'id' => $this->contract, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR,
            'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->member('admin', self::CONTRACTOR, ['COMPANY_ADMINISTRATOR']);
        foreach (['hr', 'director', 'manager', 'dina', 'heba', 'omar'] as $who) {
            $this->member($who, self::CONTRACTOR);
        }
        $this->member('owner-hr', self::OWNER);
        $this->member('owner-ceo', self::OWNER);
        $this->grant('hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION]);
        $this->grant('owner-hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION]);
        $this->grant('owner-ceo', 'owner-ceo', ['project.read']);
        $this->grant('director', 'contractor-director', ['contract.read'], self::PROJECT);
        $this->grant('manager', 'contractor-site-manager', ['contract.read'], self::PROJECT);
        $this->grant('dina', 'contractor-site-engineer', ['contract.read'], self::PROJECT);
        foreach ([self::CONTRACTOR, self::OWNER] as $company) {
            DB::table('company_hr_settings')->insert(['company_id' => $company, 'enabled' => true, 'record_version' => 1, 'changed_by_account_id' => $this->accounts['admin'], 'created_at' => now(), 'updated_at' => now()]);
        }
        foreach (['hr' => null, 'director' => null, 'manager' => self::PROJECT, 'dina' => self::PROJECT, 'heba' => self::PROJECT] as $who => $project) {
            $this->person($who, $project);
        }
        $this->person('omar', null, '2026-06-01');
        $this->person('owner-hr', null, '2020-01-01', self::OWNER);
    }

    public function test_the_app_supplies_no_type_and_no_number_and_a_type_counts_only_after_a_director_confirmed_it(): void
    {
        $this->assertSame(0, DB::table('company_leave_types')->count());
        $this->as('dina')->getJson(self::PATH)->assertOk()->assertJsonPath('data.me.years.0.types', [])->assertJsonPath('data.me.managers', ['manager']);
        foreach (['dina', 'manager', 'admin', 'owner-hr'] as $who) {
            $this->as($who)->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type()])->assertStatus($who === 'owner-hr' ? 200 : 404);
        }
        $this->as('director')->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type()])->assertForbidden();
        $entered = $this->as('hr')->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type()])->assertOk()
            ->assertJsonCount(1, 'data.types')->assertJsonPath('data.types.0.inForceId', null)->assertJsonPath('data.types.0.entries.0.state', 'waiting');
        $type = $entered->json('data.types.0.id');
        $entry = $entered->json('data.types.0.entries.0.id');
        $this->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type()])->assertConflict()->assertJsonPath('error.code', 'SAME_NAME');
        $this->ask('dina', $type, '2026-12-20', '2026-12-21')->assertConflict()->assertJsonPath('error.code', 'TYPE_NOT_OFFERED');
        $this->assertSame(['leave-type-waiting'], $this->bell('director'));
        foreach (['hr' => 403, 'dina' => 404, 'owner-ceo' => 404] as $who => $status) {
            $this->as($who)->postJson(self::PATH.'/types/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertStatus($status);
        }
        $this->as('director')->postJson(self::PATH.'/types/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertOk()->assertJsonPath('data.types.0.inForceId', $entry);
        $this->assertSame([], $this->bell('director'));
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.left', 20);

        // A new entry changes nothing until it is confirmed; the year it starts decides what it changes.
        $this->as('hr')->postJson(self::PATH.'/types', ['typeId' => $type, 'type' => $this->type(['daysPerYear' => 25, 'fromYear' => 2027])])->assertOk();
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.*.types.0.left', [20, 20]);
        $second = DB::table('company_leave_type_versions')->where('state', 'waiting')->where('company_id', self::CONTRACTOR)->value('id');
        $this->as('director')->postJson(self::PATH.'/types/versions/'.$second.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertOk();
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.*.types.0.left', [20, 25]);

        // Whoever entered it cannot confirm it, whatever roles they hold.
        $this->grant('hr', 'contractor-director', ['contract.read'], self::PROJECT);
        $this->as('hr')->postJson(self::PATH.'/types', ['typeId' => $type, 'type' => $this->type(['daysPerYear' => 99])])->assertOk();
        $own = DB::table('company_leave_type_versions')->where('state', 'waiting')->where('company_id', self::CONTRACTOR)->value('id');
        $this->postJson(self::PATH.'/types/versions/'.$own.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertForbidden()->assertJsonPath('error.code', 'OWN_LEAVE');

        foreach ([['daysPerYear' => 0], ['daysPerYear' => 367], ['daysPerYear' => 2.5], ['nameEn' => ' ', 'nameAr' => null], ['uncountedWeekdays' => [7]], ['uncountedWeekdays' => [5, 5]], ['uncountedWeekdays' => [0, 1, 2, 3, 4, 5, 6]], ['fromYear' => 2030]] as $bad) {
            $this->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type(['nameEn' => 'Other', ...$bad])])->assertUnprocessable();
        }
    }

    public function test_a_request_goes_to_the_manager_then_hr_and_shows_in_attendance_by_itself(): void
    {
        $type = $this->confirmedType(['uncountedWeekdays' => [5]]);
        $this->task('Check the rebar of column C4', '2026-12-17');
        $this->task('After the leave', '2026-12-22');
        // Thursday to Sunday with Friday not counted: three days.
        $id = $this->ask('dina', $type, '2026-12-17', '2026-12-20', ['coverPersonId' => $this->people['omar']])->assertOk()
            ->assertJsonPath('data.days', 3)->assertJsonPath('data.waitsFor', ['manager'])->assertJsonPath('data.reason', self::REASON)->json('data.id');
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.waiting', 3)->assertJsonPath('data.me.years.0.types.0.left', 20);
        $this->assertSame(['leave-to-agree'], $this->bell('manager'));
        $this->assertSame([], $this->bell('hr'));
        $this->assertSame([], $this->bell('omar'));

        $path = self::PATH.'/requests/'.$id;
        $this->as('manager')->getJson($path)->assertOk()->assertJsonPath('data.tasks.*.title', ['Check the rebar of column C4'])->assertJsonPath('data.mayAgree', true)->assertJsonPath('data.mayConfirm', false);
        $this->postJson($path.'/commands:agree', ['coverPersonId' => null, 'uncoveredSeen' => false, 'recordVersion' => 1])->assertConflict()->assertJsonPath('error.code', 'TASKS_NOT_COVERED');
        $this->postJson($path.'/commands:agree', ['coverPersonId' => $this->people['dina'], 'uncoveredSeen' => true, 'recordVersion' => 1])->assertUnprocessable();
        $this->postJson($path.'/commands:confirm', ['days' => 3, 'note' => null, 'recordVersion' => 1])->assertConflict();
        $this->postJson($path.'/commands:agree', ['coverPersonId' => $this->people['heba'], 'uncoveredSeen' => false, 'recordVersion' => 2])->assertConflict();
        $this->agree('manager', $id, 1, 'heba')->assertOk()->assertJsonPath('data.state', 'agreed')->assertJsonPath('data.cover.nameEn', 'heba');
        $this->agree('manager', $id, 2, 'heba')->assertConflict();
        // Agreed is not approved: attendance, and the person who will cover, hear nothing yet.
        $this->assertSame([], $this->bell('heba'));
        $this->assertSame(['leave-to-confirm'], $this->bell('hr'));

        $this->as('manager')->postJson($path.'/commands:confirm', ['days' => 3, 'note' => null, 'recordVersion' => 2])->assertForbidden();
        $this->as('hr')->postJson($path.'/commands:confirm', ['days' => 2, 'note' => null, 'recordVersion' => 2])->assertUnprocessable();
        $this->postJson($path.'/commands:confirm', ['days' => 5, 'note' => 'More', 'recordVersion' => 2])->assertUnprocessable();
        $this->postJson($path.'/commands:confirm', ['days' => 2, 'note' => 'Thursday is a holiday', 'recordVersion' => 2])->assertOk()->assertJsonPath('data.state', 'approved')->assertJsonPath('data.days', 2);
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.left', 18)->assertJsonPath('data.me.years.0.types.0.taken', 2)->assertJsonPath('data.me.years.0.types.0.waiting', 0);
        $this->assertSame(['leave-approved'], $this->bell('dina'));
        $this->assertSame(['leave-cover'], $this->bell('heba'));
        $this->as('heba')->getJson(self::PATH)->assertJsonPath('data.covering.0.tasks.*.title', ['Check the rebar of column C4'])->assertJsonPath('data.covering.0.person.nameEn', 'dina');
        $this->getJson($path)->assertNotFound();

        // On the day itself nobody marks dina, and the day closes.
        $this->clock('17:00', '2026-12-17');
        $day = self::ATTENDANCE.'/places/'.self::PROJECT.'/days/2026-12-17';
        $shown = collect($this->as('manager')->getJson($day)->assertOk()->json('data.people'))->keyBy('nameEn');
        $this->assertTrue($shown['dina']['onLeave']);
        $this->assertNull($shown['dina']['mark']);
        $this->assertFalse($shown['heba']['onLeave']);
        $present = fn (string $who): array => ['personId' => $this->people[$who], 'status' => 'present', 'cameAt' => '08:00', 'leftAt' => null, 'recordVersion' => 0, 'savedOnPhoneAt' => null];
        $version = $this->putJson($day.'/marks', ['marks' => [$present('manager')]])->assertOk()->json('data.recordVersion');
        $this->postJson($day.'/commands:close', ['recordVersion' => $version])->assertConflict();
        $this->putJson($day.'/marks', ['marks' => [$present('heba')]])->assertOk();
        $closed = collect($this->postJson($day.'/commands:close', ['recordVersion' => $version])->assertOk()->json('data.people'))->keyBy('nameEn');
        $this->assertSame(['leave', 'leave'], [$closed['dina']['mark']['status'], $closed['dina']['mark']['source']]);
        $this->as('dina')->getJson(self::ATTENDANCE.'/people/'.$this->people['dina'].'/months/2026-12')->assertOk()
            ->assertJsonPath('data.leave', [['first' => '2026-12-17', 'last' => '2026-12-20']])->assertJsonPath('data.days.0.mark.status', 'leave');
    }

    public function test_only_hr_and_the_person_read_the_type_the_reason_and_the_paper(): void
    {
        Storage::fake('local');
        $type = $this->confirmedType(['nameEn' => 'Sick leave', 'nameAr' => 'مرضية', 'asksPaper' => true]);
        $id = $this->ask('dina', $type, '2026-12-14', '2026-12-15')->assertOk()->json('data.id');
        $path = self::PATH.'/requests/'.$id;
        $paper = fn (): UploadedFile => UploadedFile::fake()->createWithContent('knee.pdf', "%PDF-1.4\nsynthetic health paper\n%%EOF");
        $this->as('manager')->post($path.'/paper', ['file' => $paper(), 'record_version' => '1'], ['Accept' => 'application/json'])->assertForbidden();
        $this->as('dina')->post($path.'/paper', ['file' => $paper(), 'record_version' => '1'], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.paper.name', 'knee.pdf');
        $stored = DB::table('company_leave_requests')->value('paper_id');
        $this->assertStringNotContainsString('synthetic health', (string) Storage::disk('local')->get('company-people/papers/'.$stored));

        foreach (['manager', 'director'] as $who) {
            if ($who === 'manager') {
                $shown = (string) $this->as($who)->getJson($path)->assertOk()->assertJsonPath('data.type', null)->assertJsonPath('data.balance', null)->assertJsonPath('data.countedDays', null)->assertJsonPath('data.history', [])->getContent();
            } else {
                $this->as($who)->getJson($path)->assertNotFound();
                $shown = '';
            }
            // The company's types themselves are no secret: everyone reads them beside their own days.
            $shown .= json_encode(collect($this->getJson(self::PATH)->assertOk()->json('data'))->except('me'), JSON_UNESCAPED_UNICODE).$this->getJson('/api/v1/me/notifications')->assertOk()->getContent();
            foreach ([self::REASON, 'Sick', 'knee', 'مرضية'] as $secret) {
                $this->assertStringNotContainsString($secret, $shown, $who);
            }
            $this->getJson($path.'/paper')->assertNotFound();
        }
        foreach (['heba', 'omar', 'admin', 'owner-hr', 'owner-ceo'] as $who) {
            $this->as($who)->getJson($path)->assertNotFound();
            $this->getJson($path.'/paper')->assertNotFound();
            $this->postJson($path.'/commands:agree', ['coverPersonId' => null, 'uncoveredSeen' => true, 'recordVersion' => 2])->assertNotFound();
            $this->postJson($path.'/commands:refuse', ['reason' => 'No', 'recordVersion' => 2])->assertNotFound();
            $this->getJson(self::PATH.'/people/'.$this->people['dina'])->assertNotFound();
            $overview = $this->getJson(self::PATH);
            $this->assertStringNotContainsString($id, (string) $overview->getContent(), $who);
        }
        $this->as('admin')->getJson(self::PATH)->assertNotFound();
        $this->as('dina')->getJson($path.'/paper')->assertOk()->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        $this->as('hr')->getJson($path)->assertOk()->assertJsonPath('data.reason', self::REASON)->assertJsonPath('data.type.nameEn', 'Sick leave')->assertJsonPath('data.mayAgree', false);
        $this->assertStringContainsString('synthetic health paper', (string) $this->get($path.'/paper')->assertOk()->getContent());
        $this->assertSame(2, DB::table('company_leave_history')->where('action', 'paper-opened')->count());

        // The reason HR gives for saying no may speak of health too: the manager is told no more than that.
        $this->agree('manager', $id, 2)->assertOk();
        $this->as('hr')->postJson($path.'/commands:refuse', ['reason' => 'The clinic paper is unreadable', 'recordVersion' => 3])->assertOk()->assertJsonPath('data.state', 'refused');
        $this->as('dina')->getJson($path)->assertJsonPath('data.answer', 'The clinic paper is unreadable');
        $this->assertStringNotContainsString('clinic', (string) $this->as('manager')->getJson($path)->assertOk()->getContent());
        foreach (['company_leave_requests', 'company_leave_history'] as $table) {
            foreach ([self::REASON, 'clinic'] as $secret) {
                $this->assertStringNotContainsString($secret, DB::table($table)->get()->toJson());
            }
        }
        $this->as('hr')->postJson($path.'/commands:remove-paper', ['recordVersion' => 4])->assertOk()->assertJsonPath('data.paper', null);
        Storage::disk('local')->assertMissing('company-people/papers/'.$stored);
    }

    public function test_nobody_answers_for_themselves_and_somebody_always_can(): void
    {
        $type = $this->confirmedType();
        // The Site Manager's own leave goes past them to a director.
        $id = $this->ask('manager', $type, '2026-12-20', '2026-12-21')->assertOk()->assertJsonPath('data.waitsFor', ['director'])->json('data.id');
        $this->agree('manager', $id, 1)->assertForbidden()->assertJsonPath('error.code', 'OWN_LEAVE');
        $this->agree('director', $id, 1)->assertOk();

        // The only director's leave is answered by HR, both steps.
        $id = $this->ask('director', $type, '2026-12-20', '2026-12-21')->assertOk()->assertJsonPath('data.waitsFor', ['hr'])->json('data.id');
        $this->agree('director', $id, 1)->assertForbidden();
        $this->agree('hr', $id, 1)->assertOk();
        $this->confirm('director', $id, 2, 2)->assertForbidden();
        $this->confirm('hr', $id, 2, 2)->assertOk();

        // The only HR Officer's leave is answered by a director, who sees the days but not the reason.
        $id = $this->ask('hr', $type, '2026-12-20', '2026-12-21')->assertOk()->json('data.id');
        $this->agree('hr', $id, 1)->assertForbidden();
        $this->agree('director', $id, 1)->assertOk();
        $this->confirm('hr', $id, 2, 2)->assertForbidden()->assertJsonPath('error.code', 'OWN_LEAVE');
        $shown = $this->as('director')->getJson(self::PATH.'/requests/'.$id)->assertOk()->assertJsonPath('data.mayConfirm', true)->assertJsonPath('data.balance.left', 20)->assertJsonPath('data.reason', null);
        $this->assertStringNotContainsString(self::REASON, (string) $shown->getContent());
        $this->confirm('director', $id, 2, 2)->assertOk();
        // HR does not correct their own days either; the director reaches the days of the HR Officer and nobody else.
        $this->days('hr', 'hr', $type, 'add', 5)->assertForbidden();
        $this->as('director')->getJson(self::PATH.'/people')->assertOk()->assertJsonPath('data.people.*.nameEn', ['hr']);
        $this->getJson(self::PATH.'/people/'.$this->people['dina'])->assertNotFound();
        $this->days('director', 'hr', $type, 'add', 1)->assertOk();
        $this->days('director', 'dina', $type, 'add', 1)->assertNotFound();

        // With a second HR Officer it is no longer the director's work.
        $this->grant('omar', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION]);
        $this->as('director')->getJson(self::PATH.'/people')->assertNotFound();
        $this->days('omar', 'hr', $type, 'add', -1)->assertOk();
        DB::table('scoped_access_grants')->where('customer_account_id', $this->accounts['omar'])->update(['status' => 'revoked', 'revoked_at' => now()]);

        // HR chooses another manager; a person cannot be their own. Whoever writes a request for someone does not agree to it.
        foreach (['dina', null] as $bad) {
            $this->as('hr')->putJson(self::PATH.'/people/'.$this->people['dina'].'/manager', ['managerId' => $bad === null ? (string) Str::uuid() : $this->people[$bad]])->assertUnprocessable();
        }
        $this->putJson(self::PATH.'/people/'.$this->people['dina'].'/manager', ['managerId' => $this->people['heba']])->assertOk()->assertJsonPath('data.managers', ['heba']);
        $id = $this->ask('dina', $type, '2026-12-20', '2026-12-21')->assertOk()->json('data.id');
        $this->agree('manager', $id, 1)->assertNotFound();
        $this->agree('heba', $id, 1)->assertOk();
        $this->as('hr')->putJson(self::PATH.'/people/'.$this->people['omar'].'/manager', ['managerId' => $this->people['hr']])->assertOk();
        $this->days('hr', 'omar', $type, 'set', 10)->assertOk();
        $id = $this->ask('hr', $type, '2026-12-20', '2026-12-21', [], 'omar')->assertOk()->assertJsonPath('data.waitsFor', ['director'])->assertJsonPath('data.enteredBy', 'hr')->json('data.id');
        $this->agree('hr', $id, 1)->assertForbidden();
        $this->agree('director', $id, 1)->assertOk();
        $this->ask('dina', $type, '2026-12-27', '2026-12-28', [], 'omar')->assertNotFound();

        // Nobody left who could answer: the request is not taken.
        DB::table('scoped_access_grants')->whereIn('role_id', ['contractor-director', 'contractor-site-manager'])->update(['status' => 'revoked']);
        $this->ask('hr', $type, '2026-12-27', '2026-12-28')->assertConflict()->assertJsonPath('error.code', 'NO_MANAGER');
    }

    public function test_days_are_never_guessed_never_used_twice_and_every_correction_keeps_its_reason(): void
    {
        $type = $this->confirmedType(['daysPerYear' => 5]);
        // Omar started in June. The app does not work out a part of the year.
        $this->as('omar')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.yearDays', null)->assertJsonPath('data.me.years.0.types.0.left', null)->assertJsonPath('data.me.years.1.types.0.left', 5);
        $id = $this->ask('omar', $type, '2026-12-14', '2026-12-15')->assertOk()->json('data.id');
        $this->agree('director', $id, 1)->assertOk();
        $this->confirm('hr', $id, 2, 2)->assertConflict()->assertJsonPath('error.code', 'DAYS_NOT_ENTERED');
        $this->days('hr', 'omar', $type, 'set', 3, 0, ' ')->assertUnprocessable();
        $this->days('hr', 'omar', $type, 'set', 2.3)->assertUnprocessable();
        $this->days('hr', 'omar', $type, 'set', 3)->assertOk()->assertJsonPath('data.types.0.left', 3)->assertJsonPath('data.types.0.lines.0.reason', 'Agreed with the adviser');
        // The same press twice counts once.
        $this->days('hr', 'omar', $type, 'add', 1, 1)->assertOk()->assertJsonPath('data.types.0.left', 4);
        $this->days('hr', 'omar', $type, 'add', 1, 1)->assertConflict();
        $this->days('hr', 'omar', $type, 'add', -2.5, 2)->assertOk()->assertJsonPath('data.types.0.left', 1.5)->assertJsonCount(3, 'data.types.0.lines');
        $this->confirm('hr', $id, 2, 2)->assertConflict()->assertJsonPath('error.code', 'NOT_ENOUGH_DAYS');
        $this->days('hr', 'omar', $type, 'add', 0.5, 3)->assertOk();
        $this->confirm('hr', $id, 2, 2)->assertOk();
        $this->as('omar')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.left', 0);
        $this->assertStringNotContainsString('adviser', DB::table('company_leave_day_entries')->get()->toJson());

        // Waiting days are held, dates cannot overlap, and one request stays in one year.
        $this->ask('dina', $type, '2026-12-20', '2026-12-23')->assertOk();
        $this->ask('dina', $type, '2026-12-23', '2026-12-24')->assertConflict()->assertJsonPath('error.code', 'OVERLAP');
        $this->ask('dina', $type, '2026-12-27', '2026-12-28')->assertConflict()->assertJsonPath('error.code', 'NOT_ENOUGH_DAYS');
        $this->ask('dina', $type, '2026-12-31', '2027-01-01')->assertConflict()->assertJsonPath('error.code', 'TWO_YEARS');
        $this->ask('dina', $type, '2027-01-03', '2027-01-07')->assertOk();
        $this->ask('dina', $type, '2026-11-11', '2026-11-11')->assertUnprocessable();
        $this->ask('dina', $type, '2026-12-24', '2026-12-23')->assertUnprocessable();
        // A year later nothing was carried over or dropped by the app: last year still says what was left.
        $this->clock('09:00', '2027-01-10');
        $this->as('hr')->getJson(self::PATH.'/people/'.$this->people['heba'].'?year=2026')->assertOk()->assertJsonPath('data.types.0.left', 5);
        $this->getJson(self::PATH.'/people/'.$this->people['heba'])->assertJsonPath('data.types.0.left', 5)->assertJsonPath('data.types.0.added', 0);
        $this->getJson(self::PATH.'/people?year=2024')->assertUnprocessable();

        // A type without a yearly amount has nothing to run out of, and no days to correct.
        $unlimited = $this->confirmedType(['nameEn' => 'Without pay', 'nameAr' => null, 'daysPerYear' => null]);
        $this->ask('heba', $unlimited, '2027-02-01', '2027-03-30')->assertOk()->assertJsonPath('data.days', 58)->assertJsonPath('data.balance.hasAmount', false);
        $this->days('hr', 'heba', $unlimited, 'add', 1, 0, 'x', 2027)->assertUnprocessable();
    }

    public function test_leave_is_called_off_ended_early_and_put_right_in_attendance(): void
    {
        $type = $this->confirmedType();
        // Ill last week: marked absent on Thursday, which is closed, and at work on Wednesday.
        $wednesday = self::ATTENDANCE.'/places/'.self::PROJECT.'/days/2026-12-09';
        $thursday = self::ATTENDANCE.'/places/'.self::PROJECT.'/days/2026-12-10';
        $mark = fn (string $who, string $status): array => ['personId' => $this->people[$who], 'status' => $status, 'cameAt' => $status === 'present' ? '08:00' : null, 'leftAt' => null, 'recordVersion' => 0, 'savedOnPhoneAt' => null];
        $this->as('manager')->putJson($wednesday.'/marks', ['marks' => [$mark('dina', 'present')]])->assertOk();
        $version = $this->putJson($thursday.'/marks', ['marks' => [$mark('dina', 'absent'), $mark('heba', 'present'), $mark('manager', 'present')]])->assertOk()->json('data.recordVersion');
        $this->postJson($thursday.'/commands:close', ['recordVersion' => $version])->assertOk();
        $id = $this->ask('dina', $type, '2026-12-09', '2026-12-16')->assertOk()->assertJsonPath('data.days', 8)->json('data.id');
        $this->agree('manager', $id, 1)->assertOk();
        $path = self::PATH.'/requests/'.$id;
        $this->as('hr')->getJson($path)->assertJsonPath('data.otherMarks', [['day' => '2026-12-09', 'status' => 'present']]);
        $this->confirm('hr', $id, 7, 2, 'She worked on Wednesday')->assertOk()->assertJsonPath('data.otherMarks', [['day' => '2026-12-09', 'status' => 'present']]);
        $this->getJson($thursday)->assertJsonPath('data.people.0.nameEn', 'dina')->assertJsonPath('data.people.0.mark.status', 'leave')->assertJsonPath('data.people.0.mark.earlier.0.status', 'absent');

        // It has begun, so the person cannot take it back; HR ends it early and the days return.
        $this->as('dina')->postJson($path.'/commands:withdraw', ['recordVersion' => 3])->assertConflict();
        $this->as('manager')->postJson($path.'/commands:end-early', ['lastDay' => '2026-12-12', 'days' => 3, 'reason' => 'Back', 'recordVersion' => 3])->assertForbidden();
        foreach ([['2026-12-16', 3], ['2026-12-08', 3], ['2026-12-12', 8], ['2026-12-12', 0]] as [$last, $days]) {
            $this->as('hr')->postJson($path.'/commands:end-early', ['lastDay' => $last, 'days' => $days, 'reason' => 'Back', 'recordVersion' => 3])->assertUnprocessable();
        }
        $this->postJson($path.'/commands:end-early', ['lastDay' => '2026-12-12', 'days' => 3, 'reason' => 'Back at work today', 'recordVersion' => 3])->assertOk()->assertJsonPath('data.lastDay', '2026-12-12');
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.left', 17);
        $this->assertContains('leave-shorter', $this->bell('dina'));
        $this->postJson($path.'/commands:cancel', ['reason' => 'x', 'recordVersion' => 4])->assertForbidden();
        // Cancelling gives everything back and shows HR the closed day that still says leave.
        $this->as('hr')->postJson($path.'/commands:cancel', ['reason' => 'Entered for the wrong person', 'recordVersion' => 4])->assertOk()->assertJsonPath('data.otherMarks', [['day' => '2026-12-10', 'status' => 'leave']]);
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.years.0.types.0.left', 20);
        $this->assertSame(['leave-called-off'], $this->bell('manager'));

        // Approved leave that has not begun is taken back by the person.
        $id = $this->ask('dina', $type, '2026-12-20', '2026-12-21')->assertOk()->json('data.id');
        $this->agree('manager', $id, 1)->assertOk();
        $this->confirm('hr', $id, 2, 2)->assertOk();
        $this->as('hr')->postJson(self::PATH.'/requests/'.$id.'/commands:withdraw', ['recordVersion' => 3])->assertForbidden();
        $this->as('dina')->postJson(self::PATH.'/requests/'.$id.'/commands:withdraw', ['recordVersion' => 3])->assertOk()->assertJsonPath('data.state', 'withdrawn');
        $this->ask('dina', $type, '2026-12-20', '2026-12-21')->assertOk();

        DB::table('company_hr_settings')->update(['enabled' => false]);
        foreach (['dina', 'manager', 'hr', 'director'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
        }
    }

    private function clock(string $time, string $day = self::TODAY): void
    {
        $this->travelTo(CarbonImmutable::parse($day.' '.$time, CompanyPeopleAccess::TIME_ZONE));
    }

    /**
     * @param  array<string,mixed>  $over
     * @return array<string,mixed>
     */
    private function type(array $over = []): array
    {
        return ['nameAr' => 'سنوية', 'nameEn' => 'Yearly leave', 'daysPerYear' => 20, 'uncountedWeekdays' => [], 'asksPaper' => false, 'isOffered' => true, 'fromYear' => 2026, ...$over];
    }

    /** @param array<string,mixed> $over */
    private function confirmedType(array $over = []): string
    {
        $this->as('hr')->postJson(self::PATH.'/types', ['typeId' => null, 'type' => $this->type($over)])->assertOk();
        $entry = DB::table('company_leave_type_versions')->where('state', 'waiting')->firstOrFail();
        $this->as('director')->postJson(self::PATH.'/types/versions/'.$entry->id.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertOk();

        return (string) $entry->type_id;
    }

    /** @param array<string,mixed> $over */
    private function ask(string $who, string $type, string $first, string $last, array $over = [], ?string $for = null): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests', ['request' => [
            'personId' => $this->people[$for ?? $who], 'typeId' => $type, 'firstDay' => $first, 'lastDay' => $last, 'reason' => self::REASON, 'coverPersonId' => null, ...$over,
        ]]);
    }

    private function agree(string $who, string $id, int $version, ?string $cover = null): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests/'.$id.'/commands:agree', ['coverPersonId' => $cover === null ? null : $this->people[$cover], 'uncoveredSeen' => $cover === null, 'recordVersion' => $version]);
    }

    private function confirm(string $who, string $id, int $days, int $version, ?string $note = null): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests/'.$id.'/commands:confirm', ['days' => $days, 'note' => $note, 'recordVersion' => $version]);
    }

    private function days(string $who, string $person, string $type, string $kind, float $days, int $lines = 0, string $reason = 'Agreed with the adviser', int $year = 2026): TestResponse
    {
        if ($lines === 0 && $kind === 'add') {
            $lines = DB::table('company_leave_day_entries')->where('person_id', $this->people[$person])->count();
        }

        return $this->as($who)->postJson(self::PATH.'/people/'.$this->people[$person].'/days', ['change' => ['typeId' => $type, 'year' => $year, 'kind' => $kind, 'days' => $days, 'reason' => $reason, 'lines' => $lines]]);
    }

    private function task(string $title, string $due): void
    {
        DB::table('contract_staff_tasks')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'contract_id' => $this->contract, 'company_id' => self::CONTRACTOR, 'task_number' => DB::table('contract_staff_tasks')->count() + 1,
            'title' => $title, 'due_date' => $due, 'assigned_to_customer_account_id' => $this->accounts['dina'], 'assigned_by_customer_account_id' => $this->accounts['manager'],
            'status' => 'open', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function person(string $who, ?string $project, string $startedOn = '2022-03-01', string $company = self::CONTRACTOR): void
    {
        $this->people[$who] = (string) Str::uuid();
        DB::table('company_people')->insert([
            'id' => $this->people[$who], 'company_id' => $company, 'name_en' => $who, 'job_en' => 'Synthetic job', 'project_id' => $project, 'started_on' => $startedOn,
            'customer_account_id' => $this->accounts[$who], 'record_version' => 1, 'created_by_account_id' => $this->accounts['admin'], 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @return list<string> */
    private function bell(string $who): array
    {
        $items = $this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');

        return array_values(array_map(static fn (array $item): string => $item['code'], array_filter($items, static fn (array $item): bool => $item['kind'] === 'leave')));
    }

    private function as(string $who): self
    {
        Passport::actingAs($this->users[$who]);

        return $this;
    }

    /** @param list<string> $capabilities */
    private function member(string $who, string $companyId, array $capabilities = []): void
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $who, 'status' => 'active', 'record_version' => 1,
            'company_capabilities' => $capabilities === [] ? null : $capabilities,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->users[$who] = $user;
        $this->accounts[$who] = (string) $account->id;
    }

    /** @param list<string> $permissions */
    private function grant(string $who, string $role, array $permissions, ?string $project = null): void
    {
        $companyId = (string) CustomerAccount::query()->find($this->accounts[$who])->company_id;
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$who], 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => $project === null ? 'company' : 'contract', 'scope_company_id' => $project === null ? $companyId : null,
            'scope_project_id' => $project, 'scope_tender_id' => null, 'scope_contract_id' => $project === null ? null : $this->contract,
            'effective_from' => now()->subYear(), 'effective_until' => now()->addYear(), 'grantor_customer_account_id' => $this->accounts[$who],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }
}
