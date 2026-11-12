<?php

namespace App\Modules\Payments\Services;

/** Exact private IPC payment evidence stream. */
final readonly class IpcPaymentEvidenceDelivery
{
    /** @param resource $stream */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public string $mediaType,
        public mixed $stream,
        public int $expectedBytes,
        public string $projectId,
        public string $contractId,
        public string $claimId,
        public int $businessVersion,
        public string $evidenceKind,
        public string $actorId,
        public string $companyId,
        public int $userId,
    ) {}
}
