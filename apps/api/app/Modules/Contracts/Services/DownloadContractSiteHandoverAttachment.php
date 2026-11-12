<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractHandoverAttachmentDelivery;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadContractSiteHandoverAttachment
{
    public function __construct(
        private ReadScopedContract $contracts,
        private CurrentCustomerAuthority $authority,
        private ContractSiteHandoverRepository $handovers,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:ContractHandoverAttachmentDelivery} */
    public function execute(User $user, string $contractId, string $handoverId, int $businessVersion, string $fileVersionId): array
    {
        if ($this->contracts->execute($user, $contractId) === null) {
            return ['status' => 'inaccessible'];
        }
        $actor = $this->authority->customerAccountFor($user);
        $current = $this->handovers->currentHandover($contractId);
        if ($actor === null || $current === null
            || $current['handover_id'] !== $handoverId
            || (int) $current['business_version'] !== $businessVersion) {
            return ['status' => 'inaccessible'];
        }

        $membership = $this->handovers->currentAttachment(
            $current['id'], $contractId, $handoverId, $businessVersion, $fileVersionId,
        );
        if ($membership === null || $membership['project_id'] !== $current['project_id']) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForExactOwnerScope(
            $fileVersionId,
            $membership['project_id'],
            $membership['uploader_company_id'],
            $contractId,
            'site-handover',
            $handoverId,
            $businessVersion,
        );
        if ($metadata === null || $metadata->id !== $fileVersionId || $metadata->lifecycle !== 'original'
            || $metadata->replacesFileVersionId !== null
            || $metadata->uploaderActorId !== $membership['uploaded_by_customer_account_id']) {
            return ['status' => 'inaccessible'];
        }

        $private = $this->privateFiles->findOriginal($fileVersionId, $membership['project_id']);
        if ($private === null) {
            return ['status' => 'unavailable'];
        }
        $stream = $this->objects->open($private['object_version_id'], $private['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $stat = fstat($stream);
        $expectedBytes = is_array($stat) ? $stat['size'] : null;
        if (! is_int($expectedBytes) || $expectedBytes < 0) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'contract_id' => $contractId,
            'handover_id' => $handoverId,
            'business_version' => $businessVersion,
            'project_id' => $membership['project_id'],
            'actor_user_id' => (int) $user->getAuthIdentifier(),
            'actor_customer_account_id' => $actor->id,
            'company_id' => $actor->company_id,
        ];
        try {
            $this->handovers->recordAttachmentDeliveryStarted($deliveryId, $fileVersionId, $context);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => new ContractHandoverAttachmentDelivery(
            $deliveryId, $fileVersionId, $metadata->filename, $stream, $expectedBytes, $context,
        )];
    }

    public function recordCompleted(ContractHandoverAttachmentDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if ($connectionAborted || ! is_int($bytesSent) || $bytesSent !== $delivery->expectedBytes) {
            return;
        }
        $this->handovers->recordAttachmentDeliveryCompleted(
            $delivery->deliveryId, $delivery->fileVersionId, $delivery->auditContext, $bytesSent,
        );
    }
}
