<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use Illuminate\Support\Str;

final readonly class PreparePrivateEvidenceDelivery
{
    public function __construct(
        private PrivateEvidenceDeliveryRepository $deliveries,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    public function execute(
        string $fileVersionId,
        string $projectId,
        string $tenderId,
        int $packageBusinessVersion,
        int $actorUserId,
        string $actorCustomerAccountId,
        string $companyId,
    ): ?PrivateEvidenceDelivery {
        $metadata = $this->deliveries->findOriginal($fileVersionId, $projectId);
        if ($metadata === null) {
            return null;
        }
        $stream = $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return null;
        }
        $stat = fstat($stream);
        $expectedBytes = is_array($stat) ? $stat['size'] : null;
        if (! is_int($expectedBytes) || $expectedBytes < 0) {
            fclose($stream);

            return null;
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'project_id' => $projectId,
            'tender_package_id' => $tenderId,
            'package_business_version' => $packageBusinessVersion,
            'actor_user_id' => $actorUserId,
            'actor_customer_account_id' => $actorCustomerAccountId,
            'company_id' => $companyId,
        ];
        $this->deliveries->recordStarted($deliveryId, $fileVersionId, $context);

        return new PrivateEvidenceDelivery($deliveryId, $fileVersionId, $metadata['filename'], $metadata['media_type'], $stream, $expectedBytes, $context);
    }

    public function recordCompleted(PrivateEvidenceDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if ($connectionAborted || ! is_int($bytesSent) || $bytesSent !== $delivery->expectedBytes) {
            return;
        }
        $this->deliveries->recordCompleted($delivery->deliveryId, $delivery->fileVersionId, $delivery->auditContext, $bytesSent);
    }
}
