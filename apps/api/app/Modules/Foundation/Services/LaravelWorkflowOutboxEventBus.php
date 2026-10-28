<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use Illuminate\Contracts\Events\Dispatcher;
use RuntimeException;

final readonly class LaravelWorkflowOutboxEventBus implements WorkflowOutboxEventBus
{
    public function __construct(private Dispatcher $events) {}

    public function publish(WorkflowOutboxMessagePublished $event): void
    {
        if (! $this->events->hasListeners(WorkflowOutboxMessagePublished::class)) {
            throw new RuntimeException('No internal workflow event consumer is registered.');
        }

        $this->events->dispatch($event);
    }
}
