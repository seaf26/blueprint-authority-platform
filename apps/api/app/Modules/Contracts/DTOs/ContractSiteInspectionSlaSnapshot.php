<?php

namespace App\Modules\Contracts\DTOs;

use Illuminate\Support\Carbon;

/** Immutable, versioned inspection response terms published by Contracts to Site. */
final readonly class ContractSiteInspectionSlaSnapshot
{
    public function __construct(
        public string $contractId,
        public int $contractBusinessVersion,
        public int $termsVersion,
        public string $standardHours,
        public string $complexHours,
    ) {}

    public function dueAtFor(?string $inspectionClass, Carbon $submittedAt): ?Carbon
    {
        $hours = match ($inspectionClass) {
            'standard' => $this->standardHours,
            'complex' => $this->complexHours,
            default => null,
        };

        return $hours === null ? null : $submittedAt->copy()->addSeconds((int) round((float) $hours * 3600));
    }
}
