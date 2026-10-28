<?php

namespace App\Modules\Foundation\Services;

use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

final readonly class WorkflowEventInbox
{
    /**
     * Run one internal database-only consumer effect once per source event. The
     * callback must use the same database connection and must not perform I/O.
     */
    public function consume(string $consumerId, string $eventId, Closure $effect): bool
    {
        if (! preg_match('/\A[a-z0-9][a-z0-9._-]{0,127}\z/', $consumerId) || ! Str::isUuid($eventId)) {
            throw new InvalidArgumentException('A valid consumer ID and source event UUID are required.');
        }

        try {
            return DB::transaction(function () use ($consumerId, $eventId, $effect): bool {
                if (DB::table('workflow_event_inbox')->where('consumer_id', $consumerId)->where('event_id', $eventId)->exists()) {
                    return false;
                }

                $now = now();
                DB::table('workflow_event_inbox')->insert([
                    'consumer_id' => $consumerId,
                    'event_id' => $eventId,
                    'processed_at' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                $effect();

                return true;
            });
        } catch (QueryException $exception) {
            if ($this->receiptExists($consumerId, $eventId)) {
                return false;
            }
            throw $exception;
        }
    }

    private function receiptExists(string $consumerId, string $eventId): bool
    {
        return DB::table('workflow_event_inbox')->where('consumer_id', $consumerId)->where('event_id', $eventId)->exists();
    }
}
