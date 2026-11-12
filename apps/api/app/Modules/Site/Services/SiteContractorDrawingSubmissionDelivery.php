<?php

namespace App\Modules\Site\Services;

/** Exact private source stream prepared for a currently authorized Consultant reviewer. */
final readonly class SiteContractorDrawingSubmissionDelivery
{
    /** @param resource $stream
     * @param  array<string,mixed>  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $drawingId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
