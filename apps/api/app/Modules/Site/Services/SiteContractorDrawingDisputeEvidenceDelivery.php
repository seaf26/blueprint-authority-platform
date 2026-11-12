<?php

namespace App\Modules\Site\Services;

final readonly class SiteContractorDrawingDisputeEvidenceDelivery
{
    /**
     * @param  resource  $stream
     * @param  array<string, mixed>  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $disputeId,
        public string $reviewId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
