<?php

namespace Tests\Feature\Site;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

/** Spec 347 phase 5: "saved on site at" for work that waited on a phone without signal. */
final class SiteSavedOnSiteTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = 'e5000000-0000-4000-8000-000000000001';

    private const CONTRACTOR_COMPANY = 'e5000000-0000-4000-8000-000000000002';

    private const RIVAL_COMPANY = 'e5000000-0000-4000-8000-000000000003';

    private const PROJECT = 'e5000000-0000-4000-8000-000000000004';

    private const CONTRACT = 'e5000000-0000-4000-8000-000000000005';

    private const REPORT = 'e5000000-0000-4000-8000-000000000006';

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-09T09:00:00Z');

        foreach ([
            [self::OWNER_COMPANY, 'Synthetic Owner', ['Client']],
            [self::CONTRACTOR_COMPANY, 'Synthetic Contractor', ['Contractor']],
            [self::RIVAL_COMPANY, 'Synthetic Rival', ['Contractor']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }
        foreach ([
            'owner' => ['e5000000-0000-4000-8000-000000000011', self::OWNER_COMPANY],
            'sender' => ['e5000000-0000-4000-8000-000000000012', self::CONTRACTOR_COMPANY],
            'colleague' => ['e5000000-0000-4000-8000-000000000013', self::CONTRACTOR_COMPANY],
            'rival' => ['e5000000-0000-4000-8000-000000000014', self::RIVAL_COMPANY],
        ] as $key => [$accountId, $companyId]) {
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
            $this->users[$key] = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $this->users[$key]->id]);
        }
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, 'e5000000-0000-4000-8000-000000000012');
        $this->seedCompanyOperationalSubscription(self::RIVAL_COMPANY, 'e5000000-0000-4000-8000-000000000014');

        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Saved On Site', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $this->users['owner']->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:saved-on-site:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY, 'tender_package_id' => 'e5000000-0000-4000-8000-000000000021',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'e5000000-0000-4000-8000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'e5000000-0000-4000-8000-000000000023', 'state' => 'Active', 'programme_status' => 'PendingApproval',
            'site_activation' => 'Available', 'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_daily_reports')->insert([
            'id' => self::REPORT, 'root_report_id' => null, 'corrects_report_id' => null, 'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
            'author_customer_account_id' => 'e5000000-0000-4000-8000-000000000012', 'author_company_id' => self::CONTRACTOR_COMPANY,
            'report_date' => '2026-12-08',
            'content' => json_encode(['weather' => 'Clear', 'labourCount' => 4, 'equipment' => [], 'completedActivities' => ['Blockwork'], 'ongoingActivities' => [], 'issues' => [], 'delays' => [], 'photoFileVersionIds' => []], JSON_THROW_ON_ERROR),
            'state' => 'submitted', 'correction_reason' => null, 'submitted_at' => '2026-12-09 08:55:00',
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function store(string $as, string $savedOnSiteAt, string $recordId = self::REPORT)
    {
        Passport::actingAs($this->users[$as]);

        return $this->postJson('/api/v1/contracts/'.self::CONTRACT."/site/saved-on-site/daily-report/{$recordId}", ['savedOnSiteAt' => $savedOnSiteAt]);
    }

    private function read(string $as)
    {
        Passport::actingAs($this->users[$as]);

        return $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/saved-on-site?recordType=daily-report&ids='.self::REPORT);
    }

    public function test_the_sender_records_the_phone_time_once_and_contract_parties_read_it(): void
    {
        $this->store('sender', '2026-12-08T15:30:00.000Z')->assertCreated()
            ->assertJsonPath('data.savedOnSiteAt', '2026-12-08T15:30:00Z')
            ->assertJsonPath('data.arrivedAt', '2026-12-09T08:55:00Z');
        $this->store('sender', '2026-12-08T15:30:00.000Z')->assertOk();
        $this->store('sender', '2026-12-08T16:00:00.000Z')->assertStatus(409)->assertJsonPath('error.code', 'SAVED_ON_SITE_ALREADY_RECORDED');

        $this->read('owner')->assertOk()->assertExactJson(['data' => [[
            'recordId' => self::REPORT, 'savedOnSiteAt' => '2026-12-08T15:30:00Z', 'arrivedAt' => '2026-12-09T08:55:00Z',
        ]]]);
        $this->read('colleague')->assertOk()->assertJsonCount(1, 'data');
        $this->read('rival')->assertNotFound();
    }

    public function test_only_the_sender_may_record_it_and_only_for_a_sent_record(): void
    {
        $this->store('colleague', '2026-12-08T15:30:00Z')->assertNotFound();
        $this->store('rival', '2026-12-08T15:30:00Z')->assertNotFound();
        $this->store('sender', '2026-12-08T15:30:00Z', 'e5000000-0000-4000-8000-000000000099')->assertNotFound();

        DB::table('site_daily_reports')->where('id', self::REPORT)->update(['state' => 'draft', 'submitted_at' => null]);
        $this->store('sender', '2026-12-08T15:30:00Z')->assertNotFound();
        $this->assertDatabaseCount('site_saved_on_site_times', 0);
    }

    public function test_a_time_after_arrival_or_older_than_a_phone_keeps_work_is_refused(): void
    {
        $this->store('sender', '2026-12-09T09:10:00Z')->assertStatus(422)->assertJsonPath('error.code', 'SAVED_ON_SITE_OUT_OF_RANGE');
        $this->store('sender', '2026-11-30T08:00:00Z')->assertStatus(422);
        $this->store('sender', 'yesterday')->assertStatus(422)->assertJsonPath('error.code', 'VALIDATION_FAILED');
        // A phone clock a few minutes fast is still accepted.
        $this->store('sender', '2026-12-09T09:02:00Z')->assertCreated();
    }
}
