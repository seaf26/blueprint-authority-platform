<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 2026-12-06 (reports and exports): anyone who can see a design list may download exactly those
 * rows, and every download is written to the design audit trail, which the project activity log reads.
 *
 * The caller must be able to read the named list right now, by the same rule its screen uses. Only the list,
 * format and row count are kept; the exported rows themselves are not stored again.
 */
final readonly class RecordDesignExport
{
    public const LISTS = ['drawings', 'comments', 'transmittals', 'approval-log', 'review-times'];

    /** Lists that also have a printable page (printed or saved as PDF by the browser). */
    public const PRINTABLE = ['comments', 'review-times'];

    public const FORMATS = ['csv', 'print'];

    public const MAX_ROWS = 100000;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspace,
        private DesignCommentReadAccess $comments,
    ) {}

    /** @return array{status:'recorded',exportId:string,recordedAt:string}|array{status:'not-found'} */
    public function record(User $user, string $projectId, string $list, string $format, int $rowCount): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! $this->canSee($user, $projectId, $list)) {
            return ['status' => 'not-found'];
        }

        $exportId = (string) Str::uuid();
        $at = CarbonImmutable::now();
        DB::transaction(static function () use ($exportId, $account, $projectId, $list, $format, $rowCount, $at): void {
            DB::table('design_audits')->insert([
                'id' => (string) Str::uuid(),
                'action' => 'design.export.'.$list,
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $projectId,
                'record_id' => $exportId,
                'metadata' => json_encode(['list' => $list, 'format' => $format, 'row_count' => $rowCount], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
        });

        return ['status' => 'recorded', 'exportId' => $exportId, 'recordedAt' => $at->toISOString()];
    }

    private function canSee(User $user, string $projectId, string $list): bool
    {
        if ($list === 'comments') {
            return $this->comments->canAccessProject($user, $projectId);
        }

        return $this->workspace->visibleDisciplinesForCurrentUser($user, $projectId) !== [];
    }
}
