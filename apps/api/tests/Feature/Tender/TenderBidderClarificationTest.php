<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

abstract class TenderBidderClarificationTestCase extends TestCase
{
    use RefreshDatabase;

    protected const OWNER = 'b4000000-0000-4000-8000-000000000001';

    protected const BIDDER = 'b4000000-0000-4000-8000-000000000002';

    protected const PROJECT = 'b4000000-0000-4000-8000-000000000003';

    protected const TENDER = 'b4000000-0000-4000-8000-000000000004';

    protected const PROCUREMENT = 'b4000000-0000-4000-8000-000000000005';

    protected const BIDDER_ACCOUNT = 'b4000000-0000-4000-8000-000000000006';

    protected const BID = 'b4000000-0000-4000-8000-000000000007';

    protected const REGISTRATION = 'b4000000-0000-4000-8000-000000000008';

    protected User $procurement;

    protected User $bidder;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::BIDDER, 'label' => 'Synthetic Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->procurement = User::factory()->create(['email' => 'procurement@example.test']);
        $this->bidder = User::factory()->create(['email' => 'bidder@example.test']);
        $this->account(self::PROCUREMENT, self::OWNER, $this->procurement, 'Synthetic Procurement');
        $this->account(self::BIDDER_ACCOUNT, self::BIDDER, $this->bidder, 'Synthetic Bidder Contact');
        Project::query()->create(['id' => self::PROJECT, 'label' => 'Synthetic Clarification Project', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $this->procurement->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:committee-clarification:v1']]);
        DB::table('tender_packages')->insert(['id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'package_number' => 'TND-CLARIFICATION-SYNTHETIC', 'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published', 'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::PROCUREMENT, 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'seed-committee-clarification-tender', 'command_fingerprint' => hash('sha256', 'seed-committee-clarification-tender'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_registrations')->insert(['id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER, 'representative_customer_account_id' => self::BIDDER_ACCOUNT, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1, 'command_id' => 'seed-committee-clarification-registration', 'command_fingerprint' => hash('sha256', 'seed-committee-clarification-registration'), 'created_at' => now(), 'updated_at' => now()]);
        $attemptId = (string) Str::uuid();
        DB::table('tender_prequalification_attempts')->insert(['id' => $attemptId, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION, 'company_id' => self::BIDDER, 'attempt_number' => 1, 'status' => 'submitted', 'package_business_version' => 1, 'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::BIDDER_ACCOUNT, 'evidence_pins' => '[]', 'submitted_at' => now(), 'command_id' => 'seed-committee-clarification-pass', 'command_fingerprint' => hash('sha256', 'seed-committee-clarification-pass'), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_prequalification_decisions')->insert(['id' => (string) Str::uuid(), 'attempt_id' => $attemptId, 'criteria_id' => (string) Str::uuid(), 'criteria_version' => 1, 'decision' => 'Pass', 'score' => 1, 'reason' => null, 'evaluator_customer_account_id' => self::PROCUREMENT, 'evaluated_at' => now(), 'command_id' => 'seed-committee-clarification-decision', 'command_fingerprint' => hash('sha256', 'seed-committee-clarification-decision'), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_sealed_bids')->insert(['id' => self::BID, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER, 'registration_id' => self::REGISTRATION, 'submitted_by_customer_account_id' => self::BIDDER_ACCOUNT, 'package_business_version' => 1, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now(), 'command_id' => 'seed-committee-clarification-bid', 'command_fingerprint' => hash('sha256', 'seed-committee-clarification-bid'), 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => self::PROCUREMENT, 'company_id' => self::OWNER, 'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.clarification.request'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => self::PROCUREMENT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->procurement);
    }

    /** @return array<string,mixed> */
    protected function payload(bool $confirmed = true): array
    {
        return ['expected_concurrency_version' => 1, 'business_version' => 1, 'bid_version' => 1, 'recipient' => 'bidder@example.test', 'content' => 'Please clarify the proposed construction sequence.', 'confirm_dispatch' => $confirmed, 'response_deadline' => now()->addDays(2)->toIso8601String()];
    }

    private function account(string $accountId, string $companyId, User $user, string $label): void
    {
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
    }
}

final class TenderBidderClarificationTest extends TenderBidderClarificationTestCase
{
    public function test_committee_request_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->procurement->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PROCUREMENT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(), ['Idempotency-Key' => 'identity-loss-committee-request-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during the committee command transaction.');
        $this->assertDatabaseCount('tender_bidder_clarification_requests', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_bidder_response_denies_if_login_identity_disappears_inside_transaction(): void
    {
        $requestId = $this->createRequestAndActAsBidder('identity-loss-response-request-001');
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
            DB::table('customer_account_login_identities')->where('customer_account_id', self::BIDDER_ACCOUNT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload(), ['Idempotency-Key' => 'identity-loss-committee-response-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Bidder login mapping during the response transaction.');
        $this->assertDatabaseCount('tender_bidder_clarification_responses', 0);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
    }

    public function test_requires_explicit_confirmation_for_one_eligible_bidder_and_records_the_reviewed_request(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(false), ['Idempotency-Key' => 'committee-clarification-unconfirmed-001'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('tender_bidder_clarification_requests', 0);
        $this->assertDatabaseCount('outbox_messages', 0);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(), ['Idempotency-Key' => 'committee-clarification-confirmed-001'])
            ->assertAccepted()
            ->assertJsonPath('data.recipient', 'bidder@example.test')
            ->assertJsonPath('data.content', 'Please clarify the proposed construction sequence.')
            ->assertJsonPath('data.bid_id', self::BID)
            ->assertJsonPath('data.bid_version', 1);

        $this->assertDatabaseHas('tender_bidder_clarification_requests', ['tender_package_id' => self::TENDER, 'sealed_bid_id' => self::BID, 'recipient' => 'bidder@example.test', 'content' => 'Please clarify the proposed construction sequence.']);
        $actualDeadline = Carbon::parse(DB::table('tender_bidder_clarification_requests')->value('response_deadline'));
        $this->assertLessThanOrEqual(2, abs($actualDeadline->diffInSeconds(now()->addDays(2))));
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.bidder-clarification.request', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.bidder-clarification']);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/history')
            ->assertOk()
            ->assertJsonPath('data.0.bid_id', self::BID)
            ->assertJsonPath('data.0.recipient', 'bidder@example.test')
            ->assertJsonMissingPath('data.0.correlation_token');
    }

    public function test_authenticated_bidder_can_append_a_response_to_its_exact_committee_request(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-response-request-001');
        $payload = $this->portalResponsePayload();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $payload, ['Idempotency-Key' => 'committee-portal-response-001'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.request_id', $requestId)
            ->assertJsonPath('data.tender_id', self::TENDER)
            ->assertJsonPath('data.bid_id', self::BID);

        $this->assertDatabaseHas('tender_bidder_clarification_responses', [
            'request_id' => $requestId,
            'tender_package_id' => self::TENDER,
            'sealed_bid_id' => self::BID,
            'bidder_company_id' => self::BIDDER,
            'responder_customer_account_id' => self::BIDDER_ACCOUNT,
            'response_text' => $payload['response_text'],
            'package_business_version' => 1,
            'bid_business_version' => 1,
            'response_number' => 1,
        ]);
        $this->assertDatabaseHas('tender_package_audits', [
            'action' => 'tender.bidder-clarification.portal-response.submit',
            'tender_package_id' => self::TENDER,
            'company_id' => self::BIDDER,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'workflow.transition.committed',
            'aggregate_type' => 'tender.bidder-clarification.response',
        ]);
        $outboxPayload = DB::table('outbox_messages')->where('aggregate_type', 'tender.bidder-clarification.response')->value('payload');
        $this->assertStringNotContainsString($payload['response_text'], (string) $outboxPayload);
    }

    public function test_bidder_can_read_only_its_own_committee_requests_without_private_dispatch_fields(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-read-request-001');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload(), ['Idempotency-Key' => 'committee-portal-read-response-001'])
            ->assertCreated();

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/mine')
            ->assertOk()
            ->assertJsonPath('data.0.request_id', $requestId)
            ->assertJsonPath('data.0.content', 'Please clarify the proposed construction sequence.')
            ->assertJsonPath('data.0.responses.0.response_text', $this->portalResponsePayload()['response_text'])
            ->assertJsonPath('meta.correlation_id', fn ($value) => is_string($value) && Str::isUuid($value))
            ->assertJsonPath('meta.data_as_of', fn ($value) => is_string($value) && strtotime($value) !== false)
            ->assertJsonMissingPath('data.0.correlation_token')
            ->assertJsonMissingPath('data.0.recipient');
    }

    public function test_bidder_cannot_read_another_company_committee_requests(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-read-request-002');
        $otherCompanyId = 'b4000000-0000-4000-8000-000000000012';
        $otherAccountId = 'b4000000-0000-4000-8000-000000000013';
        $otherUser = User::factory()->create(['email' => 'other-reader@example.test']);
        Company::query()->create(['id' => $otherCompanyId, 'label' => 'Other Synthetic Reader', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->account($otherAccountId, $otherCompanyId, $otherUser, 'Other Synthetic Reader');
        $this->grantBidderClarificationReply($otherAccountId, $otherCompanyId);
        Passport::actingAs($otherUser);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/mine')
            ->assertOk()
            ->assertJsonPath('data', [])
            ->assertJsonPath('meta.correlation_id', fn ($value) => is_string($value) && Str::isUuid($value))
            ->assertJsonPath('meta.data_as_of', fn ($value) => is_string($value) && strtotime($value) !== false);
    }

    public function test_portal_response_replay_is_idempotent_and_key_reuse_with_changed_text_conflicts(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-response-request-002');
        $payload = $this->portalResponsePayload();
        $headers = ['Idempotency-Key' => 'committee-portal-response-replay-001'];

        $first = $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $payload, $headers)
            ->assertCreated();
        $responseId = $first->json('data.response_id');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $payload, $headers)
            ->assertOk()
            ->assertJsonPath('data.response_id', $responseId);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', [...$payload, 'response_text' => 'Changed answer.'], $headers)
            ->assertConflict();

        $this->assertDatabaseCount('tender_bidder_clarification_responses', 1);
    }

    public function test_portal_response_rejects_another_company_and_expired_request_deadline(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-response-request-003');
        $otherCompanyId = 'b4000000-0000-4000-8000-000000000010';
        $otherAccountId = 'b4000000-0000-4000-8000-000000000011';
        $otherUser = User::factory()->create(['email' => 'other-bidder@example.test']);
        Company::query()->create(['id' => $otherCompanyId, 'label' => 'Other Synthetic Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->account($otherAccountId, $otherCompanyId, $otherUser, 'Other Bidder Contact');
        $this->grantBidderClarificationReply($otherAccountId, $otherCompanyId);
        Passport::actingAs($otherUser);

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload(), ['Idempotency-Key' => 'committee-portal-response-wrong-company'])
            ->assertNotFound();
        Passport::actingAs($this->bidder);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload(), ['Idempotency-Key' => 'committee-portal-response-correct-company'])
            ->assertCreated();

        $requestId = $this->createRequestAndActAsBidder('committee-portal-response-request-004', now()->addMinute()->toIso8601String());
        $this->travelTo(now()->addMinutes(2));

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload(), ['Idempotency-Key' => 'committee-portal-response-expired'])
            ->assertConflict();
    }

    public function test_portal_response_rejects_client_supplied_bidder_identity(): void
    {
        $requestId = $this->createRequestAndActAsBidder('committee-portal-response-request-005');

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/committee-clarifications/'.$requestId.'/responses', $this->portalResponsePayload() + ['bidder_company_id' => self::OWNER], ['Idempotency-Key' => 'committee-portal-response-spoofed-company'])
            ->assertUnprocessable();

        $this->assertDatabaseCount('tender_bidder_clarification_responses', 0);
    }

    /** @return array<string,mixed> */
    protected function portalResponsePayload(): array
    {
        return ['response_text' => 'The proposed sequence starts with temporary traffic control.'];
    }

    protected function createRequestAndActAsBidder(string $commandId, ?string $responseDeadline = null): string
    {
        Passport::actingAs($this->procurement);
        $payload = $this->payload();
        if ($responseDeadline !== null) {
            $payload['response_deadline'] = $responseDeadline;
        }
        $request = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $payload, ['Idempotency-Key' => $commandId])
            ->assertAccepted();
        $this->grantBidderClarificationReply(self::BIDDER_ACCOUNT, self::BIDDER);
        Passport::actingAs($this->bidder);

        return $request->json('data.request_id');
    }

    private function grantBidderClarificationReply(string $accountId, string $companyId): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => 'contractor-estimator',
            'permission_ids' => ['tender.clarification.submit'],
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
            'grantor_customer_account_id' => $accountId,
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function account(string $accountId, string $companyId, User $user, string $label): void
    {
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
    }
}
