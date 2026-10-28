<?php

namespace App\Modules\Foundation\Authorization;

final class ActionAuthorizationService
{
    /**
     * @param  iterable<ActionGrant>  $grants
     */
    public function decide(CurrentActor $actor, ActionAuthorizationRequest $request, iterable $grants): ActionAuthorizationDecision
    {
        if (! $actor->isCustomerUser()) {
            return ActionAuthorizationDecision::denyForMissingGrant();
        }

        if ($request->separates($actor)) {
            return ActionAuthorizationDecision::denyForDutySeparation();
        }

        foreach ($grants as $grant) {
            if ($grant->authorizes($actor, $request)) {
                return ActionAuthorizationDecision::allow();
            }
        }

        return ActionAuthorizationDecision::denyForMissingGrant();
    }
}
