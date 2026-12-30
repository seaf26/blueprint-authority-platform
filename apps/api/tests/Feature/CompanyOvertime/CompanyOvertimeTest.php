<?php

namespace Tests\Feature\CompanyOvertime;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 378: overtime. Who may answer, what the hours are, and that no rate or limit comes from the app. */
final class CompanyOvertimeTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '78000000-0000-0000-0000-000000000001';

    private const OWNER = '78000000-0000-0000-0000-000000000002';

    private const PROJECT = '78000000-0000-0000-0000-000000000004';

    private const PATH = '/api/v1/company/overtime';

    private const TODAY = '2026-12-13';

    private const REASON = 'Synthetic evening pour';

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

    public function test_the_app_supplies_no_rule_and_rules_count_only_after_a_director_confirmed_them(): void
    {
        $this->as('dina')->getJson(self::PATH)->assertOk()->assertJsonPath('data.hasRules', false)->assertJsonPath('data.me.managers', ['manager']);
        $this->ask('dina')->assertConflict()->assertJsonPath('error.code', 'NO_RULES');
        foreach (['dina' => 404, 'manager' => 404, 'admin' => 404, 'director' => 403] as $who => $status) {
            $this->as($who)->postJson(self::PATH.'/rules', ['rules' => $this->rules()])->assertStatus($status);
        }
        $entry = $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => $this->rules()])->assertOk()->assertJsonPath('data.inForceId', null)->json('data.entries.0.id');
        $this->ask('dina')->assertConflict()->assertJsonPath('error.code', 'NO_RULES');
        $this->assertSame(['overtime-rules-waiting'], $this->bell('director'));
        $this->as('director')->getJson(self::PATH)->assertJsonPath('data.rulesWait', true);
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.rulesWait', false)->assertJsonPath('data.readsAll', false);
        foreach (['hr' => 403, 'dina' => 404, 'owner-ceo' => 404, 'director' => 200] as $who => $status) {
            $this->as($who)->postJson(self::PATH.'/rules/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertStatus($status);
        }
        $this->assertSame([], $this->bell('director'));
        // A rate that is not entered stays empty; a site person never reads the rules.
        $this->as('hr')->getJson(self::PATH.'/rules')->assertJsonPath('data.inForceId', $entry)->assertJsonPath('data.entries.0.dayRate', null);
        $this->as('manager')->getJson(self::PATH.'/rules')->assertNotFound();
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.hasRules', true);
        // Work of a month before the rules start.
        $this->ask('dina', ['day' => '2026-11-20'])->assertConflict()->assertJsonPath('error.code', 'NO_RULES');

        foreach ([['mostDay' => null, 'mostMonth' => null, 'mostYear' => null], ['dayRate' => 35], ['dayRate' => 150.5], ['mostDay' => 0], ['nightFrom' => '20:00'], ['nightFrom' => '20:00', 'nightTo' => '20:00'], ['nightRate' => 170], ['extraFrom' => 0], ['fromMonth' => '2028-01'], ['fromMonth' => '2026-13']] as $bad) {
            $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => $this->rules(['nightFrom' => null, 'nightTo' => null, ...$bad])])->assertUnprocessable();
        }
        // Whoever entered them cannot confirm them, whatever roles they hold.
        $this->grant('hr', 'contractor-director', ['contract.read'], self::PROJECT);
        $own = $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => $this->rules()])->assertOk()->json('data.entries.0.id');
        $this->postJson(self::PATH.'/rules/versions/'.$own.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertForbidden()->assertJsonPath('error.code', 'OWN_OVERTIME');
    }

    public function test_the_manager_agrees_before_the_work_and_only_agreed_hours_count_until_extra_is_accepted(): void
    {
        $this->confirmedRules();
        $id = $this->asked($this->ask('dina', ['from' => '17:00', 'to' => '21:00']));
        $this->assertSame(['overtime-to-agree'], $this->bell('manager'));
        $this->assertStringNotContainsString(self::REASON, $this->as('manager')->getJson('/api/v1/me/notifications')->content());
        foreach (['heba', 'omar', 'owner-hr', 'owner-ceo', 'admin'] as $who) {
            $this->as($who)->getJson(self::PATH.'/requests/'.$id)->assertNotFound();
        }
        $this->as('manager')->getJson(self::PATH.'/requests/'.$id)->assertJsonPath('data.place', self::PROJECT)->assertJsonPath('data.readsAttendance', false)->assertJsonPath('data.waitsFor', ['manager']);
        $this->as('hr')->getJson(self::PATH.'/requests/'.$id)->assertJsonPath('data.place', null)->assertJsonPath('data.readsAttendance', true)->assertJsonPath('data.mayAgree', false);
        $this->agree('dina', $id, 1)->assertForbidden()->assertJsonPath('error.code', 'OWN_OVERTIME');
        $this->agree('hr', $id, 1)->assertForbidden();
        // The manager agrees to fewer hours than were asked for.
        $this->agree('manager', $id, 1, '17:00', '20:00')->assertOk()->assertJsonPath('data.state', 'agreed')->assertJsonPath('data.agreedBefore', true)
            ->assertJsonPath('data.askedTo', '21:00')->assertJsonPath('data.to', '20:00')->assertJsonPath('data.hours.status', 'planned');
        $this->agree('manager', $id, 1)->assertConflict();
        $this->assertSame(['overtime-agreed'], $this->bell('dina'));

        // Attendance shows whose leaving time matters, and the hours are compared once it is there.
        $this->clock('21:30');
        $this->as('manager')->getJson('/api/v1/company/attendance/places/'.self::PROJECT.'/days/'.self::TODAY)->assertOk()
            ->assertJsonPath('data.people.0.overtime', [['kind' => 'after', 'from' => '17:00', 'to' => '20:00']])->assertJsonPath('data.people.1.overtime', []);
        $this->mark('dina', self::TODAY, '07:55', '20:14');
        // 14 minutes is less than the company's 15: left out.
        $this->hoursOf('dina', $id, ['status' => 'done', 'agreed' => 180, 'counted' => 180, 'extra' => 0, 'extraState' => null, 'total' => 180]);
        $this->mark('dina', self::TODAY, '07:55', '21:00');
        $this->hoursOf('dina', $id, ['counted' => 180, 'extra' => 60, 'extraState' => 'waiting', 'total' => 180]);
        $this->assertSame(['overtime-extra'], $this->bell('manager'));

        $answer = fn (string $who, array $over): TestResponse => $this->as($who)->postJson(self::PATH.'/requests/'.$id.'/commands:answer-extra', ['accept' => true, 'minutes' => 60, 'reason' => null, 'limitSeen' => false, 'recordVersion' => 2, ...$over]);
        $answer('dina', [])->assertForbidden();
        $answer('hr', [])->assertForbidden();
        $answer('manager', ['minutes' => 14])->assertConflict();
        $answer('manager', ['accept' => false])->assertUnprocessable();
        $answer('manager', [])->assertOk()->assertJsonPath('data.hours.total', 240)->assertJsonPath('data.hours.extraState', 'accepted');
        $this->assertSame(['overtime-extra-accepted'], $this->bell('dina'));
        // A corrected leaving time makes the answer wait again.
        $this->mark('dina', self::TODAY, '07:55', '21:20');
        $this->hoursOf('dina', $id, ['extra' => 80, 'extraState' => 'waiting', 'total' => 180]);
        $answer('manager', ['accept' => false, 'minutes' => 80, 'reason' => 'Nobody asked for it', 'recordVersion' => 3])->assertOk()->assertJsonPath('data.hours.total', 180)->assertJsonPath('data.answer', 'Nobody asked for it');
        // Left before the end: only what was worked.
        $this->mark('dina', self::TODAY, '07:55', '18:30');
        $this->hoursOf('dina', $id, ['counted' => 90, 'extra' => 0, 'total' => 90]);
        // Nothing is written in plain text.
        $this->assertStringNotContainsString('Nobody asked', json_encode(DB::table('company_overtime_requests')->get()->merge(DB::table('company_overtime_history')->get()), JSON_THROW_ON_ERROR));
    }

    public function test_hours_by_kind_and_night_follow_the_companys_own_times(): void
    {
        $this->confirmedRules(['nightFrom' => '19:00', 'nightTo' => '07:00', 'mostDay' => 1440]);
        $cases = [
            // kind, agreed, came, left => counted, of it night, extra, of it night
            [['after', '17:00', '01:00'], ['08:00', '02:00'], [480, 360, 60, 60]],
            [['before', '05:00', '08:00'], ['04:00', '17:00'], [180, 120, 60, 60]],
            [['rest', '08:00', '14:00'], ['07:30', '15:00'], [360, 0, 90, 0]],
            [['holiday', '18:00', '22:00'], ['19:00', '21:00'], [120, 120, 0, 0]],
            // A night shift: the agreed hours after it are on the next morning.
            [['after', '06:00', '08:00'], ['20:00', '09:00'], [120, 60, 60, 0]],
            [['after', '17:00', '19:00'], ['17:30', '19:00'], [90, 0, 0, 0]],
        ];
        foreach ($cases as $index => [[$kind, $from, $to], [$came, $left], [$counted, $night, $extra, $extraNight]]) {
            $day = '2026-12-0'.($index + 1);
            $this->mark('dina', $day, $came, $left);
            $id = $this->asked($this->ask('dina', ['day' => $day, 'kind' => $kind, 'from' => $from, 'to' => $to]));
            $this->hoursOf('dina', $id, ['counted' => $counted, 'countedNight' => $night, 'extra' => $extra, 'extraNight' => $extraNight]);
        }
        $this->mark('dina', '2026-12-08', null, null, 'absent');
        $this->hoursOf('dina', $this->asked($this->ask('dina', ['day' => '2026-12-08'])), ['status' => 'done', 'counted' => 0, 'total' => 0]);
        $this->mark('dina', '2026-12-09', '08:00', null);
        $this->hoursOf('dina', $this->asked($this->ask('dina', ['day' => '2026-12-09'])), ['status' => 'no-leaving-time', 'counted' => 0]);
        $this->hoursOf('dina', $this->asked($this->ask('dina', ['day' => '2026-12-10'])), ['status' => 'no-mark']);
    }

    public function test_a_manager_arranges_it_for_their_own_people_and_nobody_for_themselves(): void
    {
        $this->confirmedRules();
        $arrange = fn (string $who, array $names, array $over = []): TestResponse => $this->ask($who, ['personIds' => array_map(fn (string $name): string => $this->people[$name], $names), ...$over]);
        $this->as('manager')->getJson(self::PATH)->assertJsonPath('data.team.*.nameEn', ['dina', 'heba']);
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.team', []);
        $arrange('dina', ['heba'])->assertNotFound();
        $arrange('hr', ['heba'])->assertNotFound();
        $arrange('manager', ['omar'])->assertNotFound();
        $arrange('manager', ['heba', 'manager'])->assertForbidden();
        $arrange('manager', ['heba', 'owner-hr'])->assertNotFound();
        $this->asked($this->ask('dina'));
        // Dina already asked for these hours: she is named, Heba's are written.
        $written = $arrange('manager', ['dina', 'heba'])->assertOk()->assertJsonCount(1, 'data.written')->assertJsonPath('data.skipped.0.nameEn', 'dina')->assertJsonPath('data.skipped.0.why', 'overlap')->json('data.written.0');
        $this->as('heba')->getJson(self::PATH.'/requests/'.$written)->assertOk()->assertJsonPath('data.state', 'agreed')->assertJsonPath('data.enteredBy', 'manager')->assertJsonPath('data.agreedBefore', true);
        $this->assertSame(['overtime-arranged'], $this->bell('heba'));
        // The Site Manager's own overtime goes to a director, and the director's to nobody here.
        $own = $this->asked($this->ask('manager'));
        $this->agree('manager', $own, 1)->assertForbidden();
        $this->agree('director', $own, 1)->assertOk();
        $this->ask('director')->assertConflict()->assertJsonPath('error.code', 'NO_MANAGER');
        // In the office the manager HR chose; on site the Site Manager stays first.
        foreach (['omar', 'dina'] as $who) {
            DB::table('company_leave_managers')->insert(['person_id' => $this->people[$who], 'company_id' => self::CONTRACTOR, 'manager_person_id' => $this->people['heba'], 'set_by_account_id' => $this->accounts['hr'], 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->as('omar')->getJson(self::PATH)->assertJsonPath('data.me.managers', ['heba']);
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.managers', ['manager']);
        // Called off before it starts, never after.
        $this->as('manager')->postJson(self::PATH.'/requests/'.$written.'/commands:call-off', ['reason' => ' ', 'recordVersion' => 1])->assertUnprocessable();
        $this->clock('18:00');
        $this->postJson(self::PATH.'/requests/'.$written.'/commands:call-off', ['reason' => 'Rain', 'recordVersion' => 1])->assertConflict();
        $this->clock('12:00');
        $this->postJson(self::PATH.'/requests/'.$written.'/commands:call-off', ['reason' => 'Rain', 'recordVersion' => 1])->assertOk()->assertJsonPath('data.state', 'called-off');
        $this->assertSame(['overtime-called-off'], $this->bell('heba'));
    }

    public function test_limits_stop_planned_work_and_warn_about_work_already_done(): void
    {
        $this->confirmedRules(['mostDay' => 240, 'mostMonth' => 360, 'mostYear' => null]);
        $this->ask('dina', ['from' => '17:00', 'to' => '21:01'])->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        $this->asked($this->ask('dina', ['day' => '2026-12-15', 'from' => '17:00', 'to' => '21:00']));
        $this->ask('dina', ['day' => '2026-12-15', 'kind' => 'before', 'from' => '05:00', 'to' => '05:30'])->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        $this->ask('dina', ['day' => '2026-12-14', 'from' => '17:00', 'to' => '19:01'])->assertConflict();
        $second = $this->asked($this->ask('dina', ['day' => '2026-12-14', 'from' => '17:00', 'to' => '19:00']));
        $this->agree('manager', $second, 1, '17:00', '19:30')->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        // Another month starts from nothing.
        $this->asked($this->ask('dina', ['day' => '2027-01-03', 'from' => '17:00', 'to' => '21:00']));
        // Work that was done is not hidden: the manager sees the warning and the mark stays.
        $late = $this->asked($this->ask('dina', ['day' => '2026-12-10', 'from' => '17:00', 'to' => '20:00']));
        $this->agree('manager', $late, 1, '17:00', '20:00')->assertConflict()->assertJsonPath('error.code', 'LIMIT_NOT_SEEN');
        $this->agree('manager', $late, 1, '17:00', '20:00', true)->assertOk()->assertJsonPath('data.overLimit', true)->assertJsonPath('data.agreedBefore', false);

        foreach ([['day' => '2026-11-11'], ['day' => '2027-03-01'], ['from' => '17:00', 'to' => '17:00'], ['kind' => 'night'], ['reason' => ''], ['personIds' => []], ['extra' => 1]] as $bad) {
            $this->ask('dina', $bad)->assertUnprocessable();
        }
        DB::table('company_people')->where('id', $this->people['dina'])->update(['left_on' => '2026-12-20']);
        $this->ask('dina', ['day' => '2026-12-21'])->assertConflict()->assertJsonPath('error.code', 'NOT_WORKING');
        // The end of one evening may not run into the next morning.
        $this->asked($this->ask('heba', ['day' => '2026-12-14', 'from' => '22:00', 'to' => '01:00']));
        $this->ask('heba', ['day' => '2026-12-15', 'kind' => 'before', 'from' => '00:30', 'to' => '02:00'])->assertConflict()->assertJsonPath('error.code', 'OVERLAP');
        $this->ask('heba', ['day' => '2026-12-14', 'kind' => 'rest', 'from' => '08:00', 'to' => '09:00'])->assertConflict()->assertJsonPath('error.code', 'OVERLAP');
    }

    public function test_hr_checks_a_month_that_ended_and_later_changes_are_seen(): void
    {
        $this->confirmedRules(['nightFrom' => '19:00', 'nightTo' => '07:00']);
        $this->mark('dina', '2026-12-10', '08:00', '20:00');
        $id = $this->asked($this->ask('dina', ['day' => '2026-12-10', 'from' => '17:00', 'to' => '20:00']));
        $refused = $this->asked($this->ask('heba', ['day' => '2026-12-10']));
        $this->as('manager')->postJson(self::PATH.'/requests/'.$refused.'/commands:refuse', ['reason' => 'Not needed', 'recordVersion' => 1])->assertOk();
        $month = self::PATH.'/months/2026-12';
        $person = $month.'/people/'.$this->people['dina'];
        $check = fn (string $who, int $total, int $version = 0): TestResponse => $this->as($who)->postJson($person.'/commands:check', ['total' => $total, 'recordVersion' => $version]);
        foreach (['dina' => 404, 'manager' => 404, 'owner-hr' => 200, 'hr' => 200, 'director' => 200] as $who => $status) {
            $response = $this->as($who)->getJson($month)->assertStatus($status);
            if ($status === 200) {
                $response->assertJsonCount($who === 'owner-hr' ? 0 : 1, 'data.people');
            }
        }
        $check('hr', 0)->assertConflict()->assertJsonPath('error.code', 'MONTH_NOT_ENDED');
        $this->clock('09:00', '2027-01-02');
        $check('hr', 0)->assertConflict()->assertJsonPath('error.code', 'STILL_WAITING');
        $this->agree('manager', $id, 1, '17:00', '20:00')->assertOk();
        $this->assertSame(['overtime-month'], $this->bell('hr'));
        $this->as('dina')->getJson($person)->assertOk()->assertJsonPath('data.totals.total', 180)->assertJsonPath('data.totals.day', 120)->assertJsonPath('data.totals.night', 60)->assertJsonPath('data.mayCheck', false);
        $this->as('heba')->getJson($person)->assertNotFound();
        $check('dina', 180)->assertForbidden()->assertJsonPath('error.code', 'OWN_OVERTIME');
        $check('director', 180)->assertForbidden();
        $check('hr', 120)->assertConflict();
        $check('hr', 180)->assertOk()->assertJsonPath('data.check.by', 'hr')->assertJsonPath('data.check.hasChanged', false);
        $this->assertSame([], $this->bell('hr'));

        // A checked month takes nothing new, and an attendance correction is seen.
        $this->ask('dina', ['day' => '2026-12-11'])->assertConflict()->assertJsonPath('error.code', 'MONTH_CHECKED');
        $back = fn (): TestResponse => $this->as('hr')->postJson(self::PATH.'/requests/'.$id.'/commands:send-back', ['reason' => 'Check the times', 'recordVersion' => 2]);
        $back()->assertConflict()->assertJsonPath('error.code', 'MONTH_CHECKED');
        $this->mark('dina', '2026-12-10', '08:00', '19:00');
        $this->as('hr')->getJson($person)->assertJsonPath('data.check.hasChanged', true)->assertJsonPath('data.check.total', 180)->assertJsonPath('data.totals.total', 120);
        $this->postJson($person.'/commands:reopen', ['reason' => 'Attendance was corrected', 'recordVersion' => 1])->assertOk()->assertJsonPath('data.check', null)->assertJsonPath('data.history.1.reason', 'Attendance was corrected');
        $back()->assertOk()->assertJsonPath('data.state', 'waiting');
        // Agreed again without more hours. It was late the first time, so it stays late.
        $this->agree('manager', $id, 3, '17:00', '19:00')->assertOk()->assertJsonPath('data.agreedBefore', false);
        $check('hr', 120, 2)->assertOk();

        // HR's own month is a director's, because there is no other HR Officer.
        $own = $this->asked($this->ask('hr', ['day' => '2026-12-28']));
        $this->mark('hr', '2026-12-28', '09:00', '19:00');
        $this->agree('director', $own, 1)->assertOk();
        $mine = $month.'/people/'.$this->people['hr'].'/commands:check';
        $this->as('hr')->postJson($mine, ['total' => 120, 'recordVersion' => 0])->assertForbidden();
        $this->as('director')->postJson($mine, ['total' => 120, 'recordVersion' => 0])->assertOk();
        $this->as('hr')->getJson('/api/v1/company/overtime/months/2026-13')->assertNotFound();
    }

    public function test_leave_and_switching_hr_off_stop_overtime(): void
    {
        $this->confirmedRules();
        $id = $this->asked($this->ask('dina'));
        $type = (string) Str::uuid();
        $entry = (string) Str::uuid();
        DB::table('company_leave_types')->insert(['id' => $type, 'company_id' => self::CONTRACTOR, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('company_leave_type_versions')->insert(['id' => $entry, 'company_id' => self::CONTRACTOR, 'type_id' => $type, 'name_en' => 'Leave', 'uncounted_weekdays' => '[]', 'asks_paper' => false, 'is_offered' => true, 'from_year' => 2026, 'state' => 'confirmed', 'entered_by_account_id' => $this->accounts['hr'], 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('company_leave_requests')->insert(['id' => (string) Str::uuid(), 'company_id' => self::CONTRACTOR, 'person_id' => $this->people['dina'], 'type_id' => $type, 'type_version_id' => $entry, 'year' => 2026, 'first_day' => self::TODAY, 'last_day' => '2026-12-15', 'asked_last_day' => '2026-12-15', 'days' => 3, 'state' => 'approved', 'entered_by_account_id' => $this->accounts['dina'], 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $this->agree('manager', $id, 1)->assertConflict()->assertJsonPath('error.code', 'ON_LEAVE');
        $this->ask('dina', ['day' => '2026-12-15'])->assertConflict()->assertJsonPath('error.code', 'ON_LEAVE');
        DB::table('company_hr_settings')->where('company_id', self::CONTRACTOR)->update(['enabled' => false]);
        foreach (['dina', 'manager', 'hr', 'director'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
            $this->getJson(self::PATH.'/requests/'.$id)->assertNotFound();
            $this->assertSame([], $this->bell($who));
        }
    }

    private function clock(string $time, string $day = self::TODAY): void
    {
        $this->travelTo(CarbonImmutable::parse($day.' '.$time, CompanyPeopleAccess::TIME_ZONE));
    }

    /**
     * Synthetic figures. They say nothing about the law.
     *
     * @param  array<string,mixed>  $over
     * @return array<string,mixed>
     */
    private function rules(array $over = []): array
    {
        return ['fromMonth' => '2026-12', 'nightFrom' => null, 'nightTo' => null, 'dayRate' => null, 'nightRate' => null, 'restRate' => null, 'holidayRate' => null,
            'mostDay' => null, 'mostMonth' => 6000, 'mostYear' => null, 'extraFrom' => 15, ...$over];
    }

    /** @param array<string,mixed> $over */
    private function confirmedRules(array $over = []): void
    {
        $entry = $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => $this->rules($over)])->assertOk()->json('data.entries.0.id');
        $this->as('director')->postJson(self::PATH.'/rules/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertOk();
    }

    /** @param array<string,mixed> $over */
    private function ask(string $who, array $over = []): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests', ['request' => [
            'personIds' => [$this->people[$who]], 'day' => self::TODAY, 'kind' => 'after', 'from' => '17:00', 'to' => '19:00', 'reason' => self::REASON, 'limitSeen' => false, ...$over,
        ]]);
    }

    private function asked(TestResponse $response): string
    {
        return $response->assertOk()->assertJsonCount(1, 'data.written')->json('data.written.0');
    }

    private function agree(string $who, string $id, int $version, string $from = '17:00', string $to = '19:00', bool $limitSeen = false): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests/'.$id.'/commands:agree', ['from' => $from, 'to' => $to, 'limitSeen' => $limitSeen, 'recordVersion' => $version]);
    }

    /** @param array<string,mixed> $expected */
    private function hoursOf(string $who, string $id, array $expected): void
    {
        $hours = $this->as($who)->getJson(self::PATH.'/requests/'.$id)->assertOk()->json('data.hours');
        $this->assertSame($expected, array_intersect_key(array_replace($expected, $hours), $expected));
    }

    private function mark(string $who, string $day, ?string $came, ?string $left, string $status = 'present'): void
    {
        $person = DB::table('company_people')->where('id', $this->people[$who])->first();
        $place = $person->project_id ?? 'office';
        DB::table('company_attendance_days')->insertOrIgnore(['id' => (string) Str::uuid(), 'company_id' => $person->company_id, 'project_id' => $person->project_id, 'place_key' => $place, 'day' => $day, 'state' => 'open', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('company_attendance_marks')->updateOrInsert(['person_id' => $person->id, 'day' => $day], [
            'id' => (string) Str::uuid(), 'company_id' => $person->company_id, 'attendance_day_id' => DB::table('company_attendance_days')->where('place_key', $place)->where('day', $day)->value('id'),
            'status' => $status, 'came_at' => $came, 'left_at' => $left, 'source' => 'roll-call', 'received_at' => now(), 'marked_by_account_id' => $this->accounts['manager'], 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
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

        return array_values(array_map(static fn (array $item): string => $item['code'], array_filter($items, static fn (array $item): bool => $item['kind'] === 'overtime')));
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
