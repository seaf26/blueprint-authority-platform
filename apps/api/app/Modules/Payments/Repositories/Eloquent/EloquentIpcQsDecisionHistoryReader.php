<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcQsDecisionHistoryReader;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcQsDecisionHistoryReader implements IpcQsDecisionHistoryReader
{
    public function decisionsForContract(string $contractId, string $projectId, int $limit, int $offset): array
    {
        $decisions = DB::table('payment_ipc_claim_qs_decisions as decision')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'decision.claim_id')
            ->where('decision.contract_id', $contractId)
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            // Variation claims carry a % done, not quantities; they are listed with the variations.
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('payment_ipc_claim_variation_lines as variation')->whereColumn('variation.claim_id', 'claim.id'))
            ->whereColumn('decision.claim_id', 'claim.id')
            ->whereColumn('claim.contract_id', 'decision.contract_id')
            ->orderByDesc('decision.decided_at')
            ->orderBy('decision.id')
            ->offset($offset)
            ->limit($limit)
            ->get([
                'decision.id as decision_id',
                'decision.business_version as decision_business_version',
                'decision.target_business_version as decision_target_business_version',
                'claim.id as claim_id',
                'claim.business_version as claim_business_version',
                'claim.contract_business_version as claim_contract_business_version',
                'claim.project_id',
                'decision.decided_at',
                'decision.certified_quantity',
                'decision.reduction_reason',
            ]);

        if ($decisions->isEmpty()) {
            return [];
        }

        $lines = DB::table('payment_ipc_claim_lines')
            ->whereIn('claim_id', $decisions->pluck('claim_id')->all())
            ->orderBy('claim_id')
            ->orderBy('id')
            ->get([
                'id as line_id',
                'claim_id',
                'contract_work_item_id as work_item_id',
                'site_accepted_quantity_id as accepted_quantity_id',
                'site_quantity_business_version as accepted_quantity_business_version',
                'accepted_quantity',
                'claimed_quantity as submitted_quantity',
                'unit',
            ]);

        $lineDecisions = DB::table('payment_ipc_claim_qs_line_decisions')
            ->whereIn('decision_id', $decisions->pluck('decision_id')->all())
            ->get(['decision_id', 'claim_id', 'claim_line_id', 'target_business_version', 'claimed_quantity', 'measured_quantity', 'certified_quantity', 'reduction_reason']);
        $lineDecisionsById = [];
        $decisionIdsByClaim = [];
        $decisionTargetVersionsByClaim = [];
        foreach ($decisions as $decision) {
            $decisionIdsByClaim[(string) $decision->claim_id] = (string) $decision->decision_id;
            $decisionTargetVersionsByClaim[(string) $decision->claim_id] = (int) $decision->decision_target_business_version;
        }
        foreach ($lineDecisions as $lineDecision) {
            $lineDecisionsById[(string) $lineDecision->claim_line_id] = $lineDecision;
        }

        /** @var array<string,list<object{line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,submitted_quantity:string,certified_quantity:?string,line_reduction_reason:?string,unit:string}>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lines as $line) {
            $lineDecision = $lineDecisionsById[(string) $line->line_id] ?? null;
            $lineDecisionMatches = $lineDecision !== null
                && $lineDecision->claim_id === $line->claim_id
                && $lineDecision->decision_id === ($decisionIdsByClaim[(string) $line->claim_id] ?? null)
                && (int) $lineDecision->target_business_version === ($decisionTargetVersionsByClaim[(string) $line->claim_id] ?? null)
                && (string) $lineDecision->claimed_quantity === (string) $line->submitted_quantity;
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'line_id' => (string) $line->line_id,
                'work_item_id' => (string) $line->work_item_id,
                'accepted_quantity_id' => (string) $line->accepted_quantity_id,
                'accepted_quantity_business_version' => (int) $line->accepted_quantity_business_version,
                'accepted_quantity' => (string) $line->accepted_quantity,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'measured_quantity' => $lineDecisionMatches && $lineDecision->measured_quantity !== null ? (string) $lineDecision->measured_quantity : null,
                'certified_quantity' => $lineDecisionMatches ? (string) $lineDecision->certified_quantity : null,
                'line_reduction_reason' => $lineDecisionMatches ? $lineDecision->reduction_reason : null,
                'unit' => (string) $line->unit,
            ];
        }

        $items = [];
        foreach ($decisions as $decision) {
            $items[] = (object) [
                'decision_id' => (string) $decision->decision_id,
                'decision_business_version' => (int) $decision->decision_business_version,
                'decision_target_business_version' => (int) $decision->decision_target_business_version,
                'claim_id' => (string) $decision->claim_id,
                'claim_business_version' => (int) $decision->claim_business_version,
                'claim_contract_business_version' => (int) $decision->claim_contract_business_version,
                'project_id' => (string) $decision->project_id,
                'decided_at' => (string) $decision->decided_at,
                'certified_quantity' => (string) $decision->certified_quantity,
                'reduction_reason' => $decision->reduction_reason,
                'lines' => $linesByClaim[(string) $decision->claim_id] ?? [],
            ];
        }

        return $items;
    }
}
