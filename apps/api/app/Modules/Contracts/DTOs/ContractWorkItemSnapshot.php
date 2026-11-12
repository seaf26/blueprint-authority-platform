<?php

namespace App\Modules\Contracts\DTOs;

final readonly class ContractWorkItemSnapshot
{
    public function __construct(
        public string $id,
        public string $contractId,
        public string $projectId,
        public int $contractBusinessVersion,
        public string $sourceFileVersionId,
        public string $sourceLocator,
        public string $itemCode,
        public string $description,
        public string $discipline,
        public ?string $unit,
        public ?string $contractedQuantity,
        public ?string $location,
        public ?string $inspectionClass = null,
    ) {}
}
