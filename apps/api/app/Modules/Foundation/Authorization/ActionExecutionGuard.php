<?php

namespace App\Modules\Foundation\Authorization;

use Closure;

/**
 * Service-level API seam: a workflow mutation callback runs only after current authorization succeeds.
 */
final readonly class ActionExecutionGuard
{
    public function __construct(private ActionAuthorizationService $authorizer) {}

    /**
     * @param  iterable<ActionGrant>  $grants
     * @param  Closure(): void  $whenAllowed
     */
    public function execute(
        CurrentActor $actor,
        ActionAuthorizationRequest $request,
        iterable $grants,
        Closure $whenAllowed,
    ): ActionAuthorizationDecision {
        $decision = $this->authorizer->decide($actor, $request, $grants);

        if ($decision->allowed) {
            $whenAllowed();
        }

        return $decision;
    }
}
