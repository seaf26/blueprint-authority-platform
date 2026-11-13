<?php

namespace App\Modules\Contracts\DTOs;

final readonly class ContractCompletionEvidenceDelivery
{
    /** @param resource $stream */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public int $expectedBytes,
        public string $contractId,
        public string $projectId,
        public int $actorUserId,
        public string $actorAccountId,
        public string $companyId,
    ) {}
}
