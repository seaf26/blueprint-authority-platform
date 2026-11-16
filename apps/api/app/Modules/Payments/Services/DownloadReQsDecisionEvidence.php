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

/** Delivers only exact QS decision evidence listed on a current RE or Owner claim queue line. */
final readonly class DownloadReQsDecisionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ListPendingReIpcClaims $queue,
        private ListPendingOwnerIpcClaims $ownerQueue,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
        private IpcClaimRepository $claims,
    ) {}

    /** @return array{status:string,delivery?:ReQsEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $claimId, string $lineId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $queue = $this->queue->execute($user, $contractId);
        $currentAccount = $this->authority->customerAccountFor($user);
        if ($account === null || $currentAccount === null || $queue['status'] !== 'ok'
            || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }

        return $this->deliver($user, $account->id, $account->company_id, $account->company_id, $contractId, $claimId, $lineId, $fileVersionId, $queue['items']);
    }

    /** @return array{status:string,delivery?:ReQsEvidenceDelivery} */
    public function executeForOwner(User $user, string $contractId, string $claimId, string $lineId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $queue = $this->ownerQueue->execute($user, $contractId);
        $currentAccount = $this->authority->customerAccountFor($user);
        if ($account === null || $currentAccount === null || $queue['status'] !== 'ok'
            || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }

        return $this->deliver($user, $account->id, $account->company_id, null, $contractId, $claimId, $lineId, $fileVersionId, $queue['items']);
    }

    /** @param list<array<string,mixed>> $items
     * @return array{status:string,delivery?:ReQsEvidenceDelivery}
     */
    private function deliver(User $user, string $actorId, string $companyId, ?string $requiredEvidenceCompanyId, string $contractId, string $claimId, string $lineId, string $fileVersionId, array $items): array
    {
        $claim = null;
        $line = null;
        foreach ($items as $candidate) {
            if ($candidate['claimId'] !== $claimId) {
                continue;
            }
            $claim = $candidate;
            foreach ($candidate['lines'] as $candidateLine) {
                if ($candidateLine['claimLineId'] === $lineId) {
                    $line = $candidateLine;
                    break;
                }
            }
            break;
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($claim === null || $line === null
            || ! in_array($fileVersionId, $line['qsEvidenceFileVersionIds'], true)
            || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->versions->findOriginalVersionForOwnerScope(
            $fileVersionId,
            $contract->projectId,
            $contractId,
            'ipc-claim-line',
            $lineId,
            (int) $claim['businessVersion'],
        );
        if (! $metadata instanceof FileVersionMetadata || $metadata->evidenceKind !== 'ipc-qs-decision') {
            return ['status' => 'inaccessible'];
        }
        if ($requiredEvidenceCompanyId !== null && ($metadata->uploaderCompanyId !== $requiredEvidenceCompanyId
            || ($metadata->evidenceRef['scope']['companyId'] ?? null) !== $requiredEvidenceCompanyId)) {
            return ['status' => 'inaccessible'];
        }

        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        $stream = is_string($objectVersionId) && is_string($checksum)
            ? $this->objects->open($objectVersionId, $checksum)
            : false;
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'fileVersionId' => $fileVersionId,
            'deliveryId' => $deliveryId,
            'claimId' => $claimId,
            'claimLineId' => $lineId,
            'projectId' => $contract->projectId,
            'contractId' => $contractId,
            'businessVersion' => (int) $claim['businessVersion'],
            'userId' => $user->id,
        ];
        $this->audit($actorId, $companyId, $contract->projectId, $claimId, $context, 'payments.ipc.qs-evidence.download.started');

        return ['status' => 'ready', 'delivery' => new ReQsEvidenceDelivery(
            $deliveryId, $fileVersionId, $metadata->filename, $stream, $claimId, $lineId,
            $contract->projectId, $contractId, $actorId, $companyId, $user->id,
            (int) $claim['businessVersion'],
        )];
    }

    public function recordCompleted(ReQsEvidenceDelivery $delivery, int $bytesSent): void
    {
        $this->audit($delivery->actorId, $delivery->companyId, $delivery->projectId, $delivery->claimId, [
            'fileVersionId' => $delivery->fileVersionId,
            'deliveryId' => $delivery->deliveryId,
            'claimId' => $delivery->claimId,
            'claimLineId' => $delivery->claimLineId,
            'projectId' => $delivery->projectId,
            'contractId' => $delivery->contractId,
            'businessVersion' => $delivery->businessVersion,
            'userId' => $delivery->userId,
            'bytesSent' => $bytesSent,
        ], 'payments.ipc.qs-evidence.download.completed');
    }

    /** @param array<string,mixed> $metadata */
    private function audit(string $actorId, string $companyId, string $projectId, string $claimId, array $metadata, string $action): void
    {
        $at = now();
        $this->claims->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $actorId,
            'company_id' => $companyId,
            'project_id' => $projectId,
            'contract_id' => $metadata['contractId'],
            'record_id' => $claimId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
    }
}
