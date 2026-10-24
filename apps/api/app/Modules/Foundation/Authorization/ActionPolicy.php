<?php

namespace App\Modules\Foundation\Authorization;

/**
 * Current-actor policy facade for workflow services. HTTP/session adaptation is intentionally external.
 */
final readonly class ActionPolicy
{
    public function __construct(private ActionAuthorizationService $authorizer) {}

    /**
     * @param  iterable<ActionGrant>  $grants
     */
    public function allows(CurrentActor $actor, ActionAuthorizationRequest $request, iterable $grants): bool
    {
        return $this->authorizer->decide($actor, $request, $grants)->allowed;
    }
}
