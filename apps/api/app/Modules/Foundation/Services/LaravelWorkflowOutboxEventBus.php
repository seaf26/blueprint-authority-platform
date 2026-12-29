<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use Illuminate\Contracts\Events\Dispatcher;
use RuntimeException;

/**
 * Hands an event to every consumer that supports it. Most events are only a record of what happened: nobody is waiting
 * for them, so they are settled as they are. An event somebody should have received is never settled that way; it fails,
 * is reported, and is retried until a consumer accepts it.
 */
final readonly class LaravelWorkflowOutboxEventBus implements WorkflowOutboxEventBus
{
    /** Every type under this prefix asks for a message to a person, so it needs a consumer even if none names it. */
    private const MESSAGE_TO_A_PERSON = 'communications.';

    /** @param iterable<WorkflowOutboxConsumer> $consumers */
    public function __construct(private Dispatcher $events, private iterable $consumers = []) {}

    public function publish(WorkflowOutboxMessagePublished $event): void
    {
        $handled = false;
        $needsReceiver = str_starts_with($event->eventType, self::MESSAGE_TO_A_PERSON);
        foreach ($this->consumers as $consumer) {
            $needsReceiver = $needsReceiver || in_array($event->eventType, $consumer->eventTypes(), true);
            if (! $consumer->supports($event)) {
                continue;
            }
            $consumer->consume($event);
            $handled = true;
        }
        if ($handled) {
            return;
        }
        if ($needsReceiver) {
            throw new RuntimeException('No internal consumer accepts this workflow event.');
        }

        $this->events->dispatch($event);
    }
}
