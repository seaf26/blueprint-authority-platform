<?php

namespace Tests\Feature\CompanyPeople;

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

/** Spec 368: a company's own people and papers. Mostly about who must not see what. */
final class CompanyPeopleTest extends TestCase
{
    use RefreshDatabase;

    private const CONTRACTOR = '6c000000-0000-0000-0000-000000000001';

    private const OWNER = '6c000000-0000-0000-0000-000000000002';

    private const PROJECT = '6c000000-0000-0000-0000-000000000003';

    private const CONTRACT = '6c000000-0000-0000-0000-000000000004';

    private const PATH = '/api/v1/company/people';

    /** @var array<string,User> */
    private array $users = [];

    /** @var array<string,string> */
    private array $accounts = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->travelTo(CarbonImmutable::parse('2026-12-23 09:00', CompanyPeopleAccess::TIME_ZONE));
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Nile Tower', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => [],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'awarded_company_id' => self::CONTRACTOR,
            'tender_package_id' => (string) Str::uuid(), 'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => (string) Str::uuid(), 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => (string) Str::uuid(), 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
            'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->member('admin', self::CONTRACTOR, ['COMPANY_ADMINISTRATOR']);
        $this->member('hr', self::CONTRACTOR);
        $this->grant('hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION], 'company');
        $this->member('karim', self::CONTRACTOR);
        $this->member('colleague', self::CONTRACTOR);
        $this->member('site-manager', self::CONTRACTOR);
        $this->grant('site-manager', 'contractor-site-manager', ['contract.read'], 'contract');
        $this->member('owner-ceo', self::OWNER, ['COMPANY_ADMINISTRATOR']);
        $this->grant('owner-ceo', 'owner-ceo', ['project.create'], 'company');
        $this->member('owner-hr', self::OWNER);
        $this->grant('owner-hr', CompanyPeopleAccess::ROLE, [CompanyPeopleAccess::PERMISSION], 'company');
    }

    public function test_only_the_administrator_switches_hr_on_and_off_shows_nothing(): void
    {
        foreach (['hr', 'colleague'] as $who) {
            $this->as($who)->putJson(self::PATH.'/settings', ['enabled' => true, 'recordVersion' => 0])->assertForbidden();
        }
        $this->as('hr')->postJson(self::PATH, ['person' => $this->person(), 'recordVersion' => 0])->assertNotFound();
        $this->as('admin')->getJson(self::PATH)->assertOk()->assertJsonPath('data.enabled', false)->assertJsonPath('data.canSwitch', true);
        $this->putJson(self::PATH.'/settings', ['enabled' => true, 'recordVersion' => 0])->assertOk()->assertJsonPath('data.enabled', true)
            // Being the administrator opens no records.
            ->assertJsonPath('data.canManage', false);
        $this->putJson(self::PATH.'/settings', ['enabled' => false, 'recordVersion' => 0])->assertConflict();

        $personId = $this->addPerson();
        $this->as('admin')->getJson(self::PATH.'/settings')->assertOk()->assertExactJson(['data' => ['enabled' => true, 'canSwitch' => true, 'attendance' => false, 'workers' => false, 'leave' => false, 'overtime' => false, 'loans' => false]]);
        $this->as('colleague')->getJson(self::PATH.'/settings')->assertOk()->assertExactJson(['data' => ['enabled' => true, 'canSwitch' => false, 'attendance' => false, 'workers' => false, 'leave' => false, 'overtime' => false, 'loans' => false]]);
        $this->as('admin')->putJson(self::PATH.'/settings', ['enabled' => false, 'recordVersion' => 1])->assertOk();
        $this->as('hr')->getJson(self::PATH)->assertOk()->assertJsonPath('data.canManage', false)->assertJsonPath('data.people', []);
        $this->getJson(self::PATH.'/'.$personId)->assertNotFound();
        $this->assertSame(1, DB::table('company_people')->count(), 'switching off deletes nothing');
    }

