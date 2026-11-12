<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * @phpstan-type IpcReceiptTransactionResult
 *     array{status:'already-received'}
 *     | array{status:'confirmed',result:array{reference:array{recordType:'ipc-payment-receipt',recordId:non-empty-string,businessVersion:1},paymentEventId:string,outcome:'committed',receivedAt:string|null,paymentStatusChanged:false}}
 *     | array{status:'denied'}
 *     | array{status:'duty-separation'}
 *     | array{status:'payment-not-found'}
 *     | array{status:'replayed',result:array{reference:array{recordType:'ipc-payment-receipt',recordId:mixed,businessVersion:1},paymentEventId:string,outcome:'historical-result',receivedAt:mixed,paymentStatusChanged:false}}
 *     | array{status:'retry-conflict'}
 *     | array{status:'source-changed'}
 */
final readonly class ConfirmIpcPaymentReceipt
{
    private const ROLE = 'contractor-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
    ) {}

    /** @param array{command_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,installment_event_id:string} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        /** @var \Closure(): IpcReceiptTransactionResult $transaction */
        $transaction = function () use ($user, $account, $input): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $claim = $this->claims->claimForUpdate($input['claim_id']);
            $contract = $claim === null ? null : $this->contracts->contractForSiteForUpdate($claim->contract_id);
            if (! $this->contractIsAvailable($contract) || $claim === null || $claim->contract_id !== $contract->id
                || $claim->project_id !== $contract->projectId
                || (int) $claim->contract_business_version !== $contract->businessVersion
                || $claim->state !== 'submitted'
                || (int) $claim->business_version !== $input['expected_business_version']) {
                return ['status' => 'source-changed'];
            }
            $instruction = $this->claims->ownerInstructionForClaimForUpdate($claim->id);
            if ($instruction === null || $instruction->contract_id !== $contract->id
                || (int) $instruction->target_business_version !== (int) $claim->business_version
                || (int) $instruction->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'source-changed'];
            }
            if ($account->company_id !== $contract->awardedCompanyId
                || (! $this->authorized($account->id, $contract, 'PartiallyPaid') && ! $this->authorized($account->id, $contract, 'Paid'))) {
                return ['status' => 'denied'];
            }

            $prior = $this->ledger->receiptForCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->receipt_customer_account_id !== $account->id || $prior->claim_id !== $claim->id
                    || $prior->installment_id !== $this->ledger->installmentForEventForUpdate($input['installment_event_id'])?->id) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => [
                    'reference' => ['recordType' => 'ipc-payment-receipt', 'recordId' => $prior->id, 'businessVersion' => 1],
                    'paymentEventId' => $input['installment_event_id'], 'outcome' => 'historical-result',
                    'receivedAt' => $prior->received_at, 'paymentStatusChanged' => false,
                ]];
            }

            $installment = $this->ledger->installmentForEventForUpdate($input['installment_event_id']);
            if ($installment === null || $installment->claim_id !== $claim->id
                || (int) $installment->claim_business_version !== (int) $claim->business_version) {
                return ['status' => 'payment-not-found'];
            }
            if ((string) $installment->verifying_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }
            if ($this->ledger->receiptForInstallmentForUpdate($installment->id) !== null) {
                return ['status' => 'already-received'];
            }

            $at = now();
            $receiptId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $result = [
                'reference' => ['recordType' => 'ipc-payment-receipt', 'recordId' => $receiptId, 'businessVersion' => 1],
                'paymentEventId' => $input['installment_event_id'],
                'outcome' => 'committed',
                'receivedAt' => $at->toISOString(),
                'paymentStatusChanged' => false,
            ];
            $this->ledger->createReceipt([
                'id' => $receiptId,
                'installment_id' => $installment->id,
                'claim_id' => $claim->id,
                'receipt_customer_account_id' => $account->id,
                'receipt_role_id' => self::ROLE,
                'command_id' => $input['command_id'],
                'event_id' => $eventId,
                'received_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->ledger->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.receipt.confirm', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id,
                'metadata' => json_encode(['receiptId' => $receiptId, 'installmentId' => $installment->id, 'paymentEventId' => $input['installment_event_id'], 'paymentStatusChanged' => false], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                ['projectId' => $contract->projectId, 'companyId' => $account->company_id, 'contractId' => $contract->id],
                $at,
                $account->id,
                self::ROLE,
                $input['command_id'],
                'ipc.receipt-confirm',
            );
            $event['payload']['evidenceRefs'] = [];
            $event['payload']['paymentEventId'] = $input['installment_event_id'];
            $this->ledger->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim-payment-receipt', 'aggregate_id' => $receiptId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

            return ['status' => 'confirmed', 'result' => $result];
        };

        return DB::transaction($transaction, 3);
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $recordState): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payment.receipt.confirm',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            [self::ROLE],
            phase: 'Payment',
            recordState: $recordState,
        ));
    }
}
