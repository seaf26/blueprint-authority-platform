<?php

namespace App\Modules\Penalties\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Projects exact weekly-report milestone date facts to an Owner; it never creates a Penalty event. */
final readonly class ListMilestoneDateVarianceSources
{
    private const PAGE_SIZE = 50;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page:int,has_more:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        if ($page < 1 || $page > 100000) {
            return ['status' => 'invalid-page', 'items' => [], 'page' => $page, 'has_more' => false];
        }
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active'
            || ! $this->canReadOwnerSources($account->id, $contract->projectId, $contractId)) {
            return ['status' => 'inaccessible', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $rows = DB::table('penalty_milestone_date_variance_sources')
            ->where('contract_id', $contractId)
            ->orderByDesc('recorded_at')
            ->orderByDesc('report_record_id')
            ->orderBy('activity_id')
            ->offset(($page - 1) * self::PAGE_SIZE)
            ->limit(self::PAGE_SIZE + 1)
            ->get();

        $items = [];
        foreach ($rows->take(self::PAGE_SIZE) as $row) {
            if ($row->project_id !== $contract->projectId || ! Str::isUuid($row->source_event_id)
                || $row->company_id !== $contract->awardedCompanyId
                || ! Str::isUuid($row->programme_record_id) || ! Str::isUuid($row->report_record_id)
                || ! is_string($row->activity_id) || $row->activity_id === '' || mb_strlen($row->activity_id) > 120
                || ! is_string($row->milestone_ref) || trim($row->milestone_ref) === '' || mb_strlen($row->milestone_ref) > 200
                || ! is_string($row->planned_end) || ! is_string($row->reported_actual_end) || ! is_string($row->week_ending)
                || $row->planned_end >= $row->reported_actual_end || $row->reported_actual_end > $row->week_ending
                || ! is_string($row->recorded_at)
                || ($row->correction_of_report_id !== null && ! Str::isUuid($row->correction_of_report_id))) {
                return ['status' => 'unavailable', 'items' => [], 'page' => $page, 'has_more' => false];
            }
            $items[] = [
                'source_event_id' => $row->source_event_id,
                'programme_ref' => ['recordType' => 'contract-programme', 'recordId' => $row->programme_record_id, 'businessVersion' => (int) $row->programme_business_version],
                'report_ref' => ['recordType' => 'contract-weekly-progress-report', 'recordId' => $row->report_record_id, 'businessVersion' => (int) $row->report_business_version],
                'activity_id' => $row->activity_id,
                'milestone_ref' => $row->milestone_ref,
                'planned_end' => $row->planned_end,
                'reported_actual_end' => $row->reported_actual_end,
                'week_ending' => $row->week_ending,
                'correction_of_report_id' => $row->correction_of_report_id,
                'recorded_at' => (string) $row->recorded_at,
                'status' => 'source-only-no-penalty-event',
            ];
        }

        return [
            'status' => 'ready',
            'items' => $items,
            'page' => $page,
            'has_more' => $rows->count() > self::PAGE_SIZE,
        ];
    }

    private function canReadOwnerSources(string $accountId, string $projectId, string $contractId): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'contract.read',
            ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::None,
            now(),
            ['owner-administrator'],
            phase: 'Execution',
            discipline: 'ALL_DISCIPLINES',
            recordState: 'ALL_RECORD_STATES',
        ));
    }
}
