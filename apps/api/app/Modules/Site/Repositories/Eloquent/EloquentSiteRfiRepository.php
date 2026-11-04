<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteRfiRepository implements SiteRfiRepository
{
    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_rfi_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function rfiForUpdate(string $rfiId): ?object
    {
        return DB::table('site_rfis')->where('id', $rfiId)->lockForUpdate()->first();
    }

    /** @return list<object> */
    public function submittedForContract(string $projectId, string $contractId): array
    {
        return DB::table('site_rfis')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('state', 'submitted')
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    /** @return list<object> */
    public function routedForContract(string $projectId, string $contractId): array
    {
        return DB::table('site_rfis')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('state', 'routed')
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    /** @return list<object> */
    public function forSubmitterInContract(string $projectId, string $contractId, string $customerAccountId): array
    {
        return DB::table('site_rfis')
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('submitted_by_customer_account_id', $customerAccountId)
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->get()
            ->all();
    }

    public function rfi(string $rfiId): ?object
    {
        return DB::table('site_rfis')->where('id', $rfiId)->first();
    }

    public function routes(string $rfiId): array
    {
        return DB::table('site_rfi_routes')->where('rfi_id', $rfiId)->orderBy('business_version')->get()->all();
    }

    public function answer(string $rfiId): ?object
    {
        return DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->first();
    }

    public function answerForSubmitterInContract(string $answerId, int $answerBusinessVersion, string $projectId, string $contractId, int $contractBusinessVersion, string $customerAccountId): ?object
    {
        return DB::table('site_rfi_answers as answer')
            ->join('site_rfis as rfi', 'rfi.id', '=', 'answer.rfi_id')
            ->where('answer.id', $answerId)
            ->where('answer.business_version', $answerBusinessVersion)
            ->whereNotNull('answer.issued_at')
            ->where('rfi.project_id', $projectId)
            ->where('rfi.contract_id', $contractId)
            ->where('rfi.contract_business_version', $contractBusinessVersion)
            ->where('rfi.submitted_by_customer_account_id', $customerAccountId)
            ->where('rfi.state', 'answered')
            ->select('answer.*')
            ->first();
    }

    public function submittedInspectionForAnswer(string $answerId, int $answerBusinessVersion, string $projectId, string $contractId, string $customerAccountId): ?object
    {
        return DB::table('site_inspection_requests')
            ->where('linked_rfi_answer_id', $answerId)
            ->where('linked_rfi_answer_business_version', $answerBusinessVersion)
            ->where('project_id', $projectId)
            ->where('contract_id', $contractId)
            ->where('submitted_by_customer_account_id', $customerAccountId)
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->first();
    }

    public function contractorDrawing(string $drawingId): ?object
    {
        return DB::table('site_contractor_drawings')->where('id', $drawingId)->first();
    }

    public function createRoute(array $route): void
    {
        DB::table('site_rfi_routes')->insert($route);
    }

    public function markRfiState(object $rfi, string $state, int $businessVersion, Carbon $at): bool
    {
        return DB::table('site_rfis')->where('id', $rfi->id)->where('record_version', $rfi->record_version)->update([
            'state' => $state, 'business_version' => $businessVersion, 'record_version' => ((int) $rfi->record_version) + 1, 'updated_at' => $at,
        ]) === 1;
    }

    public function createAnswer(array $answer): void
    {
        DB::table('site_rfi_answers')->insert($answer);
    }

    public function createRfi(array $rfi): void
    {
        DB::table('site_rfis')->insert($rfi);
    }

    public function createCommand(array $command): void
    {
        DB::table('site_rfi_commands')->insert($command);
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
