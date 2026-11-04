<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderIssuedDocumentsReadTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'a1000000-0000-4000-8000-000000000001';

    private const CONTRACTOR = 'a1000000-0000-4000-8000-000000000002';

    private const PROJECT = 'a1000000-0000-4000-8000-000000000003';

    private const TENDER = 'a1000000-0000-4000-8000-000000000004';

    private const OWNER_ACCOUNT = 'a1000000-0000-4000-8000-000000000005';

    private const CONTRACTOR_ACCOUNT = 'a1000000-0000-4000-8000-000000000006';

    private const REGISTRATION = 'a1000000-0000-4000-8000-000000000007';

    private const ATTEMPT = 'a1000000-0000-4000-8000-000000000008';

    private User $bidder;

    protected function setUp(): void
    {
        parent::setUp();
        config(['tender.financial_envelope_key' => base64_encode(str_repeat('T', 32))]);
        Storage::fake('local');
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $owner = User::factory()->create();
        $this->bidder = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Owner', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $owner->id]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Bidder', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT, 'user_id' => $this->bidder->id]);
        Project::query()->create(['id' => self::PROJECT, 'label' => 'Synthetic Tender Documents', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:tender-doc-read:v1']]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.documents.read'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $this->seedTender();
        Passport::actingAs($this->bidder);
    }

    public function test_only_a_registered_contractor_with_a_current_pass_reads_the_exact_issued_document_versions(): void
    {
        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()
            ->assertJsonPath('data.package_id', self::TENDER)
            ->assertJsonPath('data.package_business_version', 1)
            ->assertJsonStructure(['meta' => ['correlation_id', 'data_as_of']])
            ->assertJsonCount(8, 'data.documents')
            ->assertJsonPath('data.documents.0.kind', 'boq');
        $drawings = array_values(array_filter($response->json('data.documents'), static fn (array $item): bool => $item['kind'] === 'drawings'));
        self::assertCount(5, $drawings);
        self::assertSame('A', $drawings[0]['source']['revision_code']);
        self::assertArrayNotHasKey('storage_key', $response->json('data.documents.0'));
        self::assertArrayNotHasKey('checksum_sha256', $response->json('data.documents.0'));
        self::assertArrayNotHasKey('owner_company_id', $response->json('data'));
    }

    public function test_missing_or_revoked_exact_tender_document_grant_is_concealed(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertNotFound()
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id', 'data_as_of']]);
    }

    public function test_current_estimator_lists_only_its_own_clarifications_and_loses_the_inbox_when_its_grant_is_revoked(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify the issued BOQ quantity.',
        ], ['Idempotency-Key' => 'clarification-list-own-001'])->assertCreated();
        $otherQuestionId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $otherQuestionId,
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'requester_company_id' => self::OWNER,
            'requester_customer_account_id' => self::OWNER_ACCOUNT,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'This other company question must remain private.',
            'status' => 'submitted',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => 'clarification-list-other-001',
            'command_fingerprint' => hash('sha256', 'clarification-list-other-001'),
            'asked_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertOk()
            ->assertJsonCount(1, 'data.clarifications')
            ->assertJsonPath('data.clarifications.0.question_text', 'Please clarify the issued BOQ quantity.')
            ->assertJsonMissingPath('data.clarifications.0.requester_company_id');

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertNotFound();
    }

    public function test_current_registered_estimator_can_ask_about_an_exact_issued_file_version_idempotently(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        $input = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify the measured quantity in this issued BOQ version.',
        ];

        $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', $input, [
            'Idempotency-Key' => 'clarification-question-001',
        ])->assertCreated()->assertJsonPath('data.status', 'submitted');
        $questionId = $first->json('data.ref.record_id');
        self::assertIsString($questionId);
        $this->assertDatabaseHas('tender_clarifications', [
            'id' => $questionId,
            'tender_package_id' => self::TENDER,
            'requester_company_id' => self::CONTRACTOR,
            'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_file_version_id' => $input['source_file_version_id'],
            'status' => 'submitted',
        ]);
        $this->assertDatabaseHas('tender_package_audits', [
            'action' => 'tender.clarification.submit',
            'tender_package_id' => self::TENDER,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'tender.clarification',
            'aggregate_id' => $questionId,
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', $input, [
            'Idempotency-Key' => 'clarification-question-001',
        ])->assertOk()->assertJsonPath('data.ref.record_id', $questionId);
        $this->assertDatabaseCount('tender_clarifications', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_appointed_project_director_can_record_a_versioned_scope_change_answer(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        $question = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify this exact BOQ item.',
        ], ['Idempotency-Key' => 'clarification-answer-question'])->assertCreated();
        $questionId = $question->json('data.ref.record_id');

        $consultantCompany = 'a1000000-0000-4000-8000-000000000010';
        $consultantAccount = 'a1000000-0000-4000-8000-000000000011';
        Company::query()->create(['id' => $consultantCompany, 'label' => 'Synthetic Design Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $director = User::factory()->create();
        CustomerAccount::query()->create(['id' => $consultantAccount, 'company_id' => $consultantCompany, 'label' => 'Project Director', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $consultantAccount, 'user_id' => $director->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $consultantAccount, 'company_id' => $consultantCompany, 'role_id' => 'design-project-director', 'permission_ids' => ['tender.clarification.answer'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('design_appointments')->insert(['id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => $consultantCompany, 'source_agreement_ref' => 'synthetic:agreement:1', 'source_ref' => 'synthetic:appointment:1', 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active', 'authorised_role_ids' => json_encode(['design-project-director'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($director);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId.'/commands:answer', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'question_version' => 1,
            'status' => 'ScopeChangePending',
            'answer_text' => 'The measurement will change; issue a numbered addendum before it takes effect.',
        ], ['Idempotency-Key' => 'clarification-answer-001'])->assertAccepted()
            ->assertJsonPath('data.disposition', 'scope_change_pending');
        $this->assertDatabaseHas('tender_clarifications', ['id' => $questionId, 'status' => 'scope_change_pending', 'record_version' => 2]);
        $this->assertDatabaseHas('tender_clarification_responses', ['clarification_id' => $questionId, 'response_version' => 1, 'disposition' => 'scope_change_pending']);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.clarification.answer', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.clarification', 'aggregate_id' => $questionId]);
        Passport::actingAs($this->bidder);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId)->assertOk()
            ->assertJsonPath('data.question_text', 'Please clarify this exact BOQ item.')
            ->assertJsonPath('data.response.status', 'scope_change_pending')
            ->assertJsonPath('data.response.answer_text', 'The measurement will change; issue a numbered addendum before it takes effect.');
    }

    public function test_qualified_estimator_acknowledges_one_exact_addendum_version_idempotently(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.addendum.acknowledge']]);
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        $addendumId = 'a1000000-0000-4000-8000-000000000012';
        $changedVersion = 'a4000000-0000-4000-8000-000000000004';
        DB::table('tender_clarifications')->insert(['id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'Please clarify this item.', 'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2, 'command_id' => 'seed-addendum-question', 'command_fingerprint' => hash('sha256', 'seed-addendum-question'), 'asked_at' => now()->subHour(), 'created_at' => now()->subHour(), 'updated_at' => now()]);
        DB::table('tender_clarification_responses')->insert(['id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1, 'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director', 'disposition' => 'scope_change_pending', 'answer_text' => 'The scope will change.', 'reason' => null, 'command_id' => 'seed-addendum-answer', 'command_fingerprint' => hash('sha256', 'seed-addendum-answer'), 'answered_at' => now()->subMinutes(30), 'created_at' => now()->subMinutes(30), 'updated_at' => now()]);
        DB::table('tender_addenda')->insert(['id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1, 'business_version' => 1, 'source_clarification_id' => $clarificationId, 'source_response_id' => $responseId, 'source_response_version' => 1, 'issued_by_customer_account_id' => self::OWNER_ACCOUNT, 'owner_company_id' => self::OWNER, 'command_id' => 'seed-addendum-issue', 'command_fingerprint' => hash('sha256', 'seed-addendum-issue'), 'issued_at' => now()->subMinutes(15), 'created_at' => now()->subMinutes(15), 'updated_at' => now()]);
        $this->fileVersion($changedVersion, self::OWNER, null, self::PROJECT, (string) Str::uuid(), null);
        $projectDocumentId = (string) Str::uuid();
        DB::table('project_documents')->insert(['id' => $projectDocumentId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'document_kind' => 'boq', 'title' => 'Revised BOQ', 'current_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('project_document_versions')->insert(['id' => (string) Str::uuid(), 'project_document_id' => $projectDocumentId, 'business_version' => 1, 'file_version_id' => $changedVersion, 'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_addendum_file_versions')->insert(['id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'file_version_id' => $changedVersion, 'document_kind' => 'boq', 'source_ref' => json_encode(['recordType' => 'project-document', 'recordId' => $projectDocumentId, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        Storage::disk('local')->put('controlled-evidence/originals/object:'.$changedVersion, $changedVersion);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()
            ->assertJsonPath('data.addenda.0.number', 1)
            ->assertJsonPath('data.addenda.0.acknowledged', false)
            ->assertJsonPath('data.addenda.0.changed_file_version_ids.0', $changedVersion);
        $input = ['expected_concurrency_version' => 1, 'business_version' => 1, 'addendum_version' => 1];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/1/commands:acknowledge', $input, ['Idempotency-Key' => 'ack-addendum-001'])->assertAccepted()
            ->assertJsonPath('data.number', 1);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/1/commands:acknowledge', $input, ['Idempotency-Key' => 'ack-addendum-001'])->assertOk();
        $this->assertDatabaseCount('tender_addendum_acknowledgements', 1);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.addendum.acknowledge', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.addendum-ack']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()->assertJsonPath('data.addenda.0.acknowledged', true);
        $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$changedVersion.'/download')->assertOk()->assertStreamed()->assertStreamedContent($changedVersion);
    }

    public function test_current_qualified_estimator_submits_one_immutable_sealed_bid_receipt(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-technical-001');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-financial-001');
        $input = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ];

        $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $input, [
            'Idempotency-Key' => 'sealed-bid-submit-001',
        ])->assertAccepted()->assertJsonPath('data.record_type', 'tender.bid')
            ->assertJsonMissingPath('data.financial_amount');
        $receiptId = $first->json('data.record_id');
        $receivedAt = $first->json('data.server_received_at');

        $this->assertDatabaseCount('tender_sealed_bids', 1);
        $this->assertDatabaseCount('tender_sealed_bid_evidence', 1);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.bid.submit', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.bid']);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $input, [
            'Idempotency-Key' => 'sealed-bid-submit-001',
        ])->assertOk()->assertJsonPath('data.record_id', $receiptId)
            ->assertJsonPath('data.server_received_at', $receivedAt);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', array_replace($input, ['business_version' => 2]), [
            'Idempotency-Key' => 'sealed-bid-submit-001',
        ])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->assertDatabaseCount('tender_sealed_bids', 1);
        $this->assertDatabaseCount('outbox_messages', 3);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')->assertOk()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.technical_file_version_id', $technical)
            ->assertJsonPath('data.financial_envelope_id', $financial)
            ->assertJsonPath('data.receipt.record_type', 'tender.bid')
            ->assertJsonMissingPath('data.financial_amount')
            ->assertJsonMissingPath('data.receipt.storage_key');
    }

    public function test_sealed_bid_retains_named_team_members_and_exact_tender_scoped_cv_versions(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'team-bid-technical-001');
        $financial = $this->uploadBidEvidence('financial', 'team-bid-financial-001');
        $member = (string) Str::uuid();
        $cv = $this->uploadBidTeamCv($member, 'team-bid-cv-001');
        $this->assertDatabaseHas('controlled_file_versions', ['file_version_id' => $cv, 'project_id' => self::PROJECT, 'scope_company_id' => self::CONTRACTOR, 'scope_tender_id' => self::TENDER, 'evidence_kind' => 'tender-bid-team-cv']);
        $this->assertDatabaseHas('tender_bid_draft_team_members', ['id' => $member, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.bid.team-cv-upload', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseCount('outbox_messages', 3);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')->assertOk()
            ->assertJsonPath('data.draft_team_members.0.member_id', $member)
            ->assertJsonPath('data.draft_team_members.0.cv_file_version_id', $cv)
            ->assertJsonMissingPath('data.draft_team_members.0.storage_key');
        $input = ['expected_concurrency_version' => 1, 'business_version' => 1, 'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial, 'team_members' => [['member_id' => $member, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]]];

        $mismatched = $input;
        $mismatched['team_members'][0]['cv_file_version_id'] = (string) Str::uuid();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $mismatched, ['Idempotency-Key' => 'team-bid-wrong-cv-001'])->assertUnprocessable()->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');
        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('tender_package_audits', ['action' => 'tender.bid.submit', 'tender_package_id' => self::TENDER]);

        $response = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $input, ['Idempotency-Key' => 'team-bid-submit-001'])
            ->assertAccepted()->assertJsonPath('data.record_type', 'tender.bid');
        $bid = $response->json('data.record_id');
        $this->assertDatabaseHas('tender_bid_team_members', ['id' => $member, 'sealed_bid_id' => $bid, 'bid_version' => 1, 'name' => 'Synthetic Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]);
        $submitEvent = DB::table('outbox_messages')->where('aggregate_type', 'tender.bid')->where('aggregate_id', $bid)->first();
        $eventPayload = json_decode((string) $submitEvent?->payload, true, flags: JSON_THROW_ON_ERROR);
        self::assertContains($cv, array_column($eventPayload['payload']['evidenceRefs'], 'fileVersionId'));
        $submitAudit = DB::table('tender_package_audits')->where('action', 'tender.bid.submit')->first();
        $auditMetadata = json_decode((string) $submitAudit?->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertEqualsCanonicalizing([['memberId' => $member, 'bidVersion' => 1, 'cvFileVersionId' => $cv, 'cvVersion' => 1]], $auditMetadata['teamMemberRefs']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')->assertOk()
            ->assertJsonPath('data.team_members.0.member_id', $member)
            ->assertJsonPath('data.team_members.0.bid_id', $bid)
            ->assertJsonPath('data.team_members.0.cv_file_version_id', $cv);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $input, ['Idempotency-Key' => 'team-bid-submit-001'])
            ->assertOk()->assertJsonPath('data.record_id', $bid);
        $this->assertDatabaseCount('tender_bid_team_members', 1);
    }

    public function test_assigned_committee_records_an_exact_version_weighted_technical_assessment_only(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'technical-assessment-file-001');
        $financial = $this->uploadBidEvidence('financial', 'technical-assessment-financial-001');
        $memberId = (string) Str::uuid();
        $cv = $this->uploadBidTeamCv($memberId, 'technical-assessment-team-cv-001');
        $bid = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', ['expected_concurrency_version' => 1, 'business_version' => 1, 'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial, 'team_members' => [['member_id' => $memberId, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]]], ['Idempotency-Key' => 'technical-assessment-bid-submit-001'])->assertAccepted()->json('data.record_id');
        $evaluatorUser = User::factory()->create();
        $evaluatorId = 'a1000000-0000-4000-8000-000000000020';
        $consultantCompanyId = 'a1000000-0000-4000-8000-000000000022';
        Company::query()->create(['id' => $consultantCompanyId, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $evaluatorId, 'company_id' => $consultantCompanyId, 'label' => 'Synthetic Consultant Evaluator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $evaluatorId, 'user_id' => $evaluatorUser->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $evaluatorId, 'company_id' => $consultantCompanyId, 'role_id' => 'design-project-director', 'permission_ids' => ['tender.evaluation.score'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $configurationId = (string) Str::uuid();
        DB::table('tender_evaluation_configurations')->insert(['id' => $configurationId, 'tender_package_id' => self::TENDER, 'business_version' => 1, 'package_business_version' => 1, 'amendment_allowed' => false, 'criteria_addendum_id' => null, 'command_id' => 'technical-assessment-config-001', 'command_fingerprint' => hash('sha256', 'technical-assessment-config-001'), 'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now()]);
        foreach ([['technical-capacity', 60], ['technical-safety', 40]] as [$key, $weight]) {
            DB::table('tender_evaluation_criteria')->insert(['id' => (string) Str::uuid(), 'configuration_id' => $configurationId, 'criterion_key' => $key, 'category' => 'technical', 'label' => $key, 'weight' => $weight, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true, 'created_at' => now()]);
        }
        DB::table('tender_evaluation_committee_members')->insert(['id' => (string) Str::uuid(), 'configuration_id' => $configurationId, 'customer_account_id' => $evaluatorId, 'role_reference' => 'design-project-director', 'created_at' => now()]);
        Passport::actingAs($evaluatorUser);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-review')->assertOk()->assertJsonPath('data.bids.0.bid_id', $bid)->assertJsonPath('data.bids.0.technical_file_version_id', $technical)->assertJsonPath('data.bids.0.team_members.0.cv_file_version_id', $cv)->assertJsonMissingPath('data.bids.0.financial_envelope_id');
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')->assertOk()->assertStreamed()->assertStreamedContent('private technical bid evidence');
        $technicalDownloadAudit = DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.completed')->latest('created_at')->first();
        $technicalDownloadMetadata = json_decode((string) $technicalDownloadAudit?->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame(strlen('private technical bid evidence'), $technicalDownloadMetadata['bytesSent']);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/team-members/'.$memberId.'/cv')->assertOk()->assertStreamed()->assertStreamedContent('Synthetic CV evidence.');
        $cvDownloadAudit = DB::table('tender_package_audits')->where('action', 'tender.bid-team-cv.download.completed')->latest('created_at')->first();
        $cvDownloadMetadata = json_decode((string) $cvDownloadAudit?->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame(strlen('Synthetic CV evidence.'), $cvDownloadMetadata['bytesSent']);
        $input = ['package_version' => 1, 'configuration_version' => 1, 'bid_version' => 1, 'scores' => [
            ['criterion_id' => 'technical-capacity', 'score' => 4, 'evidence_file_version_id' => $technical, 'rationale' => 'Relevant project delivery evidence.'],
            ['criterion_id' => 'technical-safety', 'score' => 3, 'evidence_file_version_id' => $technical, 'rationale' => 'Safety plan reviewed.'],
        ]];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-assessments', $input, ['Idempotency-Key' => 'technical-assessment-record-001'])->assertCreated()->assertJsonPath('data.assessment_version', 1)->assertJsonPath('data.weighted_score_percentage', 72);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-assessments', $input, ['Idempotency-Key' => 'technical-assessment-record-001'])->assertOk()->assertJsonPath('data.weighted_score_percentage', 72);
        $assessmentId = DB::table('tender_technical_assessments')->value('id');
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-review')->assertOk()
            ->assertJsonPath('data.bids.0.assessment_id', $assessmentId)->assertJsonPath('data.bids.0.assessment_version', 1);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-assessments', $input + ['financial_scores' => ['lowest-price' => 100]], ['Idempotency-Key' => 'technical-assessment-financial-rejected'])->assertUnprocessable();
        $this->assertDatabaseCount('tender_technical_assessments', 1);
        $this->assertDatabaseCount('tender_technical_assessment_scores', 2);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.technical-assessment.record', 'tender_package_id' => self::TENDER]);
        $recommendationInput = ['package_version' => 1, 'configuration_version' => 1, 'items' => [[
            'bid_id' => $bid,
            'bid_version' => 1,
            'assessment_id' => $assessmentId,
            'assessment_version' => 1,
            'position' => 1,
            'disposition' => 'preferred',
            'rationale' => 'Strong documented technical capacity.',
        ]]];
        $associativeItemsInput = $recommendationInput;
        $associativeItemsInput['items'] = ['first' => $recommendationInput['items'][0]];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations', $associativeItemsInput, ['Idempotency-Key' => 'technical-recommendation-invalid-list'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_REQUEST');
        $stringVersionRecommendationInput = array_replace_recursive($recommendationInput, ['package_version' => '1', 'configuration_version' => '1', 'items' => [['bid_version' => '1', 'assessment_version' => '1', 'position' => '1']]]);
        $recommendationResponse = $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations', $stringVersionRecommendationInput, ['Idempotency-Key' => 'technical-recommendation-create-001'])
            ->assertCreated()->assertJsonPath('data.status', 'pending-approval')->assertJsonPath('data.items.0.disposition', 'preferred')
            ->assertJsonMissingPath('data.items.0.financial_envelope_id');
        $recommendation = $recommendationResponse->json('data.recommendation_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations', $recommendationInput, ['Idempotency-Key' => 'technical-recommendation-create-001'])
            ->assertOk()->assertJsonPath('data.recommendation_id', $recommendation);
        CustomerAccount::query()->create(['id' => 'a1000000-0000-4000-8000-000000000021', 'company_id' => self::OWNER, 'label' => 'Synthetic Recommendation Approver', 'status' => 'active', 'record_version' => 1]);
        $approverUser = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => 'a1000000-0000-4000-8000-000000000021', 'user_id' => $approverUser->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => 'a1000000-0000-4000-8000-000000000021', 'company_id' => self::OWNER, 'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.award.approve'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => self::OWNER, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_evaluation_approval_members')->insert(['id' => (string) Str::uuid(), 'configuration_id' => $configurationId, 'customer_account_id' => 'a1000000-0000-4000-8000-000000000021', 'role_reference' => 'owner-procurement-manager', 'created_at' => now()]);
        $decisionInput = ['package_version' => 1, 'configuration_version' => 1, 'decision' => 'approved', 'rationale' => 'Approved as a technical recommendation.'];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations/'.$recommendation.'/decision', $decisionInput, ['Idempotency-Key' => 'technical-recommendation-self-approve-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'SEPARATION_OF_DUTIES_REQUIRED');
        Passport::actingAs($approverUser);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations/'.$recommendation.'/decision', $decisionInput, ['Idempotency-Key' => 'technical-recommendation-approve-001'])
            ->assertOk()->assertJsonPath('data.status', 'approved')->assertJsonPath('data.award_created', false);
        $this->assertDatabaseHas('tender_technical_recommendation_decisions', ['recommendation_id' => $recommendation, 'decision' => 'approved', 'decided_by_customer_account_id' => 'a1000000-0000-4000-8000-000000000021']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations')->assertOk()
            ->assertJsonPath('data.recommendation.recommendation_id', $recommendation)
            ->assertJsonPath('data.recommendation.status', 'approved')
            ->assertJsonPath('data.recommendation.award_created', false)
            ->assertJsonMissingPath('data.recommendation.items.0.financial_envelope_id');
        Passport::actingAs($evaluatorUser);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/committee-clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'bid_version' => 1,
            'recipient' => $this->bidder->email,
            'content' => 'Please clarify the proposed site sequencing.',
            'confirm_dispatch' => true,
            'response_deadline' => now()->addDay()->toIso8601String(),
        ], ['Idempotency-Key' => 'technical-assessment-clarification-001'])->assertAccepted();
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/history')
            ->assertOk()->assertJsonPath('data.0.bid_id', $bid)
            ->assertJsonPath('data.0.content', 'Please clarify the proposed site sequencing.')
            ->assertJsonMissingPath('data.0.correlation_token');
    }

    public function test_sealed_bid_receipt_immutably_binds_the_exact_financial_envelope(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-receipt-technical');
        $financialEnvelopeId = $this->uploadBidEvidence('financial', 'sealed-bid-receipt-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financialEnvelopeId,
        ], ['Idempotency-Key' => 'sealed-bid-receipt-submit'])->assertAccepted();

        $receipt = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($receipt);
        self::assertSame($financialEnvelopeId, $receipt->financial_envelope_id ?? null);
    }

    public function test_sealed_bid_submission_uses_the_server_deadline_and_leaves_no_late_receipt_state(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit'], 'effective_until' => now()->addDays(5)]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-late-technical');
        $financialEnvelopeId = $this->uploadBidEvidence('financial', 'sealed-bid-late-financial');
        Carbon::setTestNow(now()->addDays(4));
        try {
            $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
                'expected_concurrency_version' => 1,
                'business_version' => 1,
                'technical_file_version_id' => $technical,
                'financial_envelope_id' => $financialEnvelopeId,
            ], ['Idempotency-Key' => 'sealed-bid-late-submit'])->assertUnprocessable()
                ->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('tender_package_audits', ['action' => 'tender.bid.submit']);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
        $this->assertDatabaseHas('tender_bid_drafts', ['tender_package_id' => self::TENDER, 'company_id' => self::CONTRACTOR, 'status' => 'open']);
    }

    public function test_sealed_bid_submission_rejects_a_caller_supplied_receipt_time(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'financial_envelope_id' => 'a4000000-0000-4000-8000-000000000002',
            'server_received_at' => now()->subDay()->toISOString(),
        ], ['Idempotency-Key' => 'sealed-bid-client-time'])->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('tender_package_audits', ['action' => 'tender.bid.submit']);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
    }

    public function test_financial_bid_upload_returns_a_tender_envelope_reference_without_controlled_evidence(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);

        $response = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-envelope-001'])->assertCreated()
            ->assertJsonPath('data.financial_envelope_id', static fn (mixed $value): bool => is_string($value) && Str::isUuid($value));

        $envelopeId = $response->json('data.financial_envelope_id');
        self::assertIsString($envelopeId);
        $envelope = DB::table('tender_bid_draft_financial_envelopes')->where('id', $envelopeId)->first();
        self::assertNotNull($envelope);
        self::assertSame(self::TENDER, $envelope->tender_package_id);
        self::assertSame(self::PROJECT, $envelope->project_id);
        self::assertSame(self::CONTRACTOR, $envelope->company_id);
        self::assertSame(self::REGISTRATION, $envelope->registration_id);
        self::assertNotSame('synthetic financial bid', $envelope->ciphertext);
        $associatedData = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, self::CONTRACTOR);
        self::assertSame('synthetic financial bid', openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $associatedData));
        $wrongCompanyContext = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, 'ac000000-0000-4000-8000-000000000099');
        self::assertFalse(openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $wrongCompanyContext));
        $tamperedCiphertext = $envelope->ciphertext;
        $tamperedCiphertext[0] = chr(ord($tamperedCiphertext[0]) ^ 1);
        self::assertFalse(openssl_decrypt($tamperedCiphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $associatedData));
        self::assertFalse(openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('W', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $associatedData));
        $this->assertDatabaseCount('controlled_file_versions', 14);
        $this->assertDatabaseMissing('controlled_file_versions', ['owning_record_id' => $envelope->draft_id]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.bid.financial-envelope-upload', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.bid-draft', 'aggregate_id' => $envelope->draft_id]);
    }

    public function test_financial_envelope_cipher_uses_a_fresh_96_bit_nonce_for_each_seal(): void
    {
        $cipher = app(TenderFinancialEnvelopeCipher::class);
        $first = $cipher->seal('same synthetic financial bid', self::TENDER, self::PROJECT, self::CONTRACTOR);
        $second = $cipher->seal('same synthetic financial bid', self::TENDER, self::PROJECT, self::CONTRACTOR);

        self::assertSame(12, strlen($first->nonce));
        self::assertSame(12, strlen($second->nonce));
        self::assertNotSame($first->nonce, $second->nonce);
    }

    public function test_qualification_evaluator_cannot_download_a_sealed_bid_financial_file_by_id(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-private-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-private-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'sealed-bid-private-submit'])->assertAccepted();

        $evaluator = User::factory()->create();
        $evaluatorAccountId = 'a1000000-0000-4000-8000-000000000020';
        CustomerAccount::query()->create([
            'id' => $evaluatorAccountId, 'company_id' => self::OWNER, 'label' => 'Technical Evaluator',
            'status' => 'active', 'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $evaluatorAccountId, 'user_id' => $evaluator->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $evaluatorAccountId, 'company_id' => self::OWNER,
            'role_id' => 'owner-technical-evaluator', 'permission_ids' => ['tender.prequalification.evaluate'],
            'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($evaluator);

        $this->get('/api/v1/tenders/'.self::TENDER.'/prequalification/evidence/'.$financial.'/download')
            ->assertNotFound();
        $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$financial.'/download')
            ->assertNotFound();
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')
            ->assertNotFound();

        $this->assertDatabaseCount('controlled_file_download_audits', 0);
        $this->assertDatabaseHas('tender_bid_draft_financial_envelopes', ['id' => $financial, 'tender_package_id' => self::TENDER]);
    }

    public function test_bid_envelope_upload_is_idempotent_and_does_not_allow_replacement(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $file = UploadedFile::fake()->createWithContent('technical.pdf', 'private technical bid');
        $input = ['envelope' => 'technical', 'file' => $file];
        $first = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', $input, [
            'Idempotency-Key' => 'sealed-bid-upload-replay',
        ])->assertCreated();
        $fileVersionId = $first->json('data.file_version_id');
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical', 'file' => UploadedFile::fake()->createWithContent('technical.pdf', 'private technical bid'),
        ], ['Idempotency-Key' => 'sealed-bid-upload-replay'])->assertOk()->assertJsonPath('data.file_version_id', $fileVersionId);
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical', 'file' => UploadedFile::fake()->createWithContent('technical-new.pdf', 'replacement'),
        ], ['Idempotency-Key' => 'sealed-bid-upload-replacement'])->assertConflict()
            ->assertJsonPath('error.code', 'BID_ENVELOPE_ALREADY_UPLOADED');
        $this->assertDatabaseCount('tender_bid_draft_evidence', 1);
        $this->assertDatabaseCount('controlled_file_versions', 15);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_financial_envelope_upload_replays_its_command_and_rejects_a_second_command(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $first = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-replay'])->assertCreated();
        $envelopeId = $first->json('data.financial_envelope_id');

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-replay'])->assertOk()
            ->assertJsonPath('data.financial_envelope_id', $envelopeId);
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial-replacement.pdf', 'replacement'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-replacement'])->assertConflict()
            ->assertJsonPath('error.code', 'BID_ENVELOPE_ALREADY_UPLOADED');

        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 1);
        $this->assertDatabaseCount('controlled_file_versions', 14);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_financial_envelope_upload_rejects_changed_bytes_for_a_replayed_command(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'first synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-content-conflict'])->assertCreated();

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'changed synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-content-conflict'])->assertConflict()
            ->assertJsonPath('error.code', 'COMMAND_ID_REUSED');

        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 1);
    }

    public function test_financial_envelope_upload_rejects_absent_and_invalid_key_configuration(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);

        foreach ([null, base64_encode('not-a-32-byte-key')] as $key) {
            config(['tender.financial_envelope_key' => $key]);
            $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
                'envelope' => 'financial',
                'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'synthetic financial bid'),
            ], ['Idempotency-Key' => 'sealed-bid-missing-key-'.($key === null ? 'absent' : 'invalid')])->assertServiceUnavailable()
                ->assertJsonPath('error.code', 'FINANCIAL_ENVELOPE_KEY_UNAVAILABLE');
        }

        $this->assertDatabaseCount('tender_bid_drafts', 0);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 0);
        $this->assertDatabaseCount('controlled_file_versions', 14);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_financial_envelope_key_state_is_not_disclosed_before_bid_authorization(): void
    {
        config(['tender.financial_envelope_key' => null]);

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('financial.pdf', 'synthetic financial bid'),
        ], ['Idempotency-Key' => 'sealed-bid-financial-unauthorized-key'])->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseCount('tender_bid_drafts', 0);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_sealed_bid_rejects_a_financial_envelope_outside_the_bidder_draft_scope(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-scope-technical');
        $this->uploadBidEvidence('financial', 'sealed-bid-scope-financial');
        $foreignRegistrationId = (string) Str::uuid();
        $foreignDraftId = (string) Str::uuid();
        $foreignEnvelopeId = (string) Str::uuid();
        DB::table('tender_registrations')->insert([
            'id' => $foreignRegistrationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::OWNER, 'representative_customer_account_id' => self::OWNER_ACCOUNT, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'foreign-financial-envelope-registration',
            'command_fingerprint' => hash('sha256', 'foreign-financial-envelope-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_bid_drafts')->insert([
            'id' => $foreignDraftId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::OWNER,
            'registration_id' => $foreignRegistrationId, 'created_by_customer_account_id' => self::OWNER_ACCOUNT,
            'package_business_version' => 1, 'status' => 'open', 'submitted_at' => null, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $tag = '';
        $nonce = random_bytes(12);
        $ciphertext = openssl_encrypt('foreign financial bid', 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $nonce, $tag);
        self::assertIsString($ciphertext);
        DB::table('tender_bid_draft_financial_envelopes')->insert([
            'id' => $foreignEnvelopeId, 'draft_id' => $foreignDraftId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::OWNER, 'registration_id' => $foreignRegistrationId, 'created_by_customer_account_id' => self::OWNER_ACCOUNT,
            'command_id' => 'foreign-financial-envelope', 'content_sha256' => hash('sha256', 'foreign financial bid'), 'ciphertext' => $ciphertext, 'nonce' => $nonce, 'authentication_tag' => $tag, 'created_at' => now(),
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $foreignEnvelopeId,
        ], ['Idempotency-Key' => 'sealed-bid-foreign-financial-envelope'])->assertUnprocessable()
            ->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
    }

    public function test_sealed_bid_requires_acknowledgement_of_each_issued_addendum(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'Clarify the scope.', 'status' => 'scope_change_pending',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'bid-ack-source-question',
            'command_fingerprint' => hash('sha256', 'bid-ack-source-question'), 'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director', 'disposition' => 'scope_change_pending',
            'answer_text' => 'A numbered addendum will clarify this item.', 'reason' => 'A scope revision is required.',
            'command_id' => 'bid-ack-source-answer',
            'command_fingerprint' => hash('sha256', 'bid-ack-source-answer'), 'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $addendumId = (string) Str::uuid();
        DB::table('tender_addenda')->insert([
            'id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1,
            'business_version' => 1, 'source_clarification_id' => $clarificationId, 'source_response_id' => $responseId,
            'source_response_version' => 1, 'issued_by_customer_account_id' => self::OWNER_ACCOUNT, 'owner_company_id' => self::OWNER,
            'command_id' => 'bid-ack-source-addendum', 'command_fingerprint' => hash('sha256', 'bid-ack-source-addendum'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-blocked-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-blocked-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'sealed-bid-needs-addendum-ack'])->assertUnprocessable()
            ->assertJsonPath('error.code', 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED');

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseCount('outbox_messages', 2);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
    }

    public function test_owner_publishes_next_addendum_from_pending_scope_change_with_exact_current_project_file(): void
    {
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.addendum.publish'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert(['id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'Please clarify this item.', 'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2, 'command_id' => 'seed-publish-addendum-question', 'command_fingerprint' => hash('sha256', 'seed-publish-addendum-question'), 'asked_at' => now()->subHour(), 'created_at' => now()->subHour(), 'updated_at' => now()]);
        DB::table('tender_clarification_responses')->insert(['id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1, 'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director', 'disposition' => 'scope_change_pending', 'answer_text' => 'The scope will change.', 'reason' => null, 'command_id' => 'seed-publish-addendum-answer', 'command_fingerprint' => hash('sha256', 'seed-publish-addendum-answer'), 'answered_at' => now()->subMinutes(30), 'created_at' => now()->subMinutes(30), 'updated_at' => now()]);
        $projectDocumentId = (string) Str::uuid();
        DB::table('project_documents')->insert(['id' => $projectDocumentId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'document_kind' => 'boq', 'title' => 'Revised BOQ', 'current_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('project_document_versions')->insert(['id' => (string) Str::uuid(), 'project_document_id' => $projectDocumentId, 'business_version' => 1, 'file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now()->subDay(), 'created_at' => now()->subDay(), 'updated_at' => now()]);
        $changedVersion = 'a4000000-0000-4000-8000-000000000005';
        $this->fileVersion($changedVersion, self::OWNER, null, self::PROJECT, $projectDocumentId, null);
        DB::table('project_documents')->where('id', $projectDocumentId)->update(['current_version' => 2, 'updated_at' => now()]);
        DB::table('project_document_versions')->insert(['id' => (string) Str::uuid(), 'project_document_id' => $projectDocumentId, 'business_version' => 2, 'file_version_id' => $changedVersion, 'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);

        Passport::actingAs(User::query()->findOrFail(DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_ACCOUNT)->value('user_id')));
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $clarificationId,
            'source_response_version' => 1,
            'affected_file_version_ids' => [$changedVersion],
        ], ['Idempotency-Key' => 'publish-addendum-001'])->assertAccepted()
            ->assertJsonPath('data.number', 1)
            ->assertJsonPath('data.changed_file_version_ids.0', $changedVersion);
        $this->assertDatabaseHas('tender_addenda', ['tender_package_id' => self::TENDER, 'number' => 1, 'source_clarification_id' => $clarificationId]);
        $this->assertDatabaseHas('tender_addendum_file_versions', ['file_version_id' => $changedVersion]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.addendum']);
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum')->value('payload'), true, flags: JSON_THROW_ON_ERROR);
        self::assertSame([self::CONTRACTOR], $event['payload']['audienceCompanyIds']);
    }

    public function test_owner_addendum_workspace_reads_current_project_documents_and_pending_scope_changes(): void
    {
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.addendum.publish'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        foreach ([['boq', 'Current BOQ', 'a4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000010'], ['conditions', 'Current Conditions', 'a4000000-0000-4000-8000-000000000002', 'a4000000-0000-4000-8000-000000000011'], ['specifications', 'Current Specifications', 'a4000000-0000-4000-8000-000000000003', 'a4000000-0000-4000-8000-000000000012']] as [$kind, $title, $previousFileVersionId, $fileVersionId]) {
            $documentId = (string) Str::uuid();
            $this->fileVersion($fileVersionId, self::OWNER, null, self::PROJECT, $documentId, null);
            DB::table('project_documents')->insert(['id' => $documentId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'document_kind' => $kind, 'title' => $title, 'current_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('project_document_versions')->insert(['id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 1, 'file_version_id' => $previousFileVersionId, 'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now()->subDay(), 'created_at' => now()->subDay(), 'updated_at' => now()]);
            DB::table('project_document_versions')->insert(['id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 2, 'file_version_id' => $fileVersionId, 'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        }
        $clarificationId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert(['id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'Should this BOQ quantity change?', 'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2, 'command_id' => 'workspace-scope-question', 'command_fingerprint' => hash('sha256', 'workspace-scope-question'), 'asked_at' => now()->subHour(), 'created_at' => now()->subHour(), 'updated_at' => now()]);
        DB::table('tender_clarification_responses')->insert(['id' => (string) Str::uuid(), 'clarification_id' => $clarificationId, 'response_version' => 1, 'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director', 'disposition' => 'scope_change_pending', 'answer_text' => 'Issue a revised BOQ as an addendum.', 'reason' => null, 'command_id' => 'workspace-scope-answer', 'command_fingerprint' => hash('sha256', 'workspace-scope-answer'), 'answered_at' => now()->subMinutes(30), 'created_at' => now()->subMinutes(30), 'updated_at' => now()]);

        $owner = User::query()->findOrFail(DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_ACCOUNT)->value('user_id'));
        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/addenda/workspace')->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT)
            ->assertJsonCount(3, 'data.current_documents')
            ->assertJsonPath('data.current_documents.0.file_version_id', 'a4000000-0000-4000-8000-000000000010')
            ->assertJsonCount(1, 'data.pending_scope_changes')
            ->assertJsonPath('data.pending_scope_changes.0.clarification_id', $clarificationId)
            ->assertJsonPath('data.bid_deadline', fn ($value) => is_string($value));

        Passport::actingAs($this->bidder);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/addenda/workspace')->assertForbidden();
    }

    public function test_currently_qualified_estimator_downloads_only_an_exact_pinned_file_with_an_audit_record(): void
    {
        $fileVersionId = 'a4000000-0000-4000-8000-000000000001';
        Storage::disk('local')->put('controlled-evidence/originals/object:'.$fileVersionId, $fileVersionId);

        $response = $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$fileVersionId.'/download')
            ->assertOk()->assertStreamed()
            ->assertHeader('Content-Disposition');

        $response->assertStreamedContent($fileVersionId);
        $this->assertDatabaseHas('controlled_file_download_audits', [
            'file_version_id' => $fileVersionId,
            'tender_package_id' => self::TENDER,
            'actor_user_id' => $this->bidder->id,
            'actor_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'company_id' => self::CONTRACTOR,
            'event_type' => 'completed',
        ]);
        $this->assertDatabaseHas('controlled_file_download_audits', [
            'delivery_id' => DB::table('controlled_file_download_audits')->where('file_version_id', $fileVersionId)->value('delivery_id'),
            'event_type' => 'started',
            'bytes_sent' => null,
        ]);
    }

    public function test_currently_qualified_estimator_cannot_download_an_unpinned_private_file_version(): void
    {
        $unpinnedFileVersionId = 'a2000000-0000-4000-8000-000000000001';
        Storage::disk('local')->put('controlled-evidence/originals/object:'.$unpinnedFileVersionId, $unpinnedFileVersionId);

        $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$unpinnedFileVersionId.'/download')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');

        $this->assertDatabaseCount('controlled_file_download_audits', 0);
    }

    private function seedTender(): void
    {
        DB::table('tender_work_fields')->insert(['id' => 'a1000000-0000-4000-8000-000000000009', 'code' => 'synthetic', 'label' => 'Synthetic', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_packages')->insert(['id' => self::TENDER, 'project_id' => self::PROJECT, 'work_field_id' => 'a1000000-0000-4000-8000-000000000009', 'owner_company_id' => self::OWNER, 'package_number' => 'TND-SYN-001', 'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published', 'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::OWNER_ACCOUNT, 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'seed-issued-docs', 'command_fingerprint' => hash('sha256', 'seed-issued-docs'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $kinds = ['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'];
        DB::table('tender_prequalification_configurations')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'initial_deadline' => now()->addDay(), 'resubmission_deadline' => now()->addDays(2), 'clarification_deadline' => now()->addHours(12), 'bid_deadline' => now()->addDays(3), 'opening_at' => now()->addDays(4), 'bid_bond_required' => false, 'bid_bond_requirement_text' => null, 'required_evidence_kinds' => json_encode($kinds, JSON_THROW_ON_ERROR), 'required_evidence_formats' => json_encode(array_fill_keys($kinds, ['application/pdf']), JSON_THROW_ON_ERROR), 'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now()]);
        DB::table('tender_registrations')->insert(['id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1, 'command_id' => 'seed-registration', 'command_fingerprint' => hash('sha256', 'seed-registration'), 'created_at' => now(), 'updated_at' => now()]);
        $pinEvidence = [];
        $decisionEvidence = [];
        foreach ($kinds as $index => $kind) {
            $fileId = sprintf('a2000000-0000-4000-8000-%012d', $index + 1);
            $this->fileVersion($fileId, self::CONTRACTOR, $kind, self::PROJECT, self::REGISTRATION, self::TENDER);
            $ref = ['recordType' => 'controlled.file-version', 'recordId' => $fileId, 'businessVersion' => 1];
            $pinEvidence[] = ['fileVersionId' => $fileId, 'evidenceKind' => $kind, 'evidenceRef' => $ref];
            $decisionEvidence[] = ['fileVersionId' => $fileId, 'evidenceKind' => $kind, 'reference' => $ref];
        }
        DB::table('tender_prequalification_attempts')->insert(['id' => self::ATTEMPT, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION, 'company_id' => self::CONTRACTOR, 'attempt_number' => 1, 'status' => 'submitted', 'package_business_version' => 1, 'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'evidence_pins' => json_encode($pinEvidence, JSON_THROW_ON_ERROR), 'submitted_at' => now(), 'command_id' => 'seed-pass-attempt', 'command_fingerprint' => hash('sha256', 'seed-pass-attempt'), 'created_at' => now(), 'updated_at' => now()]);
        foreach ($pinEvidence as $pin) {
            DB::table('tender_prequalification_attempt_evidence')->insert(['id' => (string) Str::uuid(), 'attempt_id' => self::ATTEMPT, 'file_version_id' => $pin['fileVersionId'], 'evidence_kind' => $pin['evidenceKind'], 'evidence_ref' => json_encode($pin['evidenceRef'], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        }
        DB::table('tender_prequalification_decisions')->insert(['id' => 'a3000000-0000-4000-8000-000000000001', 'attempt_id' => self::ATTEMPT, 'criteria_id' => 'a3000000-0000-4000-8000-000000000002', 'criteria_version' => 1, 'decision' => 'Pass', 'score' => 100, 'evidence_refs' => json_encode($decisionEvidence, JSON_THROW_ON_ERROR), 'reason' => 'Synthetic pass for access test.', 'evaluator_customer_account_id' => self::OWNER_ACCOUNT, 'evaluated_at' => now(), 'command_id' => 'seed-pass-decision', 'command_fingerprint' => hash('sha256', 'seed-pass-decision'), 'created_at' => now(), 'updated_at' => now()]);
        foreach ([['boq', 'a4000000-0000-4000-8000-000000000001'], ['conditions', 'a4000000-0000-4000-8000-000000000002'], ['specifications', 'a4000000-0000-4000-8000-000000000003']] as [$kind, $id]) {
            $recordId = (string) Str::uuid();
            $this->fileVersion($id, self::OWNER, null, self::PROJECT, $recordId, null);
            $this->pin($kind, $id, ['recordType' => 'project-document', 'recordId' => $recordId, 'businessVersion' => 1]);
        }
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $drawingId = sprintf('a5000000-0000-4000-8000-%012d', $index + 1);
            $revisionId = sprintf('a6000000-0000-4000-8000-%012d', $index + 1);
            $fileId = sprintf('a7000000-0000-4000-8000-%012d', $index + 1);
            DB::table('design_drawings')->insert(['id' => $drawingId, 'project_id' => self::PROJECT, 'discipline' => $discipline, 'drawing_number' => 'D-'.$index, 'drawing_number_normalized' => 'D-'.$index, 'title' => 'Synthetic drawing', 'drawing_type' => 'plan', 'scale' => '1:100', 'status' => 'approved', 'command_id' => (string) Str::uuid(), 'command_fingerprint' => hash('sha256', $drawingId), 'registered_by_customer_account_id' => self::OWNER_ACCOUNT, 'record_version' => 1, 'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('design_drawing_revisions')->insert(['id' => $revisionId, 'project_id' => self::PROJECT, 'drawing_id' => $drawingId, 'discipline' => $discipline, 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => $fileId, 'evidence_ref' => json_encode(['fileVersionId' => $fileId], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::OWNER_ACCOUNT, 'uploader_company_id' => self::OWNER, 'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => hash('sha256', $revisionId), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            $this->fileVersion($fileId, self::OWNER, null, self::PROJECT, $revisionId, null);
            $this->pin('drawings', $fileId, ['recordType' => 'design-drawing-revision', 'recordId' => $revisionId, 'businessVersion' => 1]);
            DB::table('tender_package_design_freezes')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'discipline' => $discipline, 'design_package_id' => sprintf('a8000000-0000-4000-8000-%012d', $index + 1), 'design_business_version' => 1, 'included_revisions' => json_encode([['drawingId' => $drawingId, 'revisionId' => $revisionId, 'businessVersion' => 1, 'fileVersionId' => $fileId]], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        }
    }

    private function uploadBidEvidence(string $envelope, string $commandId): string
    {
        $response = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => $envelope,
            'file' => UploadedFile::fake()->createWithContent($envelope.'.pdf', 'private '.$envelope.' bid evidence'),
        ], ['Idempotency-Key' => $commandId])->assertCreated();

        return $response->json($envelope === 'financial' ? 'data.financial_envelope_id' : 'data.file_version_id');
    }

    private function uploadBidTeamCv(string $memberId, string $commandId): string
    {
        return $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'team_cv', 'member_id' => $memberId, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager',
            'file' => UploadedFile::fake()->createWithContent('synthetic-cv.pdf', 'Synthetic CV evidence.'),
        ], ['Idempotency-Key' => $commandId])->assertCreated()->json('data.cv_file_version_id');
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $source */
    private function pin(string $kind, string $fileId, array $source): void
    {
        DB::table('tender_package_file_versions')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'file_version_id' => $fileId, 'kind' => $kind, 'source_ref' => json_encode($source, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }

    private function fileVersion(string $id, string $company, ?string $kind, string $project, string $recordId, ?string $tender): void
    {
        DB::table('controlled_file_versions')->insert(['id' => 'file:'.$id, 'file_version_id' => $id, 'file_id' => (string) Str::uuid(), 'filename' => 'synthetic.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => $company === self::OWNER ? self::OWNER_ACCOUNT : self::CONTRACTOR_ACCOUNT, 'uploader_company_id' => $company, 'server_recorded_at' => now(), 'object_version_id' => 'object:'.$id, 'checksum_sha256' => hash('sha256', $id), 'project_id' => $project, 'scope_company_id' => $tender === null && $company === self::OWNER ? null : $company, 'scope_contract_id' => null, 'scope_tender_id' => $tender, 'owning_record_type' => $kind === null ? 'design-drawing-revision' : 'tender.prequalification-evidence', 'owning_record_id' => $recordId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'evidence_kind' => $kind, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now()]);
    }
}
