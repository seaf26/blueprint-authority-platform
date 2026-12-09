<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use Illuminate\Http\UploadedFile;

/** Uploads immutable source files only while the actor may make the corresponding exact IPC decision. */
final readonly class UploadIpcPaymentEvidence
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-finance'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function approvedPayable(User $user, string $contractId, string $claimId, int $businessVersion, int $recordVersion, string $commandId, UploadedFile $file): array
    {
        $resolve = fn () => $this->ownerSource($user, $contractId, $claimId, $businessVersion, $recordVersion);
        $source = $resolve();
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->outcome($this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'ipc-version', owningRecordId: $claimId,
            businessVersion: $businessVersion, stillAuthorized: fn (bool $replay): bool => $this->sameActor($source, $resolve()),
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'ipc-approved-payable',
            commandContext: ['contractId' => $contractId, 'ipcVersionId' => $claimId, 'businessVersion' => $businessVersion, 'expectedConcurrencyVersion' => $recordVersion, 'purpose' => 'owner-approved-payable'],
        )));
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function paymentTransfer(User $user, string $contractId, string $claimId, int $businessVersion, int $recordVersion, string $commandId, UploadedFile $file): array
    {
        $resolve = fn () => $this->financeSource($user, $contractId, $claimId, $businessVersion, $recordVersion);
        $source = $resolve();
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->outcome($this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'ipc-version', owningRecordId: $claimId,
            businessVersion: $businessVersion, stillAuthorized: fn (bool $replay): bool => $this->sameActor($source, $resolve()),
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'payment-transfer',
            commandContext: ['contractId' => $contractId, 'ipcVersionId' => $claimId, 'businessVersion' => $businessVersion, 'expectedConcurrencyVersion' => $recordVersion, 'purpose' => 'finance-verified-installment'],
        )));
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function ownerSource(User $user, string $contractId, string $claimId, int $businessVersion, int $recordVersion): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $claim = $this->claims->claimForUpdate($claimId);
        $qs = $claim === null ? null : $this->claims->qsDecisionForClaimForUpdate($claimId);
        $re = $claim === null ? null : $this->claims->reCertificationForClaimForUpdate($claimId);
        if ($account === null || ! $this->available($contract) || $claim === null || $qs === null || $re === null
            || $account->company_id !== $contract->ownerCompanyId || $claim->contract_id !== $contractId
            || $claim->project_id !== $contract->projectId || $claim->state !== 'submitted'
            || (int) $claim->business_version !== $businessVersion || (int) ($claim->record_version ?? $claim->business_version) !== $recordVersion || (int) $claim->contract_business_version !== $contract->businessVersion
            || $qs->contract_id !== $contractId || $re->contract_id !== $contractId || $re->qs_decision_id !== $qs->id
            || (int) $qs->target_business_version !== $businessVersion || (int) $re->target_business_version !== $businessVersion
            || (int) $qs->target_concurrency_version !== $recordVersion || (int) $re->target_concurrency_version !== $recordVersion
            // Before approval, or after an approval that carried no payable amount (which SetIpcApprovedPayable can add once).
            || ($this->claims->ownerInstructionForClaimForUpdate($claimId) !== null && $this->ledger->approvedPayableForClaimForUpdate($claimId) !== null)
            || in_array($account->id, [(string) $claim->submitted_by_customer_account_id, (string) $qs->qs_customer_account_id, (string) $re->re_customer_account_id], true)) {
            return null;
        }

        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $account->id, 'ipc.owner-approve', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), self::OWNER_ROLES, phase: 'Payment', recordState: 're-certified',
        ));
        if (! array_intersect($roles, self::OWNER_ROLES)) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function financeSource(User $user, string $contractId, string $claimId, int $businessVersion, int $recordVersion): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $claim = $this->claims->claimForUpdate($claimId);
        if ($account === null || ! $this->available($contract) || $claim === null || $account->company_id !== $contract->ownerCompanyId
            || $claim->contract_id !== $contractId || $claim->project_id !== $contract->projectId || $claim->state !== 'submitted'
            || (int) $claim->business_version !== $businessVersion || (int) ($claim->record_version ?? $claim->business_version) !== $recordVersion || (int) $claim->contract_business_version !== $contract->businessVersion) {
            return null;
        }
        $instruction = $this->claims->ownerInstructionForClaimForUpdate($claimId);
        $payable = $this->ledger->approvedPayableForClaimForUpdate($claimId);
        $qs = $this->claims->qsDecisionForClaimForUpdate($claimId);
        $re = $this->claims->reCertificationForClaimForUpdate($claimId);
        if ($instruction === null || $payable === null || $qs === null || $re === null
            || $instruction->contract_id !== $contractId || $instruction->claim_id !== $claimId
            || $payable->instruction_id !== $instruction->id || $payable->claim_id !== $claimId
            || (int) $payable->claim_business_version !== $businessVersion
            || (int) $instruction->target_business_version !== $businessVersion
            || (int) $instruction->target_concurrency_version !== $recordVersion
            || $re->qs_decision_id !== $qs->id || (int) $qs->target_business_version !== $businessVersion
            || (int) $re->target_business_version !== $businessVersion || (int) $qs->target_concurrency_version !== $recordVersion
            || (int) $re->target_concurrency_version !== $recordVersion
            || in_array($account->id, [(string) $claim->submitted_by_customer_account_id, (string) $qs->qs_customer_account_id, (string) $re->re_customer_account_id, (string) $instruction->owner_customer_account_id], true)
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id, 'payment.installment.verify', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), ['owner-finance'], phase: 'Payment', recordState: 'OwnerApproved',
            ))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /**
     * @param  array{actorId:string,companyId:string,projectId:string}  $expected
     * @param  array{actorId:string,companyId:string,projectId:string}|null  $current
     */
    private function sameActor(array $expected, ?array $current): bool
    {
        return $current !== null && $current['actorId'] === $expected['actorId'] && $current['companyId'] === $expected['companyId'];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    private function outcome(object $outcome): array
    {
        return match ($outcome->status) {
            'created' => ['status' => 'uploaded', 'result' => $outcome->record],
            'replayed' => ['status' => 'replayed', 'result' => $outcome->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }
}
