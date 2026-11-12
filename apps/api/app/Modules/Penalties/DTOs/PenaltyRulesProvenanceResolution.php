<?php

namespace App\Modules\Penalties\DTOs;

/** A missing or malformed source is intentionally unavailable to every dependent Penalties action. */
final readonly class PenaltyRulesProvenanceResolution
{
    private function __construct(
        public string $status,
        public ?PenaltyRulesVersionProvenance $mapping,
    ) {}

    public static function available(PenaltyRulesVersionProvenance $mapping): self
    {
        return new self('available', $mapping);
    }

    public static function unavailable(): self
    {
        return new self('unavailable', null);
    }
}
