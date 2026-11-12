<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use Illuminate\Contracts\Events\Dispatcher;
use RuntimeException;

final readonly class LaravelWorkflowOutboxEventBus implements WorkflowOutboxEventBus
{
    /** @param iterable<WorkflowOutboxConsumer> $consumers */
    public function __construct(private Dispatcher $events, private iterable $consumers = []) {}

    public function publish(WorkflowOutboxMessagePublished $event): void
    {
        $handled = false;
        foreach ($this->consumers as $consumer) {
            if (! $consumer->supports($event)) {
                continue;
            }
            $consumer->consume($event);
            $handled = true;
        }
        if ($handled) {
            return;
        }
        if (! $this->events->hasListeners(WorkflowOutboxMessagePublished::class)) {
            throw new RuntimeException('No internal workflow event consumer is registered.');
        }

        $this->events->dispatch($event);
    }
}
