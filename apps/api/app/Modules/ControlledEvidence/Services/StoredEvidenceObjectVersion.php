<?php

namespace App\Modules\ControlledEvidence\Services;

final readonly class StoredEvidenceObjectVersion
{
    public function __construct(
        public string $objectVersionId,
        public string $checksumSha256,
    ) {}
}
