<?php

namespace App\Modules\Foundation\Authorization;

use Closure;

/**
 * Service-level seam for protected actions using only the request's current Passport authority.
 */
final readonly class CurrentActionExecutionGuard
{
    public function __construct(
        private CurrentActionAuthority $currentAuthority,
        private ActionExecutionGuard $guard,
    ) {}

    /**
     * @param  Closure(): void  $whenAllowed
     */
    public function execute(ActionAuthorizationRequest $request, Closure $whenAllowed): ActionAuthorizationDecision
    {
        $current = $this->currentAuthority->resolve();

        if ($current === null) {
            return ActionAuthorizationDecision::denyForMissingGrant();
        }

        return $this->guard->execute($current->actor, $request, $current->grants, $whenAllowed);
    }
}
