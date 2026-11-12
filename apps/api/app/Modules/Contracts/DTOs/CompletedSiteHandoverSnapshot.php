<?php

namespace App\Modules\Contracts\DTOs;

/** Exact current three-party handover reference supplied by the Contracts module. */
final readonly class CompletedSiteHandoverSnapshot
{
    /** @param list<string> $signatureRoles */
    public function __construct(
        public string $handoverId,
        public string $revisionId,
        public int $businessVersion,
        public int $contractBusinessVersion,
        public array $signatureRoles,
        public ?string $designatedOwnerProjectManagerId = null,
        public ?string $designatedContractorSiteManagerId = null,
        public ?string $designatedResidentEngineerId = null,
    ) {}
}
