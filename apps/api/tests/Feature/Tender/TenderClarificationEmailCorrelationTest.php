<?php

namespace Tests\Feature\Tender;

use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use App\Modules\Tender\Services\IngestTenderClarificationEmailReply;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;

require_once __DIR__.'/TenderBidderClarificationTest.php';

final class TenderClarificationEmailCorrelationTest extends TenderBidderClarificationTestCase
{
    public function test_ambiguous_quarantine_is_audited_and_published_without_invented_tender_or_request_scope(): void
    {
        $facts = ['provider_message_id' => 'fake-provider-message-ambiguous', 'sender' => 'bidder@example.test', 'correlation_token' => str_repeat('b', 32), 'payload' => ['content' => 'Synthetic ambiguous reply.'], 'reason' => 'ambiguous-correlation'];
        $repository = $this->app->make(TenderBidderClarificationRepository::class);
        $result = DB::transaction(fn (): array => $repository->quarantineReply($facts));

        self::assertSame(['status' => 'quarantined', 'reason' => 'ambiguous-correlation'], $result);
        $reply = DB::table('tender_bidder_clarification_email_replies')->where('provider_message_id', $facts['provider_message_id'])->first();
        $quarantine = DB::table('tender_bidder_clarification_quarantines')->where('email_reply_id', $reply->id)->first();
        $audit = DB::table('tender_bidder_clarification_quarantine_audits')->where('quarantine_id', $quarantine->id)->first();
        $metadata = json_decode($audit->metadata, true, 512, JSON_THROW_ON_ERROR);

        self::assertSame('ambiguous', $metadata['matchStatus']);
        self::assertSame('ambiguous-correlation', $metadata['reason']);
        self::assertArrayNotHasKey('tenderId', $metadata);
        self::assertArrayNotHasKey('requestId', $metadata);
        self::assertDatabaseHas('outbox_messages', ['aggregate_id' => $quarantine->id, 'event_id' => $audit->event_id]);
    }

