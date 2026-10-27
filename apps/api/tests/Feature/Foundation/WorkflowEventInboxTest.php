<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Services\WorkflowEventInbox;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class WorkflowEventInboxTest extends TestCase
{
    use RefreshDatabase;

    public function test_event_consumer_runs_database_effect_once_for_repeated_delivery(): void
    {
        $inbox = app(WorkflowEventInbox::class);
        $effectRuns = 0;
        $eventId = '123e4567-e89b-42d3-a456-426614174099';

        self::assertTrue($inbox->consume('communications.inbox.v1', $eventId, static function () use (&$effectRuns): void {
            DB::table('outbox_messages')->insert([
                'id' => '123e4567-e89b-42d3-a456-426614174100',
                'event_id' => '123e4567-e89b-42d3-a456-426614174101',
                'event_type' => 'workflow.notice.created',
                'schema_version' => 1,
                'aggregate_type' => 'notification',
                'aggregate_id' => '123e4567-e89b-42d3-a456-426614174102',
                'payload' => json_encode(['kind' => 'notification'], JSON_THROW_ON_ERROR),
                'occurred_at' => now(),
                'attempts' => 0,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $effectRuns++;
        }));
        self::assertFalse($inbox->consume('communications.inbox.v1', $eventId, static function () use (&$effectRuns): void {
            $effectRuns++;
        }));

        self::assertSame(1, $effectRuns);
        self::assertDatabaseCount('workflow_event_inbox', 1);
        self::assertDatabaseCount('outbox_messages', 1);
    }

    public function test_failed_consumer_transaction_rolls_back_receipt_so_delivery_can_retry(): void
    {
        $inbox = app(WorkflowEventInbox::class);
        $eventId = '123e4567-e89b-42d3-a456-426614174103';

        try {
            $inbox->consume('communications.inbox.v1', $eventId, static function (): void {
                DB::table('outbox_messages')->insert([
                    'id' => '123e4567-e89b-42d3-a456-426614174104',
                    'event_id' => '123e4567-e89b-42d3-a456-426614174105',
                    'event_type' => 'workflow.notice.created',
                    'schema_version' => 1,
                    'aggregate_type' => 'notification',
                    'aggregate_id' => '123e4567-e89b-42d3-a456-426614174106',
                    'payload' => json_encode(['kind' => 'notification'], JSON_THROW_ON_ERROR),
                    'occurred_at' => now(),
                    'attempts' => 0,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
                throw new \RuntimeException('transient database handler failure');
            });
            self::fail('Expected the consumer callback exception to escape.');
        } catch (\RuntimeException $exception) {
            self::assertSame('transient database handler failure', $exception->getMessage());
        }

        self::assertDatabaseMissing('workflow_event_inbox', ['event_id' => $eventId]);
        self::assertDatabaseCount('outbox_messages', 0);
        self::assertTrue($inbox->consume('communications.inbox.v1', $eventId, static function (): void {}));
        self::assertDatabaseCount('workflow_event_inbox', 1);
    }
}
