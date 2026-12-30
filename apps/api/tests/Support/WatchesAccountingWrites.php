<?php

namespace Tests\Support;

use Closure;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/**
 * Specs 370 and 384: the books read the payment records and never change them. Every accounting request of the tests runs
 * through here, and a change to any table that is not the module's own fails the test.
 */
trait WatchesAccountingWrites
{
    private bool $watchesWrites = false;

    private bool $insideRequest = false;

    /** @var list<string> */
    private array $changedTables = [];

    /** @param  Closure():TestResponse  $request */
    private function watched(Closure $request): TestResponse
    {
        if (! $this->watchesWrites) {
            $this->watchesWrites = true;
            DB::listen(function (QueryExecuted $query): void {
                if ($this->insideRequest && preg_match('/^\s*(?:insert(?:\s+ignore)?\s+into|replace\s+into|update|delete\s+from|truncate(?:\s+table)?|(?:create|alter|drop)\s+table)\s+`?(\w+)/i', $query->sql, $found) === 1) {
                    $this->changedTables[] = $found[1];
                }
            });
        }
        $this->changedTables = [];
        $this->insideRequest = true;
        try {
            $response = $request();
        } finally {
            $this->insideRequest = false;
        }
        $this->assertSame([], array_values(array_filter($this->changedTables, static fn (string $table): bool => ! str_starts_with($table, 'accounting_'))), 'An accounting request changed a table that is not its own.');

        return $response;
    }
}