    public function test_quarantine_state_audit_and_outbox_rollback_together(): void
    {
        $facts = ['provider_message_id' => 'fake-provider-message-rollback', 'sender' => 'bidder@example.test', 'correlation_token' => str_repeat('c', 32), 'payload' => ['content' => 'Synthetic rollback reply.'], 'reason' => 'unknown-correlation'];
        $repository = $this->app->make(TenderBidderClarificationRepository::class);
        $rolledBack = false;

        try {
            DB::transaction(function () use ($repository, $facts): void {
                $repository->quarantineReply($facts);
                throw new \RuntimeException('Force transaction rollback after quarantine writes.');
            });
        } catch (\RuntimeException) {
            $rolledBack = true;
        }

        self::assertTrue($rolledBack);
        $this->assertDatabaseMissing('tender_bidder_clarification_email_replies', ['provider_message_id' => $facts['provider_message_id']]);
        $this->assertDatabaseCount('tender_bidder_clarification_quarantines', 0);
        $this->assertDatabaseCount('tender_bidder_clarification_quarantine_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_unauthenticated_and_authenticated_http_callers_cannot_submit_a_claimed_bidder_sender(): void
    {
        $payload = ['provider_message_id' => 'fake-provider-message-http', 'sender' => 'bidder@example.test', 'correlation_token' => str_repeat('a', 32), 'payload' => ['content' => 'Synthetic claimed-bidder reply.']];

        $this->app['auth']->forgetGuards();
        $this->postJson('/api/v1/tender-clarification-email-replies', $payload)
            ->assertNotFound();

        Passport::actingAs($this->procurement);
        $this->postJson('/api/v1/tender-clarification-email-replies', $payload)
            ->assertNotFound();

        $this->assertDatabaseCount('tender_bidder_clarification_email_replies', 0);
        $this->assertDatabaseCount('tender_bidder_clarification_quarantines', 0);
    }

    public function test_internal_correlation_service_associates_and_quarantines_synthetic_replies(): void
    {
        $request = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(), ['Idempotency-Key' => 'committee-correlation-request-001'])
            ->assertAccepted();
        $token = $request->json('data.correlation_token');

        $service = $this->app->make(IngestTenderClarificationEmailReply::class);
        self::assertSame(['status' => 'associated', 'tender_id' => self::TENDER, 'bid_id' => self::BID, 'request_id' => $request->json('data.request_id')], $service->execute('fake-provider-message-001', 'bidder@example.test', $token, ['content' => 'Synthetic internal reply.']));
        $this->assertDatabaseHas('tender_bidder_clarification_email_replies', ['provider_message_id' => 'fake-provider-message-001', 'status' => 'associated']);

        self::assertSame(['status' => 'replayed'], $service->execute('fake-provider-message-001', 'wrong@example.test', $token, ['content' => 'Duplicate must not mutate association.']));
        $this->assertDatabaseCount('tender_bidder_clarification_email_replies', 1);

        foreach ([['provider_message_id' => 'fake-provider-message-unknown', 'sender' => 'bidder@example.test', 'correlation_token' => str_repeat('a', 32)], ['provider_message_id' => 'fake-provider-message-mismatch', 'sender' => 'wrong@example.test', 'correlation_token' => $token]] as $message) {
            self::assertSame(['status' => 'quarantined', 'reason' => $message['correlation_token'] === $token ? 'sender-mismatch' : 'unknown-correlation'], $service->execute($message['provider_message_id'], $message['sender'], $message['correlation_token'], ['content' => 'Untrusted internal synthetic reply.']));
        }
        $this->assertDatabaseCount('tender_bidder_clarification_quarantines', 2);
        $this->assertDatabaseCount('outbox_messages', 4);

        $quarantinedReply = DB::table('tender_bidder_clarification_email_replies')->where('provider_message_id', 'fake-provider-message-unknown')->first();
        $quarantine = DB::table('tender_bidder_clarification_quarantines')->where('email_reply_id', $quarantinedReply->id)->first();
        $audit = DB::table('tender_bidder_clarification_quarantine_audits')->where('quarantine_id', $quarantine->id)->first();
        $metadata = json_decode($audit->metadata, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($quarantine->id, $metadata['quarantineId']);
        self::assertSame('fake-provider-message-unknown', $metadata['sourceMessageId']);
        self::assertSame(hash('sha256', json_encode(['provider_message_id' => 'fake-provider-message-unknown', 'sender' => 'bidder@example.test', 'correlation_token' => str_repeat('a', 32), 'payload' => ['content' => 'Untrusted internal synthetic reply.']], JSON_THROW_ON_ERROR)), $metadata['sourceMessageDigest']);
        self::assertSame('unmatched', $metadata['matchStatus']);
        self::assertSame('unknown-correlation', $metadata['reason']);
        self::assertArrayNotHasKey('tenderId', $metadata);
        self::assertArrayNotHasKey('requestId', $metadata);
        self::assertStringNotContainsString('Untrusted internal synthetic reply.', $audit->metadata);

        $outbox = DB::table('outbox_messages')->where('aggregate_id', $quarantine->id)->first();
        self::assertNotNull($outbox);
        self::assertSame($audit->event_id, $outbox->event_id);
        self::assertStringNotContainsString('Untrusted internal synthetic reply.', $outbox->payload);

        $mismatchedReply = DB::table('tender_bidder_clarification_email_replies')->where('provider_message_id', 'fake-provider-message-mismatch')->first();
        $mismatchQuarantine = DB::table('tender_bidder_clarification_quarantines')->where('email_reply_id', $mismatchedReply->id)->first();
        $mismatchAudit = DB::table('tender_bidder_clarification_quarantine_audits')->where('quarantine_id', $mismatchQuarantine->id)->first();
        $mismatchMetadata = json_decode($mismatchAudit->metadata, true, 512, JSON_THROW_ON_ERROR);
        $knownRequestId = DB::table('tender_bidder_clarification_requests')->where('correlation_token', $token)->value('id');
        self::assertSame('mismatch', $mismatchMetadata['matchStatus']);
        self::assertSame('sender-mismatch', $mismatchMetadata['reason']);
        self::assertSame(self::TENDER, $mismatchMetadata['tenderId']);
        self::assertSame($knownRequestId, $mismatchMetadata['requestId']);

        self::assertSame(['status' => 'replayed'], $service->execute('fake-provider-message-unknown', 'bidder@example.test', str_repeat('a', 32), ['content' => 'Changed replay body.']));
        $this->assertDatabaseCount('tender_bidder_clarification_quarantine_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 4);
    }
}
