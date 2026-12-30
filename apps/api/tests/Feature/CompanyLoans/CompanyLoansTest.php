<?php

namespace Tests\Feature\CompanyLoans;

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

/** Spec 379: loans and advances. Who takes which step, what is left, and that no legal limit comes from the app. */
final class CompanyLoansTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '79000000-0000-0000-0000-000000000001';

    private const OWNER = '79000000-0000-0000-0000-000000000002';

    private const PROJECT = '79000000-0000-0000-0000-000000000004';

    private const PATH = '/api/v1/company/loans';

    private const TODAY = '2026-12-13';

    private const REASON = 'Synthetic family matter';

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

    public function test_the_app_supplies_no_limit_and_no_plan_goes_on_without_a_confirmed_one(): void
    {
        $id = $this->ask('dina')->assertOk()->assertJsonPath('data.state', 'asked')->assertJsonPath('data.hasRules', false)->assertJsonPath('data.waitsFor', ['hr'])->json('data.id');
        $this->check('hr', $id, 1)->assertConflict()->assertJsonPath('error.code', 'NO_RULES');
        foreach (['dina' => 404, 'manager' => 404, 'admin' => 404, 'director' => 403] as $who => $status) {
            $this->as($who)->postJson(self::PATH.'/rules', ['rules' => ['mostShare' => 2000, 'mostMinor' => null]])->assertStatus($status);
        }
        $this->as('hr')->getJson(self::PATH.'/rules')->assertOk()->assertJsonPath('data.entries', [])->assertJsonPath('data.inForceId', null);
        foreach ([[null, null], [0, null], [10001, null], [12.5, null], [null, 0], [null, 'x']] as [$share, $minor]) {
            $this->postJson(self::PATH.'/rules', ['rules' => ['mostShare' => $share, 'mostMinor' => $minor]])->assertUnprocessable();
        }
        $entry = $this->postJson(self::PATH.'/rules', ['rules' => ['mostShare' => 2000, 'mostMinor' => null]])->assertOk()->json('data.entries.0.id');
        $this->check('hr', $id, 1)->assertConflict()->assertJsonPath('error.code', 'NO_RULES');
        $this->assertSame(['loan-rules-waiting'], $this->bell('director'));
        foreach (['hr' => 403, 'dina' => 404, 'owner-ceo' => 404, 'director' => 200] as $who => $status) {
            $this->as($who)->postJson(self::PATH.'/rules/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertStatus($status);
        }
        // A share needs the pay; the plan may not take more of it in any month.
        $this->check('hr', $id, 1, 6, null)->assertUnprocessable();
        $this->check('hr', $id, 1, 6, 499_900)->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        $this->check('hr', $id, 1, 6, 500_000)->assertOk()->assertJsonPath('data.state', 'checked')->assertJsonPath('data.mostMinor', 100_000)->assertJsonPath('data.instalmentMinor', 100_000);
        // Whoever entered a limit cannot confirm it, whatever roles they hold.
        $this->grant('hr', 'contractor-director', ['contract.read'], self::PROJECT);
        $own = $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => ['mostShare' => null, 'mostMinor' => 5000]])->assertOk()->json('data.entries.0.id');
        $this->postJson(self::PATH.'/rules/versions/'.$own.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertForbidden()->assertJsonPath('error.code', 'OWN_LOAN');
    }

    public function test_a_loan_goes_from_the_person_to_hr_to_the_director_and_is_followed_until_nothing_is_left(): void
    {
        $this->limit(2000);
        $id = $this->ask('dina')->assertOk()->json('data.id');
        $this->assertSame([[], ['loan-to-check'], []], [$this->bell('manager'), $this->bell('hr'), $this->bell('director')]);
        // The Site Manager is not told and cannot look; nor can a colleague, the administrator or the project owner.
        foreach (['manager', 'heba', 'admin', 'owner-hr', 'owner-ceo'] as $who) {
            $this->as($who)->getJson(self::PATH.'/requests/'.$id)->assertNotFound();
            $this->check($who, $id, 1)->assertNotFound();
        }
        $this->as('manager')->getJson(self::PATH)->assertOk()->assertJsonPath('data.readsAll', false)->assertJsonPath('data.current', [])->assertJsonPath('data.toCheck', []);
        $this->as('admin')->getJson(self::PATH)->assertNotFound();
        $this->ask('dina')->assertConflict()->assertJsonPath('error.code', 'ONE_OPEN');
        $this->check('dina', $id, 1)->assertForbidden()->assertJsonPath('error.code', 'OWN_LOAN');
        $this->check('director', $id, 1)->assertForbidden();
        $this->command('director', $id, 'approve', 1)->assertConflict();
        // HR may choose more months than were asked for.
        $this->check('hr', $id, 1, 7, 2_000_000)->assertOk()->assertJsonPath('data.askedMonths', 6)->assertJsonPath('data.instalmentMinor', 85_715)->assertJsonPath('data.coming.6', ['month' => '2027-07', 'amountMinor' => 85_710, 'othersMinor' => 0]);
        $this->assertSame([], $this->bell('hr'));
        $this->assertSame(['loan-to-approve'], $this->bell('director'));
        $this->command('hr', $id, 'approve', 2)->assertForbidden();
        $this->command('dina', $id, 'approve', 2)->assertForbidden()->assertJsonPath('error.code', 'OWN_LOAN');
        $this->command('director', $id, 'send-back', 2, ['reason' => ''])->assertUnprocessable();
        $this->command('director', $id, 'send-back', 2, ['reason' => 'Six months, please'])->assertOk()->assertJsonPath('data.state', 'asked');
        $this->as('dina')->getJson(self::PATH.'/requests/'.$id)->assertJsonPath('data.answer', 'Six months, please')->assertJsonPath('data.mayCheck', false)->assertJsonPath('data.mayWithdraw', true);
        $this->check('hr', $id, 3, 6, 2_000_000)->assertOk();
        $this->command('director', $id, 'approve', 4)->assertOk()->assertJsonPath('data.state', 'approved')->assertJsonPath('data.waitsFor', ['hr']);
        $this->assertSame(['loan-approved'], $this->bell('dina'));
        $this->assertSame(['loan-to-pay'], $this->bell('hr'));
        // Nobody holds the finance role here, so HR records. Never the person, nor a day before the approval.
        foreach (['dina' => 403, 'director' => 403, 'manager' => 404] as $who => $status) {
            $this->command($who, $id, 'pay', 5, ['paidOn' => self::TODAY])->assertStatus($status);
        }
        foreach (['2026-12-12', '2026-12-14', 'x', null] as $day) {
            $this->command('hr', $id, 'pay', 5, ['paidOn' => $day])->assertUnprocessable();
        }
        $this->command('hr', $id, 'pay', 5, ['paidOn' => self::TODAY])->assertOk()->assertJsonPath('data.state', 'running')->assertJsonPath('data.leftMinor', 600_000)->assertJsonPath('data.mayUndoPaid', true);
        $this->assertSame(['loan-paid'], $this->bell('dina'));
        $this->command('hr', $id, 'undo-paid', 6, ['reason' => 'Wrong person'])->assertOk()->assertJsonPath('data.state', 'approved')->assertJsonPath('data.paidOn', null);
        $this->command('hr', $id, 'pay', 7, ['paidOn' => self::TODAY])->assertOk();

        // January is recorded in January at the earliest, once.
        $this->repay('hr', $id, 8, ['month' => '2027-01'])->assertUnprocessable();
        $this->clock('09:00', '2027-03-02');
        $this->assertSame(['loan-instalments', 'loan-instalments'], $this->bell('hr'));
        $this->assertSame([], $this->bell('dina'));
        $this->as('hr')->getJson(self::PATH)->assertJsonPath('data.toRecord.0.toRecord', ['2027-01', '2027-02'])->assertJsonPath('data.current.0.leftMinor', 600_000);
        foreach ([['month' => '2026-12'], ['month' => '2027-04'], ['month' => '2027-01', 'amountMinor' => 0], ['month' => null], ['kind' => 'gift'], ['reason' => 'x'], ['kind' => 'skipped'], ['kind' => 'skipped', 'amountMinor' => 0]] as $bad) {
            $this->repay('hr', $id, 8, $bad)->assertUnprocessable();
        }
        $this->repay('dina', $id, 8)->assertForbidden();
        $this->repay('hr', $id, 8)->assertOk()->assertJsonPath('data.leftMinor', 500_000)->assertJsonPath('data.next', ['month' => '2027-02', 'amountMinor' => 100_000]);
        $this->repay('hr', $id, 9)->assertConflict()->assertJsonPath('error.code', 'ALREADY_RECORDED');
        $this->command('hr', $id, 'undo-paid', 9, ['reason' => 'x'])->assertConflict();
        // Nothing taken in February: the plan runs one month longer.
        $this->repay('hr', $id, 9, ['kind' => 'skipped', 'month' => '2027-02', 'amountMinor' => 0, 'reason' => 'Unpaid leave'])->assertOk()->assertJsonPath('data.toRecord', [])->assertJsonPath('data.coming.4.month', '2027-07');
        $this->repay('hr', $id, 10, ['kind' => 'hand', 'month' => null, 'day' => '2027-03-01', 'amountMinor' => 450_000])->assertOk()->assertJsonPath('data.coming', [['month' => '2027-03', 'amountMinor' => 50_000, 'othersMinor' => 0]]);
        $this->repay('hr', $id, 11, ['month' => '2027-03', 'amountMinor' => 50_001])->assertConflict()->assertJsonPath('error.code', 'MORE_THAN_LEFT');
        $entries = $this->repay('hr', $id, 11, ['month' => '2027-03', 'amountMinor' => 50_000])->assertOk()->assertJsonPath('data.state', 'closed')->assertJsonPath('data.leftMinor', 0)->json('data.entries');
        $entry = array_values(array_filter($entries, static fn (array $line): bool => $line['kind'] === 'salary' && $line['month'] === '2027-03'))[0]['id'];
        $this->assertSame(['loan-closed'], $this->bell('dina'));
        $this->command('hr', $id, 'take-out', 12, ['entryId' => $entry, 'reason' => 'Not taken after all'])->assertOk()->assertJsonPath('data.state', 'running')->assertJsonPath('data.leftMinor', 50_000);
        $this->command('hr', $id, 'take-out', 13, ['entryId' => $entry, 'reason' => 'Again'])->assertConflict();
        $this->as('dina')->getJson(self::PATH)->assertJsonPath('data.me.loans.0.leftMinor', 50_000)->assertJsonPath('data.me.mayAsk', true)->assertJsonPath('data.current', []);

        // Reasons and the pay are never in plain text, and the bell holds no amount.
        $stored = json_encode([DB::table('company_loans')->get(), DB::table('company_loan_repayments')->get(), DB::table('company_loan_history')->get()], JSON_THROW_ON_ERROR);
        foreach ([self::REASON, 'Six months', 'Unpaid leave', '2000000'] as $secret) {
            $this->assertStringNotContainsString($secret, $stored);
        }
        $this->assertStringNotContainsString('00000', json_encode(array_column($this->as('hr')->getJson('/api/v1/me/notifications')->json('data.items'), 'code'), JSON_THROW_ON_ERROR));
    }

    public function test_the_limit_counts_all_loans_of_a_person_together(): void
    {
        $this->limit(null, 150_000);
        $first = $this->running('dina');
        $second = $this->ask('dina', ['amountMinor' => 300_000, 'months' => 3])->assertOk()->json('data.id');
        $this->check('hr', $second, 1, 3, null)->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        // The first ends in June 2027.
        $this->check('hr', $second, 1, 3, null, '2027-06')->assertConflict();
        $this->check('hr', $second, 1, 3, null, '2027-07')->assertOk()->assertJsonPath('data.others.0', ['month' => '2027-01', 'amountMinor' => 100_000]);
        // The limit became a share after the check: the pay is not known, so HR checks again.
        $this->limit(2000);
        $this->command('director', $second, 'approve', 2)->assertConflict()->assertJsonPath('error.code', 'CHECK_AGAIN');
        $this->limit(null, 90_000);
        $this->command('director', $second, 'approve', 2)->assertConflict()->assertJsonPath('error.code', 'OVER_LIMIT');
        // More than the limit was taken: written down only after it was seen.
        $this->clock('09:00', '2027-01-31');
        $this->repay('hr', $first, 4)->assertConflict()->assertJsonPath('error.code', 'LIMIT_NOT_SEEN');
        $this->repay('hr', $first, 4, ['limitSeen' => true])->assertOk()->assertJsonPath('data.leftMinor', 500_000);
    }

    public function test_a_late_approval_or_payment_moves_the_plan(): void
    {
        $this->limit(null, 150_000);
        $id = $this->ask('dina')->json('data.id');
        $this->check('hr', $id, 1, 6, null, '2026-11')->assertUnprocessable();
        $this->check('hr', $id, 1, 6, null, '2028-01')->assertUnprocessable();
        $this->check('hr', $id, 1, 6, null, '2026-12')->assertOk();
        $this->clock('09:00', '2027-02-10');
        $this->command('director', $id, 'approve', 2)->assertOk()->assertJsonPath('data.firstMonth', '2027-02');
        $this->clock('09:00', '2027-03-01');
        $this->command('hr', $id, 'pay', 3, ['paidOn' => '2027-03-01'])->assertOk()->assertJsonPath('data.firstMonth', '2027-03')->assertJsonPath('data.toRecord', []);
    }

    public function test_nobody_answers_their_own_and_every_step_has_somebody_else(): void
    {
        $this->limit(null, 150_000);
        // The only HR Officer: the director checks, and as the only director also approves.
        $id = $this->ask('hr')->assertOk()->assertJsonPath('data.waitsFor', ['director'])->json('data.id');
        $this->check('hr', $id, 1, 6, null)->assertForbidden()->assertJsonPath('error.code', 'OWN_LOAN');
        $this->check('director', $id, 1, 6, null)->assertOk();
        $this->command('director', $id, 'approve', 2)->assertOk();
        $this->command('hr', $id, 'pay', 3, ['paidOn' => self::TODAY])->assertForbidden()->assertJsonPath('error.code', 'OWN_LOAN');
        $this->command('director', $id, 'pay', 3, ['paidOn' => self::TODAY])->assertOk();
        // The only director has nobody to approve.
        $this->ask('director')->assertConflict()->assertJsonPath('error.code', 'NO_APPROVER');
        $this->ask('heba', ['personId' => $this->people['dina']])->assertNotFound();
        $this->ask('hr', ['personId' => $this->people['dina']])->assertNotFound();

        // An Accountant records instead of HR, and does not read why.
        $this->grant('omar', 'contractor-accountant', ['project.read']);
        $loan = $this->ask('dina')->json('data.id');
        $this->as('omar')->getJson(self::PATH.'/requests/'.$loan)->assertOk()->assertJsonPath('data.reason', null)->assertJsonPath('data.mayCheck', false);
        $this->as('omar')->getJson(self::PATH.'/rules')->assertNotFound();
        $this->check('hr', $loan, 1, 6, null)->assertOk();
        $this->command('director', $loan, 'approve', 2)->assertOk()->assertJsonPath('data.waitsFor', ['omar']);
        $this->command('hr', $loan, 'pay', 3, ['paidOn' => self::TODAY])->assertForbidden();
        $this->assertSame(['loan-to-pay'], $this->bell('omar'));
        $this->command('omar', $loan, 'pay', 3, ['paidOn' => self::TODAY])->assertOk();
        // Somebody without a sign-in: HR writes it, and may take it back.
        DB::table('company_people')->where('id', $this->people['heba'])->update(['customer_account_id' => null]);
        $this->as('hr')->getJson(self::PATH)->assertJsonPath('data.askFor.*.nameEn', ['heba']);
        $written = $this->ask('hr', ['personId' => $this->people['heba']])->assertOk()->assertJsonPath('data.isMe', false)->json('data.id');
        $this->command('hr', $written, 'withdraw', 1)->assertOk()->assertJsonPath('data.state', 'withdrawn');
    }

    public function test_a_request_can_be_refused_or_taken_back_until_it_is_paid(): void
    {
        $this->limit(null, 150_000);
        foreach ([['amountMinor' => 0], ['amountMinor' => 1.5], ['amountMinor' => 1_000_000_001], ['months' => 0], ['months' => 121], ['amountMinor' => 5, 'months' => 4]] as $bad) {
            $this->ask('dina', $bad)->assertUnprocessable();
        }
        $id = $this->ask('dina', ['reason' => null])->assertOk()->json('data.id');
        $this->command('director', $id, 'refuse', 1, ['reason' => 'No'])->assertForbidden();
        $this->command('hr', $id, 'refuse', 1, ['reason' => 'Started last week'])->assertOk()->assertJsonPath('data.state', 'refused');
        $this->assertSame(['loan-refused'], $this->bell('dina'));
        $id = $this->ask('dina')->json('data.id');
        $this->check('hr', $id, 1, 6, null)->assertOk();
        $this->command('director', $id, 'approve', 2)->assertOk();
        $this->command('hr', $id, 'refuse', 3, ['reason' => 'No'])->assertForbidden();
        $this->command('director', $id, 'refuse', 3, ['reason' => 'No money this month'])->assertOk();
        $id = $this->ask('dina')->json('data.id');
        $this->command('hr', $id, 'withdraw', 1)->assertForbidden();
        $this->command('dina', $id, 'withdraw', 1)->assertOk();
        $this->command('dina', $id, 'withdraw', 2)->assertConflict();
        $running = $this->running('dina');
        $this->command('dina', $running, 'withdraw', 4)->assertConflict();
        // Somebody who left still owes what is left, and HR sees it.
        DB::table('company_people')->where('id', $this->people['dina'])->update(['left_on' => '2026-12-12']);
        $this->as('hr')->getJson(self::PATH)->assertJsonPath('data.current.0.hasLeft', true);
        $this->ask('dina')->assertConflict()->assertJsonPath('error.code', 'NOT_WORKING');
        DB::table('company_hr_settings')->where('company_id', self::CONTRACTOR)->update(['enabled' => false]);
        foreach (['dina', 'hr', 'director'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertNotFound();
            $this->getJson(self::PATH.'/requests/'.$running)->assertNotFound();
            $this->assertSame([], $this->bell($who));
        }
    }

    private function clock(string $time, string $day = self::TODAY): void
    {
        $this->travelTo(CarbonImmutable::parse($day.' '.$time, CompanyPeopleAccess::TIME_ZONE));
    }

    /** A synthetic figure. It says nothing about the law. */
    private function limit(?int $share, ?int $minor = null): void
    {
        // Two decisions in one frozen moment would have no order.
        $this->travel(1)->seconds();
        $entry = $this->as('hr')->postJson(self::PATH.'/rules', ['rules' => ['mostShare' => $share, 'mostMinor' => $minor]])->assertOk()->json('data.entries.0.id');
        $this->as('director')->postJson(self::PATH.'/rules/versions/'.$entry.'/commands:decide', ['confirm' => true, 'recordVersion' => 1])->assertOk();
    }

    /** @param array<string,mixed> $over */
    private function ask(string $who, array $over = []): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests', ['request' => ['personId' => $this->people[$who], 'amountMinor' => 600_000, 'months' => 6, 'reason' => self::REASON, ...$over]]);
    }

    private function check(string $who, string $id, int $version, int $months = 6, ?int $pay = 2_000_000, string $first = '2027-01'): TestResponse
    {
        return $this->command($who, $id, 'check', $version, ['months' => $months, 'firstMonth' => $first, 'payMinor' => $pay]);
    }

    /** @param array<string,mixed> $values */
    private function command(string $who, string $id, string $command, int $version, array $values = []): TestResponse
    {
        return $this->as($who)->postJson(self::PATH.'/requests/'.$id.'/commands:'.$command, [...$values, 'recordVersion' => $version]);
    }

    /** @param array<string,mixed> $over */
    private function repay(string $who, string $id, int $version, array $over = []): TestResponse
    {
        return $this->command($who, $id, 'repay', $version, ['entry' => ['kind' => 'salary', 'month' => '2027-01', 'day' => null, 'amountMinor' => 100_000, 'reason' => null, 'limitSeen' => false, ...$over]]);
    }

    /** Six months of 1,000, from January 2027, with the limit an amount. Version 4 when paid. */
    private function running(string $who): string
    {
        $id = $this->ask($who)->assertOk()->json('data.id');
        $this->check('hr', $id, 1, 6, null)->assertOk();
        $this->command('director', $id, 'approve', 2)->assertOk();
        $this->command('hr', $id, 'pay', 3, ['paidOn' => self::TODAY])->assertOk();

        return $id;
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

        return array_values(array_map(static fn (array $item): string => $item['code'], array_filter($items, static fn (array $item): bool => $item['kind'] === 'loan')));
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