    public function test_the_administrator_gives_the_hr_officer_role_from_the_lists_in_any_kind_of_company(): void
    {
        foreach (['admin' => 'colleague', 'owner-ceo' => null] as $who => $target) {
            $data = $this->as($who)->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data');
            $places = collect($data['places'])->where('kind', 'company')->values();
            $this->assertCount(1, $places, 'the company is listed once');
            $this->assertContains('hr-officer', $places[0]['role_ids']);
            if ($target === null) {
                $this->assertContains('owner-ceo', $places[0]['role_ids'], 'the other company roles stay');

                continue;
            }
            $this->postJson('/api/v1/access-grants', [
                'target_account_id' => $this->accounts[$target], 'role_id' => 'hr-officer',
                'permission_ids' => collect($data['roles'])->firstWhere('role_id', 'hr-officer')['permissions']['company'],
                'scope' => ['kind' => 'company', 'company_id' => self::CONTRACTOR],
                'effective_from' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'effective_until' => now()->addYear()->format('Y-m-d\TH:i:sP'),
                'context' => [], 'restrictions' => $data['restrictions'], 'reason' => 'Role given by the company administrator.',
            ], ['Idempotency-Key' => (string) Str::uuid()])->assertCreated();
        }
        $this->switchOn();
        $this->as('colleague')->getJson(self::PATH)->assertOk()->assertJsonPath('data.canManage', true);
    }

    public function test_colleagues_see_names_and_jobs_only_and_other_companies_see_nothing(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        $paperId = $this->addPaper($personId, ['number' => '29901011234567'], $this->png())['id'];
        $this->addPerson(['nameEn' => 'Left Long Ago', 'accountId' => null, 'leftOn' => '2026-11-30']);

        foreach (['colleague', 'admin', 'site-manager'] as $who) {
            $data = $this->as($who)->getJson(self::PATH)->assertOk()->json('data');
            $this->assertSame([['id' => $personId, 'nameAr' => 'كريم عادل', 'nameEn' => 'Karim Adel', 'jobAr' => null, 'jobEn' => 'Site Engineer']], $data['people'], $who);
            $this->assertSame([[], []], [$data['projects'], $data['accounts']], $who);
        }
        // The project's owner company, its administrator and even its own HR Officer.
        $this->as('owner-ceo')->putJson(self::PATH.'/settings', ['enabled' => true, 'recordVersion' => 0])->assertOk();
        foreach (['owner-ceo', 'owner-hr'] as $who) {
            $this->as($who)->getJson(self::PATH)->assertOk()->assertJsonPath('data.people', []);
        }
        foreach (['colleague', 'admin', 'site-manager', 'owner-ceo', 'owner-hr'] as $who) {
            $this->as($who)->getJson(self::PATH.'/'.$personId)->assertNotFound();
            $this->getJson('/api/v1/company/people-papers/'.$paperId.'/content')->assertNotFound();
            $this->postJson('/api/v1/company/people-papers/'.$paperId.'/commands:show-number')->assertNotFound();
            $this->postJson(self::PATH.'/'.$personId.'/corrections', ['message' => 'Hello'])->assertNotFound();
            $refused = $who === 'owner-hr' ? 404 : null;
            foreach ([
                $this->putJson(self::PATH.'/'.$personId, ['person' => $this->person(), 'recordVersion' => 1]),
                $this->postJson('/api/v1/company/people-papers/'.$paperId.'/commands:remove', ['recordVersion' => 1]),
                $this->putJson('/api/v1/company/people-papers/'.$paperId, ['paper' => ['title' => null, 'number' => null, 'validUntil' => null, 'isSafety' => false], 'recordVersion' => 1]),
            ] as $response) {
                $refused === null ? $this->assertContains($response->status(), [403, 404], $who) : $response->assertNotFound();
            }
        }
        $this->assertSame(0, DB::table('company_people_history')->whereIn('action', ['paper-opened', 'number-opened'])->count());
    }

    public function test_hr_and_the_person_open_a_paper_and_every_opening_is_recorded(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        $file = $this->png();
        $bytes = (string) file_get_contents($file->getRealPath());
        $paper = $this->addPaper($personId, ['number' => '29901011234567', 'validUntil' => '2027-01-12'], $file);
        $this->assertSame(['ending', true, 'national-id'], [$paper['status'], $paper['hasNumber'], $paper['kind']]);

        // At rest neither the number nor the picture can be read.
        $this->assertStringNotContainsString('29901011234567', (string) DB::table('company_person_papers')->value('number_encrypted'));
        $stored = Storage::disk('local')->get('company-people/papers/'.$paper['id']);
        $this->assertNotNull($stored);
        $this->assertStringNotContainsString('PNG', $stored);

        foreach (['hr', 'karim'] as $who) {
            $record = $this->as($who)->getJson(self::PATH.'/'.$personId)->assertOk();
            $this->assertStringNotContainsString('29901011234567', (string) $record->getContent(), 'the number is only sent when asked for');
            $response = $this->get('/api/v1/company/people-papers/'.$paper['id'].'/content')->assertOk();
            $this->assertSame($bytes, $response->getContent());
            $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
            $this->postJson('/api/v1/company/people-papers/'.$paper['id'].'/commands:show-number')->assertOk()->assertJsonPath('data.number', '29901011234567');
        }
        $history = $this->as('karim')->getJson(self::PATH.'/'.$personId)->json('data.history');
        $opened = array_values(array_filter($history, fn (array $line): bool => str_ends_with($line['action'], '-opened')));
        $this->assertCount(4, $opened);
        $this->assertEqualsCanonicalizing(['karim', 'karim', 'hr', 'hr'], array_column($opened, 'by'));
        $this->assertStringNotContainsString('29901011234567', (string) json_encode(DB::table('company_people_history')->get()));
        // The person reads; only HR changes.
        $this->putJson(self::PATH.'/'.$personId, ['person' => $this->person(), 'recordVersion' => 1])->assertForbidden();
    }

