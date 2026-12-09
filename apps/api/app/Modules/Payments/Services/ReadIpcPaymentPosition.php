<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;

final readonly class ReadIpcPaymentPosition
{
    public function __construct(
        private CurrentCustomerAccountReader $authority,
        private ScopedAccessAuthorizer $access,
        private SiteContractSourceReader $contracts,
        private IpcInstallmentLedgerRepository $ledger,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $claimId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->id !== $contractId) {
            return ['status' => 'inaccessible'];
        }
        $position = $this->ledger->paymentPositionForClaim($claimId);
        if ($position === null || $position->contract_id !== $contract->id || $position->project_id !== $contract->projectId
            || (int) $position->contract_business_version !== $contract->businessVersion || $position->state !== 'submitted'
            || $position->instruction_id === null || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->canRead($account->id, $account->company_id, $contract)) {
            return ['status' => 'inaccessible'];
        }

        $items = $this->ledger->installmentsForClaim($claimId, (int) $position->business_version);
        $receipts = $this->ledger->receiptsForClaim($claimId, (int) $position->business_version);
        $receiptsByInstallment = [];
        foreach ($receipts as $receipt) {
            $receiptsByInstallment[$receipt->installment_id] = $receipt->received_at;
        }
        $verifiedPaidMinor = array_sum(array_map(static fn (object $item): int => (int) $item->amount_minor, $items));
        $payableKnown = $position->payable_id !== null && $position->payable_currency !== null && $position->payable_business_version !== null
            && (int) $position->payable_business_version === (int) $position->business_version;
        $approvedPayableMinor = $payableKnown ? (int) $position->amount_minor : null;
        try {
            $projection = IpcPaymentSettlementProjection::from($approvedPayableMinor, $verifiedPaidMinor);
        } catch (\DomainException) {
            return ['status' => 'source-conflict'];
        }
        $canVerifyInstallment = $account->company_id === $contract->ownerCompanyId
            && ! in_array($account->id, array_filter([
                (string) $position->submitted_by_customer_account_id,
                (string) $position->qs_customer_account_id,
                (string) $position->re_customer_account_id,
                (string) $position->owner_customer_account_id,
                (string) ($position->payable_owner_customer_account_id ?? ''),
            ]), true)
            && $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'payment.installment.verify',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['owner-finance'],
                phase: 'Payment',
                recordState: 'OwnerApproved',
            ));
        $canPreviewApprovedPayable = $account->company_id === $contract->ownerCompanyId
            && ($this->access->allows(new ScopedAccessRequest(
                $account->id,
                'ipc.owner-approve',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['owner-ceo', 'owner-finance'],
                phase: 'Payment',
                recordState: 're-certified',
            )) || $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'payment.installment.verify',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['owner-finance'],
                phase: 'Payment',
                recordState: 'OwnerApproved',
            )));

        return ['status' => 'ready', 'data' => [
            'ipcVersionRef' => ['recordType' => 'ipc-version', 'recordId' => $position->claim_id, 'businessVersion' => (int) $position->business_version],
            'recordVersion' => (int) $position->record_version,
            'ownerInstructionRef' => $position->instruction_id === null ? null : ['recordType' => 'ipc-owner-instruction', 'recordId' => $position->instruction_id, 'businessVersion' => 1],
            'status' => $projection['status'],
            'paymentStatus' => $projection['paymentStatus'],
            'paymentAvailability' => $projection['paymentAvailability'],
            'approvedPayableMinor' => $projection['approvedPayableMinor'],
            'approvedPayableEvidenceFileVersionId' => $canPreviewApprovedPayable && $payableKnown
                && isset($position->evidence_file_version_id) && is_string($position->evidence_file_version_id) ? $position->evidence_file_version_id : null,
            'currency' => $payableKnown ? $position->payable_currency : null,
            'verifiedPaidMinor' => $projection['verifiedPaidMinor'],
            'balanceDueMinor' => $projection['balanceDueMinor'],
            'dueClockOrigin' => $position->due_clock_origin,
            'dueDate' => null,
            'canVerifyInstallment' => $canVerifyInstallment && $projection['paymentAvailability']['status'] === 'Available' && ($projection['balanceDueMinor'] ?? 0) > 0,
            'installments' => array_map(fn (object $item): array => [
                'installmentRef' => ['recordType' => 'ipc-payment-installment', 'recordId' => $item->id, 'businessVersion' => 1],
                'eventId' => $item->event_id,
                'verifiedTransferId' => $item->verified_transfer_id,
                'transferReference' => $item->transfer_reference,
                'amountMinor' => (int) $item->amount_minor,
                'currency' => $item->currency,
                'transferredAt' => $item->transferred_at,
                'verifiedAt' => $item->verified_at,
                'evidenceFileVersionIds' => json_decode($item->evidence_file_version_ids, true),
                'receiptReceivedAt' => $receiptsByInstallment[$item->id] ?? null,
                'canConfirmReceipt' => $account->company_id === $contract->awardedCompanyId
                    && $item->verifying_customer_account_id !== $account->id
                    && ! isset($receiptsByInstallment[$item->id])
                    && $this->access->allows(new ScopedAccessRequest(
                        $account->id,
                        'payment.receipt.confirm',
                        ScopedGrantScope::contract($contract->projectId, $contract->id),
                        AppointmentRequirement::None,
                        now(),
                        ['contractor-director'],
                        phase: 'Payment',
                        recordState: $projection['paymentStatus'],
                    )),
            ], $items),
        ]];
    }

    private function canRead(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        if (! in_array($companyId, [$contract->ownerCompanyId, $contract->awardedCompanyId], true)) {
            return false;
        }
        $contractRead = $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'contract.read',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            phase: 'Contracts',
            recordState: $contract->state,
        ));
        if ($contractRead) {
            return true;
        }

        return $companyId === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payment.installment.verify',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            ['owner-finance'],
            phase: 'Payment',
            recordState: 'OwnerApproved',
        ));
    }

    private function contractIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }
}
