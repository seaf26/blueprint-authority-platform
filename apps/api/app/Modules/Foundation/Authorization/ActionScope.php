<?php

namespace App\Modules\Foundation\Authorization;

/**
 * The complete project/company/contract tuple published by the owning service.
 */
final readonly class ActionScope
{
    public function __construct(
        public string $projectId,
        public string $companyId,
        public ?string $contractId = null,
    ) {}

    public function matches(self $other): bool
    {
        return $this->projectId === $other->projectId
            && $this->companyId === $other->companyId
            && $this->contractId === $other->contractId;
    }
}
