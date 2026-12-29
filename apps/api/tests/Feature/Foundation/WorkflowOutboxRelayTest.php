<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowOutboxEventBus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class WorkflowOutboxRelayTest extends TestCase
{
    use RefreshDatabase;

    public function test_relay_publishes_each_pending_outbox_event_once_with_a_stable_event_id(): void
    {
        $published = [];
        Event::listen(WorkflowOutboxMessagePublished::class, static function (WorkflowOutboxMessagePublished $event) use (&$published): void {
            $published[] = $event;
        });
        $id = $this->insertMessage('event-outbox-relay-001');

        self::assertSame(0, Artisan::call('outbox:relay'));
        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNotNull($message->published_at);
        self::assertSame(1, (int) $message->attempts);
        self::assertCount(1, $published);
        self::assertSame('event-outbox-relay-001', $published[0]->eventId);
        self::assertSame('workflow.transition.committed', $published[0]->eventType);

        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertCount(1, $published);
    }

    /** @return array<string,array{string,int,string,array<string,mixed>}> */
    public static function eventsNobodyIsWaitingFor(): array
    {
        $transition = ['payload' => ['kind' => 'workflow-transition', 'transition' => 'site.rfi.assign']];
        $notice = static fn (string $action): array => ['payload' => ['kind' => 'workflow-notification', 'requiredAction' => $action]];

        return [
            'site record' => ['workflow.transition.committed', 2, 'site.rfi', $transition],
            'role given' => ['identity.access-grant.issued', 1, 'identity.scoped-access-grant', []],
            'contract draft' => ['contracts.draft.saved', 1, 'contract', []],
            'letter of award' => ['tender.loa.issued', 1, 'tender', []],
            'type added later' => ['stock.delivery.received', 1, 'stock.delivery', []],
            'comment to answer' => ['workflow.notification.requested', 2, 'design.comment', $notice('design.respond-comment')],
            'comment to check' => ['workflow.notification.requested', 2, 'design.comment', $notice('design.verify-comment')],
            'drawing sent back' => ['workflow.notification.requested', 2, 'design.drawing-revision', $notice('design.revise-rejected-drawing')],
            'drawing for the CEO' => ['workflow.notification.requested', 2, 'design.drawing-revision', $notice('design.ceo-decision')],
            'transmittal sent' => ['workflow.notification.requested', 2, 'design.transmittal', $notice('design.review-transmittal')],
        ];
    }

    /** @param array<string,mixed> $payload */
    #[DataProvider('eventsNobodyIsWaitingFor')]
    public function test_an_event_nobody_is_waiting_for_is_settled_once_without_an_error_or_a_notice(string $type, int $version, string $aggregate, array $payload): void
    {
        Log::spy();
        $id = $this->insertEvent($type, $version, $aggregate, $payload);

        self::assertSame(0, Artisan::call('outbox:relay'));
        $this->travel(2)->hours();
        self::assertSame(0, Artisan::call('outbox:relay'));

        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNotNull($message->published_at);
        self::assertNull($message->last_error);
        self::assertSame(1, (int) $message->attempts);
        self::assertDatabaseCount('site_notifications', 0);
        self::assertDatabaseCount('project_notifications', 0);
        Log::shouldNotHaveReceived('error');
    }

    public function test_an_event_stuck_by_the_old_relay_is_settled_without_a_late_notice(): void
    {
        $id = $this->insertEvent('workflow.notification.requested', 2, 'design.drawing-revision', ['payload' => ['requiredAction' => 'design.ceo-decision']]);
        DB::table('outbox_messages')->where('id', $id)->update([
            'attempts' => 302, 'last_error' => 'Internal event handoff failed.', 'available_at' => now()->subMinute(), 'created_at' => now()->subDays(20),
        ]);

        self::assertSame(0, Artisan::call('outbox:relay'));

        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNotNull($message->published_at);
        self::assertNull($message->last_error);
        self::assertDatabaseCount('project_notifications', 0);
        self::assertDatabaseCount('site_notifications', 0);
    }

    /** @return array<string,array{string,int,string,array<string,mixed>}> */
    public static function eventsThatNeedAReceiver(): array
    {
        return [
            'message to a person, unknown type' => ['communications.sms.requested', 1, 'site.rfi', []],
            'project notice, unknown source' => ['communications.project-notification.requested', 1, 'site.rfi', ['project_notification' => ['source_type' => 'site.something-new']]],
            'site notice, newer version' => ['communications.in-app.requested', 2, 'site.rfi', []],
            'design notice, unknown action' => ['workflow.notification.requested', 2, 'design.drawing', ['payload' => ['requiredAction' => 'design.something-new']]],
            'design notice, no action' => ['workflow.notification.requested', 2, 'design.drawing', []],
            'penalty source, newer version' => ['site.inspection.consultant-breach.recorded', 2, 'site.consultant-sla-breach', []],
            'drawing penalty source, newer version' => ['site.drawing.negative-review-candidate.recorded', 2, 'site.contractor-drawing', []],
            'NCR penalty source, newer version' => ['site.ncr.response-deadline-candidate.recorded', 2, 'site.ncr', []],
            'programme penalty source, newer version' => ['contracts.programme.milestone-date-variance.recorded', 2, 'contract', []],
        ];
    }

    /** @param array<string,mixed> $payload */
    #[DataProvider('eventsThatNeedAReceiver')]
    public function test_an_event_that_needs_a_receiver_but_has_none_stays_pending_and_is_reported(string $type, int $version, string $aggregate, array $payload): void
    {
        Log::spy();
        $id = $this->insertEvent($type, $version, $aggregate, $payload);

        self::assertSame(1, Artisan::call('outbox:relay'));

        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNull($message->published_at);
        self::assertSame('Internal event handoff failed.', $message->last_error);
        self::assertSame(1, (int) $message->attempts);
        self::assertTrue(now()->lt($message->available_at));
        Log::shouldHaveReceived('error')->once()->withArgs(static fn (string $text, array $context): bool => $context['event_type'] === $type && $context['attempt'] === 1);
    }

    public function test_a_real_consumer_failure_is_reported_retried_and_does_not_hold_back_other_events(): void
    {
        Log::spy();
        // Accepted by the penalties consumer, which refuses its broken contents.
        $broken = $this->insertEvent('site.inspection.consultant-breach.recorded', 1, 'site.consultant-sla-breach', ['secret' => 'do-not-log-this']);
        $record = $this->insertMessage('event-outbox-relay-006');

        self::assertSame(1, Artisan::call('outbox:relay'));
        self::assertNotNull(DB::table('outbox_messages')->where('id', $record)->value('published_at'));
        $this->travel(31)->seconds();
        self::assertSame(1, Artisan::call('outbox:relay'));

        $message = DB::table('outbox_messages')->where('id', $broken)->first();
        self::assertNull($message->published_at);
        self::assertSame(2, (int) $message->attempts);
        self::assertSame('Internal event handoff failed.', $message->last_error);
        self::assertDatabaseCount('penalty_candidate_source_events', 0);
        Log::shouldHaveReceived('error')->twice()->withArgs(static fn (string $text, array $context): bool => $context['event_type'] === 'site.inspection.consultant-breach.recorded'
            && $context['exception'] === \UnexpectedValueException::class
            && ! str_contains($text.json_encode($context), 'do-not-log-this')
            && ! str_contains(json_encode($context), 'does not match'));
    }

    public function test_explicit_in_app_delivery_records_a_fail_closed_attempt_and_deduplicates_the_event_receipt(): void
    {
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $id,
            'event_id' => $eventId,
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => (string) Str::uuid(),
            'scope_company_id' => (string) Str::uuid(),
            'scope_project_id' => (string) Str::uuid(),
            'payload' => json_encode(['in_app_notification' => ['recipient_account_id' => (string) Str::uuid()]], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertDatabaseHas('outbox_messages', ['id' => $id]);
        self::assertNotNull(DB::table('outbox_messages')->where('id', $id)->value('published_at'));
        self::assertDatabaseHas('workflow_event_inbox', ['consumer_id' => 'site.in-app-notification.v1', 'event_id' => $eventId]);
        self::assertDatabaseHas('in_app_notification_delivery_attempts', ['event_id' => $eventId, 'attempt_number' => 1, 'outcome' => 'failed', 'failure_code' => 'invalid-intent']);
        self::assertDatabaseCount('site_notifications', 0);

        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertDatabaseCount('workflow_event_inbox', 1);
        self::assertDatabaseCount('in_app_notification_delivery_attempts', 1);
    }

    public function test_guessed_or_stale_generic_notice_source_is_suppressed_without_materializing_or_mutating_a_notice(): void
    {
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $projectId = (string) Str::uuid();
        $contractId = (string) Str::uuid();
        $sourceId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $id,
            'event_id' => $eventId,
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => $sourceId,
            'scope_company_id' => (string) Str::uuid(),
            'scope_project_id' => $projectId,
            'payload' => json_encode(['in_app_notification' => [
                'source_event_key' => (string) Str::uuid(),
                'recipient_account_id' => (string) Str::uuid(),
                'project_id' => $projectId,
                'contract_id' => $contractId,
                'contract_business_version' => 1,
                'source' => ['record_type' => 'site.rfi', 'record_id' => $sourceId, 'business_version' => 1],
                'category' => 'assigned',
                'title' => 'RFI assigned',
                'target_path' => "/dashboard/site?projectId={$projectId}&contractId={$contractId}",
                'required_permission_id' => 'site.rfi.receive',
                'requires_execution_appointment' => true,
                'discipline' => 'Structural',
                'record_state' => 'routed',
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertDatabaseHas('in_app_notification_delivery_attempts', ['event_id' => $eventId, 'outcome' => 'suppressed', 'failure_code' => 'current-authority-unavailable']);
        self::assertDatabaseCount('site_notifications', 0);
        self::assertDatabaseMissing('site_notifications', ['source_record_id' => $sourceId]);
    }

    public function test_rolled_back_outbox_insert_is_invisible_to_the_relay(): void
    {
        $published = [];
        Event::listen(WorkflowOutboxMessagePublished::class, static function (WorkflowOutboxMessagePublished $event) use (&$published): void {
            $published[] = $event;
        });
        try {
            DB::transaction(function (): void {
                $this->insertMessage('event-outbox-relay-rollback');
                throw new \RuntimeException('roll back producer transaction');
            });
        } catch (\RuntimeException) {
            // Expected rollback for the producer/worker atomicity check.
        }

        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertCount(0, $published);
        self::assertDatabaseMissing('outbox_messages', ['event_id' => 'event-outbox-relay-rollback']);
    }

    public function test_relay_releases_failed_handoff_for_retry_without_persisting_exception_details(): void
    {
        $this->app->instance(WorkflowOutboxEventBus::class, new class implements WorkflowOutboxEventBus
        {
            public function publish(WorkflowOutboxMessagePublished $event): void
            {
                throw new \RuntimeException('sensitive provider response secret-value');
            }
        });
        $id = $this->insertMessage('event-outbox-relay-002');

        self::assertSame(1, Artisan::call('outbox:relay'));
        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNull($message->published_at);
        self::assertSame(1, (int) $message->attempts);
        self::assertSame('Internal event handoff failed.', $message->last_error);
        self::assertNotNull($message->available_at);
        self::assertNull($message->claim_token);
        self::assertNull($message->claimed_until);
    }

    public function test_relay_retries_after_backoff_and_reclaims_an_expired_worker_lease(): void
    {
        $bus = new class implements WorkflowOutboxEventBus
        {
            public int $attempts = 0;

            public function publish(WorkflowOutboxMessagePublished $event): void
            {
                $this->attempts++;
                if ($this->attempts === 1) {
                    throw new \RuntimeException('temporary handoff failure');
                }
            }
        };
        $this->app->instance(WorkflowOutboxEventBus::class, $bus);
        $id = $this->insertMessage('event-outbox-relay-003');

        self::assertSame(1, Artisan::call('outbox:relay'));
        $this->travel(31)->seconds();
        self::assertSame(0, Artisan::call('outbox:relay'));
        self::assertSame(2, $bus->attempts);

        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNotNull($message->published_at);
        self::assertSame(2, (int) $message->attempts);
        self::assertNull($message->last_error);

        $staleId = $this->insertMessage('event-outbox-relay-004');
        DB::table('outbox_messages')->where('id', $staleId)->update([
            'claim_token' => (string) Str::uuid(),
            'claimed_until' => now()->subSecond(),
            'attempts' => 4,
        ]);
        self::assertSame(0, Artisan::call('outbox:relay'));
        $stale = DB::table('outbox_messages')->where('id', $staleId)->first();
        self::assertNotNull($stale->published_at);
        self::assertSame(5, (int) $stale->attempts);
    }

    private function insertMessage(string $eventId): string
    {
        $id = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $id,
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.freeze',
            'aggregate_id' => (string) Str::uuid(),
            'scope_company_id' => (string) Str::uuid(),
            'scope_project_id' => (string) Str::uuid(),
            'payload' => json_encode(['kind' => 'workflow-transition', 'transition' => 'design.freeze'], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }

    /** @param array<string,mixed> $payload */
    private function insertEvent(string $type, int $version, string $aggregate, array $payload): string
    {
        $id = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $id,
            'event_id' => (string) Str::uuid(),
            'event_type' => $type,
            'schema_version' => $version,
            'aggregate_type' => $aggregate,
            'aggregate_id' => (string) Str::uuid(),
            'scope_company_id' => (string) Str::uuid(),
            'scope_project_id' => (string) Str::uuid(),
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }
}
