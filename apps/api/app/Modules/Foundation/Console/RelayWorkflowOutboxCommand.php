<?php

namespace App\Modules\Foundation\Console;

use App\Modules\Foundation\Services\RelayWorkflowOutbox;
use Illuminate\Console\Command;

final class RelayWorkflowOutboxCommand extends Command
{
    protected $signature = 'outbox:relay {--limit=100 : Maximum events to claim in this run (1-500)}';

    protected $description = 'Relay committed workflow events to internal listeners with retryable MySQL claims.';

    public function handle(RelayWorkflowOutbox $relay): int
    {
        $limit = filter_var($this->option('limit'), FILTER_VALIDATE_INT);
        if (! is_int($limit) || $limit < 1 || $limit > 500) {
            $this->error('The outbox relay limit must be an integer from 1 to 500.');

            return self::INVALID;
        }

        $result = $relay->execute($limit);
        $this->info("Published {$result['published']} workflow event(s); {$result['failed']} failed for retry.");

        return $result['failed'] === 0 ? self::SUCCESS : self::FAILURE;
    }
}
