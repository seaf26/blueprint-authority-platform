<?php

namespace App\Modules\Site\Services;

final readonly class SiteInspectionEvidenceDelivery
{
    /** @param array<string,mixed> $auditContext
     * @param  resource  $stream
     */
    public function __construct(
        public string $deliveryId,
        public string $inspectionId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
