<?php

namespace App\Modules\Foundation\Authorization;

final readonly class ActionAuthorizationDecision
{
    private function __construct(
        public bool $allowed,
        public string $reason,
    ) {}

    public static function allow(): self
    {
        return new self(true, 'current-matching-grant');
    }

    public static function denyForDutySeparation(): self
    {
        return new self(false, 'record-duty-separation');
    }

    public static function denyForMissingGrant(): self
    {
        return new self(false, 'no-current-matching-grant');
    }
}
