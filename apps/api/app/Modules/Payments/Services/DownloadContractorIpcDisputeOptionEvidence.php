<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Support\Str;

/** Streams only evidence from an unrebutted quantity line in the Contractor's current dispute options. */
final readonly class DownloadContractorIpcDisputeOptionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ListActorIpcQuantityDisputes $queue,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
        private IpcClaimRepository $claims,
    ) {}

    /** @return array{status:string,delivery?:ReQsEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $claimId, string $lineId, string $source, string $fileVersionId): array
    {
        if (! in_array($source, ['contractor', 'qs'], true)) {
            return ['status' => 'inaccessible'];
        }
        $actor = $this->authority->customerAccountFor($user);
        $queue = $this->queue->execute($user, $contractId, 'contractor');
        $currentActor = $this->authority->customerAccountFor($user);
        if ($actor === null || $currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
            || $queue['status'] !== 'ok') {
            return ['status' => 'inaccessible'];
        }

        $option = null;
        foreach ($queue['options'] ?? [] as $candidate) {
            if (($candidate['claimId'] ?? null) === $claimId && ($candidate['claimLineId'] ?? null) === $lineId) {
                $option = $candidate;
                break;
            }
        }
        $refs = $source === 'contractor' ? ($option['contractorEvidenceRefs'] ?? []) : ($option['qsEvidenceRefs'] ?? []);
        $pinned = null;
        foreach ($refs as $ref) {
            if (is_array($ref) && ($ref['fileVersionId'] ?? null) === $fileVersionId) {
                $pinned = $ref;
                break;
            }
        }
        if ($option === null || ! is_array($pinned)) {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }
        $owner = $pinned['owningBusinessVersion'] ?? null;
        $scope = $pinned['scope'] ?? null;
        $recordType = is_array($owner) ? ($owner['recordType'] ?? null) : null;
        $recordId = is_array($owner) ? ($owner['recordId'] ?? null) : null;
        $version = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
        if (! is_string($recordType) || ! is_string($recordId) || ! is_int($version) || ! is_array($scope)
            || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['contractId'] ?? null) !== $contractId) {
            return ['status' => 'inaccessible'];
        }
        if (($source === 'contractor' && ! in_array($recordType, ['shop-drawing', 'inspection-evidence'], true))
            || ($source === 'qs' && ($recordType !== 'ipc-claim-line' || $recordId !== $lineId || $version !== (int) $option['ipcBusinessVersion']))) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForOwnerScope($fileVersionId, $contract->projectId, $contractId, $recordType, $recordId, $version);
        if (! $metadata instanceof FileVersionMetadata || ! $this->samePin($metadata->evidenceRef, $pinned)) {
            return ['status' => 'inaccessible'];
        }
        if ($source === 'qs' && $metadata->evidenceKind !== 'ipc-qs-decision') {
            return ['status' => 'inaccessible'];
        }

        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        $stream = is_string($objectVersionId) && is_string($checksum) ? $this->objects->open($objectVersionId, $checksum) : false;
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }
        $deliveryId = (string) Str::uuid();
        $businessVersion = (int) $option['ipcBusinessVersion'];
        $context = ['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'claimId' => $claimId, 'claimLineId' => $lineId,
            'projectId' => $contract->projectId, 'contractId' => $contractId, 'businessVersion' => $businessVersion,
            'source' => $source, 'userId' => $user->id];
        $this->audit($actor->id, $actor->company_id, $contract->projectId, $claimId, $context, 'payments.ipc.dispute-option-evidence.download.started');

        return ['status' => 'ready', 'delivery' => new ReQsEvidenceDelivery($deliveryId, $fileVersionId, $metadata->filename, $stream,
            $claimId, $lineId, $contract->projectId, $contractId, $actor->id, $actor->company_id, $user->id, $businessVersion)];
    }

    public function recordCompleted(ReQsEvidenceDelivery $delivery, int $bytesSent, string $source): void
    {
        $this->audit($delivery->actorId, $delivery->companyId, $delivery->projectId, $delivery->claimId, [
            'fileVersionId' => $delivery->fileVersionId, 'deliveryId' => $delivery->deliveryId, 'claimId' => $delivery->claimId,
            'claimLineId' => $delivery->claimLineId, 'projectId' => $delivery->projectId, 'contractId' => $delivery->contractId,
            'businessVersion' => $delivery->businessVersion, 'source' => $source, 'userId' => $delivery->userId, 'bytesSent' => $bytesSent,
        ], 'payments.ipc.dispute-option-evidence.download.completed');
    }

    /**
     * @param  array<string,mixed>  $actual
     * @param  array<string,mixed>  $pinned
     */
    private function samePin(array $actual, array $pinned): bool
    {
        foreach (['fileVersionId', 'fileId', 'objectVersionId', 'checksumSha256', 'scope', 'owningBusinessVersion'] as $key) {
            if (($actual[$key] ?? null) !== ($pinned[$key] ?? null)) {
                return false;
            }
        }

        return true;
    }

    /** @param array<string,mixed> $metadata */
    private function audit(string $actorId, string $companyId, string $projectId, string $claimId, array $metadata, string $action): void
    {
        $at = now();
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $actorId,
            'company_id' => $companyId, 'project_id' => $projectId, 'contract_id' => $metadata['contractId'], 'record_id' => $claimId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
    }
}
