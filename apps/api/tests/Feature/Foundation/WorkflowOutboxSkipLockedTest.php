<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\RelayWorkflowOutbox;
use App\Modules\Foundation\Services\WorkflowOutboxEventBus;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class WorkflowOutboxSkipLockedTest extends TestCase
{
    use DatabaseMigrations;

    public function test_a_second_mysql_worker_skips_an_event_row_locked_by_the_first_worker(): void
    {
        self::assertSame('mysql', DB::connection()->getDriverName(), 'This concurrency check must run on authoritative MySQL.');
        $messageId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => $messageId,
            'event_id' => (string) Str::uuid(),
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.freeze',
            'aggregate_id' => (string) Str::uuid(),
            'payload' => json_encode(['kind' => 'workflow-transition'], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'attempts' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $bus = new class implements WorkflowOutboxEventBus
        {
            public int $published = 0;

            public function publish(WorkflowOutboxMessagePublished $event): void
            {
                $this->published++;
            }
        };
        $this->app->instance(WorkflowOutboxEventBus::class, $bus);

        $connectionName = 'outbox_worker_lock_probe';
        config(['database.connections.'.$connectionName => DB::connection()->getConfig()]);
        DB::purge($connectionName);
        $otherWorker = DB::connection($connectionName);
        $otherWorker->beginTransaction();
        try {
            $lockedRow = $otherWorker->table('outbox_messages')->where('id', $messageId)->lockForUpdate()->first();
            self::assertNotNull($lockedRow);

            $startedAt = microtime(true);
            $secondWorker = app(RelayWorkflowOutbox::class)->execute(1);
            $elapsed = microtime(true) - $startedAt;

            self::assertSame(['published' => 0, 'failed' => 0], $secondWorker);
            self::assertLessThan(2.0, $elapsed, 'A competing relay should skip the row rather than wait for its lock.');
            self::assertSame(0, $bus->published);
        } finally {
            $otherWorker->rollBack();
            DB::purge($connectionName);
        }

        $firstWorker = app(RelayWorkflowOutbox::class)->execute(1);
        self::assertSame(['published' => 1, 'failed' => 0], $firstWorker);
        self::assertSame(1, $bus->published);
        $message = DB::table('outbox_messages')->where('id', $messageId)->first();
        self::assertNotNull($message->published_at);
        self::assertSame(1, (int) $message->attempts);
    }
}
