<?php

namespace App\Modules\Foundation\Authorization;

/**
 * Current authentication and current database grants resolved for one request.
 */
final readonly class CurrentActionAuthorization
{
    /**
     * @param  list<ActionGrant>  $grants
     */
    public function __construct(
        public CurrentActor $actor,
        public array $grants,
    ) {}
}
