<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderStatusReadTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '95000000-0000-4000-8000-000000000001';

    private const CONTRACTOR = '95000000-0000-4000-8000-000000000002';

    private const PROJECT = '95000000-0000-4000-8000-000000000003';

    private const TENDER = '95000000-0000-4000-8000-000000000004';

    private const OWNER_ACCOUNT = '95000000-0000-4000-8000-000000000005';

    private const CONTRACTOR_ACCOUNT = '95000000-0000-4000-8000-000000000006';

    private const REQUIREMENTS = '95000000-0000-4000-8000-000000000007';

    private const REGISTRATION = '95000000-0000-4000-8000-000000000008';

    private const OWNER_GRANT = '95000000-0000-4000-8000-000000000009';

    private const CONTRACTOR_GRANT = '95000000-0000-4000-8000-000000000010';

    private const FAILED_ATTEMPT = '95000000-0000-4000-8000-000000000011';

    private const FAILED_DECISION = '95000000-0000-4000-8000-000000000012';

    private User $owner;

    private User $contractor;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Tender Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Tender Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->owner = User::factory()->create();
        $this->contractor = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Synthetic Owner Procurement Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor Estimator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $this->owner->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT, 'user_id' => $this->contractor->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Status Project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->owner->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-status:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'SYN-STATUS-001', 'scope_kind' => 'full_project', 'section_refs' => '[]',
            'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => self::OWNER_ACCOUNT, 'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'publish-status-fixture', 'command_fingerprint' => hash('sha256', 'status-fixture'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => self::REQUIREMENTS, 'tender_package_id' => self::TENDER,
            'initial_deadline' => now()->addDays(2), 'resubmission_deadline' => now()->addDays(3),
            'bid_deadline' => now()->addDays(5), 'opening_at' => now()->addDays(6),
            'bid_bond_required' => false, 'required_evidence_kinds' => json_encode(['companyRegistration'], JSON_THROW_ON_ERROR),
            'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(),
        ]);
        DB::table('tender_registrations')->insert([
            'id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'register-status-fixture', 'command_fingerprint' => hash('sha256', 'register-status-fixture'),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->grant(self::OWNER_GRANT, self::OWNER_ACCOUNT, self::OWNER, 'owner-procurement-manager');
        $this->grant(self::CONTRACTOR_GRANT, self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'contractor-estimator');
    }

    public function test_completion_evidence_download_actor_foreign_key_has_a_mysql_safe_name(): void
    {
        $foreignKeys = Schema::getForeignKeys('contract_completion_evidence_download_audits');
        $actorForeignKey = collect($foreignKeys)->firstWhere('name', 'cced_actor_account_fk');

        self::assertNotNull($actorForeignKey);
        self::assertSame(['actor_customer_account_id'], $actorForeignKey['columns']);
        self::assertSame('customer_accounts', $actorForeignKey['foreign_table']);
        self::assertSame(['id'], $actorForeignKey['foreign_columns']);
    }

    public function test_owner_receives_counts_deadlines_and_pending_items_without_bid_material(): void
    {
        Passport::actingAs($this->owner);

        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertOk();
        $response->assertJsonPath('data.audience', 'owner')
            ->assertJsonPath('data.packageId', self::TENDER)
            ->assertJsonPath('data.projectId', self::PROJECT)
            ->assertJsonPath('data.packageBusinessVersion', 1)
            ->assertJsonPath('data.bidDeadlineVersion', 1)
            ->assertJsonPath('data.stage', 'published')
            ->assertJsonPath('data.counts.registered', 1)
            ->assertJsonPath('data.counts.qualified', 0)
            ->assertJsonPath('data.counts.disqualified', 0)
            ->assertJsonPath('data.counts.bidSubmitted', 0)
            ->assertJsonPath('data.counts.noBidQualified', 0)
            ->assertJsonCount(0, 'data.pendingItems');
        foreach (['financialFileVersionId', 'amount', 'price', 'object_version_id', 'checksumSha256'] as $forbidden) {
            self::assertStringNotContainsString($forbidden, $response->getContent());
        }
    }

    public function test_current_owner_company_type_can_read_its_scoped_tender_status(): void
    {
        DB::table('companies')->where('id', self::OWNER)->update(['company_types' => json_encode(['Owner'], JSON_THROW_ON_ERROR)]);
        Passport::actingAs($this->owner);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()
            ->assertJsonPath('data.audience', 'owner')
            ->assertJsonPath('data.packageId', self::TENDER)
            ->assertJsonPath('data.projectId', self::PROJECT);
    }

    public function test_impossible_required_deadline_makes_status_unavailable_without_partial_projection(): void
    {
        $repository = $this->mock(TenderStatusRepository::class);
        $repository->shouldReceive('packageStatus')->once()->andReturn([
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER,
            'stage' => 'published',
            'business_version' => '1',
            'bid_deadline_version' => 1,
            'prequalification_deadline' => '2026-02-30 12:00:00',
            'bid_deadline' => now()->addDays(5)->format('Y-m-d H:i:s'),
            'opening_deadline' => now()->addDays(6)->format('Y-m-d H:i:s'),
        ]);
        Passport::actingAs($this->owner);

        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'TENDER_STATUS_UNAVAILABLE');

        self::assertArrayNotHasKey('data', $response->json());
    }

    public function test_contractor_gets_only_its_registration_and_tender_status(): void
    {
        Passport::actingAs($this->contractor);

        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertOk();
        $response->assertJsonPath('data.audience', 'contractor')
            ->assertJsonPath('data.packageId', self::TENDER)
            ->assertJsonPath('data.projectId', self::PROJECT)
            ->assertJsonPath('data.stage', 'published')
            ->assertJsonPath('data.packageBusinessVersion', 1)
            ->assertJsonPath('data.bidDeadlineVersion', 1)
            ->assertJsonPath('data.registration', 'registered')
            ->assertJsonPath('data.qualification', 'none')
            ->assertJsonPath('data.bidStatus', 'not-submitted')
            ->assertJsonPath('data.acknowledgedAddendumNumbers', [])
            ->assertJsonPath('data.clarificationIds', []);
        self::assertIsString($response->json('data.bidDeadline'));
        foreach (['counts', 'deadlines', 'financialFileVersionId', 'amount', 'price', 'object_version_id'] as $forbidden) {
            self::assertArrayNotHasKey($forbidden, $response->json('data'));
        }

        DB::table('tender_registrations')->where('id', self::REGISTRATION)->delete();
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.registration', 'none')->assertJsonPath('data.qualification', 'none');
    }

    public function test_contractor_status_does_not_project_acknowledgement_for_legacy_recipient_without_package_snapshot(): void
    {
        $clarificationId = '95000000-0000-4000-8000-000000000021';
        $responseId = '95000000-0000-4000-8000-000000000022';
        $addendumId = '95000000-0000-4000-8000-000000000023';
        $sourceFileVersionId = '95000000-0000-4000-8000-000000000024';
        $validResponseId = '95000000-0000-4000-8000-000000000028';
        $validAddendumId = '95000000-0000-4000-8000-000000000029';

        DB::table('controlled_file_versions')->insert([
            'id' => 'status-source:'.$sourceFileVersionId,
            'file_version_id' => $sourceFileVersionId,
            'file_id' => '95000000-0000-4000-8000-000000000025',
            'filename' => 'synthetic-clarification-source.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONTRACTOR_ACCOUNT,
            'uploader_company_id' => self::CONTRACTOR,
            'server_recorded_at' => now(),
            'object_version_id' => 'status-source-object:'.$sourceFileVersionId,
            'checksum_sha256' => hash('sha256', 'status-clarification-source'),
            'project_id' => self::PROJECT,
            'scope_company_id' => self::CONTRACTOR,
            'scope_contract_id' => null,
            'scope_tender_id' => self::TENDER,
            'owning_record_type' => 'tender.clarification',
            'owning_record_id' => $clarificationId,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'created_at' => now(),
        ]);
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR,
            'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_file_version_id' => $sourceFileVersionId,
            'question_text' => 'Synthetic clarification for legacy addendum status.',
            'status' => 'answered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'status-legacy-addendum-clarification',
            'command_fingerprint' => hash('sha256', 'status-legacy-addendum-clarification'),
            'asked_at' => now()->subHour(),
            'created_at' => now()->subHour(),
            'updated_at' => now()->subHour(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId,
            'clarification_id' => $clarificationId,
            'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT,
            'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'AnswerOnly',
            'answer_text' => 'Synthetic answer.',
            'reason' => null,
            'command_id' => 'status-legacy-addendum-response',
            'command_fingerprint' => hash('sha256', 'status-legacy-addendum-response'),
            'answered_at' => now()->subMinutes(30),
            'created_at' => now()->subMinutes(30),
            'updated_at' => now()->subMinutes(30),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'number' => 1,
            'business_version' => 1,
            'source_clarification_id' => $clarificationId,
            'source_response_id' => $responseId,
            'source_response_version' => 1,
            'issued_by_customer_account_id' => self::OWNER_ACCOUNT,
            'owner_company_id' => self::OWNER,
            'command_id' => 'status-legacy-addendum-issue',
            'command_fingerprint' => hash('sha256', 'status-legacy-addendum-issue'),
            'issued_at' => now()->subMinutes(20),
            'created_at' => now()->subMinutes(20),
            'updated_at' => now()->subMinutes(20),
        ]);
        DB::table('tender_addendum_recipients')->insert([
            'id' => '95000000-0000-4000-8000-000000000026',
            'addendum_id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR,
            'package_business_version' => null,
            'created_at' => now()->subMinutes(20),
        ]);
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => '95000000-0000-4000-8000-000000000027',
            'addendum_id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR,
            'actor_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'addendum_version' => 1,
            'package_business_version' => 1,
            'command_id' => 'status-legacy-addendum-acknowledgement',
            'command_fingerprint' => hash('sha256', 'status-legacy-addendum-acknowledgement'),
            'acknowledged_at' => now()->subMinutes(10),
            'created_at' => now()->subMinutes(10),
            'updated_at' => now()->subMinutes(10),
        ]);

        DB::table('tender_clarification_responses')->insert([
            'id' => $validResponseId,
            'clarification_id' => $clarificationId,
            'response_version' => 2,
            'author_customer_account_id' => self::OWNER_ACCOUNT,
            'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'AnswerOnly',
            'answer_text' => 'Synthetic follow-up answer.',
            'reason' => null,
            'command_id' => 'status-snapshotted-addendum-response',
            'command_fingerprint' => hash('sha256', 'status-snapshotted-addendum-response'),
            'answered_at' => now()->subMinutes(9),
            'created_at' => now()->subMinutes(9),
            'updated_at' => now()->subMinutes(9),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $validAddendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'number' => 2,
            'business_version' => 1,
            'source_clarification_id' => $clarificationId,
            'source_response_id' => $validResponseId,
            'source_response_version' => 2,
            'issued_by_customer_account_id' => self::OWNER_ACCOUNT,
            'owner_company_id' => self::OWNER,
            'command_id' => 'status-snapshotted-addendum-issue',
            'command_fingerprint' => hash('sha256', 'status-snapshotted-addendum-issue'),
            'issued_at' => now()->subMinutes(8),
            'created_at' => now()->subMinutes(8),
            'updated_at' => now()->subMinutes(8),
        ]);
        DB::table('tender_addendum_recipients')->insert([
            'id' => '95000000-0000-4000-8000-000000000030',
            'addendum_id' => $validAddendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR,
            'package_business_version' => 1,
            'created_at' => now()->subMinutes(8),
        ]);
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => '95000000-0000-4000-8000-000000000031',
            'addendum_id' => $validAddendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR,
            'actor_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'addendum_version' => 1,
            'package_business_version' => 1,
            'command_id' => 'status-snapshotted-addendum-acknowledgement',
            'command_fingerprint' => hash('sha256', 'status-snapshotted-addendum-acknowledgement'),
            'acknowledged_at' => now()->subMinutes(7),
            'created_at' => now()->subMinutes(7),
            'updated_at' => now()->subMinutes(7),
        ]);

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.acknowledgedAddendumNumbers', [2]);
    }

    public function test_contractor_status_includes_the_latest_extended_bid_deadline(): void
    {
        $extendedDeadline = now()->addDays(9)->startOfSecond()->utc();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => '95000000-0000-4000-8000-000000000013',
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 2,
            'deadline_at' => $extendedDeadline,
            'reason' => 'Synthetic extension for bidder status visibility',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'extend-status-fixture',
            'command_fingerprint' => hash('sha256', 'extend-status-fixture'),
            'created_at' => now(),
        ]);

        Passport::actingAs($this->contractor);

        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertOk();
        $response->assertJsonPath('data.bidDeadlineVersion', 2)
            ->assertJsonPath('data.bidDeadline', $extendedDeadline->toISOString());
        foreach (['counts', 'deadlines', 'financialFileVersionId', 'amount', 'price'] as $forbidden) {
            self::assertArrayNotHasKey($forbidden, $response->json('data'));
        }
    }

    public function test_contractor_no_bid_status_waits_for_the_latest_effective_deadline(): void
    {
        Passport::actingAs($this->contractor);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.bidStatus', 'not-submitted');

        DB::table('tender_bid_deadline_versions')->insert([
            'id' => '95000000-0000-4000-8000-000000000020',
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 2,
            'deadline_at' => now()->addDay(),
            'reason' => 'Synthetic extension keeps the bid window open',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'extend-status-no-bid-window',
            'command_fingerprint' => hash('sha256', 'extend-status-no-bid-window'),
            'created_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.bidStatus', 'not-submitted');

        DB::table('tender_bid_deadline_versions')->insert([
            'id' => '95000000-0000-4000-8000-000000000022',
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 3,
            'deadline_at' => now()->subSecond(),
            'reason' => 'Synthetic later deadline version is expired',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'expire-status-no-bid-window',
            'command_fingerprint' => hash('sha256', 'expire-status-no-bid-window'),
            'created_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.bidStatus', 'no-bid');
    }

    public function test_contracts_manager_and_company_administrator_read_their_company_status(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey(self::CONTRACTOR_GRANT)->update(['role_id' => 'contractor-contracts-manager']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertOk()->assertJsonPath('data.registration', 'registered');

        ScopedAccessGrant::query()->whereKey(self::CONTRACTOR_GRANT)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertForbidden();

        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT)->update(['company_capabilities' => ['COMPANY_ADMINISTRATOR']]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertOk()->assertJsonPath('data.audience', 'contractor');
    }

    public function test_company_administrator_may_ask_and_read_documents_only_on_a_tender_the_company_registered_for(): void
    {
        $roles = app(\App\Modules\Tender\Services\ContractorTenderRoles::class);
        $ask = fn (): array => $roles->roles(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'tender.clarification.submit', self::PROJECT, self::TENDER);

        // The estimator grant here only carries status.read, and the account is not a company administrator.
        self::assertSame([], $ask());

        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT)->update(['company_capabilities' => ['COMPANY_ADMINISTRATOR']]);
        self::assertSame(['contractor-contracts-manager'], $ask());

        DB::table('tender_registrations')->where('id', self::REGISTRATION)->delete();
        self::assertSame([], $ask());
    }

    public function test_revoked_or_wrong_role_grant_cannot_read_status_and_unknown_ids_are_concealed(): void
    {
        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey(self::CONTRACTOR_GRANT)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')->assertForbidden();
        $this->getJson('/api/v1/tenders/95000000-0000-4000-8000-000000000099/status')->assertNotFound();
    }

    public function test_another_company_and_an_expired_grant_receive_no_status_projection(): void
    {
        $otherCompanyId = '95000000-0000-4000-8000-000000000013';
        $otherAccountId = '95000000-0000-4000-8000-000000000014';
        Company::query()->create([
            'id' => $otherCompanyId, 'label' => 'Synthetic Other Contractor', 'company_types' => ['Contractor'],
            'status' => 'active', 'record_version' => 1,
        ]);
        $otherUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $otherAccountId, 'company_id' => $otherCompanyId, 'label' => 'Synthetic Other Estimator',
            'status' => 'active', 'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $otherAccountId, 'user_id' => $otherUser->id]);

        Passport::actingAs($otherUser);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertForbidden()->assertJsonMissingPath('data');

        Passport::actingAs($this->contractor);
        ScopedAccessGrant::query()->whereKey(self::CONTRACTOR_GRANT)->update(['effective_until' => now()->subMinute()]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertForbidden()->assertJsonMissingPath('data');
    }

    public function test_recorded_failure_remains_counted_when_its_evidence_is_no_longer_current(): void
    {
        DB::table('tender_prequalification_attempts')->insert([
            'id' => self::FAILED_ATTEMPT, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION,
            'company_id' => self::CONTRACTOR, 'attempt_number' => 1, 'status' => 'submitted',
            'package_business_version' => 1, 'requirements_version_id' => self::REQUIREMENTS,
            'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'evidence_pins' => json_encode([], JSON_THROW_ON_ERROR), 'submitted_at' => now()->subDay(),
            'command_id' => 'failed-status-attempt', 'command_fingerprint' => hash('sha256', 'failed-status-attempt'),
            'created_at' => now()->subDay(), 'updated_at' => now()->subDay(),
        ]);
        DB::table('tender_prequalification_decisions')->insert([
            'id' => self::FAILED_DECISION, 'attempt_id' => self::FAILED_ATTEMPT,
            'criteria_id' => null, 'criteria_version' => null, 'requirements_version_id' => self::REQUIREMENTS,
            'decision' => 'Fail', 'score' => null, 'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'reason' => 'Synthetic failure', 'evaluator_customer_account_id' => self::OWNER_ACCOUNT,
            'evaluated_at' => now()->subDay(), 'command_id' => 'failed-status-decision',
            'command_fingerprint' => hash('sha256', 'failed-status-decision'),
            'created_at' => now()->subDay(), 'updated_at' => now()->subDay(),
        ]);

        Passport::actingAs($this->owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.counts.disqualified', 1)->assertJsonPath('data.counts.qualified', 0);

        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.qualification', 'Fail');
    }

    public function test_owner_status_keeps_a_pass_with_evidence_expiring_today_qualified(): void
    {
        $fileVersionId = '95000000-0000-4000-8000-000000000015';
        $attemptId = '95000000-0000-4000-8000-000000000016';
        $decisionId = '95000000-0000-4000-8000-000000000017';
        $evidenceRef = [
            'recordType' => 'controlled.file-version',
            'recordId' => $fileVersionId,
            'businessVersion' => 1,
        ];
        $expiresAt = now('UTC')->toDateString();
        $decisionRefs = [[
            'fileVersionId' => $fileVersionId,
            'evidenceKind' => 'companyRegistration',
            'reference' => $evidenceRef,
        ]];

        DB::table('controlled_file_versions')->insert([
            'id' => 'status-evidence:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => '95000000-0000-4000-8000-000000000018',
            'filename' => 'synthetic-company-registration.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONTRACTOR_ACCOUNT,
            'uploader_company_id' => self::CONTRACTOR,
            'server_recorded_at' => now(),
            'object_version_id' => 'status-object:'.$fileVersionId,
            'checksum_sha256' => hash('sha256', 'synthetic-company-registration'),
            'project_id' => self::PROJECT,
            'scope_company_id' => self::CONTRACTOR,
            'scope_contract_id' => null,
            'scope_tender_id' => self::TENDER,
            'owning_record_type' => 'tender.prequalification-evidence',
            'owning_record_id' => self::REGISTRATION,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'evidence_kind' => 'companyRegistration',
            'expires_at' => $expiresAt,
            'created_at' => now(),
        ]);
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => self::TENDER,
            'registration_id' => self::REGISTRATION,
            'company_id' => self::CONTRACTOR,
            'attempt_number' => 1,
            'status' => 'submitted',
            'package_business_version' => 1,
            'requirements_version_id' => self::REQUIREMENTS,
            'registration_business_version' => 1,
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'evidence_pins' => json_encode([[
                'fileVersionId' => $fileVersionId,
                'evidenceKind' => 'companyRegistration',
                'mediaType' => 'application/pdf',
                'expiresAt' => $expiresAt,
                'evidenceRef' => $evidenceRef,
            ]], JSON_THROW_ON_ERROR),
            'submitted_at' => now(),
            'command_id' => 'status-current-day-expiry-attempt',
            'command_fingerprint' => hash('sha256', 'status-current-day-expiry-attempt'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_attempt_evidence')->insert([
            'id' => '95000000-0000-4000-8000-000000000019',
            'attempt_id' => $attemptId,
            'file_version_id' => $fileVersionId,
            'evidence_kind' => 'companyRegistration',
            'evidence_ref' => json_encode($evidenceRef, JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        DB::table('tender_prequalification_decisions')->insert([
            'id' => $decisionId,
            'attempt_id' => $attemptId,
            'criteria_id' => null,
            'criteria_version' => null,
            'requirements_version_id' => self::REQUIREMENTS,
            'decision' => 'Pass',
            'score' => null,
            'evidence_refs' => json_encode($decisionRefs, JSON_THROW_ON_ERROR),
            'reason' => 'Synthetic pass with evidence valid through today.',
            'evaluator_customer_account_id' => self::OWNER_ACCOUNT,
            'evaluated_at' => now(),
            'command_id' => 'status-current-day-expiry-decision',
            'command_fingerprint' => hash('sha256', 'status-current-day-expiry-decision'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $clarificationId = '95000000-0000-4000-8000-000000000024';
        $addendumId = '95000000-0000-4000-8000-000000000025';
        $responseId = '95000000-0000-4000-8000-000000000027';
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR,
            'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_file_version_id' => $fileVersionId,
            'question_text' => 'Synthetic pending addendum source.',
            'status' => 'answered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'status-pending-addendum-clarification',
            'command_fingerprint' => hash('sha256', 'status-pending-addendum-clarification'),
            'asked_at' => now()->subHour(),
            'created_at' => now()->subHour(),
            'updated_at' => now()->subHour(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId,
            'clarification_id' => $clarificationId,
            'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT,
            'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'AnswerOnly',
            'answer_text' => 'Synthetic response for the pending addendum fixture.',
            'reason' => null,
            'command_id' => 'status-pending-addendum-response',
            'command_fingerprint' => hash('sha256', 'status-pending-addendum-response'),
            'answered_at' => now()->subMinutes(40),
            'created_at' => now()->subMinutes(40),
            'updated_at' => now()->subMinutes(40),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'number' => 1,
            'business_version' => 1,
            'source_clarification_id' => $clarificationId,
            'source_response_id' => $responseId,
            'source_response_version' => 1,
            'issued_by_customer_account_id' => self::OWNER_ACCOUNT,
            'owner_company_id' => self::OWNER,
            'command_id' => 'status-pending-addendum-issue',
            'command_fingerprint' => hash('sha256', 'status-pending-addendum-issue'),
            'issued_at' => now()->subMinutes(30),
            'created_at' => now()->subMinutes(30),
            'updated_at' => now()->subMinutes(30),
        ]);
        DB::table('tender_addendum_recipients')->insert([
            'id' => '95000000-0000-4000-8000-000000000026',
            'addendum_id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR,
            'package_business_version' => 1,
            'created_at' => now()->subMinutes(30),
        ]);

        Passport::actingAs($this->owner);
        $status = $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()
            ->assertJsonPath('data.counts.qualified', 1)
            ->assertJsonPath('data.counts.noBidQualified', 0);
        $status->assertJsonPath('data.pendingItems.0.kind', 'addendum')
            ->assertJsonPath('data.pendingItems.0.accountableParty', 'Contractor');
        self::assertStringNotContainsString(self::CONTRACTOR, $status->getContent());

        DB::table('tender_bid_deadline_versions')->insert([
            'id' => '95000000-0000-4000-8000-000000000019',
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 2,
            'deadline_at' => now()->addDay(),
            'reason' => 'Synthetic extension keeps bidding open',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'extend-status-deadline-open',
            'command_fingerprint' => hash('sha256', 'extend-status-deadline-open'),
            'created_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()->assertJsonPath('data.counts.noBidQualified', 0);

        DB::table('tender_bid_deadline_versions')->insert([
            'id' => '95000000-0000-4000-8000-000000000021',
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 3,
            'deadline_at' => now()->subSecond(),
            'reason' => 'Synthetic later deadline version is expired',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'expire-status-deadline-window',
            'command_fingerprint' => hash('sha256', 'expire-status-deadline-window'),
            'created_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/status')
            ->assertOk()
            ->assertJsonPath('data.counts.qualified', 1)
            ->assertJsonPath('data.counts.noBidQualified', 1);
    }

    private function grant(string $id, string $accountId, string $companyId, string $role): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => ['tender.status.read'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
    }
}
