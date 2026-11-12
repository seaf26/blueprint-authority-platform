<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Read-only deadline projection; it does not create Penalties events or alter Site records. */
final readonly class ListNcrResponseDeadlineCandidates
{
    private const PAGE_SIZE = 50;

    private const ROLES = ['owner-administrator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page:int,has_more:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($contract === null || $actor === null || $actor->company_id !== $contract->ownerCompanyId
            || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'contract.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
            return ['status' => 'inaccessible', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $firstResponses = DB::table('site_manual_ncr_responses')
            ->select('ncr_id', DB::raw('MIN(business_version) as first_business_version'))
            ->groupBy('ncr_id');

        $effectiveDeadlineSql = 'COALESCE((SELECT revision.revised_deadline_at FROM site_manual_ncr_deadline_revisions as revision WHERE revision.ncr_id = ncr.id ORDER BY revision.business_version DESC LIMIT 1), ncr.deadline_at)';
        $rows = DB::table('site_manual_ncrs as ncr')
            ->leftJoinSub($firstResponses, 'first_response', function ($join): void {
                $join->on('first_response.ncr_id', '=', 'ncr.id');
            })
            ->leftJoin('site_manual_ncr_responses as response', function ($join): void {
                $join->on('response.ncr_id', '=', 'ncr.id')
                    ->on('response.business_version', '=', 'first_response.first_business_version');
            })
            ->where('ncr.project_id', $contract->projectId)
            ->where('ncr.contract_id', $contract->id)
            ->where('ncr.contract_business_version', $contract->businessVersion)
            ->whereRaw($effectiveDeadlineSql.' < ?', [now()->toDateTimeString()])
            ->orderByRaw($effectiveDeadlineSql)
            ->orderBy('ncr.id')
            ->offset(($page - 1) * self::PAGE_SIZE)
            ->limit(self::PAGE_SIZE + 1)
            ->get([
                'ncr.id', 'ncr.business_version', 'ncr.state', 'ncr.origin', 'ncr.severity',
                'ncr.deadline_at', 'ncr.contract_business_version', 'response.id as response_id',
                'response.business_version as response_business_version', 'response.submitted_at as response_submitted_at',
            ]);

        $hasMore = $rows->count() > self::PAGE_SIZE;
        $pageRows = $rows->take(self::PAGE_SIZE);
        $ncrIds = $pageRows->pluck('id')->all();
        $revisionsByNcr = DB::table('site_manual_ncr_deadline_revisions')
            ->whereIn('ncr_id', $ncrIds)->orderBy('ncr_id')->orderBy('business_version')->get()->groupBy('ncr_id');
        $responsesByNcr = DB::table('site_manual_ncr_responses')
            ->whereIn('ncr_id', $ncrIds)->orderBy('ncr_id')->orderBy('business_version')->get()->groupBy('ncr_id');
        $items = $pageRows->map(static function (object $row) use ($contract, $revisionsByNcr, $responsesByNcr): array {
            $responseAt = $row->response_submitted_at === null ? null : Carbon::parse($row->response_submitted_at)->utc()->toISOString();
            $originalDeadline = Carbon::parse($row->deadline_at)->utc()->toISOString();
            $revisions = $revisionsByNcr->get((string) $row->id, collect());
            $currentDeadline = $revisions->isEmpty() ? $originalDeadline : Carbon::parse($revisions->last()->revised_deadline_at)->utc()->toISOString();
            $deadlineAtFirstResponse = $originalDeadline;
            foreach ($revisions as $revision) {
                if ($responseAt !== null && strtotime(Carbon::parse($revision->decided_at)->utc()->toISOString()) <= strtotime($responseAt)) {
                    $deadlineAtFirstResponse = Carbon::parse($revision->revised_deadline_at)->utc()->toISOString();
                }
            }
            $responses = $responsesByNcr->get((string) $row->id, collect());
            $responseHistory = $responses->map(static function (object $response) use ($originalDeadline, $revisions): array {
                $submittedAt = Carbon::parse($response->submitted_at)->utc()->toISOString();
                $effectiveDeadline = $originalDeadline;
                foreach ($revisions as $revision) {
                    if (strtotime(Carbon::parse($revision->decided_at)->utc()->toISOString()) <= strtotime($submittedAt)) {
                        $effectiveDeadline = Carbon::parse($revision->revised_deadline_at)->utc()->toISOString();
                    }
                }

                return [
                    'response_ref' => ['recordType' => 'ncr-response', 'recordId' => (string) $response->id, 'businessVersion' => (int) $response->business_version],
                    'submitted_at' => $submittedAt,
                    'effective_deadline_at' => $effectiveDeadline,
                    'response_was_timely' => strtotime($submittedAt) <= strtotime($effectiveDeadline),
                ];
            })->values()->all();
            $deadlineHistory = $revisions->map(static fn (object $revision): array => [
                'revision_ref' => ['recordType' => 'ncr-deadline-revision', 'recordId' => (string) $revision->id, 'businessVersion' => (int) $revision->business_version],
                'previous_deadline_at' => Carbon::parse($revision->previous_deadline_at)->utc()->toISOString(),
                'revised_deadline_at' => Carbon::parse($revision->revised_deadline_at)->utc()->toISOString(),
                'reason' => (string) $revision->reason,
                'authority_role' => (string) $revision->authority_role,
                'decided_by_customer_account_id' => (string) $revision->decided_by_customer_account_id,
                'decided_by_company_id' => (string) $revision->decided_by_company_id,
                'decided_at' => Carbon::parse($revision->decided_at)->utc()->toISOString(),
            ])->values()->all();
            $respondedOnTime = $responseAt !== null && strtotime($responseAt) <= strtotime($deadlineAtFirstResponse);
            $referenceDeadline = $responseAt === null ? $currentDeadline : $deadlineAtFirstResponse;
            $stoppedAt = $respondedOnTime ? $referenceDeadline : ($responseAt ?? now()->toDateTimeString());

            return [
                'ncr_ref' => ['recordType' => 'ncr', 'recordId' => (string) $row->id, 'businessVersion' => (int) $row->business_version],
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => (int) $row->contract_business_version,
                'responsible_company_id' => $contract->awardedCompanyId,
                'state' => (string) $row->state,
                'origin' => (string) $row->origin,
                'severity' => (string) $row->severity,
                'deadline_at' => $originalDeadline,
                'current_deadline_at' => $currentDeadline,
                'first_response_effective_deadline_at' => $responseAt === null ? null : $deadlineAtFirstResponse,
                'deadline_revisions' => $deadlineHistory,
                'response_history' => $responseHistory,
                'first_response_ref' => $row->response_id === null ? null : [
                    'recordType' => 'ncr-response',
                    'recordId' => (string) $row->response_id,
                    'businessVersion' => (int) $row->response_business_version,
                ],
                'first_response_submitted_at' => $responseAt,
                'response_was_timely' => $respondedOnTime,
                'elapsed_seconds_after_deadline' => max(0, strtotime($stoppedAt) - strtotime($referenceDeadline)),
            ];
        })->values()->all();

        return ['status' => 'ready', 'items' => $items, 'page' => $page, 'has_more' => $hasMore];
    }
}
