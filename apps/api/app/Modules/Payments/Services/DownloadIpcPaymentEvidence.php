<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use Illuminate\Support\Str;

/** Delivers only evidence still pinned to an approved payable or verified installment. */
final readonly class DownloadIpcPaymentEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:IpcPaymentEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $claimId, string $kind, string $fileVersionId): array
    {
        if (! in_array($kind, ['approved-payable', 'payment-transfer'], true)) {
            return ['status' => 'inaccessible'];
        }
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $claim = $this->claims->claimForUpdate($claimId);
        if ($actor === null || ! $this->available($contract) || $claim === null
            || ($claim->id ?? null) !== $claimId
            || $claim->contract_id !== $contractId || $claim->project_id !== $contract->projectId
            || (int) $claim->contract_business_version !== $contract->businessVersion || $claim->state !== 'submitted'
        ) {
            return ['status' => 'inaccessible'];
        }

        $businessVersion = (int) $claim->business_version;
        if ($businessVersion < 1) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForOwnerScope(
            $fileVersionId, $contract->projectId, $contractId, 'ipc-version', $claimId, $businessVersion,
        );
        $expectedKind = $kind === 'approved-payable' ? 'ipc-approved-payable' : 'payment-transfer';
        if (! $metadata instanceof FileVersionMetadata || $metadata->lifecycle !== 'original' || $metadata->evidenceKind !== $expectedKind
            || ($metadata->evidenceRef['fileVersionId'] ?? null) !== $fileVersionId
            || ! is_string($metadata->evidenceRef['objectVersionId'] ?? null)
            || ! is_string($metadata->evidenceRef['checksumSha256'] ?? null)
            || ! in_array($metadata->mediaType, ['application/pdf', 'image/jpeg', 'image/png'], true)
            || ($metadata->evidenceRef['scope']['projectId'] ?? null) !== $contract->projectId
            || ($metadata->evidenceRef['scope']['contractId'] ?? null) !== $contractId
            || ($metadata->evidenceRef['scope']['companyId'] ?? null) !== $contract->ownerCompanyId
            || $metadata->uploaderCompanyId !== $contract->ownerCompanyId
            || ($metadata->evidenceRef['owningBusinessVersion']['recordType'] ?? null) !== 'ipc-version'
            || ($metadata->evidenceRef['owningBusinessVersion']['recordId'] ?? null) !== $claimId
            || ($metadata->evidenceRef['owningBusinessVersion']['businessVersion'] ?? null) !== $businessVersion) {
            return ['status' => 'inaccessible'];
        }
        $isPinned = $this->isPinned($kind, $claimId, $businessVersion, $fileVersionId);
        if (! $this->canRead($actor->id, $actor->company_id, $contract, $kind, $isPinned)) {
            return ['status' => 'inaccessible'];
        }

        $stream = $this->objects->open($metadata->evidenceRef['objectVersionId'], $metadata->evidenceRef['checksumSha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($expectedBytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $delivery = new IpcPaymentEvidenceDelivery(
            (string) Str::uuid(), $fileVersionId, $metadata->filename, $metadata->mediaType, $stream, $expectedBytes,
            $contract->projectId, $contractId, $claimId, $businessVersion, $expectedKind,
            $actor->id, $actor->company_id, $user->id,
        );
        $this->audit($delivery, 'payments.ipc-payment-evidence.download.started');

        return ['status' => 'ready', 'delivery' => $delivery];
    }

    public function recordCompleted(IpcPaymentEvidenceDelivery $delivery, int $bytesSent): void
    {
        $this->audit($delivery, 'payments.ipc-payment-evidence.download.completed', $bytesSent);
    }

    private function isPinned(string $kind, string $claimId, int $businessVersion, string $fileVersionId): bool
    {
        if ($kind === 'approved-payable') {
            $payable = $this->ledger->approvedPayableForClaimForUpdate($claimId);

            return $payable !== null && (int) $payable->claim_business_version === $businessVersion
                && $payable->evidence_file_version_id === $fileVersionId;
        }
        foreach ($this->ledger->installmentsForClaim($claimId, $businessVersion) as $installment) {
            $ids = json_decode((string) $installment->evidence_file_version_ids, true);
            if (is_array($ids) && in_array($fileVersionId, $ids, true)) {
                return true;
            }
        }

        return false;
    }

    private function canRead(string $accountId, string $companyId, SiteContractSnapshot $contract, string $kind, bool $isPinned): bool
    {
        $isOwner = $companyId === $contract->ownerCompanyId;
        $isAwardedContractor = $companyId === $contract->awardedCompanyId;
        if (! $isOwner && ! $isAwardedContractor) {
            return false;
        }
        if ($kind === 'approved-payable' && ! $isOwner) {
            return false;
        }
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $canReadContract = $this->access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', $scope, AppointmentRequirement::None, now(),
            phase: 'Contracts', recordState: $contract->state,
        ));
        if ($kind === 'approved-payable') {
            return $isPinned && $this->access->allows(new ScopedAccessRequest(
                $accountId, 'ipc.owner-approve', $scope, AppointmentRequirement::None, now(),
                ['owner-ceo', 'owner-finance'], phase: 'Payment', recordState: 're-certified',
            )) || ($isPinned && $this->access->allows(new ScopedAccessRequest(
                $accountId, 'payment.installment.verify', $scope, AppointmentRequirement::None, now(),
                ['owner-finance'], phase: 'Payment', recordState: 'OwnerApproved',
            )));
        }
        if ($isOwner && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'payment.installment.verify', $scope, AppointmentRequirement::None, now(),
            ['owner-finance'], phase: 'Payment', recordState: 'OwnerApproved',
        ))) {
            return true;
        }

        return $isPinned && $canReadContract && ($isOwner || $isAwardedContractor);
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function audit(IpcPaymentEvidenceDelivery $delivery, string $action, ?int $bytesSent = null): void
    {
        $metadata = [
            'fileVersionId' => $delivery->fileVersionId, 'deliveryId' => $delivery->deliveryId,
            'projectId' => $delivery->projectId, 'contractId' => $delivery->contractId,
            'ipcVersionId' => $delivery->claimId, 'businessVersion' => $delivery->businessVersion,
            'evidenceKind' => $delivery->evidenceKind, 'userId' => $delivery->userId,
        ];
        if ($bytesSent !== null) {
            $metadata['bytesSent'] = $bytesSent;
        }
        $at = now();
        $this->ledger->appendAudit([
            'id' => (string) Str::uuid(), 'action' => $action,
            'actor_customer_account_id' => $delivery->actorId, 'company_id' => $delivery->companyId,
            'project_id' => $delivery->projectId, 'contract_id' => $delivery->contractId,
            'record_id' => $delivery->claimId, 'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
    }
}
