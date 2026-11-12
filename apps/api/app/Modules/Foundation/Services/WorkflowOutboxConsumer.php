<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;

/** A typed, database-only outbox consumer. Unsupported events remain retryable. */
interface WorkflowOutboxConsumer
{
    public function supports(WorkflowOutboxMessagePublished $event): bool;

    public function consume(WorkflowOutboxMessagePublished $event): void;
}
