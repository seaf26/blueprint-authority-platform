<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\Support\SeedsTechnicalAssessment;
use Tests\TestCase;

/** Owner decision 2026-12-01: committee opens, attendees confirm minutes, Owner CEO awards, Contractor Director answers the LOA. */
final class TenderOpeningAndAwardTest extends TestCase
{
    use RefreshDatabase;
    use SeedsTechnicalAssessment;

    private string $ownerCompany;

    private string $contractorA;

    private string $contractorB;

    private string $project;

    private string $tender;

    private string $configuration;

    private User $chair;

    private User $member;

    private User $ceo;

    private User $directorA;

    private User $directorB;

    /** @var array<string,string> bid id by contractor company */
    private array $bids = [];

    /** @var array<string,string> accounts by label */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['tender.financial_envelope_key' => base64_encode(random_bytes(32))]);

        $this->ownerCompany = $this->company('Owner', 'Owner');
        $this->contractorA = $this->company('Contractor A', 'Contractor');
        $this->contractorB = $this->company('Contractor B', 'Contractor');
        $this->chair = $this->user($this->ownerCompany, 'chair');
        $this->member = $this->user($this->ownerCompany, 'member');
        $this->ceo = $this->user($this->ownerCompany, 'ceo');
        $this->directorA = $this->user($this->contractorA, 'directorA');
        $this->directorB = $this->user($this->contractorB, 'directorB');

        $this->project = Project::query()->create([
            'id' => (string) Str::uuid(), 'label' => 'Project', 'owner_company_id' => $this->ownerCompany, 'creator_customer_user_id' => $this->ceo->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:opening:v1'],
        ])->id;
        $this->tender = $this->tenderPackage();
        $this->configuration = $this->openingConfiguration(requiredAttendance: 2, openingAt: now()->subHour());
        $this->bids[$this->contractorA] = $this->bid($this->contractorA, 'directorA', "PRICE-A\n1,000,000.00", assessed: false);
        $this->bids[$this->contractorB] = $this->bid($this->contractorB, 'directorB', "PRICE-B\n950,000.00");

        $this->grant('chair', 'owner-tender-committee-chair', 'tender.opening.attend');
        $this->grant('member', 'owner-tender-committee-member', 'tender.opening.attend');
        $this->grant('ceo', 'owner-ceo', 'tender.award.approve');
        $this->grant('directorA', 'contractor-director', 'tender.loa.respond', $this->contractorA);
        $this->grant('directorB', 'contractor-director', 'tender.loa.respond', $this->contractorB);
    }

    public function test_the_full_opening_minutes_award_and_letter_of_award_cycle(): void
    {
        // Before opening: the chair is ready, a plain member may not open.
        Passport::actingAs($this->chair);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.session', null)->assertJsonPath('data.package_number', DB::table('tender_packages')->where('id', $this->tender)->value('package_number'))->assertJsonPath('data.viewer.can_open', true)->assertJsonPath('data.blockers', []);
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session'))->assertForbidden();
        Passport::actingAs($this->directorA);
        $this->getJson($this->url('opening-session'))->assertNotFound();

        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session'))->assertCreated()->assertJsonPath('data.bid_count', 2)->assertJsonPath('data.outcome', 'opened');
        $this->postJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.outcome', 'unchanged');
        self::assertSame(1, DB::table('tender_opening_sessions')->count());

        // Decrypted price files are readable by the committee only, and every read is audited.
        $response = $this->get($this->url('opening-session/bids/'.$this->bids[$this->contractorA].'/financial-offer'))->assertOk();
        self::assertSame("PRICE-A\n1,000,000.00", $response->getContent());
        self::assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        self::assertSame(1, DB::table('tender_price_access_audits')->count());
        Passport::actingAs($this->ceo);
        $this->getJson($this->url('opening-session/bids/'.$this->bids[$this->contractorA].'/financial-offer'))->assertForbidden();
        Passport::actingAs($this->directorA);
        $this->getJson($this->url('opening-session/bids/'.$this->bids[$this->contractorA].'/financial-offer'))->assertNotFound();

        // Minutes: only the chair records, and they must cover every opened bid in one currency.
        $entries = [
            ['bid_id' => $this->bids[$this->contractorA], 'total_minor' => 100_000_000, 'currency' => 'EGP', 'remarks' => null],
            ['bid_id' => $this->bids[$this->contractorB], 'total_minor' => 95_000_000, 'currency' => 'EGP', 'remarks' => 'arithmetic checked'],
        ];
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries])->assertForbidden();
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session/minutes'), ['entries' => [$entries[0]]])->assertUnprocessable();
        $this->postJson($this->url('opening-session/minutes'), ['entries' => [$entries[0], [...$entries[1], 'currency' => 'USD']]])->assertUnprocessable();
        $minutesId = $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries, 'notes' => 'Opened in the presence of the committee.'])
            ->assertCreated()->json('data.minutes_id');

        // The CEO cannot award until every attendee confirmed this exact version.
        Passport::actingAs($this->ceo);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest compliant price'])->assertStatus(409)->assertJsonPath('error.code', 'MINUTES_NOT_FINAL');
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', false);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', false);
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', true);
        self::assertSame(2, DB::table('tender_opening_minute_confirmations')->count());

        // A new minutes version supersedes confirmations: the old id can no longer be confirmed.
        Passport::actingAs($this->ceo);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.minutes.final', true)->assertJsonPath('data.viewer.can_award', true);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => (string) Str::uuid(), 'reason' => 'Lowest compliant price'])->assertUnprocessable();
        // A bid the assessors have not scored cannot be awarded.
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Not yet assessed'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_NOT_ASSESSED');
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest compliant price'])
            ->assertCreated()->assertJsonPath('data.state', 'issued');
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Another'])->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_AWARDED');
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries])->assertStatus(409);

        // The awarded contractor sees its own letter (without the internal reason); the other bidder sees nothing.
        Passport::actingAs($this->directorB);
        $letter = $this->getJson($this->url('letter-of-award'))->assertOk()->assertJsonPath('data.amount_minor', 95_000_000)->assertJsonPath('data.currency', 'EGP')->assertJsonMissingPath('data.reason');
        self::assertSame($this->contractorB, $letter->json('data.company_id'));
        Passport::actingAs($this->directorA);
        $this->getJson($this->url('letter-of-award'))->assertNotFound();
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'accept'])->assertNotFound();

        Passport::actingAs($this->directorB);
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'accept'])->assertOk()->assertJsonPath('data.state', 'accepted');
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'accept'])->assertOk()->assertJsonPath('data.state', 'accepted');
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'decline', 'reason' => 'Changed our mind'])->assertStatus(409);
        $events = DB::table('outbox_messages')->where('event_type', 'like', 'tender.%')->pluck('event_type')->all();
        foreach (['tender.opening.opened', 'tender.opening.minutes-recorded', 'tender.opening.minutes-confirmed', 'tender.loa.issued', 'tender.loa.accepted'] as $type) {
            self::assertContains($type, $events);
        }
        self::assertGreaterThanOrEqual(6, DB::table('outbox_messages')->where('event_type', 'like', 'tender.%')->count());
    }

    public function test_opening_is_blocked_until_the_deadline_time_attendance_and_key_conditions_hold(): void
    {
        // Raise the threshold above the checked-in attendees.
        DB::table('tender_opening_configurations')->insert([
            'id' => $id = (string) Str::uuid(), 'tender_package_id' => $this->tender, 'business_version' => 2, 'command_id' => 'cfg-2', 'command_fingerprint' => str_repeat('c', 64),
            'chair_customer_account_id' => $this->accounts['chair'], 'required_attendance' => 3, 'opening_at' => now()->addHour(), 'configured_by_customer_account_id' => $this->accounts['chair'],
            'created_at' => now(),
        ]);
        DB::table('tender_opening_committee_members')->insert([
            ['id' => (string) Str::uuid(), 'opening_configuration_id' => $id, 'customer_account_id' => $this->accounts['chair'], 'role_reference' => 'owner-tender-committee-chair', 'created_at' => now()],
            ['id' => (string) Str::uuid(), 'opening_configuration_id' => $id, 'customer_account_id' => $this->accounts['member'], 'role_reference' => 'owner-tender-committee-member', 'created_at' => now()],
        ]);

        Passport::actingAs($this->chair);
        $response = $this->postJson($this->url('opening-session'))->assertUnprocessable()->assertJsonPath('error.code', 'OPENING_BLOCKED');
        self::assertEqualsCanonicalizing(['scheduled-time-not-reached', 'attendance-threshold-not-met'], $response->json('error.details.blockers'));
        self::assertSame(0, DB::table('tender_opening_sessions')->count());

        config(['tender.financial_envelope_key' => null]);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonFragment(['financial-envelope-key-unavailable']);
    }

    public function test_a_declined_letter_lets_the_ceo_award_another_bid_but_not_the_decliner(): void
    {
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session'))->assertCreated();
        $entries = [
            ['bid_id' => $this->bids[$this->contractorA], 'total_minor' => 100_000_000, 'currency' => 'EGP', 'remarks' => null],
            ['bid_id' => $this->bids[$this->contractorB], 'total_minor' => 95_000_000, 'currency' => 'EGP', 'remarks' => null],
        ];
        $minutesId = $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries])->assertCreated()->json('data.minutes_id');
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk();
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', true);

        Passport::actingAs($this->ceo);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest price'])->assertCreated();
        Passport::actingAs($this->directorB);
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'decline'])->assertUnprocessable();
        $this->postJson($this->url('letter-of-award/commands:respond'), ['decision' => 'decline', 'reason' => 'Cannot meet the programme'])->assertOk()->assertJsonPath('data.state', 'declined');

        Passport::actingAs($this->ceo);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Retry'])->assertUnprocessable();
        $this->seedTechnicalAssessment($this->tender, $this->bids[$this->contractorA], $this->accounts['directorA']);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Next best compliant offer'])->assertCreated();
        self::assertSame(['declined', 'issued'], DB::table('tender_letters_of_award')->orderBy('awarded_at')->orderBy('state')->pluck('state')->sort()->values()->all());
    }

    /** Owner 19 Dec 2026: the chair recommends, members agree or disagree, the CEO may differ but must say why. */
    public function test_the_committee_recommends_and_the_ceo_must_explain_a_different_award(): void
    {
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session'))->assertCreated();
        $entries = [
            ['bid_id' => $this->bids[$this->contractorA], 'total_minor' => 100_000_000, 'currency' => 'EGP', 'remarks' => null],
            ['bid_id' => $this->bids[$this->contractorB], 'total_minor' => 95_000_000, 'currency' => 'EGP', 'remarks' => null],
        ];
        $minutesId = $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries])->assertCreated()->json('data.minutes_id');
        // Not before the minutes are final.
        $this->postJson($this->url('opening-session/recommendation'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Best method'])
            ->assertStatus(409)->assertJsonPath('error.code', 'MINUTES_NOT_FINAL');
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk();
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', true);
        // Only the chair recommends.
        $this->postJson($this->url('opening-session/recommendation'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Best method'])->assertForbidden();

        Passport::actingAs($this->chair);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.viewer.can_recommend', true)->assertJsonPath('data.recommendation', null);
        $first = $this->postJson($this->url('opening-session/recommendation'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Best method'])
            ->assertCreated()->assertJsonPath('data.version', 1)->json('data.recommendation_id');
        $recommendationId = $this->postJson($this->url('opening-session/recommendation'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest price, sound method'])
            ->assertCreated()->assertJsonPath('data.version', 2)->json('data.recommendation_id');
        // The chair does not answer his own recommendation.
        $this->postJson($this->url('opening-session/recommendation/'.$recommendationId.'/commands:answer'), ['agrees' => true])->assertForbidden();

        Passport::actingAs($this->member);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.viewer.can_respond_recommendation', true)
            ->assertJsonPath('data.recommendation.waiting.0.account_id', $this->accounts['member']);
        $this->postJson($this->url('opening-session/recommendation/'.$first.'/commands:answer'), ['agrees' => true])->assertStatus(409)->assertJsonPath('error.code', 'RECOMMENDATION_SUPERSEDED');
        $this->postJson($this->url('opening-session/recommendation/'.$recommendationId.'/commands:answer'), ['agrees' => false])->assertUnprocessable();
        $this->postJson($this->url('opening-session/recommendation/'.$recommendationId.'/commands:answer'), ['agrees' => false, 'note' => 'Programme too tight'])
            ->assertOk()->assertJsonPath('data.agrees', false);
        $this->postJson($this->url('opening-session/recommendation/'.$recommendationId.'/commands:answer'), ['agrees' => true])->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_ANSWERED');

        Passport::actingAs($this->ceo);
        $this->getJson($this->url('opening-session'))->assertOk()
            ->assertJsonPath('data.recommendation.bid_id', $this->bids[$this->contractorB])
            ->assertJsonPath('data.recommendation.responses.0.agrees', false)
            ->assertJsonPath('data.recommendation.responses.0.note', 'Programme too tight')
            ->assertJsonPath('data.recommendation.waiting', []);
        // Awarding another bid than the recommendation needs a reason of its own.
        $this->seedTechnicalAssessment($this->tender, $this->bids[$this->contractorA], $this->accounts['directorA']);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Stronger team'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'DIFFERS_REASON_REQUIRED');
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorA], 'reason' => 'Stronger team', 'differs_reason' => 'Member doubts on programme'])->assertCreated();
        $this->getJson($this->url('letter-of-award'))->assertOk()->assertJsonPath('data.differs_reason', 'Member doubts on programme');
        // Once awarded, the recommendation cannot change.
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session/recommendation'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Again'])->assertStatus(409);
    }

    public function test_a_bid_below_the_configured_technical_pass_mark_cannot_be_awarded(): void
    {
        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session'))->assertCreated();
        $entries = [
            ['bid_id' => $this->bids[$this->contractorA], 'total_minor' => 100_000_000, 'currency' => 'EGP', 'remarks' => null],
            ['bid_id' => $this->bids[$this->contractorB], 'total_minor' => 95_000_000, 'currency' => 'EGP', 'remarks' => null],
        ];
        $minutesId = $this->postJson($this->url('opening-session/minutes'), ['entries' => $entries])->assertCreated()->json('data.minutes_id');
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk();
        Passport::actingAs($this->member);
        $this->postJson($this->url('opening-session/minutes/'.$minutesId.'/commands:confirm'))->assertOk()->assertJsonPath('data.final', true);

        // Bid B is scored 80%. With no pass mark it passes; with a mark of 85% it does not.
        Passport::actingAs($this->ceo);
        $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.technical_pass_mark_percentage', null);

        $this->seedEvaluationPassMark($this->tender, $this->accounts['ceo'], 85.0);
        $read = $this->getJson($this->url('opening-session'))->assertOk()->assertJsonPath('data.technical_pass_mark_percentage', 85);
        $flags = collect($read->json('data.bids'))->mapWithKeys(fn (array $bid): array => [$bid['bid_id'] => $bid['meets_pass_mark']]);
        self::assertFalse($flags[$this->bids[$this->contractorB]]);

        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest price'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_BELOW_PASS_MARK');
        self::assertSame(0, DB::table('tender_letters_of_award')->count());

        // Lowering the mark below the score lets the same bid through.
        $this->seedEvaluationPassMark($this->tender, $this->accounts['ceo'], 75.0);
        $this->postJson($this->url('letter-of-award'), ['bid_id' => $this->bids[$this->contractorB], 'reason' => 'Lowest price'])->assertCreated();
    }

    public function test_the_award_report_print_is_recorded_only_for_people_who_can_read_the_opened_tender(): void
    {
        $exports = '/api/v1/projects/'.$this->project.'/exports';
        $record = ['list' => 'award-report', 'rowCount' => 2, 'tenderId' => $this->tender];

        // Before the bids are opened there is no report to print.
        Passport::actingAs($this->ceo);
        $this->postJson($exports, $record)->assertNotFound();

        Passport::actingAs($this->chair);
        $this->postJson($this->url('opening-session'))->assertCreated();

        Passport::actingAs($this->ceo);
        $this->postJson($exports, ['list' => 'award-report', 'rowCount' => 2])->assertUnprocessable();
        $this->postJson($exports, [...$record, 'tenderId' => 'not-a-uuid'])->assertUnprocessable();
        $this->postJson($exports, [...$record, 'contractId' => (string) Str::uuid()])->assertUnprocessable();
        $this->postJson('/api/v1/projects/'.Str::uuid().'/exports', $record)->assertNotFound();
        $this->postJson($exports, $record)->assertCreated()->assertJsonStructure(['data' => ['exportId', 'recordedAt']]);

        $row = DB::table('project_export_audits')->sole();
        self::assertSame('tender', $row->phase);
        self::assertSame('tender.export.award-report', $row->action);
        self::assertSame($this->accounts['ceo'], $row->actor_customer_account_id);
        self::assertNull($row->contract_id);
        self::assertEquals(['list' => 'award-report', 'format' => 'print', 'row_count' => 2, 'filter' => ['tender' => $this->tender]], json_decode((string) $row->metadata, true));

        // A bidder cannot read the opening session, so cannot record a print of it either.
        Passport::actingAs($this->directorB);
        $this->postJson($exports, $record)->assertNotFound();
        self::assertSame(1, DB::table('project_export_audits')->count());
    }

    private function url(string $suffix): string
    {
        return '/api/v1/tenders/'.$this->tender.'/'.$suffix;
    }

    private function company(string $label, string $type): string
    {
        return Company::query()->create(['id' => (string) Str::uuid(), 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1])->id;
    }

    private function user(string $companyId, string $key): User
    {
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $key, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);
        $this->accounts[$key] = $account->id;

        return $user;
    }

    private function tenderPackage(): string
    {
        $id = (string) Str::uuid();
        DB::table('tender_packages')->insert([
            'id' => $id, 'project_id' => $this->project, 'owner_company_id' => $this->ownerCompany, 'package_number' => 'PKG-OPEN', 'scope_kind' => 'project',
            'section_refs' => json_encode(['fixture:tender']), 'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $this->accounts['ceo'], 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'fixture-'.$id,
            'command_fingerprint' => str_repeat('a', 64), 'issued_at' => now()->subDays(10), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => $id, 'initial_deadline' => now()->subDays(8), 'resubmission_deadline' => now()->subDays(6),
            'configured_by_customer_account_id' => $this->accounts['ceo'], 'created_at' => now()->subDays(9),
            'bid_deadline' => now()->subDay(), 'opening_at' => now()->subHour(), 'bid_bond_required' => false,
        ]);

        return $id;
    }

    private function openingConfiguration(int $requiredAttendance, \DateTimeInterface $openingAt): string
    {
        $id = (string) Str::uuid();
        DB::table('tender_opening_configurations')->insert([
            'id' => $id, 'tender_package_id' => $this->tender, 'business_version' => 1, 'command_id' => 'cfg-1', 'command_fingerprint' => str_repeat('b', 64),
            'chair_customer_account_id' => $this->accounts['chair'], 'required_attendance' => $requiredAttendance, 'opening_at' => $openingAt,
            'configured_by_customer_account_id' => $this->accounts['chair'], 'created_at' => now()->subDays(2),
        ]);
        foreach ([['chair', 'owner-tender-committee-chair', $this->chair], ['member', 'owner-tender-committee-member', $this->member]] as [$key, $role, $user]) {
            DB::table('tender_opening_committee_members')->insert([
                'id' => (string) Str::uuid(), 'opening_configuration_id' => $id, 'customer_account_id' => $this->accounts[$key], 'role_reference' => $role, 'created_at' => now(),
            ]);
            DB::table('tender_opening_attendance')->insert([
                'id' => (string) Str::uuid(), 'opening_configuration_id' => $id, 'tender_package_id' => $this->tender, 'customer_account_id' => $this->accounts[$key],
                'checked_in_by_user_id' => $user->id, 'role_reference' => $role, 'command_id' => 'att-'.$key, 'command_fingerprint' => str_repeat('d', 64),
                'checked_in_at' => now(), 'created_at' => now(),
            ]);
        }

        return $id;
    }

    private function bid(string $companyId, string $directorKey, string $plaintext, bool $assessed = true): string
    {
        $registration = (string) Str::uuid();
        DB::table('tender_registrations')->insert([
            'id' => $registration, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId,
            'representative_customer_account_id' => $this->accounts[$directorKey], 'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'reg-'.$registration, 'command_fingerprint' => str_repeat('e', 64), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $draft = (string) Str::uuid();
        DB::table('tender_bid_drafts')->insert([
            'id' => $draft, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'registration_id' => $registration,
            'created_by_customer_account_id' => $this->accounts[$directorKey], 'package_business_version' => 1, 'status' => 'submitted', 'submitted_at' => now()->subDays(2),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $sealed = app(TenderFinancialEnvelopeCipher::class)->seal($plaintext, $this->tender, $this->project, $companyId, $draft, $registration);
        $envelope = (string) Str::uuid();
        DB::table('tender_bid_draft_financial_envelopes')->insert([
            'id' => $envelope, 'draft_id' => $draft, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId,
            'registration_id' => $registration, 'created_by_customer_account_id' => $this->accounts[$directorKey], 'command_id' => 'env-'.$envelope,
            'content_sha256' => hash('sha256', $plaintext), 'ciphertext' => $sealed->ciphertext, 'nonce' => $sealed->nonce, 'authentication_tag' => $sealed->authenticationTag,
            'created_at' => now()->subDays(2),
        ]);
        $bid = (string) Str::uuid();
        DB::table('tender_sealed_bids')->insert([
            'id' => $bid, 'tender_package_id' => $this->tender, 'project_id' => $this->project, 'company_id' => $companyId, 'registration_id' => $registration,
            'financial_envelope_id' => $envelope, 'submitted_by_customer_account_id' => $this->accounts[$directorKey], 'package_business_version' => 1,
            'business_version' => 1, 'record_version' => 1, 'server_received_at' => now()->subDays(2), 'command_id' => 'bid-'.$bid, 'command_fingerprint' => str_repeat('f', 64),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($assessed) {
            $this->seedTechnicalAssessment($this->tender, $bid, $this->accounts[$directorKey]);
        }

        return $bid;
    }

    private function grant(string $key, string $role, string $permission, ?string $companyId = null): void
    {
        DB::table('scoped_access_grants')->insert([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->accounts[$key], 'company_id' => $companyId ?? $this->ownerCompany, 'role_id' => $role,
            'permission_ids' => json_encode([$permission]), 'context' => json_encode([]),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]),
            'scope_kind' => 'tender', 'scope_project_id' => $this->project, 'scope_tender_id' => $this->tender,
            'effective_from' => now()->subHour(), 'effective_until' => now()->addYear(), 'grantor_customer_account_id' => $this->accounts[$key],
            'issuance_kind' => 'ordinary', 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
