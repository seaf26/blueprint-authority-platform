<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcInstallmentLedgerRepository implements IpcInstallmentLedgerRepository
{
    public function approvedPayableForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_approved_payables')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function installmentCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_installment_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function installmentForTransferIdForUpdate(string $transferId): ?object
    {
        return DB::table('payment_ipc_claim_installments')->where('verified_transfer_id', $transferId)->lockForUpdate()->first();
    }

    public function installmentForUpdate(string $installmentId): ?object
    {
        return DB::table('payment_ipc_claim_installments')->where('id', $installmentId)->lockForUpdate()->first();
    }

    public function installmentForEventForUpdate(string $eventId): ?object
    {
        return DB::table('payment_ipc_claim_installments')->where('event_id', $eventId)->lockForUpdate()->first();
    }

    public function receiptForInstallmentForUpdate(string $installmentId): ?object
    {
        return DB::table('payment_ipc_claim_receipts')->where('installment_id', $installmentId)->lockForUpdate()->first();
    }

    public function receiptForCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_receipts')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function installmentTotalMinorForClaimForUpdate(string $claimId, int $businessVersion): int
    {
        $amount = DB::table('payment_ipc_claim_installments')
            ->where('claim_id', $claimId)
            ->where('claim_business_version', $businessVersion)
            ->lockForUpdate()
            ->sum('amount_minor');

        return (int) $amount;
    }

    public function paymentPositionForClaim(string $claimId): ?object
    {
        return DB::table('payment_ipc_claims as claim')
            ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_approved_payables as payable', 'payable.instruction_id', '=', 'instruction.id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_qs_decisions as qs', 'qs.id', '=', 're.qs_decision_id')
            ->where('claim.id', $claimId)
            ->first([
                'claim.id as claim_id', 'claim.contract_id', 'claim.project_id', 'claim.contract_business_version',
                'claim.business_version', 'claim.state', 'claim.submitted_by_customer_account_id',
                'instruction.id as instruction_id', 'instruction.issued_at',
                'instruction.target_concurrency_version as record_version',
                'instruction.owner_customer_account_id', 'payable.id as payable_id', 'payable.amount_minor',
                'payable.currency as payable_currency', 'payable.evidence_file_version_id', 'payable.claim_business_version as payable_business_version',
                'payable.owner_customer_account_id as payable_owner_customer_account_id',
                're.clock_started_at as due_clock_origin', 're.re_customer_account_id',
                'qs.qs_customer_account_id',
            ]);
    }

    public function createApprovedPayable(array $record): void
    {
        DB::table('payment_ipc_claim_approved_payables')->insert($record);
    }

    public function createInstallment(array $record): void
    {
        DB::table('payment_ipc_claim_installments')->insert($record);
    }

    public function createInstallmentCommand(array $command): void
    {
        DB::table('payment_ipc_claim_installment_commands')->insert($command);
    }

    public function createReceipt(array $receipt): void
    {
        DB::table('payment_ipc_claim_receipts')->insert($receipt);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('payment_ipc_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }

    public function installmentsForClaim(string $claimId, int $businessVersion): array
    {
        return DB::table('payment_ipc_claim_installments')
            ->where('claim_id', $claimId)
            ->where('claim_business_version', $businessVersion)
            ->orderBy('transferred_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function receiptsForClaim(string $claimId, int $businessVersion): array
    {
        return DB::table('payment_ipc_claim_receipts as receipt')
            ->join('payment_ipc_claim_installments as installment', 'installment.id', '=', 'receipt.installment_id')
            ->where('receipt.claim_id', $claimId)
            ->where('installment.claim_business_version', $businessVersion)
            ->orderBy('receipt.received_at')
            ->orderBy('receipt.id')
            ->get(['receipt.id', 'receipt.installment_id', 'receipt.receipt_customer_account_id', 'receipt.receipt_role_id', 'receipt.received_at'])
            ->all();
    }
}
