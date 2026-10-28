<?php

namespace App\Modules\Foundation\Authorization;

/**
 * Authoritative record facts supplied by the owning workflow service.
 */
final readonly class ActionAuthorizationRequest
{
    /**
     * @param  list<ActionDutySeparationDenial>  $dutySeparationDenials  Explicit target-record exclusions, including dependent-record exclusions.
     */
    public function __construct(
        public string $action,
        public ActionScope $scope,
        public string $recordId,
        public array $dutySeparationDenials = [],
    ) {}

    public function separates(CurrentActor $actor): bool
    {
        foreach ($this->dutySeparationDenials as $denial) {
            if ($denial->appliesTo($actor, $this->recordId)) {
                return true;
            }
        }

        return false;
    }
}
