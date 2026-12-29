<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;

/**
 * A typed, database-only outbox consumer.
 *
 * An event of a type some consumer names in eventTypes() must be accepted by at least one of them: if none supports it
 * (an unknown version or intent) the event stays pending and is retried. A type nobody names is a plain record.
 */
interface WorkflowOutboxConsumer
{
    /** @return list<string> the event types this consumer is there for, whatever their version or content */
    public function eventTypes(): array;

    public function supports(WorkflowOutboxMessagePublished $event): bool;

    public function consume(WorkflowOutboxMessagePublished $event): void;
}