    public function test_a_renewed_paper_replaces_the_old_one_and_a_removed_paper_is_erased(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        $old = $this->addPaper($personId, ['number' => '111', 'validUntil' => '2026-12-20'], $this->png());
        $new = $this->addPaper($personId, ['number' => '222', 'validUntil' => '2033-12-20', 'replaces_paper_id' => $old['id']], $this->png());
        $papers = collect($this->getJson(self::PATH.'/'.$personId)->json('data.papers'));
        $this->assertSame([true, false], [$papers->firstWhere('id', $new['id'])['isCurrent'], $papers->firstWhere('id', $old['id'])['isCurrent']]);
        $this->getJson(self::PATH)->assertJsonPath('data.people.0.endedPapers', 0);
        // The same old paper cannot be replaced twice, and a safety card does not replace an ID.
        $this->upload($personId, ['replaces_paper_id' => $old['id']], $this->png())->assertConflict();
        $this->upload($personId, ['kind' => 'safety-training', 'replaces_paper_id' => $new['id']], $this->png())->assertUnprocessable();

        $this->postJson('/api/v1/company/people-papers/'.$new['id'].'/commands:remove', ['recordVersion' => 1])->assertOk();
        Storage::disk('local')->assertMissing('company-people/papers/'.$new['id']);
        Storage::disk('local')->assertExists('company-people/papers/'.$old['id']);
        $row = DB::table('company_person_papers')->where('id', $new['id'])->first();
        $this->assertSame(['removed', null, null, null], [$row->state, $row->number_encrypted, $row->file_name, $row->file_sha256]);
        $this->assertSame('current', DB::table('company_person_papers')->where('id', $old['id'])->value('state'), 'the older paper counts again');
        $this->get('/api/v1/company/people-papers/'.$new['id'].'/content')->assertNotFound();
    }

    public function test_changing_a_paper_keeps_the_number_unless_a_new_one_is_typed(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        $id = $this->addPaper($personId, ['number' => '111', 'validUntil' => '2027-12-20'])['id'];
        $path = '/api/v1/company/people-papers/'.$id;
        $change = fn (array $over): array => ['title' => null, 'number' => null, 'validUntil' => '2028-01-31', 'isSafety' => false, ...$over];
        $this->putJson($path, ['paper' => $change([]), 'recordVersion' => 1])->assertOk();
        $this->postJson($path.'/commands:show-number')->assertJsonPath('data.number', '111');
        $this->putJson($path, ['paper' => $change(['number' => '333']), 'recordVersion' => 1])->assertConflict();
        $this->putJson($path, ['paper' => $change(['number' => '333']), 'recordVersion' => 2])->assertOk();
        $this->postJson($path.'/commands:show-number')->assertJsonPath('data.number', '333');
    }

