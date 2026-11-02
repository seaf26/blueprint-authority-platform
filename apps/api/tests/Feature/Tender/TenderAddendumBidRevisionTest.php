<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Services\TenderAddendumService;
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
            'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.bid.submit'], 'context' => [],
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
            'scope_kind' => 'tender', 'scope_company_id' => self::OWNER, 'scope_project_id' => self::PROJECT,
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

    public function test_revision_appends_a_new_current_version_without_disclosing_or_mutating_the_sealed_envelope(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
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

    public function test_revision_requires_each_addendum_acknowledgement_and_then_advances_from_the_current_head(): void
    {
        $ids = $this->seedSubmittedBid();
        $addendumId = $this->seedAddendum($ids['technical']);
        $payload = [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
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

    public function test_revision_only_requires_acknowledgements_for_the_addendums_affected_bidder_snapshot(): void
    {
        $ids = $this->seedSubmittedBid();
        $this->seedAddendum($ids['technical'], [self::OTHER_CONTRACTOR]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-unaffected-bidder-001'])
            ->assertCreated()->assertJsonPath('data.business_version', 2);

        $this->assertDatabaseCount('tender_bid_revisions', 1);
    }

    public function test_publishing_a_criteria_addendum_persists_its_registered_bidder_snapshot_and_blocks_unacknowledged_revisions(): void
    {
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

        $published = app(TenderAddendumService::class)->publish($this->owner, self::TENDER, [
            'command_id' => 'publish-criteria-snapshot-001', 'expected_concurrency_version' => 1, 'business_version' => 1,
            'source_clarification_id' => $clarificationId, 'source_response_version' => 1,
            'affected_file_version_ids' => [$fileVersionId],
        ]);

        self::assertSame('published', $published['status']);
        $recipientCompanyIds = DB::table('tender_addendum_recipients')->where('addendum_id', $published['record']['record_id'])
            ->orderBy('company_id')->pluck('company_id')->all();
        self::assertSame([self::CONTRACTOR, self::OTHER_CONTRACTOR], $recipientCompanyIds);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'criteria-snapshot-unacknowledged-revision'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED');
        $this->assertDatabaseCount('tender_bid_revisions', 0);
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
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
        ], ['Idempotency-Key' => 'revision-before-extended-close-001'])->assertCreated()->assertJsonPath('data.business_version', 2);
    }

    public function test_revision_is_rejected_when_bidder_registration_is_no_longer_current(): void
    {
        $ids = $this->seedSubmittedBid(true);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1, 'business_version' => 1,
            'current_bid_id' => $ids['bid'], 'current_bid_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $ids['technical'], 'financial_envelope_id' => $ids['financial'],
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

    /** @return array{bid:string,technical:string,financial:string} */
    private function seedSubmittedBid(bool $foreignRegistration = false): array
    {
        $bid = 'af000000-0000-4000-8000-000000000010';
        $registration = 'af000000-0000-4000-8000-000000000011';
        $draft = 'af000000-0000-4000-8000-000000000012';
        $financial = 'af000000-0000-4000-8000-000000000013';
        $technical = 'af000000-0000-4000-8000-000000000014';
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

        return ['bid' => $bid, 'technical' => $technical, 'financial' => $financial];
    }

    /** @param list<string> $recipientCompanyIds */
    private function seedAddendum(string $sourceFileVersionId, array $recipientCompanyIds = [self::CONTRACTOR]): string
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
                'project_id' => self::PROJECT, 'company_id' => $companyId, 'created_at' => now(),
            ]);
        }

        return $addendumId;
    }
}
