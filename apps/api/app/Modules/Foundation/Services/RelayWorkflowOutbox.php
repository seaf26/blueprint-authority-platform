<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use JsonException;
use Throwable;

final readonly class RelayWorkflowOutbox
{
    private const CLAIM_LEASE_SECONDS = 300;

    public function __construct(private WorkflowOutboxEventBus $eventBus) {}

    /** @return array{published:int,failed:int} */
    public function execute(int $limit = 100): array
    {
        if ($limit < 1 || $limit > 500) {
            throw new \InvalidArgumentException('Outbox relay limit must be between 1 and 500.');
        }

        $claimed = $this->claim($limit);
        $published = 0;
        $failed = 0;
        foreach ($claimed as $message) {
            try {
                $event = $this->event($message);
                $this->eventBus->publish($event);
                $updated = DB::table('outbox_messages')
                    ->where('id', $message['id'])
                    ->where('claim_token', $message['claim_token'])
                    ->whereNull('published_at')
                    ->update([
                        'published_at' => now(),
                        'claim_token' => null,
                        'claimed_until' => null,
                        'last_error' => null,
                        'updated_at' => now(),
                    ]);
                if ($updated === 1) {
                    $published++;
                }
            } catch (Throwable $exception) {
                $this->scheduleRetry($message);
                $this->report($message, $exception);
                $failed++;
            }
        }

        return ['published' => $published, 'failed' => $failed];
    }

    /** @return list<array<string,mixed>> */
    private function claim(int $limit): array
    {
        return DB::transaction(function () use ($limit): array {
            $now = now();
            $rows = DB::table('outbox_messages')
                ->whereNull('published_at')
                ->where(static function ($query) use ($now): void {
                    $query->whereNull('available_at')->orWhere('available_at', '<=', $now);
                })
                ->where(static function ($query) use ($now): void {
                    $query->whereNull('claimed_until')->orWhere('claimed_until', '<=', $now);
                })
                ->orderBy('created_at')
                ->orderBy('id')
                ->lock('FOR UPDATE SKIP LOCKED')
                ->limit($limit)
                ->get();

            $claimed = [];
            foreach ($rows as $row) {
                $token = (string) Str::uuid();
                DB::table('outbox_messages')->where('id', $row->id)->update([
                    'claim_token' => $token,
                    'claimed_until' => $now->copy()->addSeconds(self::CLAIM_LEASE_SECONDS),
                    'attempts' => ((int) $row->attempts) + 1,
                    'updated_at' => $now,
                ]);
                $message = (array) $row;
                $message['attempts'] = ((int) $row->attempts) + 1;
                $message['claim_token'] = $token;
                $claimed[] = $message;
            }

            return $claimed;
        });
    }

    /** @param array<string,mixed> $message */
    private function event(array $message): WorkflowOutboxMessagePublished
    {
        try {
            $payload = is_array($message['payload'])
                ? $message['payload']
                : json_decode((string) $message['payload'], true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $exception) {
            throw new \UnexpectedValueException('Outbox payload is not valid JSON.', previous: $exception);
        }
        if (! is_array($payload)) {
            throw new \UnexpectedValueException('Outbox payload must be an object.');
        }

        return new WorkflowOutboxMessagePublished(
            eventId: $message['event_id'],
            eventType: $message['event_type'],
            schemaVersion: (int) $message['schema_version'],
            aggregateType: $message['aggregate_type'],
            aggregateId: $message['aggregate_id'],
            scopeCompanyId: $message['scope_company_id'],
            scopeProjectId: $message['scope_project_id'],
            payload: $payload,
            occurredAt: (string) $message['occurred_at'],
            attempt: (int) $message['attempts'],
        );
    }

    /**
     * Says which event failed and where in the code. The exception text stays out: it may carry record contents.
     *
     * @param  array<string,mixed>  $message
     */
    private function report(array $message, Throwable $exception): void
    {
        Log::error('Workflow event handoff failed; it will be retried.', [
            'event_id' => $message['event_id'],
            'event_type' => $message['event_type'],
            'schema_version' => (int) $message['schema_version'],
            'attempt' => (int) $message['attempts'],
            'exception' => $exception::class,
            'at' => basename($exception->getFile()).':'.$exception->getLine(),
        ]);
    }

    /** @param array<string,mixed> $message */
    private function scheduleRetry(array $message): void
    {
        $attempt = max(1, (int) $message['attempts']);
        $delaySeconds = min(30 * (2 ** min($attempt - 1, 7)), 3600);
        DB::table('outbox_messages')
            ->where('id', $message['id'])
            ->where('claim_token', $message['claim_token'])
            ->whereNull('published_at')
            ->update([
                'available_at' => now()->addSeconds($delaySeconds),
                'claim_token' => null,
                'claimed_until' => null,
                'last_error' => 'Internal event handoff failed.',
                'updated_at' => now(),
            ]);
    }
}