    public function test_bell_reminds_hr_and_the_person_at_each_step_and_stops_when_renewed(): void
    {
        $this->switchOn();
        $personId = $this->addPerson(['projectId' => self::PROJECT]);
        $id = $this->addPaper($personId, ['validUntil' => '2027-03-01'], $this->png())['id'];
        $this->assertSame([], $this->bell('hr'), '68 days before: nothing yet');

        $this->travelTo(CarbonImmutable::parse('2026-12-31 09:00', CompanyPeopleAccess::TIME_ZONE));
        $this->assertSame([['person-paper-ending', null]], $this->bell('hr'));
        $this->assertSame([['my-paper-ending', null]], $this->bell('karim'));
        $this->as('hr')->postJson('/api/v1/me/notifications/'.$id.'/commands:read', [])->assertOk();
        $this->assertNotNull($this->bell('hr')[0][1], 'read');
        $this->travelTo(CarbonImmutable::parse('2027-01-30 09:00', CompanyPeopleAccess::TIME_ZONE));
        $this->assertSame([['person-paper-ending', null]], $this->bell('hr'), 'unread again 30 days before');
        // Its last day still counts, by the date in Egypt; the day after, it has ended.
        $this->travelTo(CarbonImmutable::parse('2027-03-01 23:30', CompanyPeopleAccess::TIME_ZONE));
        $this->assertSame('person-paper-ending', $this->bell('hr')[0][0]);
        $this->travelTo(CarbonImmutable::parse('2027-03-02 00:30', CompanyPeopleAccess::TIME_ZONE));
        $this->assertSame([['person-paper-ended', null]], $this->bell('hr'));
        foreach (['colleague', 'admin', 'site-manager', 'owner-ceo', 'owner-hr'] as $who) {
            $this->assertSame([], $this->bell($who), $who.' is never told about an ID');
        }

        $this->addPaper($personId, ['validUntil' => '2034-03-01', 'replaces_paper_id' => $id], $this->png());
        $this->assertSame([], $this->bell('hr'));
        $this->assertSame([], $this->bell('karim'));
    }

    public function test_the_site_manager_is_told_only_that_a_safety_paper_has_ended(): void
    {
        $this->switchOn();
        $personId = $this->addPerson(['projectId' => self::PROJECT]);
        $this->addPaper($personId, ['kind' => 'safety-training', 'title' => 'Work at height', 'validUntil' => '2026-12-22']);
        $this->addPaper($personId, ['validUntil' => '2026-12-20']);

        $items = $this->as('site-manager')->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');
        $items = array_values(array_filter($items, fn (array $item): bool => $item['kind'] === 'person-paper'));
        $this->assertCount(1, $items);
        $this->assertSame(['person-safety-ended', 'Karim Adel', '/dashboard/company/people'], [$items[0]['code'], $items[0]['personLabel'], $items[0]['targetPath']]);
        $this->assertStringNotContainsString('Work at height', (string) json_encode($items));
        $this->assertArrayNotHasKey('validUntil', $items[0]);
        $this->getJson(self::PATH)->assertJsonPath('data.people.0.safetyEnded', true)->assertJsonMissingPath('data.people.0.endedPapers');
        $this->assertArrayNotHasKey('safetyEnded', $this->as('colleague')->getJson(self::PATH)->json('data.people.0'));

        // Someone who left is not chased.
        $this->as('hr')->putJson(self::PATH.'/'.$personId, ['person' => $this->person(['leftOn' => '2026-12-22']), 'recordVersion' => 1])->assertOk();
        $this->assertSame([], $this->bell('site-manager'));
        $this->assertSame([], $this->bell('hr'));
    }

    public function test_the_person_asks_for_a_correction_and_hr_answers(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        $path = self::PATH.'/'.$personId.'/corrections';
        $this->as('hr')->postJson($path, ['message' => 'Not my record'])->assertNotFound();
        $asked = $this->as('karim')->postJson($path, ['message' => 'I started on 1 March.'])->assertOk()->json('data.corrections.0');
        $this->assertStringNotContainsString('March', (string) DB::table('company_person_corrections')->value('message_encrypted'));
        $this->assertSame([['correction-asked', null]], $this->bell('hr'));
        $decide = '/api/v1/company/people-corrections/'.$asked['id'].'/commands:decide';
        $this->as('karim')->postJson($decide, ['decision' => ['state' => 'done', 'answer' => null], 'recordVersion' => 1])->assertForbidden();
        $this->as('owner-ceo')->putJson(self::PATH.'/settings', ['enabled' => true, 'recordVersion' => 0])->assertOk();
        $this->as('owner-hr')->postJson($decide, ['decision' => ['state' => 'done', 'answer' => null], 'recordVersion' => 1])->assertNotFound();
        $this->as('hr')->postJson($decide, ['decision' => ['state' => 'refused', 'answer' => null], 'recordVersion' => 1])->assertUnprocessable();
        $this->postJson($decide, ['decision' => ['state' => 'refused', 'answer' => 'Your contract says 1 May.'], 'recordVersion' => 1])->assertOk();
        $this->postJson($decide, ['decision' => ['state' => 'done', 'answer' => null], 'recordVersion' => 2])->assertConflict();
        $this->assertSame([], $this->bell('hr'));
        $this->assertSame([['correction-refused', null]], $this->bell('karim'));

        foreach ([200, 200, 200, 409] as $status) {
            $this->as('karim')->postJson($path, ['message' => 'Again'])->assertStatus($status);
        }
    }

