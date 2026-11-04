<?php

namespace App\Modules\Site\Services;

final readonly class DailyProgressReportPhotoDelivery
{
    /**
     * @param  resource  $stream
     * @param  array<string,mixed>  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $reportId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
