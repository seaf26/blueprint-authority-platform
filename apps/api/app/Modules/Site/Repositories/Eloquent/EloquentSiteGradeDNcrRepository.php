<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteGradeDNcrRepository implements SiteGradeDNcrRepository
{
    public function decision(string $decisionId): ?object
    {
        return DB::table('site_inspection_grade_d_decisions')->where('id', $decisionId)->first();
    }

    public function ncrForUpdate(string $ncrId): ?object
    {
        return DB::table('site_ncrs')->where('id', $ncrId)->lockForUpdate()->first();
    }

    public function ncr(string $ncrId): ?object
    {
        return DB::table('site_ncrs')->where('id', $ncrId)->first();
    }

    public function ncrForDecision(string $decisionId): ?object
    {
        return DB::table('site_ncrs')->where('grade_d_decision_id', $decisionId)->first();
    }

    public function inspectionForNcr(string $ncrId): ?object
    {
        return DB::table('site_inspection_requests')->where('grade_d_ncr_id', $ncrId)->first();
    }

    public function openForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_ncrs')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contractBusinessVersion)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')
                ->from('site_grade_d_ncr_decisions')
                ->whereColumn('site_grade_d_ncr_decisions.ncr_id', 'site_ncrs.id')
                ->where('site_grade_d_ncr_decisions.decision', 'closed'))
            ->whereNotExists(fn ($query) => $query->selectRaw('1')
                ->from('site_inspection_requests')
                ->whereColumn('site_inspection_requests.grade_d_ncr_id', 'site_ncrs.id')
                ->whereIn('site_inspection_requests.state', ['submitted', 'claimed', 'correction-required']))
            ->orderBy('issued_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function responseForUpdate(string $responseId): ?object
    {
        return DB::table('site_grade_d_ncr_responses')->where('id', $responseId)->lockForUpdate()->first();
    }

    public function response(string $responseId): ?object
    {
        return DB::table('site_grade_d_ncr_responses')->where('id', $responseId)->first();
    }

    public function responseExists(string $responseId): bool
    {
        return DB::table('site_grade_d_ncr_responses')->where('id', $responseId)->exists();
    }

    public function latestResponse(string $ncrId): ?object
    {
        return DB::table('site_grade_d_ncr_responses')->where('ncr_id', $ncrId)->orderByDesc('business_version')->first();
    }

    public function responsesForNcr(string $ncrId): array
    {
        return DB::table('site_grade_d_ncr_responses')
            ->where('ncr_id', $ncrId)
            ->orderBy('business_version')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function responseForNcr(string $responseId, string $ncrId): ?object
    {
        return DB::table('site_grade_d_ncr_responses')->where('id', $responseId)->where('ncr_id', $ncrId)->first();
    }

    public function latestDecision(string $ncrId): ?object
    {
        return DB::table('site_grade_d_ncr_decisions')->where('ncr_id', $ncrId)->orderByDesc('business_version')->first();
    }

    public function ncrDecision(string $decisionId): ?object
    {
        return DB::table('site_grade_d_ncr_decisions')->where('id', $decisionId)->first();
    }

    public function decisionsForNcr(string $ncrId): array
    {
        return DB::table('site_grade_d_ncr_decisions')
            ->where('ncr_id', $ncrId)
            ->orderBy('business_version')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function acceptedGradeARedoForNcr(string $ncrId, ?string $inspectionId, string $contractId, int $contractBusinessVersion): ?object
    {
        $query = DB::table('site_ncrs as ncr')
            ->join('site_inspection_requests as ir', 'ir.grade_d_ncr_id', '=', 'ncr.id')
            ->join('site_inspection_grade_ab_decisions as grade', 'grade.inspection_request_id', '=', 'ir.id')
            ->join('site_accepted_quantities as quantity', 'quantity.grade_ab_decision_id', '=', 'grade.id')
            ->where('ncr.id', $ncrId)
            ->where('ir.state', 'accepted')
            ->where('ncr.contract_id', $contractId)
            ->where('ncr.contract_business_version', $contractBusinessVersion)
            ->whereColumn('ir.contract_id', 'ncr.contract_id')
            ->whereColumn('ir.contract_business_version', 'ncr.contract_business_version')
            ->whereColumn('ir.project_id', 'ncr.project_id')
            ->whereColumn('ir.contract_work_item_id', 'ncr.contract_work_item_id')
            ->whereColumn('ir.discipline', 'ncr.discipline')
            ->where('grade.grade', 'A')
            ->where('grade.outcome_state', 'accepted')
            ->whereColumn('grade.contract_id', 'ncr.contract_id')
            ->whereColumn('grade.contract_business_version', 'ncr.contract_business_version')
            ->whereColumn('grade.contract_work_item_id', 'ncr.contract_work_item_id')
            ->whereColumn('quantity.contract_id', 'ncr.contract_id')
            ->whereColumn('quantity.contract_business_version', 'ncr.contract_business_version')
            ->whereColumn('quantity.contract_work_item_id', 'ncr.contract_work_item_id')
            ->select(['ir.id as inspection_id', 'ir.business_version as inspection_business_version', 'quantity.id as quantity_id', 'quantity.business_version as quantity_business_version', 'grade.inspection_photo_evidence_refs']);

        if ($inspectionId !== null) {
            $query->where('ir.id', $inspectionId);
        }

        return $query->orderByDesc('grade.inspected_at')->orderByDesc('ir.id')->first();
    }

    public function decisionForUpdate(string $decisionId): ?object
    {
        return DB::table('site_grade_d_ncr_decisions')->where('id', $decisionId)->lockForUpdate()->first();
    }

    public function createDecision(array $decision): void
    {
        DB::table('site_grade_d_ncr_decisions')->insert($decision);
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_grade_d_ncr_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function createResponse(array $response): void
    {
        DB::table('site_grade_d_ncr_responses')->insert($response);
    }

    public function createCommand(array $command): void
    {
        DB::table('site_grade_d_ncr_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('site_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }
}
