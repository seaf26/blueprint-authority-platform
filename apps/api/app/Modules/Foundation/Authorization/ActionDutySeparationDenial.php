<?php

namespace App\Modules\Foundation\Authorization;

/**
 * An owning workflow service has explicitly excluded one actor from one target record.
 */
final readonly class ActionDutySeparationDenial
{
    public function __construct(
        public string $recordId,
        public string $actorId,
    ) {}

    public function appliesTo(CurrentActor $actor, string $recordId): bool
    {
        return $this->actorId === $actor->actorId && $this->recordId === $recordId;
    }
}
