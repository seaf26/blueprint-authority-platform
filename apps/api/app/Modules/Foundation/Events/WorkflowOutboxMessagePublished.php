<?php

namespace App\Modules\Foundation\Events;

/** At-least-once internal outbox handoff. Consumers must deduplicate by eventId. */
final readonly class WorkflowOutboxMessagePublished
{
    /** @param array<string,mixed> $payload */
    public function __construct(
        public string $eventId,
        public string $eventType,
        public int $schemaVersion,
        public string $aggregateType,
        public string $aggregateId,
        public ?string $scopeCompanyId,
        public ?string $scopeProjectId,
        public array $payload,
        public string $occurredAt,
        public int $attempt,
    ) {}
}
