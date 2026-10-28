<?php

namespace App\Modules\Foundation\Authorization;

/**
 * Published current-grant DTO. Persistence and grant resolution remain outside this module.
 */
final readonly class ActionGrant
{
    /**
     * @param  list<string>  $actions
     */
    public function __construct(
        public string $grantId,
        public string $actorId,
        public string $companyId,
        public ActionScope $scope,
        public string $status,
        public array $actions,
    ) {}

    public function authorizes(CurrentActor $actor, ActionAuthorizationRequest $request): bool
    {
        return $actor->isCustomerUser()
            && $this->status === 'active'
            && $this->actorId === $actor->actorId
            && $this->companyId === $actor->companyId
            && $this->scope->matches($request->scope)
            && in_array($request->action, $this->actions, true);
    }
}
