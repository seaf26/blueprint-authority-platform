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

/** Streams only exact evidence pinned to a dispute visible in the caller's current Payments queue. */
final readonly class DownloadIpcQuantityDisputeEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ListActorIpcQuantityDisputes $actorQueue,
        private ListOwnerIpcQuantityDisputes $ownerQueue,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:ReQsEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $audience, string $disputeId, string $source, string $fileVersionId): array
    {
        if (! in_array($audience, ['re', 'owner'], true) || ! in_array($source, ['contractor', 'qs', 're'], true)) {
            return ['status' => 'inaccessible'];
        }
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }

        $queue = $audience === 'owner'
            ? $this->ownerQueue->execute($user, $contractId)
            : $this->actorQueue->execute($user, $contractId, 're');
        $currentActor = $this->authority->customerAccountFor($user);
        if ($queue['status'] !== 'ok' || $currentActor === null || $currentActor->id !== $actor->id
            || $currentActor->company_id !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $item = null;
        foreach ($queue['items'] ?? [] as $candidate) {
            if (($candidate['disputeId'] ?? null) === $disputeId) {
                $item = $candidate;
                break;
            }
        }
        if ($item === null) {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $row = $audience === 'owner'
            ? $this->findOwnerRow($contract->id, $contract->projectId, $contract->businessVersion, $disputeId)
            : $this->findReRow($contract->id, $contract->projectId, $contract->businessVersion, $actor->id, $disputeId);
        if ($row === null) {
            return ['status' => 'inaccessible'];
        }

        $refs = match ($source) {
            'contractor' => $this->decodeRefs($row->contractor_evidence_refs ?? null),
            'qs' => $this->decodeRefs($row->qs_evidence_refs ?? null),
            're' => $this->decodeRefs($row->re_evidence_refs ?? null),
        };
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
        $scopeContract = is_array($scope) ? ($scope['contractId'] ?? null) : null;
        if (! is_string($recordType) || ! is_string($recordId) || ! is_int($version) || $scopeContract !== $contractId) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->versions->findOriginalVersionForOwnerScope($fileVersionId, $contract->projectId, $contractId, $recordType, $recordId, $version);
        if (! $metadata instanceof FileVersionMetadata || ! $this->samePin($metadata->evidenceRef, $ref)) {
            return ['status' => 'inaccessible'];
        }
        if ($audience === 're' && in_array($source, ['qs', 're'], true)
            && ($metadata->uploaderCompanyId !== $actor->company_id || ($scope['companyId'] ?? null) !== $actor->company_id)) {
            return ['status' => 'inaccessible'];
        }
        $kind = match ($source) {
            'qs' => 'ipc-qs-decision', 're' => 'ipc-quantity-dispute-re', default => null
        };
        if ($kind !== null && $metadata->evidenceKind !== $kind) {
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
        $context = ['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'disputeId' => $disputeId,
            'claimId' => $item['claimId'] ?? ($item['claimRef']['recordId'] ?? null), 'claimLineId' => $item['claimLineId'] ?? null,
            'projectId' => $contract->projectId, 'contractId' => $contractId, 'businessVersion' => (int) ($item['ipcBusinessVersion'] ?? ($item['claimRef']['businessVersion'] ?? 0)),
            'audience' => $audience, 'source' => $source, 'userId' => $user->id];
        $this->audit($actor->id, $actor->company_id, $contract->projectId, $disputeId, $context, 'payments.ipc.quantity-dispute.evidence.download.started');

        return ['status' => 'ready', 'delivery' => new ReQsEvidenceDelivery(
            $deliveryId, $fileVersionId, $metadata->filename, $stream, (string) ($context['claimId'] ?? $disputeId),
            (string) ($context['claimLineId'] ?? $disputeId), $contract->projectId, $contractId, $actor->id, $actor->company_id,
            $user->id, (int) $context['businessVersion'],
        )];
    }

    public function recordCompleted(ReQsEvidenceDelivery $delivery, int $bytesSent, string $disputeId, string $audience, string $source): void
    {
        $this->audit($delivery->actorId, $delivery->companyId, $delivery->projectId, $disputeId, [
            'fileVersionId' => $delivery->fileVersionId, 'deliveryId' => $delivery->deliveryId, 'claimId' => $delivery->claimId,
            'claimLineId' => $delivery->claimLineId, 'projectId' => $delivery->projectId, 'contractId' => $delivery->contractId,
            'businessVersion' => $delivery->businessVersion, 'userId' => $delivery->userId, 'bytesSent' => $bytesSent,
            'audience' => $audience, 'source' => $source,
        ], 'payments.ipc.quantity-dispute.evidence.download.completed');
    }

    private function findOwnerRow(string $contractId, string $projectId, int $contractVersion, string $disputeId): ?object
    {
        foreach ($this->claims->ownerEscalatedQuantityDisputes($contractId, $projectId, $contractVersion) as $row) {
            if ($row->dispute_id === $disputeId) {
                return $row;
            }
        }

        return null;
    }

    private function findReRow(string $contractId, string $projectId, int $contractVersion, string $actorId, string $disputeId): ?object
    {
        foreach ($this->claims->quantityDisputesForActor($contractId, $projectId, $contractVersion, $actorId, 're') as $row) {
            if ($row->dispute_id === $disputeId) {
                return $row;
            }
        }

        return null;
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
    private function audit(string $actorId, string $companyId, string $projectId, string $disputeId, array $metadata, string $action): void
    {
        $at = now();
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $actorId,
            'company_id' => $companyId, 'project_id' => $projectId, 'contract_id' => $metadata['contractId'], 'record_id' => $disputeId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
    }
}
