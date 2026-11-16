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

/** Streams only source evidence pinned to a line in the caller's current QS queue. */
final readonly class DownloadQsClaimSourceEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ListPendingQsIpcClaims $queue,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:ReQsEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $claimId, string $lineId, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $queue = $this->queue->execute($user, $contractId);
        $currentActor = $this->authority->customerAccountFor($user);
        if ($actor === null || $currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
            || $queue['status'] !== 'ok') {
            return ['status' => 'inaccessible'];
        }

        $claim = null;
        $line = null;
        foreach ($queue['items'] ?? [] as $candidate) {
            if (($candidate['claimId'] ?? null) !== $claimId) {
                continue;
            }
            $claim = $candidate;
            foreach ($candidate['lines'] ?? [] as $candidateLine) {
                if (($candidateLine['claimLineId'] ?? null) === $lineId) {
                    $line = $candidateLine;
                    break;
                }
            }
            break;
        }
        if ($claim === null || $line === null || ! in_array($fileVersionId, $line['evidenceFileVersionIds'] ?? [], true)) {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }
        $claimLine = $this->claims->claimLineForUpdate($claimId, $lineId);
        if ($claimLine === null || $claimLine->claim_id !== $claimId) {
            return ['status' => 'inaccessible'];
        }
        $refs = $this->decodeRefs($claimLine->evidence_refs ?? null);
        $ref = null;
        foreach ($refs as $candidate) {
            if (($candidate['fileVersionId'] ?? null) === $fileVersionId) {
                $ref = $candidate;
                break;
            }
        }
        if ($ref === null) {
            return ['status' => 'inaccessible'];
        }
        $owner = $ref['owningBusinessVersion'] ?? null;
        $scope = $ref['scope'] ?? null;
        $recordType = is_array($owner) ? ($owner['recordType'] ?? null) : null;
        $recordId = is_array($owner) ? ($owner['recordId'] ?? null) : null;
        $version = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
        if (! is_string($recordType) || ! is_string($recordId) || ! is_int($version)
            || ! is_array($scope) || ($scope['contractId'] ?? null) !== $contractId || ($scope['projectId'] ?? null) !== $contract->projectId) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForOwnerScope($fileVersionId, $contract->projectId, $contractId, $recordType, $recordId, $version);
        if (! $metadata instanceof FileVersionMetadata || ! $this->samePin($metadata->evidenceRef, $ref)) {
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
        $context = ['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'claimId' => $claimId, 'claimLineId' => $lineId,
            'projectId' => $contract->projectId, 'contractId' => $contractId, 'businessVersion' => (int) $claim['businessVersion'], 'userId' => $user->id];
        $this->audit($actor->id, $actor->company_id, $contract->projectId, $claimId, $context, 'payments.ipc.claim-source-evidence.download.started');

        return ['status' => 'ready', 'delivery' => new ReQsEvidenceDelivery($deliveryId, $fileVersionId, $metadata->filename, $stream,
            $claimId, $lineId, $contract->projectId, $contractId, $actor->id, $actor->company_id, $user->id, (int) $claim['businessVersion'])];
    }

    public function recordCompleted(ReQsEvidenceDelivery $delivery, int $bytesSent): void
    {
        $this->audit($delivery->actorId, $delivery->companyId, $delivery->projectId, $delivery->claimId, [
            'fileVersionId' => $delivery->fileVersionId, 'deliveryId' => $delivery->deliveryId, 'claimId' => $delivery->claimId,
            'claimLineId' => $delivery->claimLineId, 'projectId' => $delivery->projectId, 'contractId' => $delivery->contractId,
            'businessVersion' => $delivery->businessVersion, 'userId' => $delivery->userId, 'bytesSent' => $bytesSent,
        ], 'payments.ipc.claim-source-evidence.download.completed');
    }

    /** @return list<array<string,mixed>> */
    private function decodeRefs(mixed $json): array
    {
        if (! is_string($json)) {
            return [];
        }
        try {
            $refs = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return [];
        }

        return is_array($refs) && array_is_list($refs) ? array_values(array_filter($refs, 'is_array')) : [];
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
