<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteManualNcrRepository implements SiteManualNcrRepository
{
    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_manual_ncr_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function ncrForUpdate(string $ncrId): ?object
    {
        return DB::table('site_manual_ncrs')->where('id', $ncrId)->lockForUpdate()->first();
    }

    public function ncr(string $ncrId): ?object
    {
        return DB::table('site_manual_ncrs')->where('id', $ncrId)->first();
    }

    public function latestResponse(string $ncrId): ?object
    {
        return DB::table('site_manual_ncr_responses')->where('ncr_id', $ncrId)->orderByDesc('business_version')->first();
    }

    public function latestDeadlineRevision(string $ncrId): ?object
    {
        return DB::table('site_manual_ncr_deadline_revisions')->where('ncr_id', $ncrId)->orderByDesc('business_version')->first();
    }

    public function deadlineRevisionsForNcr(string $ncrId): array
    {
        return DB::table('site_manual_ncr_deadline_revisions')->where('ncr_id', $ncrId)->orderBy('business_version')->get()->all();
    }

    /** @return list<object> */
    public function responsesForNcr(string $ncrId): array
    {
        return DB::table('site_manual_ncr_responses')->where('ncr_id', $ncrId)->orderBy('business_version')->get()->all();
    }

    public function responseForNcr(string $responseId, string $ncrId): ?object
    {
        return DB::table('site_manual_ncr_responses')->where('id', $responseId)->where('ncr_id', $ncrId)->first();
    }

    /** @return list<object> */
    public function decisionsForNcr(string $ncrId): array
    {
        return DB::table('site_manual_ncr_decisions')->where('ncr_id', $ncrId)->orderBy('business_version')->get()->all();
    }

    public function responseExists(string $responseId): bool
    {
        return DB::table('site_manual_ncr_responses')->where('id', $responseId)->exists();
    }

    public function decisionExists(string $decisionId): bool
    {
        return DB::table('site_manual_ncr_decisions')->where('id', $decisionId)->exists();
    }

    public function deadlineRevisionExists(string $revisionId): bool
    {
        return DB::table('site_manual_ncr_deadline_revisions')->where('id', $revisionId)->exists();
    }

    public function forContractAfter(string $contractId, ?string $afterIssuedAt, ?string $afterId, int $limit): array
    {
        $query = DB::table('site_manual_ncrs')->where('contract_id', $contractId);
        if ($afterIssuedAt !== null && $afterId !== null) {
            $query->where(function ($after) use ($afterIssuedAt, $afterId): void {
                $after->where('issued_at', '<', $afterIssuedAt)
                    ->orWhere(function ($tie) use ($afterIssuedAt, $afterId): void {
                        $tie->where('issued_at', '=', $afterIssuedAt)->where('id', '>', $afterId);
                    });
            });
        }

        return $query->orderByDesc('issued_at')->orderBy('id')->limit($limit)->get()->all();
    }

    public function hasForContract(string $contractId): bool
    {
        return DB::table('site_manual_ncrs')->where('contract_id', $contractId)->exists();
    }

    public function createNcr(array $ncr): void
    {
        DB::table('site_manual_ncrs')->insert($ncr);
    }

    public function createResponse(array $response): void
    {
        DB::table('site_manual_ncr_responses')->insert($response);
    }

    public function createDecision(array $decision): void
    {
        DB::table('site_manual_ncr_decisions')->insert($decision);
    }

    public function createDeadlineRevision(array $revision): void
    {
        DB::table('site_manual_ncr_deadline_revisions')->insert($revision);
    }

    public function advance(string $ncrId, int $expectedVersion, string $expectedState, string $state, string $at): bool
    {
        return DB::table('site_manual_ncrs')->where('id', $ncrId)->where('business_version', $expectedVersion)->where('state', $expectedState)->update([
            'state' => $state,
            'business_version' => $expectedVersion + 1,
            'updated_at' => $at,
        ]) === 1;
    }

    public function createCommand(array $command): void
    {
        DB::table('site_manual_ncr_commands')->insert($command);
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
