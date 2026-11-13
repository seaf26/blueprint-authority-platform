<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractCompletionEvidenceDelivery;
use App\Modules\Contracts\Repositories\Contracts\ContractCompletionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadContractCompletionEvidence
{
    public function __construct(
        private ReadScopedContract $contracts,
        private CurrentCustomerAuthority $authority,
        private ContractCompletionRepository $completion,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:ContractCompletionEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $fileVersionId, bool $recordStarted = true): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $scope = $this->contracts->execute($user, $contractId);
        $currentActor = $this->authority->customerAccountFor($user);
        if ($actor === null || $scope === null || $currentActor === null
            || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
            || ! $this->completion->completionEvidenceIsPinned($contractId, $fileVersionId)) {
            return ['status' => 'inaccessible'];
        }
        $actor = $currentActor;
        $contract = $this->completion->contract($contractId);
        if ($actor === null || $contract === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->versions->findOriginalVersionForContractScope($fileVersionId, $contract['project_id'], $contractId);
        if ($metadata === null || $metadata->lifecycle !== 'original' || $metadata->replacesFileVersionId !== null) {
            return ['status' => 'inaccessible'];
        }
        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        if (! is_string($objectVersionId) || $objectVersionId === '' || ! is_string($checksum) || ! preg_match('/^[a-f0-9]{64}$/', $checksum)) {
            return ['status' => 'unavailable'];
        }
        $private = $this->privateFiles->findOriginal($fileVersionId, $contract['project_id']);
        if ($private === null || $private['object_version_id'] !== $objectVersionId || ! hash_equals($private['checksum_sha256'], $checksum)) {
            return ['status' => 'unavailable'];
        }
        $stream = $this->objects->open($objectVersionId, $checksum);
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
        $delivery = new ContractCompletionEvidenceDelivery(
            $deliveryId, $fileVersionId, $metadata->filename, $stream, $expectedBytes,
            $contractId, $contract['project_id'], (int) $user->getAuthIdentifier(), $actor->id, $actor->company_id,
        );
        if ($recordStarted) {
            try {
                $this->recordDelivery($delivery, 'started', null);
            } catch (Throwable $exception) {
                fclose($stream);
                throw $exception;
            }
        }

        return ['status' => 'ready', 'delivery' => $delivery];
    }

    public function recordCompleted(ContractCompletionEvidenceDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if ($connectionAborted || ! is_int($bytesSent) || $bytesSent !== $delivery->expectedBytes) {
            return;
        }
        $this->recordDelivery($delivery, 'completed', $bytesSent);
    }

    private function recordDelivery(ContractCompletionEvidenceDelivery $delivery, string $eventType, ?int $bytesSent): void
    {
        $this->completion->recordEvidenceDelivery([
            'id' => (string) Str::uuid(), 'delivery_id' => $delivery->deliveryId, 'event_type' => $eventType,
            'contract_id' => $delivery->contractId, 'project_id' => $delivery->projectId,
            'file_version_id' => $delivery->fileVersionId, 'actor_user_id' => $delivery->actorUserId,
            'actor_customer_account_id' => $delivery->actorAccountId, 'company_id' => $delivery->companyId,
            'bytes_sent' => $bytesSent, 'occurred_at' => now(),
        ]);
    }
}
