<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcPaymentStatusHistoryReader;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcPaymentStatusHistoryReader implements IpcPaymentStatusHistoryReader
{
    public function ownerInstructionHistoryForContract(string $contractId, string $projectId): array
    {
        $installments = DB::table('payment_ipc_claim_installments as installment')
            ->join('payment_ipc_claim_approved_payables as payable', 'payable.instruction_id', '=', 'installment.instruction_id')
            ->select('installment.instruction_id')
            ->selectRaw('SUM(CASE WHEN installment.claim_id = payable.claim_id AND installment.claim_business_version = payable.claim_business_version AND BINARY installment.currency = BINARY payable.currency THEN installment.amount_minor ELSE 0 END) as verified_paid_minor')
            ->selectRaw('SUM(CASE WHEN installment.claim_id = payable.claim_id AND installment.claim_business_version = payable.claim_business_version AND BINARY installment.currency = BINARY payable.currency THEN 0 ELSE 1 END) as invalid_installment_count')
            ->groupBy('installment.instruction_id');

        return DB::table('payment_ipc_claim_owner_instructions as instruction')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'instruction.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.id', '=', 'instruction.qs_decision_id')
            ->join('payment_ipc_claim_re_certifications as re', 're.id', '=', 'instruction.re_certification_id')
            ->leftJoin('payment_ipc_claim_approved_payables as payable', function ($join): void {
                $join->on('payable.instruction_id', '=', 'instruction.id')
                    ->on('payable.claim_id', '=', 'claim.id')
                    // One payable per instruction (unique). It may be added later by another Owner person with the
                    // set-approved-payable command, so the approver is not matched (as the payment position does).
                    ->on('payable.claim_business_version', '=', 'claim.business_version');
            })
            ->leftJoinSub($installments, 'settlement', 'settlement.instruction_id', '=', 'instruction.id')
            ->where('instruction.contract_id', $contractId)
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('qs.contract_id', $contractId)
            ->where('re.contract_id', $contractId)
            ->whereColumn('qs.claim_id', 'claim.id')
            ->whereColumn('re.claim_id', 'claim.id')
            ->whereColumn('re.qs_decision_id', 'qs.id')
            ->whereColumn('instruction.target_business_version', 'claim.business_version')
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereColumn('re.target_business_version', 'claim.business_version')
            ->orderByDesc('instruction.issued_at')
            ->orderBy('instruction.id')
            ->get([
                'instruction.id as instruction_id',
                'instruction.business_version as instruction_business_version',
                'claim.id as claim_id',
                'claim.business_version as claim_business_version',
                'qs.id as qs_decision_id',
                'qs.business_version as qs_decision_business_version',
                're.id as re_certification_id',
                're.business_version as re_certification_business_version',
                'instruction.issued_at',
                'payable.amount_minor as payable_amount_minor',
                'payable.currency as payable_currency',
                'settlement.verified_paid_minor',
                'settlement.invalid_installment_count',
            ])->all();
    }
}
