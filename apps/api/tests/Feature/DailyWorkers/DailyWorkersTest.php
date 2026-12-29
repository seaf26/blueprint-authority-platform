<?php

namespace Tests\Feature\DailyWorkers;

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

/** Spec 373: daily-paid workers. Who must not see what, who must not approve, and that no day is lost or counted twice. */
final class DailyWorkersTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '7d000000-0000-0000-0000-000000000001';

    private const OWNER = '7d000000-0000-0000-0000-000000000002';

    private const RIVAL = '7d000000-0000-0000-0000-000000000003';

    private const PROJECT = '7d000000-0000-0000-0000-000000000004';

    private const SECOND = '7d000000-0000-0000-0000-000000000005';

    private const NOT_OURS = '7d000000-0000-0000-0000-000000000006';

    private const PATH = '/api/v1/company/workers';

    /** A Wednesday; its week began on Saturday the 19th. */
    private const TODAY = '2026-12-23';

    private const ID_NUMBER = '29001011234567';

    private const PHONE = '01000000001';

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    /** @var array<string,string> */
    private array $contracts = [];

    /** @var array<string,string> */
    private array $workers = [];

    /** @var array<string,string> */
    private array $trades = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->clock('09:00');
        foreach ([self::CONTRACTOR => 'Contractor', self::OWNER => 'Owner', self::RIVAL => 'Contractor'] as $id => $type) {
            Company::query()->create(['id' => $id, 'label' => 'Synthetic '.$id, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        foreach ([self::PROJECT => ['Nile Tower', self::CONTRACTOR], self::SECOND => ['Second Site', self::CONTRACTOR], self::NOT_OURS => ['Rival Site', self::RIVAL]] as $id => [$label, $builder]) {
            Project::query()->create([
                'id' => $id, 'label' => $label, 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
                'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => [],
            ]);
            $this->contracts[$id] = (string) Str::uuid();
            DB::table('contracts')->insert([
                'id' => $this->contracts[$id], 'project_id' => $id, 'owner_company_id' => self::OWNER, 'awarded_company_id' => $builder,
                'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1,
                'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
                'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->member('admin', self::CONTRACTOR, ['COMPANY_ADMINISTRATOR']);
        foreach (['hr', 'manager', 'engineer', 'both', 'director', 'manager-two', 'engineer-two', 'colleague'] as $who) {
            $this->member($who, self::CONTRACTOR);
        }
        $this->member('rival-hr', self::RIVAL);
        $this->member('owner-hr', self::OWNER);
        foreach (['hr', 'rival-hr', 'owner-hr'] as $who) {
            $this->grant($who, CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION]);
        }
        $this->grant('manager', 'contractor-site-manager', ['contract.read'], self::PROJECT);
        $this->grant('engineer', 'contractor-site-engineer', ['contract.read'], self::PROJECT);
        $this->grant('both', 'contractor-site-manager', ['contract.read'], self::PROJECT);
        $this->grant('both', 'contractor-site-engineer', ['contract.read'], self::PROJECT);
        $this->grant('director', 'contractor-director', ['contract.read'], self::PROJECT);
        $this->grant('manager-two', 'contractor-site-manager', ['contract.read'], self::SECOND);
        $this->grant('engineer-two', 'contractor-site-engineer', ['contract.read'], self::SECOND);
        foreach ([self::CONTRACTOR, self::OWNER, self::RIVAL] as $company) {
            DB::table('company_hr_settings')->insert(['company_id' => $company, 'enabled' => true, 'record_version' => 1, 'changed_by_account_id' => $this->accounts['admin'], 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->trades = collect($this->as('hr')->getJson(self::PATH)->assertOk()->json('data.trades'))->pluck('id', 'nameEn')->all();
        $this->add('ali', 'Carpenter', ['phone' => self::PHONE, 'idNumber' => self::ID_NUMBER]);
        $this->add('badr', 'Helper');
    }

    public function test_only_people_with_a_part_in_it_open_anything_and_no_other_company_does(): void
    {
        $this->tick('engineer', ['ali' => true])->assertOk();
        $rate = $this->rate('manager', 'Carpenter', 400)->json('data.trades.0.rates.0.id');
        $day = $this->day();
        foreach (['colleague', 'admin', 'owner-hr', 'rival-hr'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertStatus($who === 'rival-hr' ? 200 : 404);
            $this->getJson($day)->assertNotFound();
            $this->getJson($day.'/headcount')->assertNotFound();
            $this->getJson(self::PATH.'/places/'.self::PROJECT.'/weeks/'.self::TODAY)->assertNotFound();
            $this->putJson($day.'/ticks', ['ticks' => [$this->entry('ali', false, 1)], 'counts' => []])->assertNotFound();
            $this->postJson($day.'/commands:approve', ['recordVersion' => 1, 'twoSitesSeen' => true])->assertNotFound();
            $this->postJson($day.'/commands:send-back', ['recordVersion' => 1, 'note' => 'No'])->assertNotFound();
            $this->postJson($day.'/commands:reopen', ['recordVersion' => 1, 'reason' => 'No'])->assertNotFound();
            $this->postJson(self::PATH.'/places/'.self::PROJECT.'/workers', ['worker' => $this->worker('x x', 'Helper'), 'sameNameSeen' => false])->assertNotFound();
            $this->postJson(self::PATH.'/places/'.self::PROJECT.'/commands:find', ['name' => 'ali'])->assertNotFound();
            $this->postJson(self::PATH.'/places/'.self::PROJECT.'/workers/'.$this->workers['ali'].'/commands:unlist')->assertNotFound();
            $this->getJson(self::PATH.'/'.$this->workers['ali'])->assertNotFound();
            $this->putJson(self::PATH.'/'.$this->workers['ali'], ['worker' => $this->worker('x x', 'Helper'), 'recordVersion' => 1])->assertNotFound();
            $this->postJson(self::PATH.'/'.$this->workers['ali'].'/commands:show-number')->assertNotFound();
            $this->postJson(self::PATH.'/rates/'.$rate.'/commands:decide', ['approve' => true, 'recordVersion' => 1])->assertNotFound();
        }
        // Another contractor has the page, with its own site and trades and nothing of ours, even through its own site.
        $rival = $this->as('rival-hr')->getJson(self::PATH)->assertJsonPath('data.places.*.id', [self::NOT_OURS]);
        $this->assertSame([], array_intersect($this->trades, $rival->json('data.trades.*.id')));
        $this->postJson(self::PATH.'/places/'.self::NOT_OURS.'/commands:find', ['name' => 'ali'])->assertOk()->assertJsonPath('data.workers', []);
        $this->postJson(self::PATH.'/places/'.self::NOT_OURS.'/workers/'.$this->workers['ali'].'/commands:list')->assertNotFound();
        $this->postJson(self::PATH.'/places/'.self::NOT_OURS.'/workers', ['worker' => $this->worker('X X', 'Helper'), 'sameNameSeen' => false])->assertUnprocessable();
        // The same ID number in another company says nothing about ours.
        $this->postJson(self::PATH.'/places/'.self::NOT_OURS.'/workers', ['worker' => ['name' => 'Ali Rival', 'tradeId' => $rival->json('data.trades.0.id'), 'phone' => null, 'idNumber' => self::ID_NUMBER], 'sameNameSeen' => false])->assertOk();

        foreach (['engineer', 'manager', 'both', 'director'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertOk()->assertJsonPath('data.places.*.id', [self::PROJECT]);
            $this->getJson($this->day(self::TODAY, self::SECOND))->assertNotFound();
            $this->getJson(self::PATH.'/places/'.self::SECOND.'/weeks/'.self::TODAY)->assertNotFound();
        }
        $this->as('hr')->getJson(self::PATH)->assertJsonPath('data.places.*.id', [self::PROJECT, self::SECOND]);
        // HR has no place in a project of somebody else.
        $this->getJson($this->day(self::TODAY, self::NOT_OURS))->assertNotFound();
        $this->as('engineer')->getJson('/api/v1/company/people/settings')->assertJsonPath('data.workers', true);
        $this->as('colleague')->getJson('/api/v1/company/people/settings')->assertJsonPath('data.workers', false);
        $this->as('owner-hr')->getJson('/api/v1/company/people/settings')->assertJsonPath('data.workers', false);
        DB::table('company_hr_settings')->update(['enabled' => false]);
        foreach (['hr', 'engineer', 'manager', 'director'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
        }
    }

    public function test_an_id_number_is_opened_by_hr_only_and_is_nowhere_else(): void
    {
        $this->tick('engineer', ['ali' => true])->assertOk();
        $ali = self::PATH.'/'.$this->workers['ali'];
        $this->as('engineer')->getJson($ali)->assertNotFound();
        $this->postJson($ali.'/commands:show-number')->assertNotFound();
        $this->as('director')->getJson($ali)->assertNotFound();
        $this->as('manager')->getJson($ali)->assertOk()->assertJsonPath('data.phone', self::PHONE)->assertJsonPath('data.hasIdNumber', true)->assertJsonMissingPath('data.history');
        $this->postJson($ali.'/commands:show-number')->assertForbidden();
        $this->assertSame(0, DB::table('company_worker_history')->where('action', 'number-opened')->count());
        $this->as('hr')->postJson($ali.'/commands:show-number')->assertOk()->assertExactJson(['data' => ['idNumber' => self::ID_NUMBER]]);
        $this->getJson($ali)->assertJsonPath('data.history.0.action', 'number-opened')->assertJsonPath('data.history.0.by', 'hr');

        foreach (['hr', 'manager', 'engineer', 'director'] as $who) {
            $this->as($who);
            foreach ([self::PATH, $this->day(), $this->day().'/headcount', self::PATH.'/places/'.self::PROJECT.'/weeks/'.self::TODAY, self::PATH.'/places/all/weeks/'.self::TODAY, '/api/v1/me/notifications'] as $path) {
                $content = (string) $this->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->getContent();
                $this->assertStringNotContainsString(self::ID_NUMBER, $content, $path);
                $this->assertStringNotContainsString(self::PHONE, $content, $path);
            }
        }
        $this->assertStringNotContainsString(self::ID_NUMBER, (string) $this->as('hr')->getJson($ali)->getContent());
        // The database holds neither the number nor the phone as text, and the list of columns has no place for a location or a wage.
        foreach (['company_workers', 'company_worker_history'] as $table) {
            $stored = DB::table($table)->get()->toJson();
            $this->assertStringNotContainsString(self::ID_NUMBER, $stored);
            $this->assertStringNotContainsString(self::PHONE, $stored);
        }
        foreach (['company_workers', 'company_worker_days', 'company_worker_ticks', 'company_worker_counts', 'company_worker_sites'] as $table) {
            $this->assertSame([], array_filter(Schema::getColumnListing($table), static fn (string $column): bool => preg_match('/latitude|longitude|location|gps|amount|wage|paid|photo/i', $column) === 1));
        }
    }

    public function test_a_site_engineer_never_receives_a_rate_or_an_amount(): void
    {
        $this->rate('director', 'Carpenter', 431.5)->assertOk();
        $this->tick('engineer', ['ali' => true])->assertOk();
        foreach ([self::PATH, $this->day(), $this->day().'/headcount', self::PATH.'/places/'.self::PROJECT.'/weeks/'.self::TODAY, self::PATH.'/places/all/weeks/'.self::TODAY] as $path) {
            $content = (string) $this->as('engineer')->getJson($path)->assertOk()->getContent();
            foreach (['431', 'amount', 'wages', 'missingRate', 'hasIdNumber', 'hasPhone'] as $word) {
                $this->assertStringNotContainsString('"'.$word, $content, $path);
                $this->assertStringNotContainsString(':431', $content, $path);
            }
        }
        $this->getJson(self::PATH.'/rates')->assertNotFound();
        $this->postJson(self::PATH.'/rates', ['tradeId' => $this->trades['Helper'], 'amount' => 1, 'from' => self::TODAY])->assertNotFound();
        $this->postJson(self::PATH.'/trades', ['nameAr' => null, 'nameEn' => 'Crane driver'])->assertForbidden();
        foreach (['manager', 'director', 'hr'] as $who) {
            $this->as($who)->getJson($this->day())->assertOk()->assertJsonPath('data.wages.total', 431.5);
        }
        // Someone who manages one site and only ticks at another reads amounts at the first, and none for both together.
        $this->grant('engineer', 'contractor-site-manager', ['contract.read'], self::SECOND);
        $this->as('engineer')->getJson($this->day())->assertOk()->assertJsonMissingPath('data.wages');
        $this->getJson($this->day(self::TODAY, self::SECOND))->assertOk()->assertJsonPath('data.wages.total', 0);
        $this->getJson(self::PATH.'/places/all/weeks/'.self::TODAY)->assertOk()->assertJsonMissingPath('data.wages')->assertJsonMissingPath('data.workers.0.amount');
    }

    public function test_the_person_who_ticked_cannot_approve_and_the_manager_approves_what_was_on_the_screen(): void
    {
        $this->as('manager')->putJson($this->day().'/ticks', ['ticks' => [$this->entry('ali', true)], 'counts' => []])->assertForbidden();
        $this->as('hr')->putJson($this->day().'/ticks', ['ticks' => [$this->entry('ali', true)], 'counts' => []])->assertForbidden();
        $this->approve('manager', 0)->assertConflict()->assertJsonPath('error.code', 'DAY_EMPTY');
        $this->tick('both', ['ali' => true])->assertOk()->assertJsonPath('data.recordVersion', 1)->assertJsonPath('data.state', 'open');
        $this->approve('engineer', 1)->assertForbidden();
        $this->approve('director', 1)->assertForbidden();
        $this->approve('both', 1)->assertConflict()->assertJsonPath('error.code', 'YOU_TICKED');
        // Another engineer changes the same tick back; the first one still filled in the sheet.
        $this->tick('engineer', ['ali' => false, 'badr' => true], [1, 0])->assertOk()->assertJsonPath('data.recordVersion', 2);
        $this->approve('both', 2)->assertConflict()->assertJsonPath('error.code', 'YOU_TICKED');
        $this->approve('manager', 1)->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->approve('manager', 2)->assertOk()->assertJsonPath('data.state', 'approved')->assertJsonPath('data.approvedBy', 'manager')->assertJsonPath('data.workers.*.name', ['badr']);
        $this->approve('manager', 3)->assertConflict();
        $this->tick('engineer', ['ali' => true], [2])->assertConflict()->assertJsonPath('error.code', 'DAY_APPROVED');
        $this->assertSame(1, DB::table('company_worker_ticks')->where('came', true)->count());

        // Only HR reopens, with a reason; the day waits for an approval again, still not by whoever ticked.
        foreach (['manager', 'engineer', 'director'] as $who) {
            $this->as($who)->postJson($this->day().'/commands:reopen', ['recordVersion' => 3, 'reason' => 'Mistake'])->assertForbidden();
        }
        $this->as('hr')->postJson($this->day().'/commands:reopen', ['recordVersion' => 3, 'reason' => ' '])->assertUnprocessable();
        $this->postJson($this->day().'/commands:reopen', ['recordVersion' => 3, 'reason' => 'Badr was at home'])->assertOk()->assertJsonPath('data.state', 'open')->assertJsonPath('data.approvedBy', null);
        $this->tick('engineer', ['badr' => false, 'ali' => true], [1, 2])->assertOk();
        $this->approve('both', 5)->assertConflict();
        // HR may stand in for a manager who is away.
        $this->approve('hr', 5)->assertOk()->assertJsonPath('data.history.*.action', ['approved', 'saved', 'reopened', 'approved', 'saved', 'saved'])->assertJsonPath('data.history.2.reason', 'Badr was at home');
        $this->assertStringNotContainsString('at home', DB::table('company_worker_history')->get()->toJson());
    }

    public function test_a_day_sent_back_says_why_and_returns_when_it_is_changed(): void
    {
        $this->tick('engineer', ['ali' => true])->assertOk();
        $this->as('engineer')->postJson($this->day().'/commands:send-back', ['recordVersion' => 1, 'note' => 'x'])->assertForbidden();
        $this->as('manager')->postJson($this->day().'/commands:send-back', ['recordVersion' => 1, 'note' => ''])->assertUnprocessable();
        $this->postJson($this->day().'/commands:send-back', ['recordVersion' => 1, 'note' => 'Badr was here too'])->assertOk()->assertJsonPath('data.state', 'returned');
        $this->approve('manager', 2)->assertConflict();
        $this->assertSame(['workers-sent-back'], $this->bell('engineer'));
        $this->as('engineer')->getJson($this->day())->assertJsonPath('data.note', 'Badr was here too')->assertJsonMissingPath('data.history');
        $this->tick('engineer', ['badr' => true])->assertOk()->assertJsonPath('data.state', 'open')->assertJsonPath('data.note', null);
        $this->assertSame([], $this->bell('engineer'));
        // Sent back a second time, and right as it stands: the engineer says so without changing anything.
        $this->as('manager')->postJson($this->day().'/commands:send-back', ['recordVersion' => 3, 'note' => 'Sure?'])->assertOk();
        $this->tick('engineer', ['ali' => true, 'badr' => true])->assertOk()->assertJsonPath('data.state', 'returned');
        $this->tick('engineer', [])->assertOk()->assertJsonPath('data.state', 'open')->assertJsonPath('data.recordVersion', 5);
        $this->tick('engineer', [])->assertOk()->assertJsonPath('data.recordVersion', 5);
        $this->approve('manager', 5)->assertOk()->assertJsonCount(2, 'data.workers');
        $this->tick('engineer', [])->assertOk()->assertJsonPath('data.state', 'approved')->assertJsonPath('data.recordVersion', 6);
    }

    public function test_work_sent_again_by_a_phone_changes_nothing_and_an_old_answer_does_not_win(): void
    {
        $sub = $this->subcontractor();
        $body = [
            'ticks' => [$this->entry('ali', true, 0, '2026-12-23T06:40:00Z'), $this->entry('badr', false)],
            'counts' => [['subcontractorId' => $sub, 'tradeId' => $this->trades['Mason'], 'headcount' => 6, 'recordVersion' => 0, 'savedOnPhoneAt' => '2027-01-01T00:00:00Z']],
        ];
        for ($send = 0; $send < 3; $send++) {
            $this->as('engineer')->putJson($this->day().'/ticks', $body)->assertOk()->assertJsonPath('data.recordVersion', 1);
        }
        $this->assertSame(1, DB::table('company_worker_ticks')->count(), 'a person who did not come leaves no line');
        $this->assertSame(1, DB::table('company_worker_history')->where('action', 'saved')->count());
        $tick = DB::table('company_worker_ticks')->first();
        $this->assertSame('2026-12-23 06:40:00', $tick->saved_on_phone_at);
        $this->assertSame('2026-12-23 07:00:00', $tick->received_at);
        $this->assertNull(DB::table('company_worker_counts')->value('saved_on_phone_at'), 'an impossible phone clock is left out');

        // Two people: the second one's phone still shows the first version.
        $this->tick('both', ['ali' => false], [1])->assertOk();
        $this->tick('engineer', ['ali' => true], [1])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->tick('engineer', ['ali' => false, 'badr' => true], [1, 0])->assertOk('the same answer as the one on record is accepted whatever it saw');
        $body['counts'][0] = [...$body['counts'][0], 'headcount' => 0, 'recordVersion' => 1];
        $this->as('engineer')->putJson($this->day().'/ticks', ['ticks' => [], 'counts' => $body['counts']])->assertOk()->assertJsonPath('data.counts.0.headcount', 0)->assertJsonPath('data.counts.0.recordVersion', 2);
        // A late phone cannot bring the old number back; a person who sees the line can.
        $this->putJson($this->day().'/ticks', ['ticks' => [], 'counts' => [[...$body['counts'][0], 'headcount' => 6, 'recordVersion' => 0]]])->assertConflict();

        // The day is approved before a late phone sends the very same sheet: nothing to change, so nothing to refuse.
        $this->approve('manager', 4)->assertOk();
        $this->tick('engineer', ['badr' => true])->assertOk()->assertJsonPath('data.recordVersion', 5);
        $this->tick('engineer', ['badr' => false], [1])->assertConflict()->assertJsonPath('error.code', 'DAY_APPROVED');
    }

    public function test_a_person_taken_off_the_list_while_the_phone_had_no_signal_keeps_the_day(): void
    {
        $this->as('manager')->postJson(self::PATH.'/places/'.self::PROJECT.'/workers/'.$this->workers['ali'].'/commands:unlist')->assertOk();
        $this->as('engineer')->getJson($this->day())->assertJsonPath('data.workers.*.name', ['badr']);
        $this->tick('engineer', ['ali' => true])->assertOk()->assertJsonPath('data.workers.0.isListed', false);
        // Never on the list of this site is something else.
        $this->add('omar', 'Helper', [], 'hr', self::SECOND);
        $this->tick('engineer', ['omar' => true])->assertConflict()->assertJsonPath('error.code', 'WORKER_NOT_HERE');
        // The site role is taken away before the phone finds a signal.
        ScopedAccessGrant::query()->where('customer_account_id', $this->accounts['engineer'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->tick('engineer', ['badr' => true])->assertNotFound();
    }

    public function test_the_same_person_at_two_sites_is_allowed_warned_about_and_counted_once(): void
    {
        $this->rate('director', 'Carpenter', 400)->assertOk();
        $this->as('hr')->postJson(self::PATH.'/places/'.self::SECOND.'/workers/'.$this->workers['ali'].'/commands:list')->assertOk();
        $this->tick('engineer', ['ali' => true])->assertOk()->assertJsonPath('data.workers.0.elsewhere', []);
        $second = $this->tick('engineer-two', ['ali' => true], [], self::TODAY, self::SECOND)->assertOk();
        // Told that it is so; the name of the other site is for people who work there.
        $second->assertJsonPath('data.workers.0.elsewhere', [['label' => null]]);
        $this->assertStringNotContainsString('Nile Tower', (string) $second->getContent());
        $this->as('hr')->getJson($this->day())->assertJsonPath('data.workers.0.elsewhere', [['label' => 'Second Site']]);
        foreach (['manager', 'manager-two', 'hr'] as $who) {
            $this->assertContains('workers-two-sites', $this->bell($who), $who);
        }
        $this->assertSame([], $this->bell('engineer'));

        $this->approve('manager', 1)->assertConflict()->assertJsonPath('error.code', 'TWO_SITES');
        $this->approve('manager', 1, true)->assertOk();
        $this->approve('manager-two', 1, true, self::SECOND)->assertOk();
        $this->assertNotContains('workers-two-sites', $this->bell('hr'), 'both managers have seen it');
        $week = $this->as('hr')->getJson(self::PATH.'/places/all/weeks/'.self::TODAY)->assertOk();
        $week->assertJsonPath('data.workers.0.approvedDays', 1)->assertJsonPath('data.workers.0.amount', 400)->assertJsonPath('data.workers.0.days.4', ['state' => 'approved', 'twoSites' => true])->assertJsonPath('data.wages.total', 400);
        // Put right at one of them: the warning goes.
        $this->as('hr')->postJson($this->day(self::TODAY, self::SECOND).'/commands:reopen', ['recordVersion' => 2, 'reason' => 'Two sites'])->assertOk();
        $this->assertContains('workers-two-sites', $this->bell('hr'));
        $this->tick('engineer-two', ['ali' => false], [1], self::TODAY, self::SECOND)->assertOk();
        $this->assertNotContains('workers-two-sites', $this->bell('hr'));
        $this->as('hr')->getJson($this->day())->assertJsonPath('data.workers.0.elsewhere', []);
    }

    public function test_days_are_added_up_by_day_and_week_at_the_rate_of_each_day(): void
    {
        $sub = $this->subcontractor();
        $this->rate('director', 'Carpenter', 400, '2026-12-01')->assertOk();
        $this->rate('director', 'Carpenter', 450.75, '2026-12-21')->assertOk();
        foreach (['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'] as $day) {
            $this->tick('engineer', ['ali' => true, 'badr' => $day !== '2026-12-20'], [], $day)->assertOk();
        }
        $this->as('engineer')->putJson($this->day('2026-12-20').'/ticks', ['ticks' => [], 'counts' => [['subcontractorId' => $sub, 'tradeId' => $this->trades['Mason'], 'headcount' => 7, 'recordVersion' => 0, 'savedOnPhoneAt' => null]]])->assertOk();
        foreach (['2026-12-18' => 1, '2026-12-19' => 1, '2026-12-20' => 2, '2026-12-21' => 1] as $day => $version) {
            $this->approve('manager', $version, false, self::PROJECT, $day)->assertOk();
        }
        // Friday the 18th belongs to the week before.
        $week = $this->as('manager')->getJson(self::PATH.'/places/'.self::PROJECT.'/weeks/2026-12-22')->assertOk()
            ->assertJsonPath('data.days.0', ['day' => '2026-12-19', 'state' => 'approved'])->assertJsonPath('data.days.3.state', 'waiting')->assertJsonPath('data.days.6', ['day' => '2026-12-25', 'state' => 'none']);
        $ali = collect($week->json('data.workers'))->firstWhere('name', 'ali');
        $this->assertSame([3, 1, 1250.75, false], [$ali['approvedDays'], $ali['waitingDays'], $ali['amount'], $ali['missingRate']]);
        $badr = collect($week->json('data.workers'))->firstWhere('name', 'badr');
        $this->assertSame([2, 1, 0, true], [$badr['approvedDays'], $badr['waitingDays'], $badr['amount'], $badr['missingRate']], 'no rate is guessed');
        $week->assertJsonPath('data.wages.total', 1250.75)->assertJsonPath('data.subcontractors', [['name' => 'Synthetic Masons', 'tradeId' => $this->trades['Mason'], 'days' => [0, 7, 0, 0, 0, 0, 0]]]);
        $this->assertSame([1, 1, 1, 1, 0, 0, 0], collect($week->json('data.trades'))->firstWhere('tradeId', $this->trades['Carpenter'])['days']);
        $this->getJson(self::PATH.'/places/'.self::PROJECT.'/weeks/2026-12-18')->assertJsonPath('data.workers.0.approvedDays', 1)->assertJsonPath('data.workers.0.amount', 400);
        $this->getJson(self::PATH.'/places/'.self::PROJECT.'/weeks/2026-12-24')->assertUnprocessable();
    }

    public function test_the_daily_report_receives_numbers_by_trade_after_approval_and_nothing_else(): void
    {
        $sub = $this->subcontractor();
        $this->as('engineer')->getJson($this->day().'/headcount')->assertOk()->assertExactJson(['data' => ['day' => self::TODAY, 'state' => 'none', 'total' => null, 'trades' => []]]);
        $this->as('engineer')->putJson($this->day().'/ticks', ['ticks' => [$this->entry('ali', true), $this->entry('badr', true)], 'counts' => [['subcontractorId' => $sub, 'tradeId' => $this->trades['Carpenter'], 'headcount' => 4, 'recordVersion' => 0, 'savedOnPhoneAt' => null]]])->assertOk();
        $this->getJson($this->day().'/headcount')->assertExactJson(['data' => ['day' => self::TODAY, 'state' => 'waiting', 'total' => null, 'trades' => []]]);
        $this->rate('director', 'Carpenter', 400)->assertOk();
        $this->approve('manager', 1)->assertOk();
        $this->as('engineer')->getJson($this->day().'/headcount')->assertExactJson(['data' => ['day' => self::TODAY, 'state' => 'approved', 'total' => 6, 'trades' => [
            ['nameAr' => 'نجار مسلح', 'nameEn' => 'Carpenter', 'count' => 5], ['nameAr' => 'عامل مساعد', 'nameEn' => 'Helper', 'count' => 1],
        ]]]);
    }

    public function test_a_worker_is_added_once_and_only_hr_replaces_an_id_number(): void
    {
        $path = self::PATH.'/places/'.self::PROJECT.'/workers';
        // The same paper written with Arabic digits and spaces.
        $this->as('engineer')->postJson($path, ['worker' => $this->worker('Somebody Else', 'Helper', ['idNumber' => '٢٩٠٠١٠١ ١٢٣٤٥٦٧']), 'sameNameSeen' => true])->assertConflict()->assertJsonPath('error.code', 'WORKER_EXISTS');
        $this->postJson($path, ['worker' => $this->worker(' ali  ', 'Helper'), 'sameNameSeen' => false])->assertConflict()->assertJsonPath('error.code', 'SAME_NAME');
        $this->postJson($path, ['worker' => $this->worker('ali', 'Helper'), 'sameNameSeen' => true])->assertOk();
        $this->postJson(self::PATH.'/places/'.self::PROJECT.'/commands:find', ['name' => 'AL'])->assertOk()->assertJsonCount(2, 'data.workers')
            ->assertJsonPath('data.workers.0', ['id' => $this->postJson(self::PATH.'/places/'.self::PROJECT.'/commands:find', ['name' => 'ali'])->json('data.workers.0.id'), 'name' => 'ali', 'tradeId' => DB::table('company_workers')->orderBy('id')->where('name', 'ali')->value('trade_id'), 'isHere' => true]);
        $this->postJson(self::PATH.'/places/'.self::PROJECT.'/commands:find', ['name' => '%%'])->assertOk()->assertJsonPath('data.workers', []);
        foreach ([['name' => 'x'], ['phone' => 'call me'], ['idNumber' => '12'], ['idNumber' => 'ABCDEF'], ['tradeId' => (string) Str::uuid()], ['extra' => 1]] as $wrong) {
            $this->postJson($path, ['worker' => [...$this->worker('Wrong Worker', 'Helper'), ...$wrong], 'sameNameSeen' => false])->assertUnprocessable();
        }

        $badr = self::PATH.'/'.$this->workers['badr'];
        $this->as('manager')->putJson($badr, ['worker' => $this->worker('badr', 'Helper', ['phone' => '+20 100 000 0002', 'idNumber' => 'A1234567']), 'recordVersion' => 1])->assertOk()->assertJsonPath('data.phone', '+201000000002')->assertJsonPath('data.hasIdNumber', true);
        $this->putJson($badr, ['worker' => $this->worker('badr', 'Helper', ['idNumber' => 'A7654321']), 'recordVersion' => 2])->assertForbidden();
        $this->putJson($badr, ['worker' => $this->worker('badr', 'Helper'), 'recordVersion' => 1])->assertConflict();
        $this->as('hr')->putJson($badr, ['worker' => $this->worker('badr', 'Helper', ['idNumber' => self::ID_NUMBER]), 'recordVersion' => 2])->assertConflict()->assertJsonPath('error.code', 'WORKER_EXISTS');
        $this->putJson($badr, ['worker' => $this->worker('badr', 'Helper', ['idNumber' => 'A7654321']), 'recordVersion' => 2])->assertOk()->assertJsonPath('data.history.0.fields', ['phone', 'idNumber']);
        $this->as('manager-two')->getJson($badr)->assertNotFound();
    }

    public function test_a_corrected_trade_reaches_waiting_days_and_leaves_approved_ones(): void
    {
        foreach (['2026-12-21', '2026-12-22'] as $day) {
            $this->tick('engineer', ['ali' => true], [], $day)->assertOk();
        }
        $this->approve('manager', 1, false, self::PROJECT, '2026-12-21')->assertOk();
        $this->as('manager')->putJson(self::PATH.'/'.$this->workers['ali'], ['worker' => $this->worker('ali', 'Mason'), 'recordVersion' => 1])->assertOk();
        $this->getJson($this->day('2026-12-21'))->assertJsonPath('data.workers.0.tradeId', $this->trades['Carpenter'])->assertJsonPath('data.recordVersion', 2);
        // An approval of the sheet as it was before the correction must look again.
        $this->getJson($this->day('2026-12-22'))->assertJsonPath('data.workers.0.tradeId', $this->trades['Mason'])->assertJsonPath('data.recordVersion', 2);
        $this->approve('manager', 1, false, self::PROJECT, '2026-12-22')->assertConflict();
    }

    public function test_the_director_approves_rates_and_a_suggestion_changes_no_amount(): void
    {
        $this->tick('engineer', ['ali' => true])->assertOk();
        $first = $this->rate('manager', 'Carpenter', 380)->assertOk()->assertJsonPath('data.canDecide', false)->assertJsonPath('data.library', [])->json('data.trades.0.rates.0');
        $this->assertSame('waiting', $first['state']);
        $this->as('manager')->getJson($this->day())->assertJsonPath('data.wages.total', 0)->assertJsonPath('data.wages.trades.0.rate', null);
        $this->postJson(self::PATH.'/rates/'.$first['id'].'/commands:decide', ['approve' => true, 'recordVersion' => 1])->assertForbidden();
        $this->assertSame(['workers-rate-waiting'], $this->bell('director'));
        $second = $this->rate('hr', 'Carpenter', 390)->assertOk()->json('data.trades.0.rates');
        $this->assertEqualsCanonicalizing(['waiting', 'replaced'], array_column($second, 'state'));
        $this->as('director')->postJson(self::PATH.'/rates/'.$first['id'].'/commands:decide', ['approve' => true, 'recordVersion' => 1])->assertConflict();
        $waiting = collect($second)->firstWhere('state', 'waiting');
        $this->postJson(self::PATH.'/rates/'.$waiting['id'].'/commands:decide', ['approve' => true, 'recordVersion' => 1])->assertOk()->assertJsonPath('data.trades.0.today', 390)->assertJsonPath('data.canDecide', true);
        $this->postJson(self::PATH.'/rates/'.$waiting['id'].'/commands:decide', ['approve' => false, 'recordVersion' => 1])->assertConflict();
        $this->assertSame([], $this->bell('director'));
        $this->as('manager')->getJson($this->day())->assertJsonPath('data.wages.total', 390);
        // The same start date decided later wins; the earlier line stays.
        $this->travel(1)->minutes();
        $this->rate('director', 'Carpenter', 395)->assertOk()->assertJsonPath('data.trades.0.today', 395)->assertJsonCount(3, 'data.trades.0.rates');
        foreach ([0, -5, 1.234, '400', 1_000_001] as $wrong) {
            $this->rate('director', 'Carpenter', $wrong)->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('shared_audit_events')->count(), 'nothing reaches the project activity log');
    }

    public function test_day_rates_of_labour_are_offered_from_the_rate_library_to_the_director_only(): void
    {
        $part = static fn (string $kind, string $name, string $unit, float $cost): array => ['kind' => $kind, 'name' => $name, 'quantity' => 1, 'unit' => $unit, 'unitCost' => $cost, 'wastePct' => 0];
        DB::table('company_rate_items')->insert([
            'id' => (string) Str::uuid(), 'company_id' => self::CONTRACTOR, 'code' => 'T-1', 'description' => 'Formwork', 'unit' => 'm2', 'is_active' => true, 'record_version' => 1,
            'parts' => json_encode([$part('labour', 'Carpenter gang', 'day', 420), $part('labour', 'By area', 'm2', 60), $part('material', 'Timber', 'day', 9), $part('labour', 'نجار', 'يومية', 410)], JSON_THROW_ON_ERROR),
            'created_by_account_id' => $this->accounts['admin'], 'updated_by_account_id' => $this->accounts['admin'], 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->as('director')->getJson(self::PATH.'/rates')->assertOk()->assertJsonPath('data.library', [['name' => 'Carpenter gang', 'amount' => 420], ['name' => 'نجار', 'amount' => 410]]);
        foreach (['manager', 'hr'] as $who) {
            $this->as($who)->getJson(self::PATH.'/rates')->assertOk()->assertJsonPath('data.library', []);
        }
    }

    public function test_days_are_checked_and_an_empty_day_can_be_approved(): void
    {
        foreach (['2026-12-24', '2026-11-21'] as $day) {
            $this->tick('engineer', ['ali' => true], [], $day)->assertUnprocessable();
        }
        $this->tick('engineer', ['ali' => true], [], '2026-11-22')->assertOk();
        $entry = $this->entry('ali', true);
        foreach ([[], [$entry, $entry], [[...$entry, 'came' => 1]], [[...$entry, 'recordVersion' => -1]], [[...$entry, 'name' => 'ali']]] as $wrong) {
            $this->as('engineer')->putJson($this->day().'/ticks', ['ticks' => $wrong, 'counts' => []])->assertUnprocessable();
        }
        $this->putJson($this->day().'/ticks', ['ticks' => [], 'counts' => [['subcontractorId' => (string) Str::uuid(), 'tradeId' => $this->trades['Mason'], 'headcount' => 2, 'recordVersion' => 0, 'savedOnPhoneAt' => null]]])->assertUnprocessable();
        $this->tick('engineer', ['ali' => false, 'badr' => false])->assertOk()->assertJsonPath('data.state', 'open')->assertJsonPath('data.recordVersion', 1);
        $this->tick('engineer', ['ali' => false, 'badr' => false])->assertOk()->assertJsonPath('data.recordVersion', 1);
        $this->approve('manager', 1)->assertOk()->assertJsonPath('data.workers', []);
        $this->as('engineer')->getJson($this->day().'/headcount')->assertJsonPath('data.total', 0);
    }

    public function test_the_manager_hears_about_a_day_that_waits_from_the_next_morning(): void
    {
        $this->tick('engineer', ['ali' => true])->assertOk();
        $this->assertSame([], $this->bell('manager'));
        $this->clock('00:05', '2026-12-24');
        $this->assertSame(['workers-to-approve'], $this->bell('manager'));
        $content = (string) $this->as('manager')->getJson('/api/v1/me/notifications')->getContent();
        $this->assertStringContainsString('/dashboard/company/workers?place='.self::PROJECT.'&day='.self::TODAY, str_replace('\/', '/', $content));
        $this->assertStringNotContainsString('ali', (string) json_encode(collect(json_decode($content, true)['data']['items'])->where('kind', 'workers')->pluck('projectLabel')));
        $this->assertSame([], $this->bell('hr'));
        $this->assertSame([], $this->bell('manager-two'));
        $this->as('manager')->getJson(self::PATH)->assertJsonPath('data.places.0.waitingDays', [self::TODAY])->assertJsonPath('data.places.0.workers', 2);
        $this->approve('manager', 1)->assertOk();
        $this->assertSame([], $this->bell('manager'));
    }

    private function clock(string $time, string $day = self::TODAY): void
    {
        $this->travelTo(CarbonImmutable::parse($day.' '.$time, CompanyPeopleAccess::TIME_ZONE));
    }

    private function day(string $day = self::TODAY, string $place = self::PROJECT): string
    {
        return self::PATH.'/places/'.$place.'/days/'.$day;
    }

    /**
     * @param  array<string,bool>  $ticks
     * @param  list<int>  $versions
     */
    private function tick(string $who, array $ticks, array $versions = [], string $day = self::TODAY, string $place = self::PROJECT): TestResponse
    {
        $entries = [];
        foreach (array_keys($ticks) as $index => $worker) {
            $entries[] = $this->entry($worker, $ticks[$worker], $versions[$index] ?? 0);
        }

        return $this->as($who)->putJson($this->day($day, $place).'/ticks', ['ticks' => $entries, 'counts' => []]);
    }

    /** @return array<string,mixed> */
    private function entry(string $worker, bool $came, int $version = 0, ?string $savedAt = null): array
    {
        return ['workerId' => $this->workers[$worker], 'came' => $came, 'recordVersion' => $version, 'savedOnPhoneAt' => $savedAt];
    }

    private function approve(string $who, int $version, bool $seen = false, string $place = self::PROJECT, string $day = self::TODAY): TestResponse
    {
        return $this->as($who)->postJson($this->day($day, $place).'/commands:approve', ['recordVersion' => $version, 'twoSitesSeen' => $seen]);
    }

    private function rate(string $who, string $trade, mixed $amount, string $from = self::TODAY): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/rates', ['tradeId' => $this->trades[$trade], 'amount' => $amount, 'from' => $from]);
    }

    private function subcontractor(): string
    {
        $this->as('engineer')->postJson(self::PATH.'/subcontractors', ['name' => 'Synthetic Masons'])->assertOk();

        return (string) $this->postJson(self::PATH.'/subcontractors', ['name' => ' Synthetic  Masons'])->assertOk()->assertJsonCount(1, 'data.subcontractors')->json('data.subcontractors.0.id');
    }

    /**
     * @param  array<string,mixed>  $over
     * @return array<string,mixed>
     */
    private function worker(string $name, string $trade, array $over = []): array
    {
        return ['name' => $name, 'tradeId' => $this->trades[$trade], 'phone' => null, 'idNumber' => null, ...$over];
    }

    /** @param array<string,mixed> $over */
    private function add(string $name, string $trade, array $over = [], string $who = 'engineer', string $place = self::PROJECT): void
    {
        $this->workers[$name] = (string) $this->as($who)->postJson(self::PATH.'/places/'.$place.'/workers', ['worker' => $this->worker($name, $trade, $over), 'sameNameSeen' => false])->assertOk()->json('data.id');
    }

    /** @return list<string> */
    private function bell(string $who): array
    {
        $items = $this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');

        return array_values(array_map(static fn (array $item): string => $item['code'], array_filter($items, static fn (array $item): bool => $item['kind'] === 'workers')));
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
            'scope_project_id' => $project, 'scope_tender_id' => null, 'scope_contract_id' => $project === null ? null : $this->contracts[$project],
            'effective_from' => now()->subYear(), 'effective_until' => now()->addYear(), 'grantor_customer_account_id' => $this->accounts[$who],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }
}
