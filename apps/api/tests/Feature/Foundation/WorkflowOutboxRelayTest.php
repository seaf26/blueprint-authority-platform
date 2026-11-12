<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowOutboxEventBus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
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

    public function test_outbox_event_is_not_acknowledged_when_no_internal_consumer_is_registered(): void
    {
        $id = $this->insertMessage('event-outbox-relay-005');

        self::assertSame(1, Artisan::call('outbox:relay'));
        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNull($message->published_at);
        self::assertSame('Internal event handoff failed.', $message->last_error);
    }

    public function test_unhandled_site_event_stays_pending_when_no_internal_consumer_is_registered(): void
    {
        $id = $this->insertSiteEventWithoutNoticeIntent();

        self::assertSame(1, Artisan::call('outbox:relay'));

        $message = DB::table('outbox_messages')->where('id', $id)->first();
        self::assertNotNull($message);
        self::assertNull($message->published_at);
        self::assertSame(1, (int) $message->attempts);
        self::assertSame('Internal event handoff failed.', $message->last_error);
        self::assertDatabaseCount('site_notifications', 0);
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

    private function insertSiteEventWithoutNoticeIntent(): string
    {
        $id = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $id,
            'event_id' => (string) Str::uuid(),
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => (string) Str::uuid(),
            'scope_company_id' => (string) Str::uuid(),
            'scope_project_id' => (string) Str::uuid(),
            'payload' => json_encode([
                'eventId' => (string) Str::uuid(),
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.rfi.assign'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }
}
