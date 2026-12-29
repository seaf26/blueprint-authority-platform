<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Contracts\IssuedTenderDocumentsReader;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use App\Modules\Tender\Services\TenderAddendumIssueNoticeResolver;
use App\Modules\Tender\Services\TenderAddendumService;
use App\Modules\Tender\Services\TenderQuestionDeadline;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderAddendumBidRevisionTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'ae000000-0000-4000-8000-000000000001';

    private const CONTRACTOR = 'ae000000-0000-4000-8000-000000000002';

    private const OTHER_CONTRACTOR = 'ae000000-0000-4000-8000-000000000007';

    private const PROJECT = 'ae000000-0000-4000-8000-000000000003';

    private const TENDER = 'ae000000-0000-4000-8000-000000000004';

    private const ACCOUNT = 'ae000000-0000-4000-8000-000000000005';

    private const OTHER_ACCOUNT = 'ae000000-0000-4000-8000-000000000008';

    private const REPLACEMENT_ACCOUNT = 'ae000000-0000-4000-8000-000000000009';

    private User $bidder;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OTHER_CONTRACTOR, 'label' => 'Synthetic Other Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $owner = $this->owner = User::factory()->create();
        $this->bidder = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic Estimator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $this->bidder->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Revision Project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-revision:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'TND-REVISION-SYNTHETIC', 'scope_kind' => 'full_project', 'section_refs' => '[]',
            'state' => 'published', 'business_version' => 1, 'record_version' => 1,
            'published_by_customer_account_id' => $ownerAccount = $this->ownerAccount($owner),
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'seed-revision-tender',
            'command_fingerprint' => hash('sha256', 'seed-revision-tender'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER,
            'initial_deadline' => now()->subDays(3), 'resubmission_deadline' => now()->subDays(2),
            'bid_deadline' => now()->addDay()->startOfSecond(), 'opening_at' => now()->addDays(5),
            'bid_bond_required' => false, 'required_evidence_kinds' => '[]', 'required_evidence_formats' => '{}',
            'configured_by_customer_account_id' => $ownerAccount, 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR,
            'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.bid.submit', 'tender.documents.read'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(10),
            'grantor_customer_account_id' => self::ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $this->ownerAccountId(), 'company_id' => self::OWNER,
            'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.addendum.publish'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(10),
            'grantor_customer_account_id' => $this->ownerAccountId(), 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        Passport::actingAs($this->bidder);
    }

    public function test_rejects_a_revision_at_the_authoritative_close_without_persisting_a_new_version(): void
    {
        Carbon::setTestNow(now()->addDays(2));
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'current_bid_id' => 'af000000-0000-4000-8000-000000000001',
            'current_bid_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => 'af000000-0000-4000-8000-000000000002',
            'financial_envelope_id' => 'af000000-0000-4000-8000-000000000003',
        ], ['Idempotency-Key' => 'late-bid-revision-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_owner_can_append_a_future_deadline_version_without_changing_the_original_cutoff(): void
    {
        Company::query()->whereKey(self::OWNER)->update(['company_types' => ['Owner']]);
        Passport::actingAs($this->owner);
        $originalDeadline = now()->addDay()->startOfSecond();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'deadline_at' => $originalDeadline->copy()->addDay()->toIso8601String(),
            'reason' => 'Synthetic schedule adjustment.',
        ], ['Idempotency-Key' => 'extend-deadline-synthetic-001'])
            ->assertCreated()
            ->assertJsonPath('data.business_version', 2);

        $this->assertDatabaseCount('tender_bid_deadline_versions', 1);
        $this->assertDatabaseHas('tender_prequalification_configurations', ['tender_package_id' => self::TENDER, 'bid_deadline' => $originalDeadline]);
    }

    public function test_owner_reopens_the_question_deadline_up_to_the_bid_deadline_only(): void
    {
        Company::query()->whereKey(self::OWNER)->update(['company_types' => ['Owner']]);
        Passport::actingAs($this->owner);
        $path = '/api/v1/tenders/'.self::TENDER.'/commands:extend-clarification-deadline';

        $this->postJson($path, ['deadline_at' => now()->addDays(5)->toIso8601String(), 'reason' => 'Past the bid deadline.'], ['Idempotency-Key' => 'question-deadline-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_DEADLINE_INVALID');
        $payload = ['deadline_at' => now()->addHours(2)->toIso8601String(), 'reason' => 'Bidders asked for more time.'];
        $this->postJson($path, $payload, ['Idempotency-Key' => 'question-deadline-002'])->assertCreated();
        $this->postJson($path, $payload, ['Idempotency-Key' => 'question-deadline-002'])->assertOk();

        $this->assertDatabaseCount('tender_clarification_deadline_versions', 1);
        self::assertSame(now()->parse($payload['deadline_at'])->timestamp, TenderQuestionDeadline::current(self::TENDER)?->timestamp);
    }

    public function test_deadline_extension_notifies_the_current_registered_representative_and_hides_after_revocation(): void
    {
        Company::query()->whereKey(self::OWNER)->update(['company_types' => ['Owner']]);
        DB::table('scoped_access_grants')->where('customer_account_id', self::ACCOUNT)->where('scope_tender_id', self::TENDER)
            ->where('role_id', 'contractor-estimator')->update([
                'permission_ids' => json_encode(['tender.bid.submit', 'tender.status.read'], JSON_THROW_ON_ERROR),
            ]);
        $registrationId = (string) Str::uuid();
        DB::table('tender_registrations')->insert([
            'id' => $registrationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::ACCOUNT, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'deadline-notice-registration',
            'command_fingerprint' => hash('sha256', 'deadline-notice-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $payload = [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'deadline_at' => now()->addDays(2)->toIso8601String(), 'reason' => 'Synthetic schedule adjustment.',
        ];
        Passport::actingAs($this->owner);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', $payload, ['Idempotency-Key' => 'deadline-notice-extension-001'])
            ->assertCreated()->assertJsonPath('data.business_version', 2);

        $deadline = DB::table('tender_bid_deadline_versions')->where('tender_package_id', self::TENDER)->first();
        $event = DB::table('outbox_messages')->where('aggregate_type', 'tender.bid-deadline')->first();
        self::assertNotNull($deadline);
        self::assertNotNull($event);
        $this->assertDatabaseHas('project_notifications', [
            'project_id' => self::PROJECT,
            'recipient_customer_account_id' => self::ACCOUNT,
            'source_type' => 'tender.bid-deadline.extended',
            'source_record_id' => $deadline->id,
            'source_business_version' => 2,
            'source_event_id' => $event->event_id,
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', $payload, ['Idempotency-Key' => 'deadline-notice-extension-001'])
            ->assertOk()->assertJsonPath('data.business_version', 2);
        $this->assertDatabaseCount('project_notifications', 1);

        Passport::actingAs($this->bidder);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'tender-bid-deadline-extended')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/tenders/'.self::TENDER.'/status');
        $notificationId = DB::table('project_notifications')->where('source_event_id', $event->event_id)->value('id');
        self::assertIsString($notificationId);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications/'.$notificationId)
            ->assertOk()->assertJsonPath('data.item.code', 'tender-bid-deadline-extended');
        $this->postJson('/api/v1/projects/'.self::PROJECT.'/notifications/'.$notificationId.'/commands:read', [])
            ->assertOk()->assertJsonPath('data.status', 'ready');

        CustomerAccount::query()->create([
            'id' => self::REPLACEMENT_ACCOUNT, 'company_id' => self::CONTRACTOR,
            'label' => 'Synthetic Replacement Representative', 'status' => 'active', 'record_version' => 1,
        ]);
        DB::table('tender_registrations')->where('id', $registrationId)->update([
            'representative_customer_account_id' => self::REPLACEMENT_ACCOUNT,
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        DB::table('tender_registrations')->where('id', $registrationId)->update([
            'representative_customer_account_id' => self::ACCOUNT,
        ]);
        DB::table('scoped_access_grants')->where('customer_account_id', self::ACCOUNT)->where('scope_tender_id', self::TENDER)
            ->where('role_id', 'contractor-estimator')->update(['status' => 'revoked']);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications/'.$notificationId)->assertNotFound();
    }

    public function test_current_owner_company_type_can_read_the_addendum_workspace(): void
    {
        Company::query()->whereKey(self::OWNER)->update(['company_types' => ['Owner']]);
        Passport::actingAs($this->owner);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/addenda/workspace')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER)
            ->assertJsonPath('data.project_id', self::PROJECT);
    }

    public function test_deadline_extension_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        Passport::actingAs($this->owner);
        $ownerAccountId = $this->ownerAccountId();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $ownerAccountId): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->owner->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', $ownerAccountId)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'deadline_at' => now()->addDays(2)->toIso8601String(),
            'reason' => 'Synthetic schedule adjustment after an access change.',
        ], ['Idempotency-Key' => 'identity-loss-deadline-extension-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during the command transaction.');
        $this->assertDatabaseCount('tender_bid_deadline_versions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_appends_a_new_current_version_without_disclosing_or_mutating_the_sealed_envelope(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revise-bid-synthetic-001'])
            ->assertCreated()
            ->assertJsonPath('data.record_type', 'tender.bid')
            ->assertJsonPath('data.business_version', 2)
            ->assertJsonMissingPath('data.financial_envelope_id')
            ->assertJsonMissingPath('data.financial_amount');

        $this->assertDatabaseHas('tender_bid_revisions', ['base_bid_id' => $ids['bid'], 'business_version' => 2, 'financial_envelope_id' => $ids['financial']]);
        $this->assertDatabaseHas('tender_bid_revision_heads', ['base_bid_id' => $ids['bid'], 'current_business_version' => 2, 'record_version' => 2]);
        $this->assertDatabaseHas('tender_sealed_bids', ['id' => $ids['bid'], 'business_version' => 1, 'record_version' => 1]);
        $event = (string) DB::table('outbox_messages')->where('aggregate_type', 'tender.bid')->value('payload');
        self::assertStringNotContainsString($ids['financial'], $event);
        self::assertStringNotContainsString('ciphertext', $event);
    }

    public function test_revision_rejects_the_original_draft_file_instead_of_an_exact_next_version_file(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-wrong-owner-file-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_rejects_a_same_scope_next_version_file_with_the_wrong_evidence_kind(): void
    {
        $ids = $this->seedSubmittedBid();
        $invalidFile = 'af000000-0000-4000-8000-000000000016';
        $this->seedInvalidRevisionFileVersion($ids['revision_technical'], $invalidFile, ['evidence_kind' => 'team-cv']);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $invalidFile, 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-wrong-evidence-kind-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_rejects_a_non_original_same_scope_next_version_file(): void
    {
        $ids = $this->seedSubmittedBid();
        $invalidFile = 'af000000-0000-4000-8000-000000000017';
        $this->seedInvalidRevisionFileVersion($ids['revision_technical'], $invalidFile, ['lifecycle' => 'superseded']);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $invalidFile, 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-superseded-file-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_rejects_a_technical_file_owned_by_another_bid(): void
    {
        $ids = $this->seedSubmittedBid();
        $invalidFile = 'af000000-0000-4000-8000-000000000018';
        $this->seedInvalidRevisionFileVersion($ids['revision_technical'], $invalidFile, [
            'owning_record_id' => 'af000000-0000-4000-8000-000000000099',
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $invalidFile, 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-other-bid-file-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_rejects_a_technical_file_not_bound_to_the_next_business_version(): void
    {
        $ids = $this->seedSubmittedBid();
        $invalidFile = 'af000000-0000-4000-8000-000000000019';
        $this->seedInvalidRevisionFileVersion($ids['revision_technical'], $invalidFile, [
            'owning_business_version' => 3,
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $invalidFile, 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-wrong-version-file-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_revision_requires_each_addendum_acknowledgement_and_then_advances_from_the_current_head(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        $payload = [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ];

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, ['Idempotency-Key' => 'revision-needs-ack-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED');
        $this->assertDatabaseCount('tender_bid_revisions', 0);

        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'actor_customer_account_id' => self::ACCOUNT,
            'addendum_version' => 1, 'package_business_version' => 1, 'command_id' => 'synthetic-ack-for-revision',
            'command_fingerprint' => hash('sha256', 'synthetic-ack-for-revision'), 'acknowledged_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, ['Idempotency-Key' => 'revision-after-ack-001'])
            ->assertCreated()->assertJsonPath('data.business_version', 2);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, ['Idempotency-Key' => 'revision-stale-head-001'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertDatabaseCount('tender_bid_revisions', 1);
        $this->assertDatabaseHas('tender_bid_revision_heads', ['base_bid_id' => $ids['bid'], 'current_business_version' => 2]);
    }

    public function test_addendum_acknowledgement_denies_when_login_identity_changes_before_the_transaction(): void
    {
        $this->mock(IssuedTenderDocumentsReader::class)
            ->shouldReceive('execute')
            ->once()
            ->with($this->bidder, self::TENDER)
            ->andReturn(['status' => 'ready']);
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->twice()
            ->with((int) $this->bidder->getAuthIdentifier())
            ->andReturn(self::ACCOUNT, null);

        $result = app(TenderAddendumService::class)->acknowledge($this->bidder, self::TENDER, 1, [
            'command_id' => 'addendum-identity-loss-001',
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'addendum_version' => 1,
        ]);

        self::assertSame('denied', $result['status']);
        self::assertSame(0, DB::table('tender_addendum_acknowledgements')->where('command_id', 'addendum-identity-loss-001')->count());
        self::assertSame(0, DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->count());
    }

    public function test_addendum_acknowledgement_denies_if_login_identity_disappears_inside_transaction(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->seedAddendum($ids['technical']);
        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::ACCOUNT)->where('scope_tender_id', self::TENDER)->firstOrFail();
        $grant->update(['permission_ids' => ['tender.bid.submit', 'tender.addendum.acknowledge']]);
        $this->mock(IssuedTenderDocumentsReader::class)
            ->shouldReceive('execute')
            ->once()
            ->with($this->bidder, self::TENDER)
            ->andReturn(['status' => 'ready']);

        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->bidder->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::ACCOUNT)->delete();
        });

        $result = app(TenderAddendumService::class)->acknowledge($this->bidder, self::TENDER, 1, [
            'command_id' => 'addendum-identity-loss-transaction-001',
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'addendum_version' => 1,
        ]);

        self::assertTrue($mappingRemoved, 'The transaction must remove the login mapping before its identity recheck.');
        self::assertSame('denied', $result['status']);
        self::assertSame(0, DB::table('tender_addendum_acknowledgements')->where('command_id', 'addendum-identity-loss-transaction-001')->count());
        self::assertSame(1, DB::table('tender_addenda')->where('number', 1)->count());
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_addendum_acknowledgement_rejects_stale_addendum_or_recipient_package_version_without_writes(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->seedAddendum($ids['technical']);
        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::ACCOUNT)->where('scope_tender_id', self::TENDER)->firstOrFail();
        $grant->update(['permission_ids' => ['tender.bid.submit', 'tender.addendum.acknowledge']]);
        $this->mock(IssuedTenderDocumentsReader::class)
            ->shouldReceive('execute')
            ->times(4)
            ->with($this->bidder, self::TENDER)
            ->andReturn(['status' => 'ready']);

        $service = app(TenderAddendumService::class);
        $base = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'addendum_version' => 1,
        ];
        $staleAddendum = $service->acknowledge($this->bidder, self::TENDER, 1, array_merge($base, [
            'command_id' => 'stale-addendum-version-001',
            'addendum_version' => 2,
        ]));
        $staleRecipientPackage = $service->acknowledge($this->bidder, self::TENDER, 1, array_merge($base, [
            'command_id' => 'stale-recipient-package-version-001',
            'business_version' => 2,
        ]));

        self::assertSame('stale', $staleAddendum['status']);
        self::assertSame('stale', $staleRecipientPackage['status']);
        self::assertSame(0, DB::table('tender_addendum_acknowledgements')->count());
        self::assertSame(0, DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum-ack')->count());
    }

    public function test_addendum_acknowledgement_retry_requires_its_exact_audit_and_outbox_sources(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        $grant = ScopedAccessGrant::query()->where('customer_account_id', self::ACCOUNT)->where('scope_tender_id', self::TENDER)->firstOrFail();
        $grant->update(['permission_ids' => ['tender.bid.submit', 'tender.addendum.acknowledge']]);
        $this->mock(IssuedTenderDocumentsReader::class)
            ->shouldReceive('execute')
            ->times(8)
            ->with($this->bidder, self::TENDER)
            ->andReturn(['status' => 'ready']);

        $input = [
            'command_id' => 'addendum-ack-integrity-001',
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'addendum_version' => 1,
        ];
        $service = app(TenderAddendumService::class);
        $created = $service->acknowledge($this->bidder, self::TENDER, 1, $input);
        self::assertSame('acknowledged', $created['status']);
        $acknowledgementId = $created['record']['record_id'];
        self::assertSame('replayed', $service->acknowledge($this->bidder, self::TENDER, 1, $input)['status']);

        $audit = DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->first();
        self::assertNotNull($audit);
        $originalAuditMetadata = (string) $audit->metadata;
        $tamperedAuditMetadata = json_decode($originalAuditMetadata, true, flags: JSON_THROW_ON_ERROR);
        $tamperedAuditMetadata['command_id'] = 'different-acknowledgement-command';
        DB::table('tender_package_audits')->where('id', $audit->id)->update([
            'metadata' => json_encode($tamperedAuditMetadata, JSON_THROW_ON_ERROR),
        ]);
        self::assertSame('retry-conflict', $service->acknowledge($this->bidder, self::TENDER, 1, $input)['status']);
        DB::table('tender_package_audits')->where('id', $audit->id)->update(['metadata' => $originalAuditMetadata]);

        $outbox = DB::table('outbox_messages')
            ->where('aggregate_type', 'tender.addendum-ack')
            ->where('aggregate_id', $acknowledgementId)
            ->first();
        self::assertNotNull($outbox);
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->delete();
        self::assertSame('retry-conflict', $service->acknowledge($this->bidder, self::TENDER, 1, $input)['status']);
        DB::table('outbox_messages')->insert((array) $outbox);

        self::assertSame(1, DB::table('tender_addendum_acknowledgements')->where('command_id', $input['command_id'])->count());
        self::assertSame(1, DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum-ack')->where('aggregate_id', $acknowledgementId)->count());
    }

    public function test_recipient_addendum_gate_requires_the_exact_acknowledged_addendum_version(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'actor_customer_account_id' => self::ACCOUNT,
            'addendum_version' => 2, 'package_business_version' => 1, 'command_id' => 'synthetic-wrong-addendum-version-ack',
            'command_fingerprint' => hash('sha256', 'synthetic-wrong-addendum-version-ack'), 'acknowledged_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        $addenda = app(TenderAddendumRepository::class);
        self::assertTrue($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::CONTRACTOR));
        self::assertFalse($addenda->publishedAddendaForCompany(self::TENDER, self::CONTRACTOR)[0]['acknowledged']);
    }

    public function test_each_recipient_company_needs_its_own_exact_addendum_acknowledgement(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical'], [self::CONTRACTOR, self::OTHER_CONTRACTOR]);
        CustomerAccount::query()->create([
            'id' => self::OTHER_ACCOUNT, 'company_id' => self::OTHER_CONTRACTOR,
            'label' => 'Synthetic Other Estimator', 'status' => 'active', 'record_version' => 1,
        ]);
        DB::table('tender_registrations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::OTHER_CONTRACTOR, 'representative_customer_account_id' => self::OTHER_ACCOUNT, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'company-specific-ack-registration',
            'command_fingerprint' => hash('sha256', 'company-specific-ack-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);

        foreach ([
            [
                'company_id' => self::CONTRACTOR,
                'actor_customer_account_id' => self::ACCOUNT,
                'addendum_version' => 1,
                'package_business_version' => 1,
                'command_id' => 'company-specific-current-addendum-ack',
            ],
            [
                'company_id' => self::OTHER_CONTRACTOR,
                'actor_customer_account_id' => self::OTHER_ACCOUNT,
                'addendum_version' => 2,
                'package_business_version' => 1,
                'command_id' => 'company-specific-stale-addendum-ack',
            ],
        ] as $acknowledgement) {
            DB::table('tender_addendum_acknowledgements')->insert([
                'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
                'project_id' => self::PROJECT, 'company_id' => $acknowledgement['company_id'], 'actor_customer_account_id' => $acknowledgement['actor_customer_account_id'],
                'addendum_version' => $acknowledgement['addendum_version'], 'package_business_version' => $acknowledgement['package_business_version'],
                'command_id' => $acknowledgement['command_id'], 'command_fingerprint' => hash('sha256', $acknowledgement['command_id']),
                'acknowledged_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $addenda = app(TenderAddendumRepository::class);
        self::assertFalse($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::CONTRACTOR));
        self::assertSame([], $addenda->unacknowledgedRecipientAddendumNumbers(self::TENDER, self::CONTRACTOR));
        self::assertTrue($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::OTHER_CONTRACTOR));
        self::assertSame([1], $addenda->unacknowledgedRecipientAddendumNumbers(self::TENDER, self::OTHER_CONTRACTOR));
    }

    public function test_recipient_addendum_gate_requires_the_snapshot_package_business_version(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'actor_customer_account_id' => self::ACCOUNT,
            'addendum_version' => 1, 'package_business_version' => 2, 'command_id' => 'synthetic-wrong-package-version-ack',
            'command_fingerprint' => hash('sha256', 'synthetic-wrong-package-version-ack'), 'acknowledged_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        $addenda = app(TenderAddendumRepository::class);
        self::assertTrue($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::CONTRACTOR));
        self::assertFalse($addenda->publishedAddendaForCompany(self::TENDER, self::CONTRACTOR)[0]['acknowledged']);
    }

    public function test_recipient_addendum_gate_uses_its_immutable_issue_time_package_snapshot(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'actor_customer_account_id' => self::ACCOUNT,
            'addendum_version' => 1, 'package_business_version' => 1, 'command_id' => 'synthetic-snapshot-version-ack',
            'command_fingerprint' => hash('sha256', 'synthetic-snapshot-version-ack'), 'acknowledged_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $addenda = app(TenderAddendumRepository::class);
        self::assertFalse($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::CONTRACTOR));
        self::assertTrue($addenda->publishedAddendaForCompany(self::TENDER, self::CONTRACTOR)[0]['acknowledged']);
    }

    public function test_recipient_rows_without_an_issue_time_package_snapshot_fail_closed(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->seedAddendum($ids['technical'], [self::CONTRACTOR], null);

        $addenda = app(TenderAddendumRepository::class);
        self::assertTrue($addenda->hasUnacknowledgedRecipientAddenda(self::TENDER, self::CONTRACTOR));
        self::assertSame([1], $addenda->unacknowledgedRecipientAddendumNumbers(self::TENDER, self::CONTRACTOR));
        self::assertSame([], $addenda->publishedAddendaForCompany(self::TENDER, self::CONTRACTOR));
        self::assertNull($addenda->addendumForRecipientNumberForUpdate(self::TENDER, 1, self::CONTRACTOR));
    }

    public function test_revision_only_requires_acknowledgements_for_the_addendums_affected_bidder_snapshot(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->seedAddendum($ids['technical'], [self::OTHER_CONTRACTOR]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-unaffected-bidder-001'])
            ->assertCreated()->assertJsonPath('data.business_version', 2);

        $this->assertDatabaseCount('tender_bid_revisions', 1);
    }

    public function test_publishing_a_criteria_addendum_persists_its_registered_bidder_snapshot_and_blocks_unacknowledged_revisions(): void
    {
        Company::query()->whereKey(self::OWNER)->update(['company_types' => ['Owner']]);
        $ids = $this->seedSubmittedBid();
        CustomerAccount::query()->create([
            'id' => self::OTHER_ACCOUNT, 'company_id' => self::OTHER_CONTRACTOR,
            'label' => 'Synthetic Other Estimator', 'status' => 'active', 'record_version' => 1,
        ]);
        DB::table('tender_registrations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::OTHER_CONTRACTOR, 'representative_customer_account_id' => self::OTHER_ACCOUNT, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'criteria-snapshot-other-registration',
            'command_fingerprint' => hash('sha256', 'criteria-snapshot-other-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::ACCOUNT,
            'source_file_version_id' => $ids['technical'], 'question_text' => 'Synthetic criteria clarification.', 'status' => 'scope_change_pending',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'criteria-snapshot-clarification',
            'command_fingerprint' => hash('sha256', 'criteria-snapshot-clarification'), 'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => $this->ownerAccountId(), 'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'scope_change_pending', 'answer_text' => 'Synthetic criteria amendment.', 'reason' => null,
            'command_id' => 'criteria-snapshot-response', 'command_fingerprint' => hash('sha256', 'criteria-snapshot-response'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $documentId = (string) Str::uuid();
        $fileVersionId = (string) Str::uuid();
        DB::table('project_documents')->insert([
            'id' => $documentId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'document_kind' => 'specifications', 'title' => 'Synthetic criteria addendum', 'current_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => (string) Str::uuid(),
            'filename' => 'synthetic-criteria.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => $this->ownerAccountId(),
            'uploader_company_id' => self::OWNER, 'server_recorded_at' => now(), 'object_version_id' => 'synthetic-criteria-object',
            'checksum_sha256' => hash('sha256', $fileVersionId), 'project_id' => self::PROJECT, 'scope_company_id' => null,
            'scope_contract_id' => null, 'scope_tender_id' => null, 'owning_record_type' => 'project-document',
            'owning_record_id' => $documentId, 'owning_business_version' => 1, 'lifecycle' => 'original',
            'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null,
            'evidence_kind' => null, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now(),
        ]);
        DB::table('project_document_versions')->insert([
            'id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 1,
            'file_version_id' => $fileVersionId, 'uploaded_by_customer_account_id' => $this->ownerAccountId(),
            'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $publicationInput = [
            'command_id' => 'publish-criteria-snapshot-001', 'expected_concurrency_version' => 1, 'business_version' => 1,
            'source_clarification_id' => $clarificationId, 'source_response_version' => 1,
            'affected_file_version_ids' => [$fileVersionId],
        ];
        $published = app(TenderAddendumService::class)->publish($this->owner, self::TENDER, $publicationInput);

        self::assertSame('published', $published['status']);
        $replayed = app(TenderAddendumService::class)->publish($this->owner, self::TENDER, $publicationInput);
        self::assertSame('replayed', $replayed['status']);
        self::assertSame($published['record']['record_id'], $replayed['record']['record_id']);
        $recipientCompanyIds = DB::table('tender_addendum_recipients')->where('addendum_id', $published['record']['record_id'])
            ->orderBy('company_id')->pluck('company_id')->all();
        self::assertSame([self::CONTRACTOR, self::OTHER_CONTRACTOR], $recipientCompanyIds);
        $recipientPackageVersions = DB::table('tender_addendum_recipients')->where('addendum_id', $published['record']['record_id'])
            ->orderBy('company_id')->pluck('package_business_version')->map(static fn (mixed $version): int => (int) $version)->all();
        self::assertSame([1, 1], $recipientPackageVersions);
        $notifications = DB::table('project_notifications')->where('source_record_id', $published['record']['record_id'])
            ->where('source_type', 'tender.addendum.issued')->get();
        self::assertCount(1, $notifications);
        self::assertSame(self::ACCOUNT, $notifications->first()->recipient_customer_account_id);
        $noticeResolver = app(TenderAddendumIssueNoticeResolver::class);
        self::assertSame([
            'code' => 'tender-addendum-issued',
            'targetPath' => '/dashboard/tenders/'.self::TENDER.'/documents',
        ], $noticeResolver->resolve(self::PROJECT, $published['record']['record_id'], 1, self::ACCOUNT));
        self::assertNull($noticeResolver->resolve(self::PROJECT, $published['record']['record_id'], 1, self::OTHER_ACCOUNT));
        DB::table('tender_registrations')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)
            ->update(['representative_customer_account_id' => self::REPLACEMENT_ACCOUNT]);
        self::assertNull($noticeResolver->resolve(self::PROJECT, $published['record']['record_id'], 1, self::ACCOUNT));
        DB::table('tender_registrations')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)
            ->update(['representative_customer_account_id' => self::ACCOUNT]);
        ScopedAccessGrant::query()->where('customer_account_id', self::ACCOUNT)->firstOrFail()
            ->update(['permission_ids' => ['tender.bid.submit']]);
        self::assertNull($noticeResolver->resolve(self::PROJECT, $published['record']['record_id'], 1, self::ACCOUNT));

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'criteria-snapshot-unacknowledged-revision'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED');
        $this->assertDatabaseCount('tender_bid_revisions', 0);
    }

    public function test_addendum_publication_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        Passport::actingAs($this->owner);
        $source = $this->seedPublishableAddendumSource('identity-loss-addendum-publish');
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', $this->ownerAccountId())->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $source['clarification_id'],
            'source_response_version' => 1,
            'affected_file_version_ids' => [$source['file_version_id']],
        ], ['Idempotency-Key' => 'identity-loss-addendum-publish-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during addendum publication.');
        $this->assertDatabaseCount('tender_addenda', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_addendum_supersession_is_explicit_optional_and_rejects_stale_or_reused_predecessors(): void
    {
        $this->seedSubmittedBid();
        Passport::actingAs($this->owner);
        $firstSource = $this->seedPublishableAddendumSource('supersession-first');
        $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $firstSource['clarification_id'],
            'source_response_version' => 1,
            'affected_file_version_ids' => [$firstSource['file_version_id']],
        ], ['Idempotency-Key' => 'supersession-addendum-first-001'])
            ->assertAccepted()
            ->assertJsonPath('data.number', 1);

        self::assertDatabaseHas('tender_addenda', ['id' => $first->json('data.record_id'), 'supersedes_addendum_id' => null]);

        $secondSource = $this->seedPublishableAddendumSource('supersession-second');
        $second = $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $secondSource['clarification_id'],
            'source_response_version' => 1,
            'affected_file_version_ids' => [$secondSource['file_version_id']],
            'supersedes_number' => 1,
        ], ['Idempotency-Key' => 'supersession-addendum-second-001'])
            ->assertAccepted()
            ->assertJsonPath('data.number', 2)
            ->assertJsonPath('data.supersedes_number', 1);

        self::assertDatabaseHas('tender_addenda', [
            'id' => $second->json('data.record_id'),
            'supersedes_addendum_id' => $first->json('data.record_id'),
        ]);

        $thirdSource = $this->seedPublishableAddendumSource('supersession-third');
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $thirdSource['clarification_id'],
            'source_response_version' => 1,
            'affected_file_version_ids' => [$thirdSource['file_version_id']],
            'supersedes_number' => 1,
        ], ['Idempotency-Key' => 'supersession-addendum-stale-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'ADDENDUM_PREDECESSOR_INVALID');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $thirdSource['clarification_id'],
            'source_response_version' => 1,
            'affected_file_version_ids' => [$thirdSource['file_version_id']],
            'supersedes_number' => 99,
        ], ['Idempotency-Key' => 'supersession-addendum-unknown-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'ADDENDUM_PREDECESSOR_INVALID');

        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame(2, DB::table('tender_addenda')->count());

        $workspace = $this->getJson('/api/v1/tenders/'.self::TENDER.'/addenda/workspace')->assertOk();
        $workspace->assertJsonPath('data.published_addenda.0.supersedes_number', null)
            ->assertJsonPath('data.published_addenda.1.supersedes_number', 1);
    }

    public function test_revision_after_original_close_uses_the_latest_deadline_extension(): void
    {
        $ids = $this->seedSubmittedBid();
        Passport::actingAs($this->owner);
        $deadline = now()->addDays(4)->startOfSecond();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'deadline_at' => $deadline->toIso8601String(), 'reason' => 'Synthetic extension for revision test.',
        ], ['Idempotency-Key' => 'revision-deadline-extension-001'])->assertCreated();

        Carbon::setTestNow($deadline->copy()->subSecond());
        Passport::actingAs($this->bidder);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-before-extended-close-001'])->assertCreated()->assertJsonPath('data.business_version', 2);
    }

    public function test_revision_at_the_exact_latest_deadline_is_closed_but_a_prior_revision_replays_unchanged(): void
    {
        $ids = $this->seedSubmittedBid();
        Passport::actingAs($this->owner);
        $deadline = now()->addDays(4)->startOfSecond();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:extend-deadline', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'deadline_at' => $deadline->toIso8601String(), 'reason' => 'Synthetic exact-boundary extension.',
        ], ['Idempotency-Key' => 'revision-exact-boundary-extension'])->assertCreated();

        $payload = [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ];
        Carbon::setTestNow($deadline->copy()->subSecond());
        try {
            Passport::actingAs($this->bidder);
            $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, [
                'Idempotency-Key' => 'revision-replay-at-close',
            ])->assertCreated();
            $receipt = $first->json('data');

            Carbon::setTestNow($deadline);
            $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, [
                'Idempotency-Key' => 'revision-new-command-at-close',
            ])->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
            $replay = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', $payload, [
                'Idempotency-Key' => 'revision-replay-at-close',
            ])->assertOk();
            self::assertSame($receipt, $replay->json('data'));
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_bid_revisions', 1);
        $this->assertDatabaseCount('tender_bid_deadline_versions', 1);
        $this->assertDatabaseCount('outbox_messages', 2);
    }

    public function test_revision_is_rejected_when_bidder_registration_is_no_longer_current(): void
    {
        $ids = $this->seedSubmittedBid(true);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['revision_technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-inactive-registration-001'])->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');
        $this->assertDatabaseCount('tender_bid_revisions', 0);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function ownerAccount(User $owner): string
    {
        $id = 'ae000000-0000-4000-8000-000000000006';
        CustomerAccount::query()->create(['id' => $id, 'company_id' => self::OWNER, 'label' => 'Synthetic Procurement', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $id, 'user_id' => $owner->id]);

        return $id;
    }

    private function ownerAccountId(): string
    {
        return 'ae000000-0000-4000-8000-000000000006';
    }

    /** @param array<string,mixed> $overrides */
    private function seedInvalidRevisionFileVersion(string $sourceFileVersionId, string $fileVersionId, array $overrides): void
    {
        $source = DB::table('controlled_file_versions')->where('file_version_id', $sourceFileVersionId)->first();
        self::assertNotNull($source);
        $version = (array) $source;
        $version['id'] = 'file:'.$fileVersionId;
        $version['file_version_id'] = $fileVersionId;
        $version['file_id'] = (string) Str::uuid();
        $version['object_version_id'] = 'synthetic-invalid-revision-object';
        $version['checksum_sha256'] = hash('sha256', $fileVersionId);
        DB::table('controlled_file_versions')->insert(array_replace($version, $overrides));
    }

    /** @return array{bid:string,technical:string,revision_technical:string,financial:string} */
    private function seedSubmittedBid(bool $foreignRegistration = false): array
    {
        $bid = 'af000000-0000-4000-8000-000000000010';
        $registration = 'af000000-0000-4000-8000-000000000011';
        $draft = 'af000000-0000-4000-8000-000000000012';
        $financial = 'af000000-0000-4000-8000-000000000013';
        $technical = 'af000000-0000-4000-8000-000000000014';
        $revisionTechnical = 'af000000-0000-4000-8000-000000000015';
        DB::table('tender_registrations')->insert([
            'id' => $registration, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::ACCOUNT, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'seed-revision-registration',
            'command_fingerprint' => hash('sha256', 'seed-revision-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $bidRegistration = $registration;
        if ($foreignRegistration) {
            $bidRegistration = (string) Str::uuid();
            DB::table('tender_registrations')->insert([
                'id' => $bidRegistration, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::OWNER, 'representative_customer_account_id' => $this->ownerAccountId(), 'state' => 'registered',
                'business_version' => 1, 'record_version' => 1, 'command_id' => 'revision-foreign-registration',
                'command_fingerprint' => hash('sha256', 'revision-foreign-registration'), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        DB::table('tender_sealed_bids')->insert([
            'id' => $bid, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR,
            'registration_id' => $bidRegistration, 'submitted_by_customer_account_id' => self::ACCOUNT,
            'package_business_version' => 1, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now(),
            'command_id' => 'seed-revision-bid', 'command_fingerprint' => hash('sha256', 'seed-revision-bid'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$technical, 'file_version_id' => $technical, 'file_id' => (string) Str::uuid(), 'filename' => 'synthetic-technical.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => self::ACCOUNT, 'uploader_company_id' => self::CONTRACTOR,
            'server_recorded_at' => now(), 'object_version_id' => 'synthetic-object-version', 'checksum_sha256' => hash('sha256', $technical),
            'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => null, 'scope_tender_id' => self::TENDER,
            'owning_record_type' => 'tender.bid-draft', 'owning_record_id' => $draft, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null,
            'evidence_kind' => null, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$revisionTechnical, 'file_version_id' => $revisionTechnical, 'file_id' => (string) Str::uuid(), 'filename' => 'synthetic-revision-technical.pdf',
            'media_type' => 'application/pdf', 'uploader_actor_id' => self::ACCOUNT, 'uploader_company_id' => self::CONTRACTOR,
            'server_recorded_at' => now(), 'object_version_id' => 'synthetic-revision-object-version', 'checksum_sha256' => hash('sha256', $revisionTechnical),
            'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_contract_id' => null, 'scope_tender_id' => self::TENDER,
            'owning_record_type' => 'tender.bid', 'owning_record_id' => $bid, 'owning_business_version' => 2,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null,
            'evidence_kind' => 'sealed-bid-revision-technical', 'expires_at' => null, 'created_at' => now(),
        ]);
        DB::table('tender_bid_drafts')->insert([
            'id' => $draft, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR,
            'registration_id' => $registration, 'created_by_customer_account_id' => self::ACCOUNT, 'package_business_version' => 1,
            'status' => 'submitted', 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_bid_draft_financial_envelopes')->insert([
            'id' => $financial, 'draft_id' => $draft, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'registration_id' => $registration, 'created_by_customer_account_id' => self::ACCOUNT,
            'command_id' => 'seed-revision-financial-envelope', 'content_sha256' => hash('sha256', 'synthetic-encrypted-envelope'),
            'ciphertext' => str_repeat('x', 32), 'nonce' => str_repeat('n', 12), 'authentication_tag' => str_repeat('t', 16), 'created_at' => now(),
        ]);

        return ['bid' => $bid, 'technical' => $technical, 'revision_technical' => $revisionTechnical, 'financial' => $financial];
    }

    /** @param list<string> $recipientCompanyIds */
    private function seedAddendum(string $sourceFileVersionId, array $recipientCompanyIds = [self::CONTRACTOR], ?int $recipientPackageBusinessVersion = 1): string
    {
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        $addendumId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::ACCOUNT,
            'source_file_version_id' => $sourceFileVersionId, 'question_text' => 'Synthetic clarification.', 'status' => 'scope_change_pending',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'seed-revision-clarification',
            'command_fingerprint' => hash('sha256', 'seed-revision-clarification'), 'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => $this->ownerAccountId(), 'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'scope_change_pending', 'answer_text' => 'Synthetic addendum issued.', 'reason' => null,
            'command_id' => 'seed-revision-response', 'command_fingerprint' => hash('sha256', 'seed-revision-response'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1,
            'business_version' => 1, 'source_clarification_id' => $clarificationId, 'source_response_id' => $responseId,
            'source_response_version' => 1, 'issued_by_customer_account_id' => $this->ownerAccountId(), 'owner_company_id' => self::OWNER,
            'command_id' => 'seed-revision-addendum', 'command_fingerprint' => hash('sha256', 'seed-revision-addendum'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ($recipientCompanyIds as $companyId) {
            DB::table('tender_addendum_recipients')->insert([
                'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
                'project_id' => self::PROJECT, 'package_business_version' => $recipientPackageBusinessVersion,
                'company_id' => $companyId, 'created_at' => now(),
            ]);
        }

        return $addendumId;
    }

    /** @return array{clarification_id:string,file_version_id:string} */
    private function seedPublishableAddendumSource(string $key): array
    {
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        $documentId = (string) Str::uuid();
        $fileVersionId = (string) Str::uuid();
        DB::table('project_documents')->insert([
            'id' => $documentId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'document_kind' => 'specifications', 'title' => 'Synthetic addendum '.$key,
            'current_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => (string) Str::uuid(),
            'filename' => $key.'.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => $this->ownerAccountId(),
            'uploader_company_id' => self::OWNER, 'server_recorded_at' => now(), 'object_version_id' => $key.'-object',
            'checksum_sha256' => hash('sha256', $fileVersionId), 'project_id' => self::PROJECT,
            'scope_company_id' => null, 'scope_contract_id' => null, 'scope_tender_id' => null,
            'owning_record_type' => 'project-document', 'owning_record_id' => $documentId, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null,
            'correction' => null, 'evidence_kind' => null, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now(),
        ]);
        DB::table('project_document_versions')->insert([
            'id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 1,
            'file_version_id' => $fileVersionId, 'uploaded_by_customer_account_id' => $this->ownerAccountId(),
            'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::ACCOUNT,
            'source_file_version_id' => $fileVersionId, 'question_text' => 'Synthetic scope change '.$key,
            'status' => 'scope_change_pending', 'business_version' => 1, 'record_version' => 1,
            'command_id' => $key.'-clarification', 'command_fingerprint' => hash('sha256', $key.'-clarification'),
            'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => $this->ownerAccountId(), 'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'scope_change_pending', 'answer_text' => 'Synthetic scope change response.', 'reason' => null,
            'command_id' => $key.'-response', 'command_fingerprint' => hash('sha256', $key.'-response'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return ['clarification_id' => $clarificationId, 'file_version_id' => $fileVersionId];
    }
}
