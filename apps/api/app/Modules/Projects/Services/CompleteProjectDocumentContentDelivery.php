<?php

namespace App\Modules\Projects\Services;

use App\Modules\Projects\DTOs\ProjectDocumentContentDelivery;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentContentDeliveryRepository;

final readonly class CompleteProjectDocumentContentDelivery
{
    public function __construct(private ProjectDocumentContentDeliveryRepository $deliveries) {}

    public function execute(ProjectDocumentContentDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if ($connectionAborted || ! is_int($bytesSent) || $bytesSent !== $delivery->expectedBytes) {
            return;
        }

        $this->deliveries->recordCompleted($delivery->deliveryId, $delivery->fileVersionId, $delivery->auditContext, $bytesSent);
    }
}
