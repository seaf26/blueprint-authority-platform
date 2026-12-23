<?php

namespace Tests\Feature\CompanyAttendance;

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
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 371: attendance of a company's own people. Mostly about who must not see what, and that no old time is lost. */
final class CompanyAttendanceTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '6d000000-0000-0000-0000-000000000001';

    private const OWNER = '6d000000-0000-0000-0000-000000000002';

    private const PROJECT = '6d000000-0000-0000-0000-000000000003';

    private const CONTRACT = '6d000000-0000-0000-0000-000000000004';

    private const OTHER_PROJECT = '6d000000-0000-0000-0000-000000000005';

    private const PATH = '/api/v1/company/attendance';

    private const TODAY = '2026-12-23';

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,string> */
    private array $people = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->clock('09:00');
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        foreach ([self::PROJECT => 'Nile Tower', self::OTHER_PROJECT => 'Other Tower'] as $id => $label) {
            Project::query()->create([
                'id' => $id, 'label' => $label, 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
                'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => [],
            ]);
        }
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR,
            'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->member('admin', self::CONTRACTOR, ['COMPANY_ADMINISTRATOR']);
        foreach (['hr', 'site-manager', 'engineer', 'karim', 'office', 'colleague'] as $who) {
            $this->member($who, self::CONTRACTOR);
        }
        $this->grant('hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION], 'company');
        $this->grant('site-manager', 'contractor-site-manager', ['contract.read'], 'contract');
        $this->grant('engineer', 'contractor-site-engineer', ['contract.read'], 'contract');
        $this->member('owner-hr', self::OWNER);
        $this->grant('owner-hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION], 'company');
        foreach ([self::CONTRACTOR, self::OWNER] as $company) {
            DB::table('company_hr_settings')->insert(['company_id' => $company, 'enabled' => true, 'record_version' => 1, 'changed_by_account_id' => $this->accounts['admin'], 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->person('karim', self::PROJECT, 'karim');
        $this->person('heba', self::PROJECT);
        $this->person('office', null, 'office');
        $this->person('away', self::OTHER_PROJECT);
        $this->person('gone', self::PROJECT, null, ['left_on' => '2026-12-01']);
        $this->person('owner-staff', null, null, ['company_id' => self::OWNER]);
    }

    public function test_only_people_with_a_part_in_it_see_attendance_and_no_other_company_does(): void
    {
        $this->rollCall('engineer', ['karim' => ['07:55', null], 'heba' => 'absent'])->assertOk();
        $mark = DB::table('company_attendance_marks')->where('person_id', $this->people['karim'])->first();
        foreach (['colleague', 'admin'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
        }
        // The project owner's own HR Officer has an attendance page, with none of the contractor's places or people.
        $this->as('owner-hr')->getJson(self::PATH)->assertOk()->assertJsonPath('data.places', [['id' => 'office', 'label' => null, 'canClose' => true, 'waitingDays' => []]]);
        $body = ['marks' => [$this->entry('karim', ['08:00', null], 1)]];
        foreach (['colleague', 'admin', 'owner-hr', 'karim'] as $who) {
            $this->as($who)->getJson($this->day())->assertNotFound();
            $this->putJson($this->day().'/marks', $body)->assertNotFound();
            $this->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertNotFound();
            $this->postJson($this->day().'/people/'.$this->people['karim'].'/commands:correct', ['correction' => ['status' => 'absent', 'cameAt' => null, 'leftAt' => null, 'reason' => 'x'], 'recordVersion' => 1])->assertNotFound();
            $this->getJson(self::PATH.'/people/'.$this->people['heba'].'/months/2026-12')->assertNotFound();
            $this->getJson(self::PATH.'/codes')->assertStatus($who === 'owner-hr' ? 200 : 404);
        }
        $this->assertStringNotContainsString($this->people['karim'], (string) $this->as('owner-hr')->getJson(self::PATH.'/codes')->getContent());
        $this->postJson(self::PATH.'/commands:import', ['codes' => [['code' => '1', 'personId' => $this->people['karim']]], 'rows' => []])->assertUnprocessable();
        // Site people have their own project only: not the office, and not another site of the same company.
        foreach (['engineer', 'site-manager'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertOk()->assertJsonPath('data.places.0.id', self::PROJECT)->assertJsonCount(1, 'data.places')->assertJsonPath('data.canManage', false);
            $this->getJson($this->day(self::TODAY, 'office'))->assertNotFound();
            $this->getJson($this->day(self::TODAY, self::OTHER_PROJECT))->assertNotFound();
            $this->getJson(self::PATH.'/people/'.$this->people['karim'].'/months/2026-12')->assertNotFound();
            $this->postJson(self::PATH.'/commands:import', ['codes' => [], 'rows' => []])->assertNotFound();
        }
        $this->as('hr')->getJson(self::PATH)->assertOk()->assertJsonPath('data.places.*.id', ['office', self::PROJECT, self::OTHER_PROJECT]);
        $this->getJson($this->day(self::TODAY, (string) Str::uuid()))->assertNotFound();
        $this->assertSame(1, (int) $mark->record_version);
        // Nothing may be able to hold a location.
        foreach (['days', 'marks', 'history', 'codes'] as $table) {
            $this->assertSame([], array_filter(Schema::getColumnListing('company_attendance_'.$table), static fn (string $column): bool => preg_match('/lat|lon|geo|locat|gps/i', $column) === 1));
        }
        DB::table('company_hr_settings')->update(['enabled' => false]);
        foreach (['hr', 'engineer', 'karim'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
        }
    }

    public function test_the_engineer_marks_the_manager_closes_and_the_engineer_no_longer_reads_the_day(): void
    {
        $list = $this->as('engineer')->getJson($this->day())->assertOk()->assertJsonPath('data.canMark', true)->assertJsonPath('data.canClose', false)->json('data.people');
        $this->assertSame([$this->people['heba'], $this->people['karim']], array_column($list, 'id'), 'who left, the office and other sites are not listed');
        $this->rollCall('engineer', ['karim' => ['07:55', null]])->assertOk();
        $this->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertForbidden();
        $this->as('site-manager')->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertConflict()->assertJsonPath('error.code', 'PEOPLE_NOT_MARKED');

        $this->rollCall('engineer', ['heba' => 'leave'])->assertOk();
        $this->clock('17:10');
        $this->rollCall('engineer', ['karim' => ['07:55', '17:05']], [1])->assertOk()->assertJsonPath('data.people.1.mark.leftAt', '17:05');
        $this->as('site-manager')->postJson($this->day().'/commands:close', ['recordVersion' => 9])->assertConflict();
        $this->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertOk()
            ->assertJsonPath('data.state', 'closed')->assertJsonPath('data.closedBy', 'site-manager')->assertJsonPath('data.canCorrect', false)->assertJsonCount(2, 'data.people');

        $this->as('engineer')->getJson($this->day())->assertOk()->assertJsonPath('data.people', [])->assertJsonPath('data.canMark', false);
        $this->rollCall('engineer', ['karim' => 'absent'], [2])->assertConflict()->assertJsonPath('error.code', 'DAY_CLOSED');
        // The very same marks sent again by a phone that never got the answer are accepted and change nothing.
        $this->rollCall('engineer', ['karim' => ['07:55', '17:05']], [1])->assertOk();
        $this->assertSame(3, DB::table('company_attendance_history')->count());
    }

    public function test_only_hr_corrects_a_closed_day_with_a_reason_and_the_old_time_stays(): void
    {
        $this->rollCall('engineer', ['karim' => ['07:55', null], 'heba' => 'absent'])->assertOk();
        $this->as('site-manager')->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertOk();
        $path = $this->day().'/people/'.$this->people['karim'].'/commands:correct';
        $correction = ['status' => 'present', 'cameAt' => '08:30', 'leftAt' => null, 'reason' => 'He was at the clinic first.'];
        $this->postJson($path, ['correction' => $correction, 'recordVersion' => 1])->assertForbidden();
        $this->as('hr')->postJson($path, ['correction' => [...$correction, 'reason' => ' '], 'recordVersion' => 1])->assertUnprocessable();
        $this->postJson($path, ['correction' => $correction, 'recordVersion' => 0])->assertConflict();
        $mark = $this->postJson($path, ['correction' => $correction, 'recordVersion' => 1])->assertOk()->json('data.people.1.mark');
        $this->assertSame(['08:30', '07:55', 'hr', 'He was at the clinic first.'], [$mark['cameAt'], $mark['earlier'][0]['cameAt'], $mark['earlier'][0]['by'], $mark['earlier'][0]['reason']]);

        $forManager = $this->as('site-manager')->getJson($this->day())->assertOk()->json('data.people.1.mark');
        $this->assertSame(['07:55', null], [$forManager['earlier'][0]['cameAt'], $forManager['earlier'][0]['reason']], 'the manager sees the old time, not why');
        $this->assertStringNotContainsString('clinic', json_encode(DB::table('company_attendance_history')->get(), JSON_THROW_ON_ERROR));
        $this->assertSame(['attendance-corrected'], $this->bell('karim'));
        $this->as('karim')->getJson(self::PATH.'/people/'.$this->people['karim'].'/months/2026-12')->assertOk()->assertJsonPath('data.days.0.mark.earlier.0.reason', 'He was at the clinic first.');
    }

    public function test_an_absent_person_is_asked_why_and_only_hr_and_the_person_read_the_answer(): void
    {
        $this->rollCall('engineer', ['karim' => 'absent', 'heba' => 'absent'])->assertOk();
        $this->assertSame([], $this->bell('karim'), 'not before the day is closed');
        $this->as('site-manager')->postJson($this->day().'/commands:close', ['recordVersion' => 1])->assertOk();
        $this->assertSame(['attendance-absent'], $this->bell('karim'));

        $month = self::PATH.'/people/'.$this->people['karim'].'/months/2026-12';
        $id = $this->as('karim')->getJson($month)->assertOk()->json('data.days.0.mark.id');
        $path = self::PATH.'/marks/'.$id.'/commands:give-reason';
        foreach (['engineer', 'site-manager', 'owner-hr'] as $who) {
            $this->as($who)->postJson($path, ['reason' => 'x', 'recordVersion' => 1])->assertNotFound();
        }
        $this->as('karim')->postJson($path, ['reason' => 'I had a fever.', 'recordVersion' => 1])->assertOk()->assertJsonPath('data.days.0.mark.reason', 'I had a fever.');
        $this->postJson($path, ['reason' => 'Another story.', 'recordVersion' => 2])->assertConflict();
        $this->assertSame([], $this->bell('karim'));
        $forManager = $this->as('site-manager')->getJson($this->day())->json('data.people.1.mark');
        $this->assertSame([true, null], [$forManager['reasonGiven'], $forManager['reason']]);
        $this->as('hr')->getJson($this->day())->assertJsonPath('data.people.1.mark.reason', 'I had a fever.');
        $this->assertStringNotContainsString('fever', (string) DB::table('company_attendance_marks')->where('id', $id)->value('reason_encrypted'));
    }

    public function test_office_people_press_in_and_out_by_the_time_of_the_server(): void
    {
        $press = self::PATH.'/commands:press';
        $this->as('office')->getJson(self::PATH)->assertOk()->assertJsonPath('data.me.canPress', true)->assertJsonPath('data.places', []);
        $this->postJson($press, ['action' => 'out'])->assertConflict();
        $this->postJson($press, ['action' => 'in', 'time' => '07:00'])->assertUnprocessable();
        $this->postJson($press, ['action' => 'in'])->assertOk()->assertJsonPath('data.me.mark.cameAt', '09:00')->assertJsonPath('data.me.mark.source', 'self');
        $this->postJson($press, ['action' => 'in'])->assertConflict()->assertJsonPath('error.code', 'ALREADY_PRESSED');
        $this->postJson($press, ['action' => 'out'])->assertConflict();
        $this->clock('16:45');
        $this->as('office')->postJson($press, ['action' => 'out'])->assertOk()->assertJsonPath('data.me.mark.leftAt', '16:45');
        // Site people are in the roll call.
        $this->as('karim')->getJson(self::PATH)->assertOk()->assertJsonPath('data.me.canPress', false);
        $this->postJson($press, ['action' => 'in'])->assertConflict()->assertJsonPath('error.code', 'PERSON_NOT_HERE');
        $this->as('hr')->postJson($this->day(self::TODAY, 'office').'/commands:close', ['recordVersion' => 1])->assertOk();
    }

    public function test_times_days_and_versions_are_checked(): void
    {
        foreach ([['25:00', null], ['7:55', null], ['09:30', null], ['08:00', '08:00'], ['08:00', '07:00'], ['08:00', '10:30']] as $times) {
            $this->rollCall('engineer', ['karim' => $times])->assertUnprocessable();
        }
        $this->rollCall('engineer', ['karim' => ['08:00', null]], [0], '2026-12-24')->assertUnprocessable();
        $this->rollCall('engineer', ['karim' => ['08:00', null]], [0], '2026-11-21')->assertUnprocessable();
        // Yesterday's night work ended after midnight.
        $this->rollCall('engineer', ['karim' => ['18:00', '02:30']], [0], '2026-12-22')->assertOk();
        foreach (['gone', 'away', 'office', 'owner-staff'] as $who) {
            $this->rollCall('engineer', [$who => 'absent'])->assertConflict()->assertJsonPath('error.code', 'PERSON_NOT_HERE');
        }
        $this->rollCall('engineer', ['karim' => ['08:00', null]])->assertOk();
        $this->rollCall('site-manager', ['karim' => 'absent'], [0])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        // One entry that cannot be saved stops the whole list: half a roll call is never saved in silence.
        $this->rollCall('site-manager', ['heba' => 'absent', 'karim' => 'absent'], [0, 0])->assertConflict();
        $this->assertSame(0, DB::table('company_attendance_marks')->where('person_id', $this->people['heba'])->count());
        // A person moved to another site is still on one list a day only.
        DB::table('company_people')->where('id', $this->people['karim'])->update(['project_id' => self::OTHER_PROJECT]);
        $this->as('hr')->getJson($this->day(self::TODAY, self::OTHER_PROJECT))->assertOk()->assertJsonCount(1, 'data.people');
        $this->as('engineer')->getJson($this->day())->assertOk()->assertJsonCount(2, 'data.people');
    }

    public function test_work_saved_on_the_phone_keeps_both_times_and_an_impossible_phone_time_is_left_out(): void
    {
        $mark = $this->rollCall('engineer', ['karim' => ['08:00', null]], [0], self::TODAY, '2026-12-23T06:15:00.000Z')->assertOk()->json('data.people.1.mark');
        $this->assertSame(['06:15', '07:00'], array_map(static fn (string $at): string => CarbonImmutable::parse($at)->utc()->format('H:i'), [$mark['savedOnPhoneAt'], $mark['receivedAt']]));
        $this->rollCall('engineer', ['heba' => 'absent'], [0], self::TODAY, '2027-06-01T06:15:00Z')->assertOk()->assertJsonPath('data.people.0.mark.savedOnPhoneAt', null);
        // Access is checked when the work arrives.
        DB::table('scoped_access_grants')->where('customer_account_id', $this->accounts['engineer'])->update(['revoked_at' => now()]);
        $this->rollCall('engineer', ['karim' => 'absent'], [1], self::TODAY, '2026-12-23T06:20:00.000Z')->assertNotFound();
    }

    public function test_the_machine_file_fills_gaps_and_never_replaces_what_a_person_entered(): void
    {
        $import = self::PATH.'/commands:import';
        $row = static fn (string $code, string $day, string $came, ?string $left): array => ['code' => $code, 'day' => $day, 'cameAt' => $came, 'leftAt' => $left];
        $codes = [['code' => '12', 'personId' => $this->people['office']], ['code' => '0012', 'personId' => $this->people['karim']]];
        $this->rollCall('engineer', ['karim' => ['07:55', null], 'heba' => 'absent'])->assertOk();
        $rows = [
            $row('12', '2026-12-21', '08:01', '16:58'), $row('12', '2026-12-22', '08:03', null), $row('0012', self::TODAY, '08:20', null),
            $row('99', self::TODAY, '08:00', null), $row('12', '2027-01-01', '08:00', null),
        ];
        $this->as('hr')->postJson($import, ['codes' => $codes, 'rows' => $rows])->assertOk()->assertExactJson(['data' => ['added' => 2, 'updated' => 0, 'same' => 0, 'kept' => 1, 'closed' => 0, 'skipped' => 2]]);
        $this->assertSame('07:55', DB::table('company_attendance_marks')->where('person_id', $this->people['karim'])->value('came_at'));

        // The numbers are remembered; a later file completes the day, and a closed day is left alone.
        $this->postJson($this->day('2026-12-21', 'office').'/commands:close', ['recordVersion' => 1])->assertOk();
        $again = [$row('12', '2026-12-21', '08:00', '18:00'), $row('12', '2026-12-22', '08:03', '17:00')];
        $this->postJson($import, ['codes' => [], 'rows' => $again])->assertOk()->assertJsonPath('data.closed', 1)->assertJsonPath('data.updated', 1);
        $this->postJson($import, ['codes' => [], 'rows' => [$again[1]]])->assertOk()->assertJsonPath('data.same', 1);
        $this->getJson(self::PATH.'/codes')->assertOk()->assertJsonCount(2, 'data.codes')->assertJsonCount(5, 'data.people');
    }

    public function test_the_closer_is_reminded_of_open_days_and_the_menu_knows_who_opens_the_page(): void
    {
        $this->rollCall('engineer', ['karim' => ['08:00', null]], [0], '2026-12-21')->assertOk();
        $this->rollCall('engineer', ['karim' => ['08:00', null]], [0], '2026-12-22')->assertOk();
        $this->assertSame(['attendance-site-open'], $this->bell('site-manager'), 'one line per place');
        $this->assertSame([[], []], [$this->bell('engineer'), $this->bell('hr')]);
        $this->as('site-manager')->getJson(self::PATH)->assertJsonPath('data.places.0.waitingDays', ['2026-12-21', '2026-12-22']);
        foreach (['hr' => true, 'engineer' => true, 'karim' => true, 'colleague' => false, 'admin' => false] as $who => $shown) {
            $this->as($who)->getJson('/api/v1/company/people/settings')->assertOk()->assertJsonPath('data.attendance', $shown);
        }
    }

    public function test_the_site_manager_is_warned_about_an_ended_safety_paper_and_can_still_mark_present(): void
    {
        DB::table('company_person_papers')->insert([
            'id' => (string) Str::uuid(), 'company_id' => self::CONTRACTOR, 'person_id' => $this->people['karim'], 'series_id' => (string) Str::uuid(), 'kind' => 'safety-training',
            'is_safety' => true, 'valid_until' => '2026-12-01', 'state' => 'current', 'record_version' => 1, 'created_by_account_id' => $this->accounts['hr'], 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->as('site-manager')->getJson($this->day())->assertOk()->assertJsonPath('data.people.1.safetyEnded', true)->assertJsonPath('data.people.0.safetyEnded', false);
        $this->as('engineer')->getJson($this->day())->assertOk()->assertJsonPath('data.people.1.safetyEnded', false);
        $this->rollCall('site-manager', ['karim' => ['08:00', null]])->assertOk();
    }

    private function clock(string $time): void
    {
        $this->travelTo(CarbonImmutable::parse(self::TODAY.' '.$time, CompanyPeopleAccess::TIME_ZONE));
    }

    private function day(string $day = self::TODAY, string $place = self::PROJECT): string
    {
        return self::PATH.'/places/'.$place.'/days/'.$day;
    }

    /**
     * @param  array<string,string|array{0:string,1:?string}>  $marks  person => a status, or the times of someone present
     * @param  list<int>  $versions
     */
    private function rollCall(string $who, array $marks, array $versions = [], string $day = self::TODAY, ?string $savedAt = null): TestResponse
    {
        $entries = [];
        foreach (array_keys($marks) as $index => $person) {
            $entries[] = $this->entry($person, $marks[$person], $versions[$index] ?? 0, $savedAt);
        }

        return $this->as($who)->putJson($this->day($day).'/marks', ['marks' => $entries]);
    }

    /**
     * @param  string|array{0:string,1:?string}  $mark
     * @return array<string,mixed>
     */
    private function entry(string $person, string|array $mark, int $version, ?string $savedAt = null): array
    {
        return [
            'personId' => $this->people[$person], 'status' => is_string($mark) ? $mark : 'present',
            'cameAt' => is_string($mark) ? null : $mark[0], 'leftAt' => is_string($mark) ? null : $mark[1], 'savedOnPhoneAt' => $savedAt, 'recordVersion' => $version,
        ];
    }

    /** @return list<string> */
    private function bell(string $who): array
    {
        $items = $this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');

        return array_values(array_map(static fn (array $item): string => $item['code'], array_filter($items, static fn (array $item): bool => $item['kind'] === 'attendance')));
    }

    private function as(string $who): self
    {
        Passport::actingAs($this->users[$who]);

        return $this;
    }

    /** @param array<string,mixed> $over */
    private function person(string $name, ?string $projectId, ?string $account = null, array $over = []): void
    {
        $this->people[$name] = (string) Str::uuid();
        DB::table('company_people')->insert([
            'id' => $this->people[$name], 'company_id' => self::CONTRACTOR, 'customer_account_id' => $account === null ? null : $this->accounts[$account], 'name_en' => $name,
            'job_en' => 'Job', 'project_id' => $projectId, 'started_on' => '2026-05-01', 'record_version' => 1, 'created_by_account_id' => $this->accounts['hr'],
            'created_at' => now(), 'updated_at' => now(), ...$over,
        ]);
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
    private function grant(string $who, string $role, array $permissions, string $kind): void
    {
        $companyId = (string) CustomerAccount::query()->find($this->accounts[$who])->company_id;
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$who], 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => $kind, 'scope_company_id' => $kind === 'company' ? $companyId : null,
            'scope_project_id' => $kind === 'contract' ? self::PROJECT : null, 'scope_tender_id' => null, 'scope_contract_id' => $kind === 'contract' ? self::CONTRACT : null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addYear(), 'grantor_customer_account_id' => $this->accounts[$who],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }
}
