<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcClaimDraftRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcClaimDraftRepository implements IpcClaimDraftRepository
{
    public function draftsForAccountAndContract(string $accountId, string $contractId): array
    {
        return DB::table('payment_ipc_claim_drafts as draft')
            ->join('payment_ipc_claim_draft_versions as version', function ($join): void {
                $join->on('version.draft_id', '=', 'draft.id')
                    ->on('version.business_version', '=', 'draft.business_version');
            })
            ->where('draft.contractor_account_id', $accountId)
            ->where('draft.contract_id', $contractId)
            ->whereIn('draft.state', ['active', 'discarded'])
            ->orderBy('draft.contract_work_item_id')
            ->get([
                'draft.id as draft_id', 'draft.project_id', 'draft.contract_id', 'draft.contract_business_version',
                'draft.contractor_company_id', 'draft.contractor_account_id', 'draft.contract_work_item_id',
                'draft.business_version', 'draft.state', 'version.lines', 'version.recorded_at',
            ])->all();
    }

    public function draftForWorkItemForUpdate(string $accountId, string $contractId, string $workItemId): ?object
    {
        return DB::table('payment_ipc_claim_drafts')
            ->where('contractor_account_id', $accountId)
            ->where('contract_id', $contractId)
            ->where('contract_work_item_id', $workItemId)
            ->lockForUpdate()
            ->first();
    }

    public function draftVersionLines(string $draftId, int $businessVersion): ?string
    {
        $lines = DB::table('payment_ipc_claim_draft_versions')->where('draft_id', $draftId)->where('business_version', $businessVersion)->value('lines');

        return is_string($lines) ? $lines : null;
    }

    public function draftVersionForUpdate(string $draftId, int $businessVersion): ?object
    {
        return DB::table('payment_ipc_claim_draft_versions as version')
            ->join('payment_ipc_claim_drafts as draft', 'draft.id', '=', 'version.draft_id')
            ->where('version.draft_id', $draftId)
            ->where('version.business_version', $businessVersion)
            ->lockForUpdate()
            ->first([
                'version.draft_id', 'version.business_version', 'version.contract_business_version as version_contract_business_version',
                'version.state as version_state', 'version.lines', 'version.recorded_by_customer_account_id',
                'draft.project_id', 'draft.contract_id', 'draft.contract_business_version',
                'draft.contractor_company_id', 'draft.contractor_account_id', 'draft.contract_work_item_id',
            ]);
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_draft_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function createDraft(array $draft): void
    {
        DB::table('payment_ipc_claim_drafts')->insert($draft);
    }

    public function updateDraft(string $draftId, array $draft): void
    {
        DB::table('payment_ipc_claim_drafts')->where('id', $draftId)->update($draft);
    }

    public function createVersion(array $version): void
    {
        DB::table('payment_ipc_claim_draft_versions')->insert($version);
    }

    public function createCommand(array $command): void
    {
        DB::table('payment_ipc_claim_draft_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('payment_ipc_claim_draft_audits')->insert($audit);
    }
}
