<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Events\TenderClarificationActivity;
use App\Modules\Tender\Services\ListTenderClarifications;
use App\Modules\Tender\Services\TenderClarificationAnswerNoticeResolver;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Carbon\Carbon;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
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

    /** @var array<string, string> */
    private array $uploadedBidEvidenceBytes = [];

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

    public function test_private_bid_evidence_downloads_return_the_documented_unauthenticated_error_envelope(): void
    {
        auth()->forgetGuards();
        $paths = [
            '/api/v1/tenders/'.self::TENDER.'/bids/my/evidence/a2000000-0000-4000-8000-000000000001/download',
            '/api/v1/tenders/'.self::TENDER.'/bids/a2000000-0000-4000-8000-000000000002/team-members/a2000000-0000-4000-8000-000000000003/cv',
            '/api/v1/tenders/'.self::TENDER.'/bids/a2000000-0000-4000-8000-000000000002/technical-document',
        ];

        foreach ($paths as $path) {
            $response = $this->getJson($path)->assertUnauthorized();
            $this->assertTenderErrorEnvelope($response, 'UNAUTHENTICATED', 'Authentication is required.', false);
        }
    }

    public function test_the_bid_page_learns_that_the_tender_accepts_alternatives(): void
    {
        DB::table('tender_packages')->where('id', self::TENDER)->update(['alternatives_allowed' => true]);
        Passport::actingAs($this->contractor);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bid-rules')->assertOk()->assertJsonPath('data.alternatives_allowed', true);
    }

    public function test_only_a_registered_contractor_with_a_current_pass_reads_the_exact_issued_document_versions(): void
    {
        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()
            ->assertJsonPath('data.package_id', self::TENDER)
            ->assertJsonPath('data.project_id', self::PROJECT)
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

    public function test_a_bidder_opens_only_an_issued_drawing_in_the_drawing_viewer(): void
    {
        $this->mock(AutodeskViewerGateway::class, static fn ($gateway) => $gateway->shouldReceive('isConfigured')->andReturnTrue());
        $documents = $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()->json('data.documents');
        $viewer = static fn (string $kind): string => '/api/v1/tenders/'.self::TENDER.'/documents/'
            .collect($documents)->firstWhere('kind', $kind)['file_version_id'].'/viewer';

        // The seeded drawings are not CAD files, so an allowed drawing answers "unsupported" instead of a 404.
        $this->getJson($viewer('drawings'))->assertOk()->assertJsonPath('data.status', 'unsupported');
        $this->getJson($viewer('boq'))->assertNotFound();

        Passport::actingAs(User::factory()->create());
        $this->getJson($viewer('drawings'))->assertNotFound();
    }

    public function test_missing_or_revoked_exact_tender_document_grant_is_concealed(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertNotFound()
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id', 'data_as_of']]);
    }

    public function test_failed_qualification_conceals_issued_documents_and_never_records_a_download_audit(): void
    {
        $passedAttempt = DB::table('tender_prequalification_attempts')->where('id', self::ATTEMPT)->first();
        $passedDecision = DB::table('tender_prequalification_decisions')
            ->where('id', 'a3000000-0000-4000-8000-000000000001')
            ->where('attempt_id', self::ATTEMPT)
            ->first();
        self::assertNotNull($passedAttempt);
        self::assertNotNull($passedDecision);

        // Prequalification history is append-only, so represent the changed current outcome with a new attempt.
        $failedAttemptId = (string) Str::uuid();
        $timestamp = now();
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $failedAttemptId,
            'tender_package_id' => $passedAttempt->tender_package_id,
            'registration_id' => $passedAttempt->registration_id,
            'company_id' => $passedAttempt->company_id,
            'attempt_number' => 2,
            'status' => 'submitted',
            'package_business_version' => $passedAttempt->package_business_version,
            'requirements_version_id' => $passedAttempt->requirements_version_id,
            'registration_business_version' => $passedAttempt->registration_business_version,
            'submitted_by_customer_account_id' => $passedAttempt->submitted_by_customer_account_id,
            'evidence_pins' => $passedAttempt->evidence_pins,
            'submitted_at' => $timestamp,
            'command_id' => 'seed-failed-attempt',
            'command_fingerprint' => hash('sha256', 'seed-failed-attempt'),
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);
        foreach (DB::table('tender_prequalification_attempt_evidence')->where('attempt_id', self::ATTEMPT)->get() as $evidence) {
            DB::table('tender_prequalification_attempt_evidence')->insert([
                'id' => (string) Str::uuid(),
                'attempt_id' => $failedAttemptId,
                'file_version_id' => $evidence->file_version_id,
                'evidence_kind' => $evidence->evidence_kind,
                'evidence_ref' => $evidence->evidence_ref,
                'created_at' => $timestamp,
            ]);
        }

        $failedDecision = (array) $passedDecision;
        $failedDecision['id'] = (string) Str::uuid();
        $failedDecision['attempt_id'] = $failedAttemptId;
        $failedDecision['decision'] = 'Fail';
        $failedDecision['score'] = 0;
        $failedDecision['reason'] = 'Synthetic qualification failure.';
        $failedDecision['evaluated_at'] = $timestamp;
        $failedDecision['command_id'] = 'seed-failed-decision';
        $failedDecision['command_fingerprint'] = hash('sha256', 'seed-failed-decision');
        $failedDecision['created_at'] = $timestamp;
        $failedDecision['updated_at'] = $timestamp;
        DB::table('tender_prequalification_decisions')->insert($failedDecision);

        $this->assertDatabaseHas('tender_prequalification_decisions', [
            'id' => $passedDecision->id,
            'attempt_id' => self::ATTEMPT,
            'decision' => 'Pass',
        ]);
        $this->assertDatabaseHas('tender_prequalification_decisions', [
            'id' => $failedDecision['id'],
            'attempt_id' => $failedAttemptId,
            'decision' => 'Fail',
        ]);

        $fileVersionId = 'a4000000-0000-4000-8000-000000000001';
        Storage::disk('local')->put('controlled-evidence/originals/object:'.$fileVersionId, $fileVersionId);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');
        $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$fileVersionId.'/download')->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');

        $this->assertDatabaseCount('controlled_file_download_audits', 0);
    }

    public function test_current_estimator_lists_only_its_own_clarifications_and_loses_the_inbox_when_its_grant_is_revoked(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        $question = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify the issued BOQ quantity.',
        ], ['Idempotency-Key' => 'clarification-list-own-001'])->assertCreated();
        $ownQuestionId = $question->json('data.ref.record_id');
        DB::table('tender_clarifications')->where('id', $ownQuestionId)->update(['status' => 'answered', 'business_version' => 2, 'record_version' => 2]);
        DB::table('tender_clarification_responses')->insert([
            'id' => (string) Str::uuid(), 'clarification_id' => $ownQuestionId, 'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director',
            'disposition' => 'answered', 'answer_text' => 'This answer must not leak after grant revocation.', 'reason' => null,
            'command_id' => 'clarification-list-own-answer-001',
            'command_fingerprint' => hash('sha256', 'clarification-list-own-answer-001'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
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
        DB::table('tender_clarification_responses')->insert([
            'id' => (string) Str::uuid(), 'clarification_id' => $otherQuestionId, 'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director',
            'disposition' => 'scope_change_pending', 'answer_text' => 'This bidder-specific scope response is private.', 'reason' => null,
            'command_id' => 'clarification-list-other-answer-001',
            'command_fingerprint' => hash('sha256', 'clarification-list-other-answer-001'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertOk()
            ->assertJsonCount(1, 'data.clarifications')
            ->assertJsonPath('data.clarifications.0.question_text', 'Please clarify the issued BOQ quantity.')
            ->assertJsonMissingPath('data.clarifications.0.requester_company_id')
            ->assertJsonMissing(['answer_text' => 'This bidder-specific scope response is private.']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$ownQuestionId)->assertOk()
            ->assertJsonPath('data.response.answer_text', 'This answer must not leak after grant revocation.');

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => []]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertNotFound();
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$ownQuestionId)->assertNotFound()
            ->assertJsonMissing(['answer_text' => 'This answer must not leak after grant revocation.']);
    }

    public function test_contractor_requester_cannot_read_own_clarification_detail_after_exact_tender_grant_is_revoked(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->where('role_id', 'contractor-estimator')
            ->where('scope_kind', 'tender')
            ->where('scope_project_id', self::PROJECT)
            ->where('scope_tender_id', self::TENDER)
            ->where('status', 'active')
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);

        $question = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Requester question must be hidden after grant revocation.',
        ], ['Idempotency-Key' => 'clarification-revoked-detail-001'])->assertCreated();
        $clarificationId = $question->json('data.ref.record_id');
        DB::table('tender_clarifications')->where('id', $clarificationId)->update([
            'status' => 'answered',
            'business_version' => 2,
            'record_version' => 2,
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => (string) Str::uuid(),
            'clarification_id' => $clarificationId,
            'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT,
            'author_role_reference' => 'design-project-director',
            'disposition' => 'answered',
            'answer_text' => 'Requester answer must be hidden after grant revocation.',
            'reason' => 'Requester reason must be hidden after grant revocation.',
            'command_id' => 'clarification-revoked-detail-answer-001',
            'command_fingerprint' => hash('sha256', 'clarification-revoked-detail-answer-001'),
            'answered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$clarificationId)->assertOk()
            ->assertJsonPath('data.question_text', 'Requester question must be hidden after grant revocation.')
            ->assertJsonPath('data.response.answer_text', 'Requester answer must be hidden after grant revocation.');

        $grantQuery = ScopedAccessGrant::query()
            ->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->where('role_id', 'contractor-estimator')
            ->where('scope_kind', 'tender')
            ->where('scope_project_id', self::PROJECT)
            ->where('scope_tender_id', self::TENDER);
        $permissionIdsBeforeRevocation = (clone $grantQuery)->value('permission_ids');
        $revokedAt = now();
        self::assertSame(1, (clone $grantQuery)->where('status', 'active')
            ->update(['status' => 'revoked', 'revoked_at' => $revokedAt]));
        self::assertSame($permissionIdsBeforeRevocation, (clone $grantQuery)->value('permission_ids'));

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$clarificationId)->assertNotFound()
            ->assertJsonMissingPath('data.question_text')
            ->assertJsonMissingPath('data.response')
            ->assertJsonMissing(['answer_text' => 'Requester answer must be hidden after grant revocation.'])
            ->assertJsonMissing(['reason' => 'Requester reason must be hidden after grant revocation.']);
    }

    public function test_asking_tells_only_the_asker_and_the_answerers_and_only_they_may_listen(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        Event::fake([TenderClarificationActivity::class]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify the measured quantity.',
        ], ['Idempotency-Key' => 'clarification-live-001'])->assertCreated();

        Event::assertDispatched(TenderClarificationActivity::class, static fn (TenderClarificationActivity $event): bool => $event->audience === self::CONTRACTOR_ACCOUNT);
        Event::assertDispatched(TenderClarificationActivity::class, static fn (TenderClarificationActivity $event): bool => $event->audience === TenderClarificationActivity::ANSWERERS);
        Event::assertDispatchedTimes(TenderClarificationActivity::class, 2);

        $listen = app(ListTenderClarifications::class);
        $bidder = $this->bidder;
        self::assertTrue($listen->canListen($bidder, self::TENDER, self::CONTRACTOR_ACCOUNT));
        self::assertFalse($listen->canListen($bidder, self::TENDER, TenderClarificationActivity::ANSWERERS));
        self::assertFalse($listen->canListen($bidder, self::TENDER, self::OWNER_ACCOUNT));
        self::assertFalse($listen->canListen(User::factory()->create(), self::TENDER, self::CONTRACTOR_ACCOUNT));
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
        DB::table('tender_clarifications')->where('id', $questionId)->update([
            'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2,
        ]);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', $input, [
            'Idempotency-Key' => 'clarification-question-001',
        ])->assertOk()->assertJsonPath('data.ref.record_id', $questionId)
            ->assertJsonPath('data.status', 'submitted')->assertJsonPath('data.record_version', 1);
        $submissionEvent = DB::table('outbox_messages')->where('aggregate_type', 'tender.clarification')->where('aggregate_id', $questionId)->first();
        self::assertNotNull($submissionEvent);
        DB::table('outbox_messages')->where('event_id', $submissionEvent->event_id)->delete();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', $input, [
            'Idempotency-Key' => 'clarification-question-001',
        ])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('outbox_messages')->insert((array) $submissionEvent);
        $this->assertDatabaseCount('tender_clarifications', 1);
        $this->assertDatabaseCount('outbox_messages', 1);

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read']]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', $input, [
            'Idempotency-Key' => 'clarification-question-001',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        $this->assertDatabaseCount('tender_clarifications', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_clarification_submission_denies_if_login_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);

        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->bidder->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')
                ->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
                ->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify this exact issued BOQ item.',
        ], ['Idempotency-Key' => 'identity-loss-clarification-001'])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the login mapping during the command transaction.');
        $this->assertDatabaseCount('tender_clarifications', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('tender_clarification_responses', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_clarification_answer_denies_if_consultant_login_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.clarification.submit']]);
        $questionId = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001',
            'question_text' => 'Please clarify this exact BOQ item.',
        ], ['Idempotency-Key' => 'identity-loss-answer-question'])->assertCreated()->json('data.ref.record_id');

        $consultantCompany = 'a1000000-0000-4000-8000-000000000020';
        $consultantAccount = 'a1000000-0000-4000-8000-000000000021';
        Company::query()->create(['id' => $consultantCompany, 'label' => 'Synthetic Identity Review Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $director = User::factory()->create();
        CustomerAccount::query()->create(['id' => $consultantAccount, 'company_id' => $consultantCompany, 'label' => 'Synthetic Project Director', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $consultantAccount, 'user_id' => $director->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $consultantAccount, 'company_id' => $consultantCompany, 'role_id' => 'design-project-director', 'permission_ids' => ['tender.clarification.answer'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('design_appointments')->insert(['id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => $consultantCompany, 'source_agreement_ref' => 'synthetic:identity-review:agreement', 'source_ref' => 'synthetic:identity-review:appointment', 'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active', 'authorised_role_ids' => json_encode(['design-project-director'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($director);

        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $director, $consultantAccount): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($director->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', $consultantAccount)->delete();
        });

        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId.'/commands:answer', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'question_version' => 1,
            'status' => 'ScopeChangePending',
            'answer_text' => 'This scope change requires a numbered addendum.',
        ], ['Idempotency-Key' => 'identity-loss-answer-001'])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Consultant login mapping during the command transaction.');
        $this->assertDatabaseCount('tender_clarification_responses', 0);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
        $this->assertDatabaseHas('tender_clarifications', ['id' => $questionId, 'status' => 'submitted', 'record_version' => 1]);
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

        $answerInput = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'question_version' => 1,
            'status' => 'ScopeChangePending',
            'answer_text' => 'The measurement will change; issue a numbered addendum before it takes effect.',
        ];
        $answerHeaders = ['Idempotency-Key' => 'clarification-answer-001'];
        $answer = $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId.'/commands:answer', $answerInput, $answerHeaders)->assertAccepted()
            ->assertJsonPath('data.disposition', 'scope_change_pending');
        $responseId = $answer->json('data.ref.record_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId.'/commands:answer', $answerInput, $answerHeaders)
            ->assertOk()->assertJsonPath('data.ref.record_id', $responseId);
        $answerEvent = DB::table('outbox_messages')->where('aggregate_type', 'tender.clarification')->where('aggregate_id', $questionId)
            ->get()->first(static function (object $event): bool {
                $payload = json_decode((string) $event->payload, true, flags: JSON_THROW_ON_ERROR);

                return ($payload['payload']['transition'] ?? null) === 'tender.clarification.answer';
            });
        self::assertNotNull($answerEvent);
        $originalAnswerPayload = (string) $answerEvent->payload;
        $tamperedAnswerPayload = json_decode($originalAnswerPayload, true, flags: JSON_THROW_ON_ERROR);
        $tamperedAnswerPayload['payload']['result']['disposition'] = 'answered';
        DB::table('outbox_messages')->where('event_id', $answerEvent->event_id)->update([
            'payload' => json_encode($tamperedAnswerPayload, JSON_THROW_ON_ERROR),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId.'/commands:answer', $answerInput, $answerHeaders)
            ->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('outbox_messages')->where('event_id', $answerEvent->event_id)->update(['payload' => $originalAnswerPayload]);
        $this->assertDatabaseHas('tender_clarifications', ['id' => $questionId, 'status' => 'scope_change_pending', 'record_version' => 2]);
        $this->assertDatabaseHas('tender_clarification_responses', ['clarification_id' => $questionId, 'response_version' => 1, 'disposition' => 'scope_change_pending']);
        $answerNotices = DB::table('project_notifications')->where('source_record_id', $responseId)
            ->where('source_type', 'tender.clarification.answered')->get();
        self::assertCount(0, $answerNotices);
        $noticeResolver = app(TenderClarificationAnswerNoticeResolver::class);
        self::assertNull($noticeResolver->resolve(self::PROJECT, $responseId, 1, self::CONTRACTOR_ACCOUNT));
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.clarification.answer', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.clarification', 'aggregate_id' => $questionId]);
        Passport::actingAs($this->bidder);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$questionId)->assertOk()
            ->assertJsonPath('data.question_text', 'Please clarify this exact BOQ item.')
            ->assertJsonPath('data.status', 'scope_change_pending')
            ->assertJsonPath('data.response', null);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertOk()
            ->assertJsonPath('data.clarifications.0.status', 'scope_change_pending')
            ->assertJsonPath('data.clarifications.0.response', null);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()
            ->assertJsonPath('data.package_business_version', 1)
            ->assertJsonPath('data.addenda', []);
        $this->assertDatabaseCount('tender_addenda', 0);
        $this->assertDatabaseHas('tender_packages', ['id' => self::TENDER, 'business_version' => 1]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => []]);
        self::assertNull($noticeResolver->resolve(self::PROJECT, $responseId, 1, self::CONTRACTOR_ACCOUNT));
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

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()->assertJsonCount(0, 'data.addenda');
        $this->get('/api/v1/tenders/'.self::TENDER.'/documents/'.$changedVersion.'/download')->assertNotFound();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/1/commands:acknowledge', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'addendum_version' => 1,
        ], ['Idempotency-Key' => 'ack-addendum-nonrecipient-001'])->assertNotFound();
        $this->assertDatabaseCount('tender_addendum_acknowledgements', 0);

        DB::table('tender_addendum_recipients')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'package_business_version' => 1, 'company_id' => self::CONTRACTOR, 'created_at' => now(),
        ]);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/documents')->assertOk()
            ->assertJsonPath('data.addenda.0.id', $addendumId)
            ->assertJsonPath('data.addenda.0.number', 1)
            ->assertJsonPath('data.addenda.0.acknowledged', false)
            ->assertJsonPath('data.addenda.0.changed_file_version_ids.0', $changedVersion);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications/'.$clarificationId)->assertOk()
            ->assertJsonPath('data.response.status', 'scope_change_pending')
            ->assertJsonPath('data.response.answer_text', 'The scope will change.');
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/clarifications')->assertOk()
            ->assertJsonPath('data.clarifications.0.response.status', 'scope_change_pending')
            ->assertJsonPath('data.clarifications.0.response.answer_text', 'The scope will change.');
        $input = ['expected_concurrency_version' => 1, 'business_version' => 1, 'addendum_version' => 1];
        $acknowledgement = $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/1/commands:acknowledge', $input, ['Idempotency-Key' => 'ack-addendum-001'])->assertAccepted()
            ->assertJsonPath('data.number', 1)->json('data');
        $persistedAcknowledgement = DB::table('tender_addendum_acknowledgements')->where('command_id', 'ack-addendum-001')->first();
        self::assertNotNull($persistedAcknowledgement);
        self::assertSame($acknowledgement['record_id'], $persistedAcknowledgement->id);
        self::assertSame($acknowledgement['acknowledged_at'], \Illuminate\Support\Carbon::parse($persistedAcknowledgement->acknowledged_at)->toISOString());
        $auditCountBeforeReplay = DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->count();
        $outboxCountBeforeReplay = DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum-ack')
            ->where('aggregate_id', $persistedAcknowledgement->id)->count();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/1/commands:acknowledge', $input, ['Idempotency-Key' => 'ack-addendum-001'])->assertOk()
            ->assertJsonPath('data.record_type', 'tender.addendum-ack')
            ->assertJsonPath('data.record_id', $persistedAcknowledgement->id)
            ->assertJsonPath('data.business_version', 1);
        $this->assertDatabaseCount('tender_addendum_acknowledgements', 1);
        $replayedAcknowledgement = DB::table('tender_addendum_acknowledgements')->where('command_id', 'ack-addendum-001')->first();
        self::assertNotNull($replayedAcknowledgement);
        self::assertSame($persistedAcknowledgement->id, $replayedAcknowledgement->id);
        self::assertSame($persistedAcknowledgement->acknowledged_at, $replayedAcknowledgement->acknowledged_at);
        self::assertSame($auditCountBeforeReplay, DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->count());
        self::assertSame($outboxCountBeforeReplay, DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum-ack')
            ->where('aggregate_id', $persistedAcknowledgement->id)->count());
        $this->assertDatabaseHas('tender_addendum_acknowledgements', [
            'addendum_id' => $addendumId,
            'tender_package_id' => self::TENDER,
            'company_id' => self::CONTRACTOR,
            'actor_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'addendum_version' => 1,
            'package_business_version' => 1,
            'command_id' => 'ack-addendum-001',
        ]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.addendum.acknowledge', 'tender_package_id' => self::TENDER]);
        $audit = DB::table('tender_package_audits')->where('action', 'tender.addendum.acknowledge')->latest('created_at')->first();
        self::assertNotNull($audit);
        self::assertSame([
            'recordType' => 'tender.addendum-ack',
            'recordId' => DB::table('tender_addendum_acknowledgements')->where('command_id', 'ack-addendum-001')->value('id'),
            'businessVersion' => 1,
        ], json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR)['acknowledgement_ref']);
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
            'package_version' => 1,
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
        $financialEnvelopeRead = null;
        DB::listen(function (QueryExecuted $query) use (&$financialEnvelopeRead): void {
            if (str_contains($query->sql, 'tender_bid_draft_financial_envelopes')) {
                $financialEnvelopeRead = $query->sql;
            }
        });
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')->assertOk()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.technical_file_version_id', $technical)
            ->assertJsonPath('data.financial_envelope_id', $financial)
            ->assertJsonPath('data.receipt.record_type', 'tender.bid')
            ->assertJsonMissingPath('data.financial_amount')
            ->assertJsonMissingPath('data.amount')
            ->assertJsonMissingPath('data.price')
            ->assertJsonMissingPath('data.ciphertext')
            ->assertJsonMissingPath('data.encryption_key_id')
            ->assertJsonMissingPath('data.storage_key')
            ->assertJsonMissingPath('data.object_version_id')
            ->assertJsonMissingPath('data.checksum_sha256')
            ->assertJsonMissingPath('data.download_url')
            ->assertJsonMissingPath('data.receipt.storage_key')
            ->assertJsonMissingPath('data.receipt.object_version_id')
            ->assertJsonMissingPath('data.receipt.checksum_sha256');
        self::assertIsString($financialEnvelopeRead);
        self::assertMatchesRegularExpression('/^select\s+`?id`?\s+from\s+`?tender_bid_draft_financial_envelopes`?/i', trim($financialEnvelopeRead));
    }

    public function test_current_bidder_can_preview_only_own_open_draft_technical_file_and_team_cv(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'draft-preview-technical-001');
        $financial = $this->uploadBidEvidence('financial', 'draft-preview-financial-001');
        $memberId = (string) Str::uuid();
        $cv = $this->uploadBidTeamCv($memberId, 'draft-preview-cv-001');
        $path = '/api/v1/tenders/'.self::TENDER.'/bids/my/evidence/';

        $this->get($path.$technical.'/download')->assertOk()->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Disposition', 'attachment; filename=technical.pdf')
            ->assertHeader('Content-Length', (string) strlen($this->uploadedBidEvidenceBytes[$technical]))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertStreamedContent($this->uploadedBidEvidenceBytes[$technical]);
        $this->get($path.$cv.'/download')->assertOk()->assertStreamed()
            ->assertHeader('Content-Disposition', 'attachment; filename=synthetic-cv.pdf')
            ->assertHeader('Content-Length', (string) strlen($this->uploadedBidEvidenceBytes[$cv]))
            ->assertStreamedContent($this->uploadedBidEvidenceBytes[$cv]);

        $this->getJson($path.$financial.'/download')->assertNotFound();
        $startCount = DB::table('tender_package_audits')
            ->where('action', 'tender.own-bid-evidence.download.started')->count();
        self::assertSame(2, $startCount);

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => ['tender.documents.read']]);
        $this->getJson($path.$technical.'/download')->assertNotFound();
        self::assertSame($startCount, DB::table('tender_package_audits')
            ->where('action', 'tender.own-bid-evidence.download.started')->count());
        self::assertSame(2, DB::table('tender_package_audits')
            ->where('action', 'tender.own-bid-evidence.download.completed')->count());

        $rivalCompanyId = 'a1000000-0000-4000-8000-000000000025';
        $rivalAccountId = 'a1000000-0000-4000-8000-000000000026';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Draft Preview Rival', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic Rival Bidder', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.documents.read', 'tender.bid.submit'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => $rivalAccountId, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($rivalUser);
        $this->getJson($path.$technical.'/download')->assertNotFound();
        $this->getJson($path.$cv.'/download')->assertNotFound();
        self::assertSame($startCount, DB::table('tender_package_audits')
            ->where('action', 'tender.own-bid-evidence.download.started')->count());
    }

    public function test_sealed_bid_submission_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-identity-loss-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-identity-loss-financial');
        $input = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ];
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $input, [
            'Idempotency-Key' => 'sealed-bid-identity-loss-transaction-001',
        ])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during sealed bid submission.');
        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseCount('tender_sealed_bid_evidence', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_bid_evidence_upload_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $outboxCount = DB::table('outbox_messages')->count();
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $uploadReceiptCount = DB::table('controlled_file_upload_receipts')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical',
            'file' => UploadedFile::fake()->create('synthetic-technical.pdf', 4, 'application/pdf'),
        ], ['Idempotency-Key' => 'bid-evidence-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during bid evidence upload.');
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_bid_evidence_upload_discards_stored_object_if_identity_disappears_at_commit_recheck(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $uploadReceiptCount = DB::table('controlled_file_upload_receipts')->count();
        $storedObjects = Storage::disk('local')->allFiles('controlled-evidence/originals');
        $identityReads = 0;
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$identityReads, &$mappingRemoved): void {
            $normalized = strtolower(ltrim($query));
            if ($connection->transactionLevel() < 2
                || ! str_starts_with($normalized, 'select')
                || ! str_contains($normalized, 'customer_account_login_identities')) {
                return;
            }

            $identityReads++;
            if ($identityReads !== 2) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical',
            'file' => UploadedFile::fake()->create('synthetic-technical-recheck.pdf', 4, 'application/pdf'),
        ], ['Idempotency-Key' => 'bid-evidence-identity-loss-commit-recheck-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the login mapping at the transactional upload recheck.');
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame($storedObjects, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_financial_envelope_upload_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial',
            'file' => UploadedFile::fake()->createWithContent('synthetic-financial.pdf', 'synthetic sealed financial envelope'),
        ], ['Idempotency-Key' => 'financial-envelope-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during financial envelope upload.');
        $this->assertDatabaseCount('tender_bid_drafts', 0);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_revision_technical_upload_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'revision-upload-identity-base-technical');
        $financial = $this->uploadBidEvidence('financial', 'revision-upload-identity-base-financial');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-upload-identity-base-submit'])->assertAccepted();
        $bid = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)
            ->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($bid);

        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $uploadReceiptCount = DB::table('controlled_file_upload_receipts')->count();
        $storedObjects = Storage::disk('local')->allFiles('controlled-evidence/originals');
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'revision_technical',
            'bid_id' => $bid->id,
            'file' => UploadedFile::fake()->create('synthetic-revised-technical.pdf', 4, 'application/pdf'),
        ], ['Idempotency-Key' => 'revision-technical-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during revision technical upload.');
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame([], DB::table('tender_bid_revisions')->get()->all());
        self::assertSame($storedObjects, Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_team_cv_upload_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $outboxCount = DB::table('outbox_messages')->count();
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $uploadReceiptCount = DB::table('controlled_file_upload_receipts')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'team_cv',
            'member_id' => (string) Str::uuid(),
            'name' => 'Synthetic Site Manager',
            'role' => 'Site Manager',
            'file' => UploadedFile::fake()->create('synthetic-team-cv.pdf', 4, 'application/pdf'),
        ], ['Idempotency-Key' => 'team-cv-identity-loss-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during team CV upload.');
        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
        self::assertSame([], Storage::disk('local')->allFiles('controlled-evidence/originals'));
    }

    public function test_sealed_bid_rejects_a_declared_package_version_that_is_not_current(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-stale-package-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-stale-package-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 2,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'sealed-bid-stale-package-version'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('tender_package_audits', ['action' => 'tender.bid.submit', 'tender_package_id' => self::TENDER]);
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
        $input = ['expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1, 'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial, 'team_members' => [['member_id' => $member, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]]];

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

        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')
            ->assertOk()->assertStreamed()->assertStreamedContent('private technical bid evidence');
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/team-members/'.$member.'/cv')
            ->assertOk()->assertStreamed()->assertStreamedContent('Synthetic CV evidence.');

        $technicalStarted = DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->count();
        $cvStarted = DB::table('tender_package_audits')->where('action', 'tender.bid-team-cv.download.started')->count();
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read']]);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')->assertNotFound();
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/team-members/'.$member.'/cv')->assertNotFound();
        self::assertSame($technicalStarted, DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->count());
        self::assertSame($cvStarted, DB::table('tender_package_audits')->where('action', 'tender.bid-team-cv.download.started')->count());

        $otherCompany = (string) Str::uuid();
        $otherAccount = (string) Str::uuid();
        $otherUser = User::factory()->create();
        Company::query()->create(['id' => $otherCompany, 'label' => 'Synthetic Other Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $otherAccount, 'company_id' => $otherCompany, 'label' => 'Other bidder', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $otherAccount, 'user_id' => $otherUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $otherAccount, 'company_id' => $otherCompany,
            'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.documents.read', 'tender.bid.submit'],
            'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER,
            'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($otherUser);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')->assertNotFound();
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/team-members/'.$member.'/cv')->assertNotFound();
        self::assertSame($technicalStarted, DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->count());
        self::assertSame($cvStarted, DB::table('tender_package_audits')->where('action', 'tender.bid-team-cv.download.started')->count());
    }

    public function test_assigned_committee_records_an_exact_version_weighted_technical_assessment_only(): void
    {
        $fixture = $this->seedTechnicalAssessmentBidAndOwnerCommittee();
        $technical = $fixture['technical'];
        $memberId = $fixture['memberId'];
        $cv = $fixture['cv'];
        $bid = $fixture['bid'];
        Passport::actingAs($fixture['evaluatorUser']);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-review')->assertOk()->assertJsonPath('data.project_id', self::PROJECT)->assertJsonPath('data.bids.0.bid_id', $bid)->assertJsonPath('data.bids.0.technical_file_version_id', $technical)->assertJsonPath('data.bids.0.team_members.0.cv_file_version_id', $cv)->assertJsonMissingPath('data.bids.0.financial_envelope_id');
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')->assertOk()->assertStreamed()->assertHeader('Content-Length', (string) strlen('private technical bid evidence'))->assertStreamedContent('private technical bid evidence');
        $technicalDownloadAudit = DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.completed')->latest('created_at')->first();
        $technicalDownloadMetadata = json_decode((string) $technicalDownloadAudit?->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame(strlen('private technical bid evidence'), $technicalDownloadMetadata['bytesSent']);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/team-members/'.$memberId.'/cv')->assertOk()->assertStreamed()->assertHeader('Content-Length', (string) strlen('Synthetic CV evidence.'))->assertStreamedContent('Synthetic CV evidence.');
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
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations')->assertNotFound();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations', [])->assertNotFound();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/technical-recommendations/'.(string) Str::uuid().'/decision', [])->assertNotFound();
        $this->assertDatabaseCount('tender_technical_recommendations', 0);
        $this->assertDatabaseCount('tender_technical_recommendation_decisions', 0);
        Passport::actingAs($fixture['evaluatorUser']);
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

    public function test_unstatable_bid_private_streams_return_retryable_unavailable_without_bytes_or_download_audits(): void
    {
        $fixture = $this->seedTechnicalAssessmentBidAndOwnerCommittee();
        $this->installUnstatableTenderObjectStore();
        Passport::actingAs($this->bidder);

        $cases = [
            ['/api/v1/tenders/'.self::TENDER.'/bids/'.$fixture['bid'].'/technical-document', 'tender.technical-bid.download.started', 'tender.technical-bid.download.completed'],
            ['/api/v1/tenders/'.self::TENDER.'/bids/'.$fixture['bid'].'/team-members/'.$fixture['memberId'].'/cv', 'tender.bid-team-cv.download.started', 'tender.bid-team-cv.download.completed'],
            ['/api/v1/tenders/'.self::TENDER.'/bids/my/evidence/'.$fixture['technical'].'/download', 'tender.own-bid-evidence.download.started', 'tender.own-bid-evidence.download.completed'],
        ];

        foreach ($cases as [$path, $startedAction, $completedAction]) {
            $startedBefore = DB::table('tender_package_audits')->where('action', $startedAction)->count();
            $completedBefore = DB::table('tender_package_audits')->where('action', $completedAction)->count();
            UnstatableTenderPrivateEvidenceStream::$closeCount = 0;

            $response = $this->get($path)->assertStatus(503);
            $this->assertTenderErrorEnvelope($response, 'SOURCE_UNAVAILABLE', 'Tender evidence is temporarily unavailable.', true);
            $response->assertDontSee('private unstatable Tender evidence bytes', false)
                ->assertDontSee('unstatable-tender-private.pdf', false)
                ->assertHeaderMissing('Content-Disposition')
                ->assertHeaderMissing('Content-Length')
                ->assertHeaderMissing('X-Content-Type-Options');

            self::assertSame(1, UnstatableTenderPrivateEvidenceStream::$closeCount);
            self::assertSame($startedBefore, DB::table('tender_package_audits')->where('action', $startedAction)->count());
            self::assertSame($completedBefore, DB::table('tender_package_audits')->where('action', $completedAction)->count());
        }
    }

    public function test_technical_assessment_denies_if_evaluator_login_identity_disappears_inside_transaction(): void
    {
        $fixture = $this->seedTechnicalAssessmentBidAndOwnerCommittee();
        Passport::actingAs($fixture['evaluatorUser']);
        $input = ['package_version' => 1, 'configuration_version' => 1, 'bid_version' => 1, 'scores' => [
            ['criterion_id' => 'technical-capacity', 'score' => 4, 'evidence_file_version_id' => $fixture['technical'], 'rationale' => 'Relevant project delivery evidence.'],
            ['criterion_id' => 'technical-safety', 'score' => 3, 'evidence_file_version_id' => $fixture['technical'], 'rationale' => 'Safety plan reviewed.'],
        ]];
        $evaluatorUserId = $fixture['evaluatorUser']->id;
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved, $evaluatorUserId): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')
                ->where('user_id', $evaluatorUserId)
                ->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$fixture['bid'].'/technical-assessments', $input, [
            'Idempotency-Key' => 'technical-assessment-identity-loss-001',
        ])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the evaluator login mapping during technical assessment.');
        $this->assertDatabaseCount('tender_technical_assessments', 0);
        $this->assertDatabaseCount('tender_technical_assessment_scores', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_rival_contractor_evaluation_grant_cannot_read_sealed_bid_technical_evidence_or_team_cv(): void
    {
        $fixture = $this->seedTechnicalAssessmentBidAndOwnerCommittee();
        $rivalCompanyId = 'a1000000-0000-4000-8000-000000000023';
        $rivalAccountId = 'a1000000-0000-4000-8000-000000000024';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic Rival Evaluator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.evaluation.score'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => $rivalAccountId, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);

        // Guards against authorization that accepts an exact-Tender grant but ignores Owner role and committee membership.
        Passport::actingAs($rivalUser);
        $teamCvResponse = $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$fixture['bid'].'/team-members/'.$fixture['memberId'].'/cv')
            ->assertNotFound();
        $this->assertTenderErrorEnvelope($teamCvResponse, 'TENDER_NOT_FOUND', 'Tender or requested evidence is unavailable.', false);
        self::assertNull($teamCvResponse->headers->get('Content-Disposition'));
        self::assertStringNotContainsString($fixture['cvBytes'], (string) $teamCvResponse->getContent());
        $technicalResponse = $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$fixture['bid'].'/technical-document')
            ->assertNotFound();
        $this->assertTenderErrorEnvelope($technicalResponse, 'TENDER_NOT_FOUND', 'Tender or requested evidence is unavailable.', false);
        self::assertNull($technicalResponse->headers->get('Content-Disposition'));
        self::assertStringNotContainsString($fixture['technicalBytes'], (string) $technicalResponse->getContent());
        $ownEvidenceResponse = $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my/evidence/'.$fixture['technical'].'/download')
            ->assertNotFound();
        $this->assertTenderErrorEnvelope($ownEvidenceResponse, 'TENDER_NOT_FOUND', 'Tender or requested evidence is unavailable.', false);
        self::assertNull($ownEvidenceResponse->headers->get('Content-Disposition'));
        self::assertStringNotContainsString($fixture['technicalBytes'], (string) $ownEvidenceResponse->getContent());

        foreach (['tender.bid-team-cv.download.started', 'tender.bid-team-cv.download.completed', 'tender.technical-bid.download.started', 'tender.technical-bid.download.completed'] as $action) {
            $this->assertDatabaseMissing('tender_package_audits', ['action' => $action, 'tender_package_id' => self::TENDER]);
        }
    }

    private function assertTenderErrorEnvelope(TestResponse $response, string $code, string $message, bool $retryable): void
    {
        self::assertEqualsCanonicalizing(['error', 'meta'], array_keys($response->json()));
        self::assertEqualsCanonicalizing(['code', 'message', 'retryable'], array_keys($response->json('error')));
        $response->assertJsonPath('error.code', $code)
            ->assertJsonPath('error.message', $message)
            ->assertJsonPath('error.retryable', $retryable)
            ->assertJsonStructure(['meta' => ['correlation_id', 'data_as_of']]);
    }

    public function test_sealed_bid_receipt_immutably_binds_the_exact_financial_envelope(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-receipt-technical');
        $financialEnvelopeId = $this->uploadBidEvidence('financial', 'sealed-bid-receipt-financial');

        $financialReadSql = [];
        DB::listen(static function (QueryExecuted $query) use (&$financialReadSql): void {
            $sql = strtolower($query->sql);
            if (str_contains($sql, 'tender_bid_draft_financial_envelopes') && str_starts_with(ltrim($sql), 'select')) {
                $financialReadSql[] = $sql;
            }
        });
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financialEnvelopeId,
        ], ['Idempotency-Key' => 'sealed-bid-receipt-submit'])->assertAccepted();

        $receipt = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($receipt);
        self::assertSame($financialEnvelopeId, $receipt->financial_envelope_id ?? null);
        self::assertNotEmpty($financialReadSql);
        foreach ($financialReadSql as $sql) {
            self::assertStringNotContainsString('ciphertext', $sql);
            self::assertStringNotContainsString('authentication_tag', $sql);
            self::assertStringNotContainsString('nonce', $sql);
        }

        $receiptFingerprint = $receipt->command_fingerprint;
        $receiptMutationDenied = false;
        try {
            DB::table('tender_sealed_bids')->where('id', $receipt->id)->update([
                'command_fingerprint' => hash('sha256', 'tampered-sealed-bid-receipt'),
            ]);
        } catch (QueryException $exception) {
            $receiptMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($receiptMutationDenied, 'The database must reject mutation of the sealed receipt.');

        $receiptDeleteDenied = false;
        try {
            DB::table('tender_sealed_bids')->where('id', $receipt->id)->delete();
        } catch (QueryException $exception) {
            $receiptDeleteDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($receiptDeleteDenied, 'The database must reject deletion of the sealed receipt.');

        $technicalPin = DB::table('tender_sealed_bid_evidence')
            ->where('sealed_bid_id', $receipt->id)
            ->where('envelope', 'technical')
            ->first();
        self::assertNotNull($technicalPin);
        $evidenceMutationDenied = false;
        try {
            DB::table('tender_sealed_bid_evidence')
                ->where('id', $technicalPin->id)
                ->update(['evidence_ref' => json_encode(['tampered' => true], JSON_THROW_ON_ERROR)]);
        } catch (QueryException $exception) {
            $evidenceMutationDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($evidenceMutationDenied, 'The database must reject mutation of a sealed evidence pin.');

        $evidenceDeleteDenied = false;
        try {
            DB::table('tender_sealed_bid_evidence')->where('id', $technicalPin->id)->delete();
        } catch (QueryException $exception) {
            $evidenceDeleteDenied = true;
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
        self::assertTrue($evidenceDeleteDenied, 'The database must reject deletion of a sealed evidence pin.');
        $this->assertDatabaseHas('tender_sealed_bids', [
            'id' => $receipt->id,
            'financial_envelope_id' => $financialEnvelopeId,
            'command_fingerprint' => $receiptFingerprint,
        ]);
        $this->assertDatabaseHas('tender_sealed_bid_evidence', [
            'id' => $technicalPin->id,
            'file_version_id' => $technical,
        ]);
    }

    public function test_contractor_can_append_a_bid_revision_with_a_new_encrypted_financial_envelope(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'revision-base-technical');
        $financial = $this->uploadBidEvidence('financial', 'revision-base-financial');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-base-submit'])->assertAccepted();
        $bid = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($bid);

        $upload = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'revision_technical',
            'bid_id' => $bid->id,
            'file' => UploadedFile::fake()->create('revised-technical.pdf', 2, 'application/pdf'),
        ], ['Idempotency-Key' => 'revision-technical-upload-001'])->assertCreated()
            ->assertJsonPath('data.bid_id', $bid->id)
            ->assertJsonPath('data.envelope', 'revision_technical');
        $revisedTechnical = $upload->json('data.file_version_id');

        $replacementPlaintext = 'synthetic revised financial envelope remains sealed';
        $replacementFile = UploadedFile::fake()->createWithContent('revised-financial.bin', $replacementPlaintext);
        $replacement = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'revision_financial',
            'bid_id' => $bid->id,
            'file' => $replacementFile,
        ], ['Idempotency-Key' => 'revision-financial-upload-001'])->assertCreated()
            ->assertJsonPath('data.draft_id', $bid->id)
            ->assertJsonPath('data.envelope', 'revision_financial');
        $replacementEnvelopeId = $replacement->json('data.financial_envelope_id');
        $replacementRow = DB::table('tender_bid_draft_financial_envelopes')->where('id', $replacementEnvelopeId)->first();
        self::assertNotNull($replacementRow);
        self::assertSame($bid->id, $replacementRow->revision_for_bid_id);
        self::assertStringNotContainsString($replacementPlaintext, (string) $replacementRow->ciphertext);

        $financialReadSql = [];
        DB::listen(static function (QueryExecuted $query) use (&$financialReadSql): void {
            $sql = strtolower($query->sql);
            if (str_contains($sql, 'tender_bid_draft_financial_envelopes') && str_starts_with(ltrim($sql), 'select')) {
                $financialReadSql[] = $sql;
            }
        });
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'revision_financial',
            'bid_id' => $bid->id,
            'file' => UploadedFile::fake()->createWithContent('revised-financial.bin', $replacementPlaintext),
        ], ['Idempotency-Key' => 'revision-financial-upload-001'])->assertOk()
            ->assertJsonPath('data.financial_envelope_id', $replacementEnvelopeId);
        self::assertNotEmpty($financialReadSql);
        foreach ($financialReadSql as $sql) {
            self::assertStringNotContainsString('ciphertext', $sql);
            self::assertStringNotContainsString('authentication_tag', $sql);
            self::assertStringNotContainsString('nonce', $sql);
        }

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'current_bid_id' => $bid->id,
            'current_bid_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $revisedTechnical,
            'financial_envelope_id' => $replacementEnvelopeId,
        ], ['Idempotency-Key' => 'revision-technical-submit-001'])->assertCreated()
            ->assertJsonPath('data.business_version', 2);

        self::assertNotEmpty($financialReadSql);
        foreach ($financialReadSql as $sql) {
            self::assertStringNotContainsString('ciphertext', $sql);
            self::assertStringNotContainsString('authentication_tag', $sql);
            self::assertStringNotContainsString('nonce', $sql);
        }

        $revision = DB::table('tender_bid_revisions')->where('base_bid_id', $bid->id)->first();
        self::assertNotNull($revision);
        self::assertSame($revisedTechnical, $revision->technical_file_version_id);
        self::assertSame($replacementEnvelopeId, $revision->financial_envelope_id);
        self::assertSame($financial, DB::table('tender_sealed_bids')->where('id', $bid->id)->value('financial_envelope_id'));
        self::assertNull(DB::table('tender_bid_draft_financial_envelopes')->where('id', $financial)->value('revision_for_bid_id'));
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 2);
        $this->assertDatabaseCount('tender_bid_revisions', 1);
    }

    public function test_assigned_evaluator_can_stream_only_the_exact_current_technical_revision(): void
    {
        $fixture = $this->seedTechnicalAssessmentBidAndOwnerCommittee();
        $bid = $fixture['bid'];

        Passport::actingAs($this->bidder);
        $upload = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'revision_technical',
            'bid_id' => $bid,
            'file' => UploadedFile::fake()->create('revised-technical.pdf', 2, 'application/pdf'),
        ], ['Idempotency-Key' => 'revision-preview-exact-upload'])->assertCreated();
        $revisedTechnical = $upload->json('data.file_version_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'current_bid_id' => $bid,
            'current_bid_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $revisedTechnical,
            'financial_envelope_id' => DB::table('tender_sealed_bids')->where('id', $bid)->value('financial_envelope_id'),
        ], ['Idempotency-Key' => 'revision-preview-exact-submit'])->assertCreated()
            ->assertJsonPath('data.business_version', 2);

        Passport::actingAs($fixture['evaluatorUser']);
        $response = $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')
            ->assertOk()->assertStreamed()->assertHeader('Content-Length');
        self::assertGreaterThan(0, (int) $response->headers->get('Content-Length'));
        $audit = DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->latest('created_at')->first();
        self::assertNotNull($audit);
        $metadata = json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR);
        self::assertSame($revisedTechnical, $metadata['fileVersionId']);
        self::assertSame($bid, $metadata['bidId']);

        $revisionId = DB::table('tender_bid_revisions')->where('base_bid_id', $bid)->value('id');
        self::assertIsString($revisionId);
        DB::table('tender_bid_revisions')->where('id', $revisionId)->update(['technical_file_version_id' => $fixture['technical']]);
        $startedAuditCount = DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->count();
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bid.'/technical-document')
            ->assertNotFound()->assertJsonPath('error.code', 'TECHNICAL_BID_NOT_FOUND');
        self::assertSame($startedAuditCount, DB::table('tender_package_audits')->where('action', 'tender.technical-bid.download.started')->count());
    }

    public function test_bid_revision_denies_if_contractor_identity_disappears_inside_transaction(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'revision-identity-loss-base-technical');
        $financial = $this->uploadBidEvidence('financial', 'revision-identity-loss-base-financial');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-identity-loss-base-submit'])->assertAccepted();
        $bid = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)
            ->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($bid);
        $revisionTechnical = $this->uploadBidEvidence('revision_technical', 'revision-identity-loss-next-technical', $bid->id);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $mappingRemoved = false;

        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'current_bid_id' => $bid->id,
            'current_bid_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $revisionTechnical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-identity-loss-transaction-001'])->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Contractor login mapping during bid revision.');
        $this->assertDatabaseCount('tender_bid_revisions', 0);
        $this->assertDatabaseCount('tender_bid_revision_heads', 0);
        self::assertSame($auditCount, DB::table('tender_package_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_technical_revision_upload_uses_the_latest_extended_deadline(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $originalDeadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $technical = $this->uploadBidEvidence('technical', 'revision-extension-base-technical');
        $financial = $this->uploadBidEvidence('financial', 'revision-extension-base-financial');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-extension-base-submit'])->assertAccepted();
        $bid = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($bid);

        $extendedDeadline = $originalDeadline->copy()->addDay();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'business_version' => 2, 'deadline_at' => $extendedDeadline, 'reason' => 'Synthetic extended bid window.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-procurement-manager',
            'command_id' => 'synthetic-revision-deadline-extension',
            'command_fingerprint' => hash('sha256', 'synthetic-revision-deadline-extension'), 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['effective_until' => $extendedDeadline->copy()->addHour()]);

        Carbon::setTestNow($originalDeadline->copy()->addSecond());
        try {
            $revisionUpload = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
                'envelope' => 'revision_technical', 'bid_id' => $bid->id,
                'file' => UploadedFile::fake()->createWithContent('revised-technical.pdf', 'synthetic revision evidence'),
            ], ['Idempotency-Key' => 'revision-extension-technical-upload'])->assertCreated();
            $revisionTechnical = $revisionUpload->json('data.file_version_id');

            $this->postJson('/api/v1/tenders/'.self::TENDER.'/bid-revisions', [
                'expected_concurrency_version' => 1, 'business_version' => 1, 'current_bid_id' => $bid->id,
                'current_bid_version' => 1, 'package_version' => 1, 'technical_file_version_id' => $revisionTechnical,
                'financial_envelope_id' => $financial,
            ], ['Idempotency-Key' => 'revision-extension-submit'])->assertCreated()
                ->assertJsonPath('data.business_version', 2);
        } finally {
            Carbon::setTestNow();
        }

        Carbon::setTestNow($extendedDeadline);
        try {
            $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
                'envelope' => 'revision_technical', 'bid_id' => $bid->id,
                'file' => UploadedFile::fake()->createWithContent('late-revised-technical.pdf', 'late synthetic revision evidence'),
            ], ['Idempotency-Key' => 'revision-extension-exact-close'])
                ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_bid_revisions', 1);
        $this->assertDatabaseHas('tender_bid_revisions', ['base_bid_id' => $bid->id, 'financial_envelope_id' => $financial]);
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
                'package_version' => 1,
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

    public function test_draft_bid_evidence_uses_the_latest_deadline_extension_after_the_original_cutoff(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $originalDeadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $extendedDeadline = $originalDeadline->copy()->addDay();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'business_version' => 2, 'deadline_at' => $extendedDeadline, 'reason' => 'Synthetic extended bid window.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-procurement-manager',
            'command_id' => 'synthetic-evidence-deadline-extension',
            'command_fingerprint' => hash('sha256', 'synthetic-evidence-deadline-extension'), 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['effective_until' => $extendedDeadline->copy()->addHour()]);

        Carbon::setTestNow($originalDeadline->copy()->addSecond());
        try {
            $technical = $this->uploadBidEvidence('technical', 'extended-window-technical');
            $financial = $this->uploadBidEvidence('financial', 'extended-window-financial');
            $memberId = (string) Str::uuid();
            $cv = $this->uploadBidTeamCv($memberId, 'extended-window-team-cv');

            $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
                'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
                'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
                'team_members' => [['member_id' => $memberId, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]],
            ], ['Idempotency-Key' => 'extended-window-submit'])->assertAccepted();
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_sealed_bids', 1);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 1);
        $this->assertDatabaseCount('tender_bid_draft_team_members', 1);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/my')
            ->assertOk()
            ->assertJsonPath('data.revision.deadline_version', 2);
    }

    public function test_draft_evidence_uploads_are_closed_at_the_exact_latest_deadline(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $originalDeadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $extendedDeadline = $originalDeadline->copy()->addDay();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'business_version' => 2, 'deadline_at' => $extendedDeadline, 'reason' => 'Synthetic extended bid window.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-procurement-manager',
            'command_id' => 'synthetic-exact-deadline-extension',
            'command_fingerprint' => hash('sha256', 'synthetic-exact-deadline-extension'), 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['effective_until' => $extendedDeadline->copy()->addHour()]);

        $fileVersionCountBeforeUpload = DB::table('controlled_file_versions')->count();
        $uploadReceiptCountBeforeUpload = DB::table('controlled_file_upload_receipts')->count();
        $storedObjectsBeforeUpload = Storage::disk('local')->allFiles('controlled-evidence/originals');
        sort($storedObjectsBeforeUpload);
        Carbon::setTestNow($extendedDeadline);
        try {
            foreach (['technical', 'financial', 'team_cv'] as $envelope) {
                $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
                    'envelope' => $envelope,
                    'member_id' => 'a4000000-0000-4000-8000-000000000010',
                    'name' => 'Synthetic Site Manager',
                    'role' => 'Site Manager',
                    'file' => UploadedFile::fake()->createWithContent($envelope.'.pdf', 'synthetic evidence'),
                ], ['Idempotency-Key' => 'exact-deadline-'.$envelope])
                    ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
            }
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_bid_drafts', 0);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 0);
        $this->assertDatabaseCount('tender_bid_draft_team_members', 0);
        self::assertSame($fileVersionCountBeforeUpload, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCountBeforeUpload, DB::table('controlled_file_upload_receipts')->count());
        $storedObjectsAfterUpload = Storage::disk('local')->allFiles('controlled-evidence/originals');
        sort($storedObjectsAfterUpload);
        self::assertSame($storedObjectsBeforeUpload, $storedObjectsAfterUpload);
    }

    public function test_revision_financial_upload_is_closed_at_the_exact_latest_deadline_without_writes(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'revision-financial-cutoff-technical');
        $financial = $this->uploadBidEvidence('financial', 'revision-financial-cutoff-financial');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'revision-financial-cutoff-base-submit'])->assertAccepted();
        $bid = DB::table('tender_sealed_bids')->where('tender_package_id', self::TENDER)
            ->where('company_id', self::CONTRACTOR)->first();
        self::assertNotNull($bid);

        $originalDeadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $deadline = $originalDeadline->copy()->addDay();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'business_version' => 2, 'deadline_at' => $deadline, 'reason' => 'Synthetic extended bid window.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-procurement-manager',
            'command_id' => 'revision-financial-cutoff-extension',
            'command_fingerprint' => hash('sha256', 'revision-financial-cutoff-extension'), 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['effective_until' => $deadline->copy()->addHour()]);
        $fileVersionCount = DB::table('controlled_file_versions')->count();
        $uploadReceiptCount = DB::table('controlled_file_upload_receipts')->count();
        $envelopeCount = DB::table('tender_bid_draft_financial_envelopes')->count();
        $storedObjectsBeforeUpload = Storage::disk('local')->allFiles('controlled-evidence/originals');
        sort($storedObjectsBeforeUpload);

        Carbon::setTestNow($deadline);
        try {
            $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
                'envelope' => 'revision_financial', 'bid_id' => $bid->id,
                'file' => UploadedFile::fake()->createWithContent('revision-financial.bin', 'synthetic sealed replacement'),
            ], ['Idempotency-Key' => 'revision-financial-cutoff-upload'])
                ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
        } finally {
            Carbon::setTestNow();
        }

        self::assertSame($fileVersionCount, DB::table('controlled_file_versions')->count());
        self::assertSame($uploadReceiptCount, DB::table('controlled_file_upload_receipts')->count());
        self::assertSame($envelopeCount, DB::table('tender_bid_draft_financial_envelopes')->count());
        $storedObjectsAfterUpload = Storage::disk('local')->allFiles('controlled-evidence/originals');
        sort($storedObjectsAfterUpload);
        self::assertSame($storedObjectsBeforeUpload, $storedObjectsAfterUpload);
        $this->assertDatabaseCount('tender_bid_revisions', 0);
    }

    public function test_submission_replay_after_the_exact_deadline_returns_the_original_immutable_receipt(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $deadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $technical = $this->uploadBidEvidence('technical', 'submission-replay-technical');
        $financial = $this->uploadBidEvidence('financial', 'submission-replay-financial');
        $payload = [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
        ];

        Carbon::setTestNow($deadline->copy()->subSecond());
        try {
            $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $payload, [
                'Idempotency-Key' => 'submission-replay-at-close',
            ])->assertAccepted();
            $receipt = $first->json('data');

            Carbon::setTestNow($deadline);
            $replay = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', $payload, [
                'Idempotency-Key' => 'submission-replay-at-close',
            ])->assertOk();
            self::assertSame($receipt, $replay->json('data'));
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_sealed_bids', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_new_submission_at_the_exact_latest_deadline_is_rejected_without_a_receipt(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $originalDeadline = Carbon::parse((string) DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', self::TENDER)->value('bid_deadline'));
        $extendedDeadline = $originalDeadline->copy()->addDay();
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'business_version' => 2, 'deadline_at' => $extendedDeadline, 'reason' => 'Synthetic extended bid window.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT, 'role_reference' => 'owner-procurement-manager',
            'command_id' => 'synthetic-submit-exact-extension',
            'command_fingerprint' => hash('sha256', 'synthetic-submit-exact-extension'), 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)
            ->update(['effective_until' => $extendedDeadline->copy()->addHour()]);
        $technical = $this->uploadBidEvidence('technical', 'exact-close-technical');
        $financial = $this->uploadBidEvidence('financial', 'exact-close-financial');

        Carbon::setTestNow($extendedDeadline);
        try {
            $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
                'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
                'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
            ], ['Idempotency-Key' => 'new-submission-at-exact-close'])
                ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_WINDOW_CLOSED');
        } finally {
            Carbon::setTestNow();
        }

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_sealed_bid_submission_rejects_a_caller_supplied_receipt_time(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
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
        $associatedData = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, self::CONTRACTOR, $envelope->draft_id, $envelope->registration_id);
        self::assertSame('synthetic financial bid', openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $associatedData));
        $wrongCompanyContext = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, 'ac000000-0000-4000-8000-000000000099', $envelope->draft_id, $envelope->registration_id);
        self::assertFalse(openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $wrongCompanyContext));
        $wrongDraftContext = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, self::CONTRACTOR, 'd0000000-0000-4000-8000-000000000099', $envelope->registration_id);
        self::assertFalse(openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $wrongDraftContext));
        $wrongRegistrationContext = TenderFinancialEnvelopeCipher::associatedData(self::TENDER, self::PROJECT, self::CONTRACTOR, $envelope->draft_id, 'r0000000-0000-4000-8000-000000000099');
        self::assertFalse(openssl_decrypt($envelope->ciphertext, 'aes-256-gcm', str_repeat('T', 32), OPENSSL_RAW_DATA, $envelope->nonce, $envelope->authentication_tag, $wrongRegistrationContext));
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
        $draftId = 'd0000000-0000-4000-8000-000000000001';
        $registrationId = 'r0000000-0000-4000-8000-000000000001';
        $first = $cipher->seal('same synthetic financial bid', self::TENDER, self::PROJECT, self::CONTRACTOR, $draftId, $registrationId);
        $second = $cipher->seal('same synthetic financial bid', self::TENDER, self::PROJECT, self::CONTRACTOR, $draftId, $registrationId);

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
            'package_version' => 1,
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
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $foreignEnvelopeId,
        ], ['Idempotency-Key' => 'sealed-bid-foreign-financial-envelope'])->assertUnprocessable()
            ->assertJsonPath('error.code', 'BID_EVIDENCE_INVALID');

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
    }

    public function test_sealed_bid_requires_acknowledgement_of_each_recipient_snapshot_addendum(): void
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
        DB::table('tender_addendum_recipients')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'package_business_version' => 1, 'company_id' => self::CONTRACTOR, 'created_at' => now(),
        ]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-blocked-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-blocked-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => $technical,
            'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'sealed-bid-needs-addendum-ack'])->assertUnprocessable()
            ->assertJsonPath('error.code', 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED')
            ->assertJsonPath('error.missing_addendum_numbers', [1])
            ->assertJsonPath('error.missing_addendum_ids', [$addendumId]);

        $this->assertDatabaseCount('tender_sealed_bids', 0);
        $this->assertDatabaseCount('outbox_messages', 2);
        $this->assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid']);
    }

    public function test_sealed_bid_submission_is_not_gated_by_addenda_outside_the_bidder_recipient_snapshot(): void
    {
        $otherCompanyId = (string) Str::uuid();
        $otherAccountId = (string) Str::uuid();
        Company::query()->create(['id' => $otherCompanyId, 'label' => 'Synthetic Addendum Recipient', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $otherAccountId, 'company_id' => $otherCompanyId, 'label' => 'Synthetic Recipient', 'status' => 'active', 'record_version' => 1]);
        DB::table('tender_registrations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => $otherCompanyId, 'representative_customer_account_id' => $otherAccountId, 'state' => 'registered',
            'business_version' => 1, 'record_version' => 1, 'command_id' => 'sealed-bid-outside-snapshot-registration',
            'command_fingerprint' => hash('sha256', 'sealed-bid-outside-snapshot-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        $addendumId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'Clarify this item.',
            'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2,
            'command_id' => 'sealed-bid-outside-snapshot-question', 'command_fingerprint' => hash('sha256', 'sealed-bid-outside-snapshot-question'),
            'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director',
            'disposition' => 'scope_change_pending', 'answer_text' => 'A shared change will be issued separately.', 'reason' => null,
            'command_id' => 'sealed-bid-outside-snapshot-response', 'command_fingerprint' => hash('sha256', 'sealed-bid-outside-snapshot-response'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1,
            'business_version' => 1, 'source_clarification_id' => $clarificationId, 'source_response_id' => $responseId,
            'source_response_version' => 1, 'issued_by_customer_account_id' => self::OWNER_ACCOUNT, 'owner_company_id' => self::OWNER,
            'command_id' => 'sealed-bid-outside-snapshot-addendum', 'command_fingerprint' => hash('sha256', 'sealed-bid-outside-snapshot-addendum'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_addendum_recipients')->insert([
            'id' => (string) Str::uuid(), 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT, 'package_business_version' => 1, 'company_id' => $otherCompanyId, 'created_at' => now(),
        ]);
        $technical = $this->uploadBidEvidence('technical', 'sealed-bid-outside-snapshot-technical');
        $financial = $this->uploadBidEvidence('financial', 'sealed-bid-outside-snapshot-financial');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial,
        ], ['Idempotency-Key' => 'sealed-bid-outside-snapshot-submit'])->assertAccepted()
            ->assertJsonPath('data.record_type', 'tender.bid');

        $this->assertDatabaseCount('tender_sealed_bids', 1);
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
        $publishInput = [
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'source_clarification_id' => $clarificationId,
            'source_response_version' => 1,
            'affected_file_version_ids' => [$changedVersion],
        ];
        $publishHeaders = ['Idempotency-Key' => 'publish-addendum-001'];
        $published = $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)->assertAccepted()
            ->assertJsonPath('data.number', 1)
            ->assertJsonPath('data.changed_file_version_ids.0', $changedVersion);
        $addendumId = (string) $published->json('data.record_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)
            ->assertOk()->assertJsonPath('data.record_id', $addendumId);
        $audit = DB::table('tender_package_audits')->where('action', 'tender.addendum.publish')
            ->where('tender_package_id', self::TENDER)->first();
        self::assertNotNull($audit);
        $originalAuditMetadata = (string) $audit->metadata;
        $tamperedAuditMetadata = json_decode($originalAuditMetadata, true, flags: JSON_THROW_ON_ERROR);
        $tamperedAuditMetadata['command_id'] = 'different-publication-command';
        DB::table('tender_package_audits')->where('id', $audit->id)->update([
            'metadata' => json_encode($tamperedAuditMetadata, JSON_THROW_ON_ERROR),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('tender_package_audits')->where('id', $audit->id)->update(['metadata' => $originalAuditMetadata]);
        $outbox = DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum')->where('aggregate_id', $addendumId)->first();
        self::assertNotNull($outbox);
        $originalPayload = (string) $outbox->payload;
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->update([
            'scope_project_id' => (string) Str::uuid(),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->update([
            'scope_project_id' => self::PROJECT,
        ]);
        $tamperedPayload = json_decode($originalPayload, true, flags: JSON_THROW_ON_ERROR);
        $tamperedPayload['payload']['evidenceRefs'][0]['sourceRef']['recordId'] = (string) Str::uuid();
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->update([
            'payload' => json_encode($tamperedPayload, JSON_THROW_ON_ERROR),
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->update(['payload' => $originalPayload]);
        DB::table('outbox_messages')->where('event_id', $outbox->event_id)->delete();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/addenda/commands:publish', $publishInput, $publishHeaders)
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        DB::table('outbox_messages')->insert((array) $outbox);
        $this->assertDatabaseHas('tender_addenda', ['tender_package_id' => self::TENDER, 'number' => 1, 'source_clarification_id' => $clarificationId]);
        $this->assertDatabaseHas('tender_addendum_file_versions', ['file_version_id' => $changedVersion]);
        self::assertSame(1, DB::table('tender_package_audits')->where('action', 'tender.addendum.publish')->where('tender_package_id', self::TENDER)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum')->where('aggregate_id', $addendumId)->count());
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
        $issuedClarificationId = (string) Str::uuid();
        $issuedResponseId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert(['id' => $issuedClarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'requester_company_id' => self::CONTRACTOR, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'source_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'question_text' => 'An already-issued scope change.', 'status' => 'scope_change_pending', 'business_version' => 2, 'record_version' => 2, 'command_id' => 'workspace-issued-scope-question', 'command_fingerprint' => hash('sha256', 'workspace-issued-scope-question'), 'asked_at' => now()->subMinutes(50), 'created_at' => now()->subMinutes(50), 'updated_at' => now()]);
        DB::table('tender_clarification_responses')->insert(['id' => $issuedResponseId, 'clarification_id' => $issuedClarificationId, 'response_version' => 1, 'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'design-project-director', 'disposition' => 'scope_change_pending', 'answer_text' => 'This response has an issued addendum.', 'reason' => null, 'command_id' => 'workspace-issued-scope-answer', 'command_fingerprint' => hash('sha256', 'workspace-issued-scope-answer'), 'answered_at' => now()->subMinutes(40), 'created_at' => now()->subMinutes(40), 'updated_at' => now()]);
        DB::table('tender_addenda')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1, 'business_version' => 1, 'source_clarification_id' => $issuedClarificationId, 'source_response_id' => $issuedResponseId, 'source_response_version' => 1, 'issued_by_customer_account_id' => self::OWNER_ACCOUNT, 'owner_company_id' => self::OWNER, 'command_id' => 'workspace-issued-addendum', 'command_fingerprint' => hash('sha256', 'workspace-issued-addendum'), 'issued_at' => now()->subMinutes(20), 'created_at' => now()->subMinutes(20), 'updated_at' => now()]);

        $owner = User::query()->findOrFail(DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_ACCOUNT)->value('user_id'));
        Passport::actingAs($owner);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/addenda/workspace')->assertOk()
            ->assertJsonPath('data.project_id', self::PROJECT)
            ->assertJsonCount(3, 'data.current_documents')
            ->assertJsonPath('data.current_documents.0.file_version_id', 'a4000000-0000-4000-8000-000000000010')
            ->assertJsonCount(1, 'data.pending_scope_changes')
            ->assertJsonPath('data.pending_scope_changes.0.clarification_id', $clarificationId)
            ->assertJsonCount(1, 'data.published_addenda')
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
            ->assertHeader('Content-Disposition')
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen($fileVersionId))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('Pragma', 'no-cache');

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

    public function test_contractor_cannot_guess_a_competitors_private_prequalification_file_version(): void
    {
        $rivalCompanyId = 'a1000000-0000-4000-8000-000000000023';
        $rivalAccountId = 'a1000000-0000-4000-8000-000000000024';
        $rivalUser = User::factory()->create();
        Company::query()->create([
            'id' => $rivalCompanyId,
            'label' => 'Synthetic Rival Contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'label' => 'Synthetic Rival Bidder',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $rivalAccountId,
            'user_id' => $rivalUser->id,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-estimator',
            'permission_ids' => ['tender.prequalification.evaluate'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER,
            'scope_contract_id' => null,
            'grant_version' => 1,
            'record_version' => 1,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addDay(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT,
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($rivalUser);
        $this->get('/api/v1/tenders/'.self::TENDER.'/prequalification/evidence/a2000000-0000-4000-8000-000000000001/download')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_EVIDENCE_NOT_FOUND');

        $this->assertDatabaseCount('controlled_file_download_audits', 0);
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

    /**
     * @return array{bid:string, technical:string, technicalBytes:string, memberId:string, cv:string, cvBytes:string, evaluatorUser:User, configurationId:string}
     */
    private function seedTechnicalAssessmentBidAndOwnerCommittee(): array
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_ACCOUNT)->update(['permission_ids' => ['tender.documents.read', 'tender.bid.submit']]);
        $technical = $this->uploadBidEvidence('technical', 'technical-assessment-file-001');
        $financial = $this->uploadBidEvidence('financial', 'technical-assessment-financial-001');
        $memberId = (string) Str::uuid();
        $cv = $this->uploadBidTeamCv($memberId, 'technical-assessment-team-cv-001');
        $bid = $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', ['expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1, 'technical_file_version_id' => $technical, 'financial_envelope_id' => $financial, 'team_members' => [['member_id' => $memberId, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager', 'cv_file_version_id' => $cv, 'cv_version' => 1]]], ['Idempotency-Key' => 'technical-assessment-bid-submit-001'])->assertAccepted()->json('data.record_id');
        $evaluatorUser = User::factory()->create();
        $evaluatorId = 'a1000000-0000-4000-8000-000000000020';
        CustomerAccount::query()->create(['id' => $evaluatorId, 'company_id' => self::OWNER, 'label' => 'Synthetic Owner Evaluator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $evaluatorId, 'user_id' => $evaluatorUser->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $evaluatorId, 'company_id' => self::OWNER, 'role_id' => 'owner-technical-evaluator', 'permission_ids' => ['tender.evaluation.score'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $configurationId = (string) Str::uuid();
        DB::table('tender_evaluation_configurations')->insert(['id' => $configurationId, 'tender_package_id' => self::TENDER, 'business_version' => 1, 'package_business_version' => 1, 'amendment_allowed' => false, 'criteria_addendum_id' => null, 'command_id' => 'technical-assessment-config-001', 'command_fingerprint' => hash('sha256', 'technical-assessment-config-001'), 'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now()]);
        foreach ([['technical-capacity', 60], ['technical-safety', 40]] as [$key, $weight]) {
            DB::table('tender_evaluation_criteria')->insert(['id' => (string) Str::uuid(), 'configuration_id' => $configurationId, 'criterion_key' => $key, 'category' => 'technical', 'label' => $key, 'weight' => $weight, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true, 'created_at' => now()]);
        }
        DB::table('tender_evaluation_committee_members')->insert(['id' => (string) Str::uuid(), 'configuration_id' => $configurationId, 'customer_account_id' => $evaluatorId, 'role_reference' => 'owner-technical-evaluator', 'created_at' => now()]);

        $technicalBytes = $this->uploadedBidEvidenceBytes[$technical];
        $cvBytes = $this->uploadedBidEvidenceBytes[$cv];

        return compact('bid', 'technical', 'technicalBytes', 'memberId', 'cv', 'cvBytes', 'evaluatorUser', 'configurationId');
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

    private function uploadBidEvidence(string $envelope, string $commandId, ?string $bidId = null): string
    {
        $bytes = 'private '.$envelope.' bid evidence';
        $response = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => $envelope,
            ...($bidId === null ? [] : ['bid_id' => $bidId]),
            'file' => UploadedFile::fake()->createWithContent($envelope.'.pdf', $bytes),
        ], ['Idempotency-Key' => $commandId])->assertCreated();

        $fileVersionId = $response->json($envelope === 'financial' ? 'data.financial_envelope_id' : 'data.file_version_id');
        $this->uploadedBidEvidenceBytes[$fileVersionId] = $bytes;

        return $fileVersionId;
    }

    private function installUnstatableTenderObjectStore(): void
    {
        if (! in_array('unstatable-tender-private-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-tender-private-evidence', UnstatableTenderPrivateEvidenceStream::class);
        }

        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-tender-private-evidence://private', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
    }

    private function uploadBidTeamCv(string $memberId, string $commandId): string
    {
        $bytes = 'Synthetic CV evidence.';
        $fileVersionId = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'team_cv', 'member_id' => $memberId, 'name' => 'Synthetic Site Manager', 'role' => 'Site Manager',
            'file' => UploadedFile::fake()->createWithContent('synthetic-cv.pdf', $bytes),
        ], ['Idempotency-Key' => $commandId])->assertCreated()->json('data.cv_file_version_id');
        $this->uploadedBidEvidenceBytes[$fileVersionId] = $bytes;

        return $fileVersionId;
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

final class UnstatableTenderPrivateEvidenceStream
{
    public mixed $context;

    public static int $closeCount = 0;

    private int $position = 0;

    private string $bytes = 'private unstatable Tender evidence bytes';

    public function stream_open(string $path, string $mode, int $options, ?string &$openedPath): bool
    {
        return true;
    }

    public function stream_read(int $count): string
    {
        $chunk = substr($this->bytes, $this->position, $count);
        $this->position += strlen($chunk);

        return $chunk;
    }

    public function stream_eof(): bool
    {
        return $this->position >= strlen($this->bytes);
    }

    public function stream_tell(): int
    {
        return $this->position;
    }

    public function stream_stat(): array|false
    {
        return false;
    }

    public function url_stat(string $path, int $flags): array|false
    {
        return false;
    }

    public function stream_close(): void
    {
        self::$closeCount++;
    }
}
