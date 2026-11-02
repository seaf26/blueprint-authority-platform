<?php

namespace Tests\Feature\Tender;

use App\Modules\Tender\Contracts\TenderClarificationEmailGateway;
use App\Modules\Tender\Contracts\TenderClarificationMessage;

require_once __DIR__.'/TenderBidderClarificationTest.php';

final class TenderClarificationEmailDispatchTest extends TenderBidderClarificationTestCase
{
    public function test_queues_exactly_one_fake_transport_dispatch_only_after_confirmed_recipient_and_content(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(false), ['Idempotency-Key' => 'committee-dispatch-unconfirmed-001'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('tender_bidder_clarification_requests', 0);

        $sent = [];
        $this->app->bind(TenderClarificationEmailGateway::class, function () use (&$sent): TenderClarificationEmailGateway {
            return new class(static function (TenderClarificationMessage $message) use (&$sent): void {
                $sent[] = ['recipient' => $message->recipient, 'content' => $message->content, 'correlation_token' => $message->correlationToken];
            }) implements TenderClarificationEmailGateway
            {

                private \Closure $record;

                public function __construct(\Closure $record)
                {
                    $this->record = $record;
                }

                public function queue(TenderClarificationMessage $message): void
                {
                    ($this->record)($message);
                }
            };
        });

        $response = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/committee-clarifications', $this->payload(), ['Idempotency-Key' => 'committee-dispatch-confirmed-001'])
            ->assertAccepted();
        self::assertCount(1, $sent);
        self::assertSame('bidder@example.test', $sent[0]['recipient']);
        self::assertSame('Please clarify the proposed construction sequence.', $sent[0]['content']);
        self::assertSame($response->json('data.correlation_token'), $sent[0]['correlation_token']);
    }
}
