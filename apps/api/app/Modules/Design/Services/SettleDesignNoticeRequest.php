<?php

namespace App\Modules\Design\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;

/**
 * Design's own notice requests need no second message: by the time one is relayed the person already has what it asks for.
 * An action that is not listed here is refused, so it stays pending and is reported instead of being lost quietly.
 */
final readonly class SettleDesignNoticeRequest implements WorkflowOutboxConsumer
{
    private const SCHEMA_VERSION = 2;

    private const ALREADY_SHOWN = [
        // The bell notice is saved together with the comment change itself (DesignCommentService).
        'design.respond-comment',
        'design.verify-comment',
        // The person who sent the drawing gets the CEO's answer in the bell (DesignDecisionService).
        'design.revise-rejected-drawing',
        // No bell notice: the Owner CEO sees the drawing under "waiting for you" on Home and in the daily email.
        'design.ceo-decision',
        // No bell notice: the Owner's document controller sees the transmittal to receive on Home. The reviewers get
        // their bell notice when it is received (DesignTransmittalService).
        'design.review-transmittal',
    ];

    public function eventTypes(): array
    {
        return ['workflow.notification.requested'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'workflow.notification.requested'
            && $event->schemaVersion === self::SCHEMA_VERSION
            && in_array($event->payload['payload']['requiredAction'] ?? null, self::ALREADY_SHOWN, true);
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        // Nothing to write: see ALREADY_SHOWN.
    }
}