    public function test_values_links_and_versions_are_checked(): void
    {
        $this->switchOn();
        $personId = $this->addPerson();
        foreach ([
            ['nameEn' => null, 'nameAr' => ' '], ['jobEn' => null], ['startedOn' => '2026-02-30'], ['startedOn' => '2026-05-01', 'leftOn' => '2026-04-30'],
            ['projectId' => (string) Str::uuid()], ['accountId' => $this->accounts['owner-ceo']], ['nameEn' => "Line\nbreak"], ['salary' => 5],
        ] as $wrong) {
            $this->postJson(self::PATH, ['person' => $this->person(['accountId' => null, ...$wrong]), 'recordVersion' => 0])->assertUnprocessable();
        }
        $this->postJson(self::PATH, ['person' => $this->person(), 'recordVersion' => 0])->assertConflict()->assertJsonPath('error.code', 'ACCOUNT_ALREADY_LINKED');
        $this->putJson(self::PATH.'/'.$personId, ['person' => $this->person(['jobEn' => 'Senior Engineer']), 'recordVersion' => 1])->assertOk()
            ->assertJsonPath('data.person.recordVersion', 2)->assertJsonPath('data.history.0.fields', ['job_en']);
        $this->putJson(self::PATH.'/'.$personId, ['person' => $this->person(), 'recordVersion' => 1])->assertConflict();
        // A web page renamed to .png, an empty paper, and "other" without a title.
        $this->upload($personId, [], UploadedFile::fake()->createWithContent('id.png', '<html><script>alert(1)</script></html>'))->assertUnprocessable();
        $this->upload($personId, [])->assertUnprocessable();
        $this->upload($personId, ['kind' => 'other', 'validUntil' => '2027-01-01'])->assertUnprocessable();
        $this->upload($personId, [], UploadedFile::fake()->create('big.pdf', 5200, 'application/pdf'))->assertUnprocessable();
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    private function as(string $who): self
    {
        Passport::actingAs($this->users[$who]);

        return $this;
    }

    private function switchOn(): void
    {
        $this->as('admin')->putJson(self::PATH.'/settings', ['enabled' => true, 'recordVersion' => 0])->assertOk();
    }

    /** @return list<array{0:string,1:?string}> [code, readAt] of the HR lines in this person's bell */
    private function bell(string $who): array
    {
        $items = $this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');

        return array_values(array_map(fn (array $item): array => [$item['code'], $item['readAt']],
            array_filter($items, fn (array $item): bool => str_starts_with($item['kind'], 'person-'))));
    }

    /**
     * @param  array<string,mixed>  $over
     * @return array<string,mixed>
     */
    private function person(array $over = []): array
    {
        return [
            'nameAr' => 'كريم عادل', 'nameEn' => 'Karim Adel', 'jobAr' => null, 'jobEn' => 'Site Engineer', 'projectId' => null,
            'startedOn' => '2026-05-01', 'leftOn' => null, 'accountId' => $this->accounts['karim'], ...$over,
        ];
    }

    /** @param array<string,mixed> $over */
    private function addPerson(array $over = []): string
    {
        return $this->as('hr')->postJson(self::PATH, ['person' => $this->person($over), 'recordVersion' => 0])->assertOk()->json('data.person.id');
    }

    /**
     * @param  array<string,mixed>  $fields
     * @return array<string,mixed>
     */
    private function addPaper(string $personId, array $fields, ?UploadedFile $file = null): array
    {
        $before = DB::table('company_person_papers')->pluck('id')->all();
        $papers = $this->as('hr')->upload($personId, $fields, $file)->assertOk()->json('data.papers');

        return collect($papers)->first(fn (array $paper): bool => ! in_array($paper['id'], $before, true));
    }

    /** @param array<string,mixed> $fields */
    private function upload(string $personId, array $fields, ?UploadedFile $file = null): TestResponse
    {
        $valid = $fields['validUntil'] ?? null;
        unset($fields['validUntil']);

        return $this->post(self::PATH.'/'.$personId.'/papers', [
            'kind' => 'national-id', 'title' => '', 'number' => '', 'valid_until' => $valid ?? '', 'is_safety' => '0', 'replaces_paper_id' => '',
            ...$fields, ...($file === null ? [] : ['file' => $file]),
        ], ['Accept' => 'application/json']);
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('id card.png', (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', true));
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
