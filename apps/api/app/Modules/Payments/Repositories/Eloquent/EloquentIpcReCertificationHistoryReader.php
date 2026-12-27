<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcReCertificationHistoryReader;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcReCertificationHistoryReader implements IpcReCertificationHistoryReader
{
    public function certificationsForContract(string $contractId, string $projectId, int $limit, int $offset): array
    {
        return DB::table('payment_ipc_claim_re_certifications as certification')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'certification.claim_id')
            ->join('payment_ipc_claim_qs_decisions as decision', 'decision.id', '=', 'certification.qs_decision_id')
            ->where('certification.contract_id', $contractId)
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            // Variation claims carry a % done, not quantities; they are listed with the variations.
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('payment_ipc_claim_variation_lines as variation')->whereColumn('variation.claim_id', 'claim.id'))
            ->whereColumn('certification.claim_id', 'claim.id')
            ->whereColumn('certification.qs_decision_id', 'decision.id')
            ->whereColumn('decision.claim_id', 'claim.id')
            ->whereColumn('decision.contract_id', 'certification.contract_id')
            ->whereColumn('certification.target_business_version', 'decision.target_business_version')
            ->orderByDesc('certification.clock_started_at')
            ->orderBy('certification.id')
            ->offset($offset)
            ->limit($limit)
            ->get([
                'certification.id as certification_id',
                'certification.business_version as certification_business_version',
                'claim.id as claim_id',
                'certification.target_business_version',
                'claim.contract_business_version',
                'claim.project_id',
                'decision.id as qs_decision_id',
                'decision.business_version as qs_decision_business_version',
                'decision.certified_quantity',
                'certification.clock_started_at',
            ])
            ->map(static fn (object $row): object => (object) [
                'certification_id' => (string) $row->certification_id,
                'certification_business_version' => (int) $row->certification_business_version,
                'claim_id' => (string) $row->claim_id,
                'target_business_version' => (int) $row->target_business_version,
                'contract_business_version' => (int) $row->contract_business_version,
                'project_id' => (string) $row->project_id,
                'qs_decision_id' => (string) $row->qs_decision_id,
                'qs_decision_business_version' => (int) $row->qs_decision_business_version,
                'certified_quantity' => (string) $row->certified_quantity,
                'clock_started_at' => (string) $row->clock_started_at,
            ])
            ->all();
    }
}
