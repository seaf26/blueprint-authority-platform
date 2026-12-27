<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcClaimRepository implements IpcClaimRepository
{
    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function claimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claims')->where('id', $claimId)->lockForUpdate()->first();
    }

    public function submitEventForUpdate(string $claimId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.ipc-claim')
            ->where('aggregate_id', $claimId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function hasRevisionForClaimForUpdate(string $claimId): bool
    {
        return DB::table('payment_ipc_claims')->where('revision_of_claim_id', $claimId)->lockForUpdate()->exists();
    }

    public function qsCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_qs_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function qsDecisionForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function qsLineDecisionsForUpdate(string $decisionId): array
    {
        return DB::table('payment_ipc_claim_qs_line_decisions')
            ->where('decision_id', $decisionId)
            ->orderBy('claim_line_id')
            ->lockForUpdate()
            ->get([
                'id', 'decision_id', 'claim_id', 'claim_line_id', 'target_business_version',
                'claimed_quantity', 'certified_quantity', 'measured_quantity', 'reduction_reason',
                'qs_customer_account_id', 'evidence_refs',
            ])->all();
    }

    public function qsEventForDecisionForUpdate(string $decisionId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.ipc-claim-qs-decision')
            ->where('aggregate_id', $decisionId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function reCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_re_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reCertificationForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function reEventForCertificationForUpdate(string $certificationId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.ipc-claim-re-certification')
            ->where('aggregate_id', $certificationId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function reReturnForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_re_returns')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function reReturnCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_re_return_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reReturnEventForReturnForUpdate(string $returnId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.ipc-re-return')
            ->where('aggregate_id', $returnId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function ownerCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_owner_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function ownerInstructionForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_owner_instructions')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function ownerEventForInstructionForUpdate(string $instructionId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.ipc-claim-owner-instruction')
            ->where('aggregate_id', $instructionId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function latestOwnerDisputeForClaimForUpdate(string $claimId): ?object
    {
        $dispute = DB::table('payment_ipc_owner_disputes')
            ->where('claim_id', $claimId)
            ->orderByDesc('disputed_at')
            ->orderByDesc('id')
            ->lockForUpdate()
            ->first();
        if ($dispute === null) {
            return null;
        }
        $response = DB::table('payment_ipc_owner_dispute_responses')->where('dispute_id', $dispute->id)->first();
        $dispute->response_id = $response?->id;
        $dispute->response_reason = $response?->response_reason;
        $dispute->responded_at = $response?->responded_at;

        return $dispute;
    }

    public function ownerDisputeForUpdate(string $disputeId): ?object
    {
        return DB::table('payment_ipc_owner_disputes')->where('id', $disputeId)->lockForUpdate()->first();
    }

    public function ownerDispute(string $disputeId): ?object
    {
        return DB::table('payment_ipc_owner_disputes')->where('id', $disputeId)->first();
    }

    public function ownerDisputeCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_owner_dispute_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function ownerDisputeResponseForDisputeForUpdate(string $disputeId): ?object
    {
        return DB::table('payment_ipc_owner_dispute_responses')->where('dispute_id', $disputeId)->lockForUpdate()->first();
    }

    public function ownerDisputeEventForRecordForUpdate(string $aggregateType, string $recordId, string $eventId): ?object
    {
        return DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', $aggregateType)
            ->where('aggregate_id', $recordId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);
    }

    public function pendingOwnerDisputesForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId, ?string $afterDisputedAt, ?string $afterDisputeId, int $limit): array
    {
        $query = DB::table('payment_ipc_owner_disputes as dispute')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'dispute.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.id', '=', 'dispute.qs_decision_id')
            ->join('payment_ipc_claim_re_certifications as re', 're.id', '=', 'dispute.re_certification_id')
            ->leftJoin('payment_ipc_owner_dispute_responses as response', 'response.dispute_id', '=', 'dispute.id')
            ->where('dispute.contract_id', $contractId)
            ->where('dispute.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->whereColumn('dispute.target_business_version', 'claim.business_version')
            ->whereRaw('dispute.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereColumn('claim.contract_id', 'dispute.contract_id')
            ->whereColumn('claim.project_id', 'dispute.project_id')
            ->whereColumn('qs.claim_id', 'claim.id')
            ->whereColumn('qs.contract_id', 'claim.contract_id')
            ->whereColumn('re.claim_id', 'claim.id')
            ->whereColumn('re.contract_id', 'claim.contract_id')
            ->whereColumn('re.qs_decision_id', 'qs.id')
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereColumn('re.target_business_version', 'claim.business_version')
            ->whereRaw('re.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereNull('response.id')
            ->where('dispute.owner_customer_account_id', '!=', $actorAccountId)
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId);
        if ($afterDisputedAt !== null && $afterDisputeId !== null) {
            $query->where(function ($after) use ($afterDisputedAt, $afterDisputeId): void {
                $after->where('dispute.disputed_at', '>', $afterDisputedAt)
                    ->orWhere(function ($tie) use ($afterDisputedAt, $afterDisputeId): void {
                        $tie->where('dispute.disputed_at', '=', $afterDisputedAt)
                            ->where('dispute.id', '>', $afterDisputeId);
                    });
            });
        }

        return $query->orderBy('dispute.disputed_at')
            ->orderBy('dispute.id')
            ->limit($limit)
            ->get([
                'dispute.id as dispute_id', 'dispute.claim_id', 'dispute.target_business_version', 'dispute.target_concurrency_version',
                'dispute.qs_decision_id', 'dispute.re_certification_id', 'dispute.owner_reason', 'dispute.owner_customer_account_id',
                'dispute.disputed_at', 'claim.contract_id', 'claim.project_id', 'claim.contract_business_version',
                'qs.certified_quantity', 'qs.qs_customer_account_id', 're.re_customer_account_id', 're.created_at as re_certified_at',
            ])
            ->all();
    }

    public function ownerDisputesForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $ownerCompanyId): array
    {
        return DB::table('payment_ipc_owner_disputes as dispute')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'dispute.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.id', '=', 'dispute.qs_decision_id')
            ->join('payment_ipc_claim_re_certifications as re', 're.id', '=', 'dispute.re_certification_id')
            ->leftJoin('payment_ipc_owner_dispute_responses as response', 'response.dispute_id', '=', 'dispute.id')
            ->where('dispute.contract_id', $contractId)
            ->where('dispute.project_id', $projectId)
            ->where('dispute.owner_company_id', $ownerCompanyId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->whereColumn('dispute.target_business_version', 'claim.business_version')
            ->whereRaw('dispute.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereColumn('claim.contract_id', 'dispute.contract_id')
            ->whereColumn('claim.project_id', 'dispute.project_id')
            ->whereColumn('qs.claim_id', 'claim.id')
            ->whereColumn('qs.contract_id', 'claim.contract_id')
            ->whereColumn('re.claim_id', 'claim.id')
            ->whereColumn('re.contract_id', 'claim.contract_id')
            ->whereColumn('re.qs_decision_id', 'qs.id')
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereColumn('re.target_business_version', 'claim.business_version')
            ->whereRaw('re.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->orderByDesc('dispute.disputed_at')
            ->orderByDesc('dispute.id')
            ->limit(100)
            ->get([
                'dispute.id as dispute_id', 'dispute.claim_id', 'dispute.target_business_version', 'dispute.qs_decision_id',
                'dispute.re_certification_id', 'dispute.owner_reason', 'dispute.owner_customer_account_id', 'dispute.disputed_at',
                'response.response_reason', 'response.re_customer_account_id', 'response.responded_at',
            ])->all();
    }

    public function submittedClaimsForContractor(string $contractId, string $projectId, string $companyId, int $offset, int $limit): array
    {
        return DB::table('payment_ipc_claims as claim')
            ->leftJoin('payment_ipc_claim_qs_decisions as qs', function ($join): void {
                $join->on('qs.claim_id', '=', 'claim.id')
                    ->on('qs.contract_id', '=', 'claim.contract_id')
                    ->on('qs.target_business_version', '=', 'claim.business_version')
                    ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)');
            })
            ->leftJoin('payment_ipc_claim_re_certifications as re', function ($join): void {
                $join->on('re.claim_id', '=', 'claim.id')
                    ->on('re.qs_decision_id', '=', 'qs.id')
                    ->on('re.contract_id', '=', 'claim.contract_id')
                    ->on('re.target_business_version', '=', 'claim.business_version')
                    ->whereRaw('re.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)');
            })
            ->leftJoin('payment_ipc_claim_re_returns as re_return', function ($join): void {
                $join->on('re_return.claim_id', '=', 'claim.id')
                    ->on('re_return.contract_id', '=', 'claim.contract_id')
                    ->on('re_return.target_business_version', '=', 'claim.business_version')
                    ->whereRaw('re_return.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)');
            })
            ->leftJoin('payment_ipc_claims as previous_claim', 'previous_claim.id', '=', 'claim.revision_of_claim_id')
            ->leftJoin('payment_ipc_claims as next_claim', 'next_claim.revision_of_claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_owner_instructions as owner', function ($join): void {
                $join->on('owner.claim_id', '=', 'claim.id')
                    ->on('owner.qs_decision_id', '=', 'qs.id')
                    ->on('owner.re_certification_id', '=', 're.id')
                    ->on('owner.contract_id', '=', 'claim.contract_id')
                    ->on('owner.target_business_version', '=', 'claim.business_version')
                    ->whereRaw('owner.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)');
            })
            ->leftJoin('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            // Variation claims carry a % done, not quantities; they are listed with the variations.
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('payment_ipc_claim_variation_lines as variation')->whereColumn('variation.claim_id', 'claim.id'))
            ->where('claim.contractor_company_id', $companyId)
            ->where('claim.state', 'submitted')
            ->groupBy(
                'claim.id', 'claim.business_version', 'claim.contract_business_version', 'claim.state', 'claim.submitted_at',
                'qs.id', 'qs.business_version', 'qs.certified_quantity', 'qs.decided_at',
                're.id', 're.business_version', 're.created_at',
                're_return.id', 're_return.business_version', 're_return.comments', 're_return.returned_at',
                'previous_claim.id', 'previous_claim.business_version',
                'next_claim.id', 'next_claim.business_version',
                'owner.id', 'owner.business_version', 'owner.issued_at',
            )
            ->orderByDesc('claim.submitted_at')
            ->orderBy('claim.id')
            ->offset($offset)
            ->limit($limit)
            ->get([
                'claim.id as claim_id',
                'claim.business_version as claim_business_version',
                'claim.contract_business_version',
                'claim.state',
                'claim.submitted_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
                'qs.id as qs_decision_id',
                'qs.business_version as qs_decision_business_version',
                'qs.certified_quantity as qs_certified_quantity',
                'qs.decided_at as qs_decided_at',
                're.id as re_certification_id',
                're.business_version as re_certification_business_version',
                're.created_at as re_certified_at',
                're_return.id as re_return_id',
                're_return.business_version as re_return_business_version',
                're_return.comments as re_return_comments',
                're_return.returned_at as re_returned_at',
                'claim.revision_of_claim_id',
                'previous_claim.business_version as previous_claim_business_version',
                'next_claim.id as next_claim_id',
                'next_claim.business_version as next_claim_business_version',
                'owner.id as owner_instruction_id',
                'owner.business_version as owner_instruction_business_version',
                'owner.issued_at as owner_issued_at',
            ])
            ->all();
    }

    /**
     * @param  list<string>  $claimIds
     * @return list<object{claim_id:string,claim_line_id:string,unit:string,claimed_quantity:string,certified_quantity:string,measured_quantity:?string,reduction_reason:?string}>
     */
    public function qsLineDecisionsForContractorHistory(string $contractId, string $projectId, string $companyId, array $claimIds): array
    {
        if ($claimIds === []) {
            return [];
        }

        return DB::table('payment_ipc_claim_qs_line_decisions as line_decision')
            ->join('payment_ipc_claim_qs_decisions as decision', function ($join): void {
                $join->on('decision.id', '=', 'line_decision.decision_id')
                    ->on('decision.claim_id', '=', 'line_decision.claim_id')
                    ->on('decision.target_business_version', '=', 'line_decision.target_business_version');
            })
            ->join('payment_ipc_claims as claim', function ($join): void {
                $join->on('claim.id', '=', 'line_decision.claim_id')
                    ->on('claim.id', '=', 'decision.claim_id')
                    ->on('claim.contract_id', '=', 'decision.contract_id')
                    ->on('claim.business_version', '=', 'decision.target_business_version');
            })
            ->join('payment_ipc_claim_lines as claim_line', function ($join): void {
                $join->on('claim_line.id', '=', 'line_decision.claim_line_id')
                    ->on('claim_line.claim_id', '=', 'claim.id');
            })
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contractor_company_id', $companyId)
            ->where('claim.state', 'submitted')
            ->whereIn('claim.id', $claimIds)
            ->orderBy('claim.id')
            ->orderBy('claim_line.id')
            ->get([
                'claim.id as claim_id',
                'claim_line.id as claim_line_id',
                'claim_line.unit',
                'line_decision.claimed_quantity',
                'line_decision.certified_quantity',
                'line_decision.measured_quantity',
                'line_decision.reduction_reason',
            ])
            ->all();
    }

    public function pendingQsClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $excludedSubmitterAccountId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->leftJoin('payment_ipc_claim_qs_decisions as decision', 'decision.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claims as prior_claim', 'prior_claim.id', '=', 'claim.revision_of_claim_id')
            ->leftJoin('payment_ipc_claim_re_returns as prior_return', 'prior_return.claim_id', '=', 'prior_claim.id')
            ->join('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->where('claim.submitted_by_customer_account_id', '!=', $excludedSubmitterAccountId)
            ->whereNull('decision.id')
            ->groupBy('claim.id', 'claim.business_version', 'claim.record_version', 'claim.submitted_at', 'claim.revision_of_claim_id', 'prior_claim.business_version', 'prior_return.comments', 'prior_return.returned_at')
            ->orderBy('claim.submitted_at')
            ->orderBy('claim.id')
            ->get([
                'claim.id as claim_id',
                'claim.business_version',
                DB::raw('COALESCE(claim.record_version, claim.business_version) as concurrency_version'),
                'claim.submitted_at',
                'claim.revision_of_claim_id',
                'prior_claim.business_version as revision_parent_business_version',
                'prior_return.comments as revision_return_comments',
                'prior_return.returned_at as revision_returned_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
            ]);

        if ($claims->isEmpty()) {
            return [];
        }

        $lineRows = DB::table('payment_ipc_claim_lines as current_line')
            ->join('payment_ipc_claims as current_claim', 'current_claim.id', '=', 'current_line.claim_id')
            ->whereIn('current_line.claim_id', $claims->pluck('claim_id')->all())
            ->orderBy('current_line.claim_id')
            ->orderBy('current_line.id')
            ->get([
                'current_line.claim_id',
                'current_line.id as claim_line_id',
                'current_line.contract_work_item_id as work_item_id',
                'current_line.site_accepted_quantity_id as accepted_quantity_id',
                'current_line.site_quantity_business_version as accepted_quantity_business_version',
                'current_line.accepted_quantity',
                'current_line.unit',
                'current_line.claimed_quantity as submitted_quantity',
                'current_line.evidence_refs',
                'current_line.condition_snapshot',
                DB::raw("CAST(GREATEST(CAST(current_line.accepted_quantity AS DECIMAL(30,9)) - COALESCE((SELECT SUM(prior_claim_line.claimed_quantity) FROM payment_ipc_claim_lines AS prior_claim_line INNER JOIN payment_ipc_claims AS prior_claim ON prior_claim.id = prior_claim_line.claim_id WHERE prior_claim_line.site_accepted_quantity_id = current_line.site_accepted_quantity_id AND prior_claim_line.site_quantity_business_version = current_line.site_quantity_business_version AND prior_claim.contract_id = current_claim.contract_id AND prior_claim.project_id = current_claim.project_id AND prior_claim.state = 'submitted' AND prior_claim.id <> current_claim.id AND NOT EXISTS (SELECT 1 FROM payment_ipc_claims AS superseding_claim WHERE superseding_claim.revision_of_claim_id = prior_claim.id) AND NOT EXISTS (SELECT 1 FROM payment_ipc_claim_re_returns AS returned_claim WHERE returned_claim.claim_id = prior_claim.id)), 0), 0) AS CHAR) AS maximum_supported_quantity"),
                DB::raw("CAST(COALESCE((SELECT SUM(prior_line_decision.certified_quantity)\n                    FROM payment_ipc_claim_lines AS prior_line\n                    INNER JOIN payment_ipc_claims AS prior_claim ON prior_claim.id = prior_line.claim_id\n                    INNER JOIN payment_ipc_claim_qs_decisions AS prior_decision ON prior_decision.claim_id = prior_claim.id\n                    INNER JOIN payment_ipc_claim_qs_line_decisions AS prior_line_decision\n                      ON prior_line_decision.decision_id = prior_decision.id\n                     AND prior_line_decision.claim_id = prior_claim.id\n                     AND prior_line_decision.claim_line_id = prior_line.id\n                     AND prior_line_decision.target_business_version = prior_claim.business_version\n                    WHERE prior_line.site_accepted_quantity_id = current_line.site_accepted_quantity_id\n                      AND prior_line.site_quantity_business_version = current_line.site_quantity_business_version\n                      AND prior_claim.contract_id = current_claim.contract_id\n                      AND prior_claim.project_id = current_claim.project_id\n                      AND prior_claim.state = 'submitted'\n                      AND NOT EXISTS (SELECT 1 FROM payment_ipc_claims AS superseding_claim WHERE superseding_claim.revision_of_claim_id = prior_claim.id) AND NOT EXISTS (SELECT 1 FROM payment_ipc_claim_re_returns AS returned_claim WHERE returned_claim.claim_id = prior_claim.id)\n                      AND prior_decision.contract_id = prior_claim.contract_id\n                      AND prior_decision.target_business_version = prior_claim.business_version\n                      AND prior_decision.target_concurrency_version = COALESCE(prior_claim.record_version, prior_claim.business_version)\n                      AND prior_decision.decided_at < current_claim.submitted_at), 0) AS CHAR) AS previously_qs_certified_quantity"),
            ]);

        /** @var array<string,list<object{claim_line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,unit:string,submitted_quantity:string,maximum_supported_quantity:string,previously_qs_certified_quantity:string,evidence_refs:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lineRows as $line) {
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'claim_line_id' => $line->claim_line_id,
                'work_item_id' => $line->work_item_id,
                'accepted_quantity_id' => $line->accepted_quantity_id,
                'accepted_quantity_business_version' => (int) $line->accepted_quantity_business_version,
                'accepted_quantity' => (string) $line->accepted_quantity,
                'unit' => $line->unit,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'maximum_supported_quantity' => (string) $line->maximum_supported_quantity,
                'previously_qs_certified_quantity' => (string) $line->previously_qs_certified_quantity,
                'evidence_refs' => (string) ($line->evidence_refs ?? '[]'),
                'conditions' => $this->conditionsForSnapshot($line->condition_snapshot),
            ];
        }

        $items = [];
        foreach ($claims as $claim) {
            $claim->lines = $linesByClaim[(string) $claim->claim_id] ?? [];
            $claim->submitted_quantity = (string) $claim->submitted_quantity;
            $items[] = $claim;
        }

        return $items;
    }

    public function pendingReClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->join('payment_ipc_claim_qs_decisions as qs', function ($join): void {
                $join->on('qs.claim_id', '=', 'claim.id')
                    ->on('qs.target_business_version', '=', 'claim.business_version')
                    ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)');
            })
            ->join('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_returns as re_return', 're_return.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId)
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->where('claim.state', 'submitted')
            ->whereNull('re.id')
            ->whereNull('re_return.id')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->groupBy('claim.id', 'claim.business_version', 'claim.record_version', 'claim.submitted_at', 'qs.certified_quantity', 'qs.decided_at')
            ->orderBy('claim.submitted_at')
            ->orderBy('claim.id')
            ->get([
                'claim.id as claim_id',
                'claim.business_version',
                DB::raw('COALESCE(claim.record_version, claim.business_version) as concurrency_version'),
                'claim.submitted_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
                'qs.certified_quantity',
                'qs.decided_at as certified_at',
            ]);

        if ($claims->isEmpty()) {
            return [];
        }

        $lineRows = DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_qs_line_decisions as qs_line', function ($join): void {
                $join->on('qs_line.claim_id', '=', 'claim.id')
                    ->on('qs_line.claim_line_id', '=', 'line.id')
                    ->on('qs_line.decision_id', '=', 'qs.id')
                    ->on('qs_line.target_business_version', '=', 'claim.business_version');
            })
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId)
            ->where('claim.state', 'submitted')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->whereNull('re.id')
            ->orderBy('line.claim_id')
            ->orderBy('line.id')
            ->get([
                'line.id as claim_line_id',
                'line.claim_id',
                'line.contract_work_item_id as work_item_id',
                'line.site_accepted_quantity_id as accepted_quantity_id',
                'line.site_quantity_business_version as accepted_quantity_business_version',
                'line.accepted_quantity',
                'line.unit',
                'line.claimed_quantity as submitted_quantity',
                'line.condition_snapshot',
                'qs_line.evidence_refs as qs_evidence_refs',
                'qs_line.certified_quantity as qs_line_certified_quantity',
                'qs_line.measured_quantity as qs_line_measured_quantity',
                'qs_line.reduction_reason as qs_line_reduction_reason',
            ]);

        /** @var array<string,list<object{
         *   claim_line_id:string,
         *   work_item_id:string,
         *   accepted_quantity_id:string,
         *   accepted_quantity_business_version:int,
         *   accepted_quantity:string,
         *   unit:string,
         *   submitted_quantity:string,
         *   conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>,
         *   qs_evidence_file_version_ids:list<string>,
         *   qs_line_decision:array{certified_quantity:string,measured_quantity:?string,reduction_reason:?string}|null
         * }>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lineRows as $line) {
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'claim_line_id' => $line->claim_line_id,
                'work_item_id' => $line->work_item_id,
                'accepted_quantity_id' => $line->accepted_quantity_id,
                'accepted_quantity_business_version' => (int) $line->accepted_quantity_business_version,
                'accepted_quantity' => (string) $line->accepted_quantity,
                'unit' => $line->unit,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'conditions' => $this->conditionsForSnapshot($line->condition_snapshot),
                'qs_evidence_file_version_ids' => $this->fileVersionIds($line->qs_evidence_refs),
                'qs_line_decision' => $line->qs_line_certified_quantity === null ? null : [
                    'certified_quantity' => (string) $line->qs_line_certified_quantity,
                    'measured_quantity' => $line->qs_line_measured_quantity === null ? null : (string) $line->qs_line_measured_quantity,
                    'reduction_reason' => $line->qs_line_reduction_reason,
                ],
            ];
        }

        $items = [];
        foreach ($claims as $claim) {
            $claim->lines = $linesByClaim[(string) $claim->claim_id] ?? [];
            $claim->submitted_quantity = (string) $claim->submitted_quantity;
            $claim->certified_quantity = (string) $claim->certified_quantity;
            $items[] = $claim;
        }

        return $items;
    }

    public function pendingOwnerClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->join('payment_ipc_claim_re_certifications as re', function ($join): void {
                $join->on('re.claim_id', '=', 'claim.id')->on('re.qs_decision_id', '=', 'qs.id');
            })
            ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'claim.id')
            ->join('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId)
            ->where('re.re_customer_account_id', '!=', $actorAccountId)
            ->whereNull('instruction.id')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')
                    ->from('payment_ipc_owner_disputes as dispute')
                    ->leftJoin('payment_ipc_owner_dispute_responses as response', 'response.dispute_id', '=', 'dispute.id')
                    ->whereColumn('dispute.claim_id', 'claim.id')
                    ->whereColumn('dispute.target_business_version', 'claim.business_version')
                    ->whereRaw('dispute.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
                    ->whereNull('response.id');
            })
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereColumn('re.target_business_version', 'claim.business_version')
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereRaw('re.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->groupBy('claim.id', 'claim.business_version', 'claim.record_version', 'claim.submitted_at', 'qs.certified_quantity', 'qs.decided_at', 're.created_at')
            ->orderBy('claim.submitted_at')
            ->orderBy('claim.id')
            ->limit(100)
            ->get([
                'claim.id as claim_id',
                'claim.business_version',
                DB::raw('COALESCE(claim.record_version, claim.business_version) as concurrency_version'),
                'claim.submitted_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
                'qs.certified_quantity',
                'qs.decided_at as qs_certified_at',
                're.created_at as re_certified_at',
            ]);

        if ($claims->isEmpty()) {
            return [];
        }

        $lineRows = DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_qs_line_decisions as qs_line', function ($join): void {
                $join->on('qs_line.claim_id', '=', 'claim.id')
                    ->on('qs_line.claim_line_id', '=', 'line.id')
                    ->on('qs_line.decision_id', '=', 'qs.id')
                    ->on('qs_line.target_business_version', '=', 'claim.business_version');
            })
            ->join('payment_ipc_claim_re_certifications as re', function ($join): void {
                $join->on('re.claim_id', '=', 'claim.id')->on('re.qs_decision_id', '=', 'qs.id');
            })
            ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'claim.id')
            ->whereIn('claim.id', $claims->pluck('claim_id')->all())
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->whereNull('instruction.id')
            ->whereColumn('qs.target_business_version', 'claim.business_version')
            ->whereColumn('re.target_business_version', 'claim.business_version')
            ->whereRaw('qs.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->whereRaw('re.target_concurrency_version = COALESCE(claim.record_version, claim.business_version)')
            ->orderBy('line.claim_id')
            ->orderBy('line.id')
            ->get([
                'line.claim_id',
                'line.id as claim_line_id',
                'line.contract_work_item_id as work_item_id',
                'line.site_accepted_quantity_id as accepted_quantity_id',
                'line.site_quantity_business_version as accepted_quantity_business_version',
                'line.accepted_quantity',
                DB::raw("CAST(CAST(line.accepted_quantity AS DECIMAL(30,9)) - COALESCE((SELECT SUM(consumed.claimed_quantity) FROM payment_ipc_claim_lines as consumed JOIN payment_ipc_claims as consumed_claim ON consumed_claim.id = consumed.claim_id WHERE consumed.site_accepted_quantity_id = line.site_accepted_quantity_id AND consumed.site_quantity_business_version = line.site_quantity_business_version AND consumed_claim.state = 'submitted'), 0) AS CHAR) as remaining_claimable_quantity"),
                'line.unit',
                'line.claimed_quantity as submitted_quantity',
                'line.condition_snapshot',
                'qs_line.evidence_refs as qs_evidence_refs',
                'qs_line.certified_quantity as qs_line_certified_quantity',
                'qs_line.measured_quantity as qs_line_measured_quantity',
                'qs_line.reduction_reason as qs_line_reduction_reason',
            ]);

        /** @var array<string,list<object{
         *   claim_line_id:string,
         *   work_item_id:string,
         *   accepted_quantity_id:string,
         *   accepted_quantity_business_version:int,
         *   accepted_quantity:string,
         *   remaining_claimable_quantity:string,
         *   unit:string,
         *   submitted_quantity:string,
         *   conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>,
         *   qs_evidence_file_version_ids:list<string>,
         *   qs_line_decision:array{certified_quantity:string,measured_quantity:?string,reduction_reason:?string}|null
         * }>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lineRows as $line) {
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'claim_line_id' => $line->claim_line_id,
                'work_item_id' => $line->work_item_id,
                'accepted_quantity_id' => $line->accepted_quantity_id,
                'accepted_quantity_business_version' => (int) $line->accepted_quantity_business_version,
                'accepted_quantity' => (string) $line->accepted_quantity,
                'remaining_claimable_quantity' => (string) $line->remaining_claimable_quantity,
                'unit' => $line->unit,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'conditions' => $this->conditionsForSnapshot($line->condition_snapshot),
                'qs_evidence_file_version_ids' => $this->fileVersionIds($line->qs_evidence_refs),
                'qs_line_decision' => $line->qs_line_certified_quantity === null ? null : [
                    'certified_quantity' => (string) $line->qs_line_certified_quantity,
                    'measured_quantity' => $line->qs_line_measured_quantity === null ? null : (string) $line->qs_line_measured_quantity,
                    'reduction_reason' => $line->qs_line_reduction_reason,
                ],
            ];
        }

        $items = [];
        foreach ($claims as $claim) {
            $claim->lines = $linesByClaim[(string) $claim->claim_id] ?? [];
            $claim->submitted_quantity = (string) $claim->submitted_quantity;
            $claim->certified_quantity = (string) $claim->certified_quantity;
            $items[] = $claim;
        }

        return $items;
    }

    public function submittedQuantityForClaim(string $claimId): string
    {
        $row = DB::table('payment_ipc_claim_lines')
            ->where('claim_id', $claimId)
            ->selectRaw('COALESCE(SUM(claimed_quantity), 0) AS total')
            ->first();

        return (string) ($row->total ?? '0');
    }

    public function maximumSupportedQuantityForClaimLine(string $claimId, string $claimLineId): ?string
    {
        $row = DB::table('payment_ipc_claim_lines as current_line')
            ->join('payment_ipc_claims as current_claim', 'current_claim.id', '=', 'current_line.claim_id')
            ->where('current_claim.id', $claimId)
            ->where('current_line.id', $claimLineId)
            ->selectRaw("CAST(GREATEST(CAST(current_line.accepted_quantity AS DECIMAL(30,9)) - COALESCE((SELECT SUM(prior_line.claimed_quantity) FROM payment_ipc_claim_lines AS prior_line INNER JOIN payment_ipc_claims AS prior_claim ON prior_claim.id = prior_line.claim_id WHERE prior_line.site_accepted_quantity_id = current_line.site_accepted_quantity_id AND prior_line.site_quantity_business_version = current_line.site_quantity_business_version AND prior_claim.contract_id = current_claim.contract_id AND prior_claim.project_id = current_claim.project_id AND prior_claim.state = 'submitted' AND prior_claim.id <> current_claim.id AND NOT EXISTS (SELECT 1 FROM payment_ipc_claims AS superseding_claim WHERE superseding_claim.revision_of_claim_id = prior_claim.id) AND NOT EXISTS (SELECT 1 FROM payment_ipc_claim_re_returns AS returned_claim WHERE returned_claim.claim_id = prior_claim.id)), 0), 0) AS CHAR) AS maximum_supported_quantity")
            ->first();

        return $row === null ? null : (string) $row->maximum_supported_quantity;
    }

    public function claimLinesForUpdate(string $claimId): array
    {
        return DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->orderBy('site_accepted_quantity_id')->lockForUpdate()->get([
            'id', 'claim_id', 'claimed_quantity', 'site_accepted_quantity_id', 'site_quantity_business_version', 'site_grade_decision_id',
            'site_grade_decision_business_version', 'site_inspection_request_id', 'site_inspection_business_version',
            'contract_work_item_id', 'site_grade', 'accepted_quantity', 'unit', 'condition_snapshot', 'evidence_refs',
        ])->all();
    }

    public function createQsLineDecision(array $lineDecision): void
    {
        DB::table('payment_ipc_claim_qs_line_decisions')->insert($lineDecision);
    }

    public function claimLineForUpdate(string $claimId, string $lineId): ?object
    {
        return DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->where('id', $lineId)->lockForUpdate()->first();
    }

    public function quantityDisputeForLineForUpdate(string $claimId, string $lineId): ?object
    {
        return DB::table('payment_ipc_quantity_disputes')->where('claim_id', $claimId)->where('claim_line_id', $lineId)->lockForUpdate()->first();
    }

    public function quantityDisputeForUpdate(string $disputeId): ?object
    {
        return DB::table('payment_ipc_quantity_disputes')->where('id', $disputeId)->lockForUpdate()->first();
    }

    public function quantityDisputeActionForUpdate(string $disputeId, string $action): ?object
    {
        return DB::table('payment_ipc_quantity_dispute_actions')->where('dispute_id', $disputeId)->where('action', $action)->lockForUpdate()->first();
    }

    public function quantityDisputeCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_quantity_dispute_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function createQuantityDispute(array $dispute): void
    {
        DB::table('payment_ipc_quantity_disputes')->insert($dispute);
    }

    public function createQuantityDisputeAction(array $action): void
    {
        DB::table('payment_ipc_quantity_dispute_actions')->insert($action);
    }

    public function createQuantityDisputeCommand(array $command): void
    {
        DB::table('payment_ipc_quantity_dispute_commands')->insert($command);
    }

    public function ownerEscalatedQuantityDisputes(string $contractId, string $projectId, int $contractBusinessVersion): array
    {
        return DB::table('payment_ipc_quantity_disputes as dispute')
            ->join('payment_ipc_quantity_dispute_actions as escalation', function ($join): void {
                $join->on('escalation.dispute_id', '=', 'dispute.id')->where('escalation.action', '=', 'owner-escalation');
            })
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'dispute.claim_id')
            ->join('payment_ipc_claim_qs_line_decisions as qs_line', function ($join): void {
                $join->on('qs_line.claim_id', '=', 'dispute.claim_id')->on('qs_line.claim_line_id', '=', 'dispute.claim_line_id');
            })
            ->leftJoin('payment_ipc_quantity_dispute_actions as re', function ($join): void {
                $join->on('re.dispute_id', '=', 'dispute.id')->where('re.action', '=', 're-review');
            })
            ->leftJoin('payment_ipc_quantity_dispute_actions as owner', function ($join): void {
                $join->on('owner.dispute_id', '=', 'dispute.id')->where('owner.action', '=', 'owner-resolution');
            })
            ->where('dispute.contract_id', $contractId)
            ->where('dispute.project_id', $projectId)
            ->join('payment_ipc_claims as claim', function ($join): void {
                $join->on('claim.id', '=', 'dispute.claim_id')->on('claim.business_version', '=', 'dispute.ipc_business_version');
            })
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->orderBy('dispute.submitted_at')
            ->orderBy('dispute.id')
            ->limit(100)
            ->get([
                'dispute.id as dispute_id', 'dispute.claim_id', 'dispute.claim_line_id', 'dispute.ipc_business_version',
                'dispute.original_claimed_quantity', 'dispute.qs_quantity', 'dispute.qs_reduction_reason',
                'dispute.contractor_evidence_refs', 'dispute.contractor_customer_account_id', 'dispute.submitted_at',
                'qs_line.evidence_refs as qs_evidence_refs',
                'qs.qs_customer_account_id', 'qs.decided_at as qs_decided_at', 're.supported_quantity as re_supported_quantity',
                're.rationale as re_rationale', 're.actor_customer_account_id as re_actor_id', 're.recorded_at as re_recorded_at',
                're.evidence_refs as re_evidence_refs', 'escalation.actor_customer_account_id as escalated_by',
                'escalation.recorded_at as escalated_at', 'escalation.evidence_refs as escalation_evidence_refs',
                'owner.supported_quantity as owner_supported_quantity', 'owner.rationale as owner_rationale',
                'owner.actor_customer_account_id as owner_actor_id', 'owner.recorded_at as owner_recorded_at',
            ])->all();
    }

    public function quantityDisputesForActor(string $contractId, string $projectId, int $contractBusinessVersion, string $actorId, string $audience): array
    {
        $query = DB::table('payment_ipc_quantity_disputes as dispute')
            ->join('payment_ipc_claim_qs_line_decisions as qs_line', function ($join): void {
                $join->on('qs_line.claim_id', '=', 'dispute.claim_id')->on('qs_line.claim_line_id', '=', 'dispute.claim_line_id');
            })
            ->join('payment_ipc_claims as claim', function ($join): void {
                $join->on('claim.id', '=', 'dispute.claim_id')->on('claim.business_version', '=', 'dispute.ipc_business_version');
            })
            ->leftJoin('payment_ipc_quantity_dispute_actions as re', function ($join): void {
                $join->on('re.dispute_id', '=', 'dispute.id')->where('re.action', '=', 're-review');
            })
            ->leftJoin('payment_ipc_quantity_dispute_actions as escalation', function ($join): void {
                $join->on('escalation.dispute_id', '=', 'dispute.id')->where('escalation.action', '=', 'owner-escalation');
            })
            ->where('dispute.contract_id', $contractId)->where('dispute.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion);
        if ($audience === 'contractor') {
            $query->where('dispute.contractor_customer_account_id', $actorId);
        } else {
            $query->whereNull('re.id')->where('qs_line.qs_customer_account_id', '<>', $actorId)->where('claim.submitted_by_customer_account_id', '<>', $actorId);
        }

        return $query->orderBy('dispute.submitted_at')->orderBy('dispute.id')->limit(100)->get([
            'dispute.id as dispute_id', 'dispute.claim_id', 'dispute.claim_line_id', 'dispute.ipc_business_version', 'dispute.original_claimed_quantity', 'dispute.qs_quantity', 'dispute.qs_reduction_reason', 'dispute.contractor_evidence_refs', 'dispute.contractor_customer_account_id', 'dispute.submitted_at',
            'qs_line.qs_customer_account_id as qs_actor_id', 'qs_line.decided_at as qs_decided_at', 'qs_line.evidence_refs as qs_evidence_refs',
            're.supported_quantity as re_supported_quantity', 're.rationale as re_rationale', 're.actor_customer_account_id as re_actor_id', 're.recorded_at as re_recorded_at', 're.evidence_refs as re_evidence_refs',
            'escalation.id as escalation_id',
        ])->all();
    }

    public function contractorQuantityDisputeOptions(string $contractId, string $projectId, int $contractBusinessVersion, string $actorId): array
    {
        return DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->join('payment_ipc_claim_qs_line_decisions as qs', function ($join): void {
                $join->on('qs.claim_id', '=', 'line.claim_id')->on('qs.claim_line_id', '=', 'line.id');
            })
            ->where('claim.contract_id', $contractId)->where('claim.project_id', $projectId)->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.submitted_by_customer_account_id', $actorId)->where('claim.state', 'submitted')
            ->whereRaw('CAST(qs.certified_quantity AS DECIMAL(30,9)) < CAST(line.claimed_quantity AS DECIMAL(30,9))')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_quantity_disputes as dispute')->whereColumn('dispute.claim_id', 'line.claim_id')->whereColumn('dispute.claim_line_id', 'line.id');
            })
            ->orderBy('claim.submitted_at')->orderBy('line.id')->limit(100)->get([
                'claim.id as claim_id', 'claim.business_version as ipc_business_version', 'line.id as claim_line_id', 'line.claimed_quantity as original_claimed_quantity',
                'line.evidence_refs as contractor_evidence_refs', 'qs.certified_quantity as qs_quantity', 'qs.reduction_reason as qs_reduction_reason', 'qs.evidence_refs as qs_evidence_refs',
            ])->all();
    }

    public function quantityIsNonNegativeAndAtMost(string $requested, string $limit): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) >= 0 AND CAST(? AS DECIMAL(30,9)) <= CAST(? AS DECIMAL(30,9)) AS permitted', [$requested, $requested, $limit]);

        return (bool) ($row->permitted ?? false);
    }

    public function quantityIsLessThan(string $left, string $right): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) < CAST(? AS DECIMAL(30,9)) AS smaller', [$left, $right]);

        return (bool) ($row->smaller ?? false);
    }

    public function sumQuantities(array $quantities): string
    {
        if ($quantities === []) {
            return '0.000000000';
        }
        $expression = implode(' + ', array_fill(0, count($quantities), 'CAST(? AS DECIMAL(30,9))'));
        $row = DB::selectOne("SELECT CAST({$expression} AS CHAR) AS total", $quantities);

        return (string) ($row->total ?? '0.000000000');
    }

    public function submittedQuantityForSource(string $acceptedQuantityId, int $businessVersion): string
    {
        $row = DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->where('line.site_accepted_quantity_id', $acceptedQuantityId)
            ->where('line.site_quantity_business_version', $businessVersion)
            ->where('claim.state', 'submitted')
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claim_re_returns as returned')->whereColumn('returned.claim_id', 'claim.id');
            })
            ->selectRaw('COALESCE(SUM(line.claimed_quantity), 0) AS total')
            ->first();

        return (string) ($row->total ?? '0');
    }

    public function remainingQuantityForSource(string $acceptedQuantity, string $alreadySubmitted): string
    {
        $row = DB::selectOne('SELECT CAST(CAST(? AS DECIMAL(30,9)) - CAST(? AS DECIMAL(30,9)) AS CHAR) AS remaining', [$acceptedQuantity, $alreadySubmitted]);

        return (string) ($row->remaining ?? '0');
    }

    public function quantityFits(string $acceptedQuantity, string $alreadySubmitted, string $requested): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) > 0 AND CAST(? AS DECIMAL(30,9)) + CAST(? AS DECIMAL(30,9)) <= CAST(? AS DECIMAL(30,9)) AS fits', [$requested, $alreadySubmitted, $requested, $acceptedQuantity]);

        return (bool) ($row->fits ?? false);
    }

    public function createClaim(array $claim): void
    {
        DB::table('payment_ipc_claims')->insert($claim);
    }

    public function createLine(array $line): void
    {
        DB::table('payment_ipc_claim_lines')->insert($line);
    }

    public function createCommand(array $command): void
    {
        DB::table('payment_ipc_claim_commands')->insert($command);
    }

    public function createQsDecision(array $decision): void
    {
        DB::table('payment_ipc_claim_qs_decisions')->insert($decision);
    }

    public function createQsCommand(array $command): void
    {
        DB::table('payment_ipc_claim_qs_commands')->insert($command);
    }

    public function createReCertification(array $certification): void
    {
        DB::table('payment_ipc_claim_re_certifications')->insert($certification);
    }

    public function createReCommand(array $command): void
    {
        DB::table('payment_ipc_claim_re_commands')->insert($command);
    }

    public function createReReturn(array $return): void
    {
        DB::table('payment_ipc_claim_re_returns')->insert($return);
    }

    public function createReReturnCommand(array $command): void
    {
        DB::table('payment_ipc_claim_re_return_commands')->insert($command);
    }

    public function createOwnerInstruction(array $instruction): void
    {
        DB::table('payment_ipc_claim_owner_instructions')->insert($instruction);
    }

    public function createOwnerCommand(array $command): void
    {
        DB::table('payment_ipc_claim_owner_commands')->insert($command);
    }

    public function createOwnerDispute(array $dispute): void
    {
        DB::table('payment_ipc_owner_disputes')->insert($dispute);
    }

    public function createOwnerDisputeResponse(array $response): void
    {
        DB::table('payment_ipc_owner_dispute_responses')->insert($response);
    }

    public function createOwnerDisputeCommand(array $command): void
    {
        DB::table('payment_ipc_owner_dispute_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('payment_ipc_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }

    /** @return list<array{description:string,responsibleCompanyId:string,status:'open'}> */
    private function conditionsForSnapshot(mixed $snapshot): array
    {
        if ($snapshot === null) {
            return [];
        }

        $condition = is_string($snapshot)
            ? json_decode($snapshot, true, 512, JSON_THROW_ON_ERROR)
            : $snapshot;

        if (! is_array($condition)
            || ! is_string($condition['description'] ?? null)
            || trim($condition['description']) === ''
            || ! is_string($condition['responsibleCompanyId'] ?? null)
            || ! preg_match('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i', $condition['responsibleCompanyId'])
            || ($condition['status'] ?? null) !== 'open') {
            throw new \UnexpectedValueException('An IPC claim condition snapshot is invalid.');
        }

        return [[
            'description' => $condition['description'],
            'responsibleCompanyId' => $condition['responsibleCompanyId'],
            'status' => 'open',
        ]];
    }

    /** @return list<string> */
    private function fileVersionIds(mixed $evidenceRefs): array
    {
        if ($evidenceRefs === null) {
            return [];
        }

        $refs = is_string($evidenceRefs) ? json_decode($evidenceRefs, true) : $evidenceRefs;
        if (! is_array($refs)) {
            return [];
        }

        $ids = [];
        foreach ($refs as $ref) {
            $id = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            if (is_string($id) && preg_match('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i', $id)) {
                $ids[] = $id;
            }
        }

        return array_values(array_unique($ids));
    }
}
