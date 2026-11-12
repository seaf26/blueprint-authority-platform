<?php

namespace App\Modules\Payments\Services;

final readonly class ReQsEvidenceDelivery
{
    /** @param resource $stream */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public string $claimId,
        public string $claimLineId,
        public string $projectId,
        public string $contractId,
        public string $actorId,
        public string $companyId,
        public int $userId,
        public int $businessVersion,
    ) {}
}
