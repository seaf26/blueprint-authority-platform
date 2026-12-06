<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 2026-12-06 (reports and exports): anyone who can see a project-wide list may download exactly
 * those rows, and every download is recorded once and shown in the project activity log.
 *
 * The caller must be able to read the named list right now, by the same rule its screen uses. Only the list,
 * format, row count and filter are kept; the exported rows themselves are not stored again.
 */
final readonly class RecordProjectExport
{
    /** List => the activity-log phase its download is shown under. */
    public const LISTS = ['activity-log' => 'project'];

    public const MAX_ROWS = 100000;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectActivityLog $activityLog,
    ) {}

    /**
     * @param  array<string,string>  $filter
     * @return array{status:'recorded',exportId:string,recordedAt:string}|array{status:'not-found'}
     */
    public function record(User $user, string $projectId, string $list, int $rowCount, array $filter): array
    {
        $account = $this->authority->customerAccountFor($user);
        $phase = self::LISTS[$list] ?? null;
        if ($account === null || $phase === null || ! $this->canSee($user, $projectId, $list)) {
            return ['status' => 'not-found'];
        }

        $exportId = (string) Str::uuid();
        $at = CarbonImmutable::now();
        DB::table('project_export_audits')->insert([
            'id' => (string) Str::uuid(),
            'phase' => $phase,
            'action' => $phase.'.export.'.$list,
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'contract_id' => null,
            'record_id' => $exportId,
            'metadata' => json_encode(['list' => $list, 'format' => 'csv', 'row_count' => $rowCount, 'filter' => (object) $filter], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);

        return ['status' => 'recorded', 'exportId' => $exportId, 'recordedAt' => $at->toISOString()];
    }

    private function canSee(User $user, string $projectId, string $list): bool
    {
        return match ($list) {
            'activity-log' => $this->activityLog->viewerSide($user, $projectId) !== null,
            default => false,
        };
    }
}
