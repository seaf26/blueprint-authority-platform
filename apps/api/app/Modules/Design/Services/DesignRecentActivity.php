<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * What is new in a project's Design workspace for one viewer, for the navbar bell (owner request 2026-12-16).
 * Reads exactly what the viewer's Design pages read: a comment only if they may read it, a drawing revision only in
 * a discipline they may see. Never returns comment text; only the drawing number and revision code.
 */
final readonly class DesignRecentActivity
{
    private const LIMIT = 15;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspace,
        private DesignCommentReadAccess $commentAccess,
    ) {}

    /** @return list<array{id:string,kind:string,code:string,drawingNumber:string,revisionCode:?string,targetPath:string,occurredAt:mixed}> */
    public function forUser(User $user, string $projectId, CarbonInterface $since): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return [];
        }
        $accountId = (string) $account->id;
        $project = rawurlencode($projectId);

        $items = [];
        $disciplines = $this->workspace->visibleDisciplinesForCurrentUser($user, $projectId);

        if ($this->commentAccess->canAccessProject($user, $projectId)) {
            $rows = DB::table('design_comments as comments')
                ->join('design_drawings as drawings', 'drawings.id', '=', 'comments.drawing_id')
                ->whereNull('drawings.removed_at')
                ->where('comments.project_id', $projectId)
                ->where('comments.recorded_at', '>=', $since)
                ->where('comments.author_customer_account_id', '!=', $accountId)
                // Comments assigned to this person already arrive as their own "assigned to you" notice.
                ->where('comments.assigned_engineer_customer_account_id', '!=', $accountId)
                ->where(function ($scope) use ($disciplines, $accountId): void {
                    if ($disciplines !== []) {
                        $scope->whereIn('comments.discipline', $disciplines)
                            ->orWhere('comments.assigned_reviewer_customer_account_id', $accountId);
                    } else {
                        $scope->where('comments.assigned_reviewer_customer_account_id', $accountId);
                    }
                })
                ->orderByDesc('comments.recorded_at')
                ->limit(self::LIMIT * 2)
                ->get([
                    'comments.id', 'comments.discipline', 'comments.state', 'comments.recorded_at',
                    'comments.assigned_engineer_customer_account_id', 'comments.assigned_reviewer_customer_account_id',
                    'drawings.drawing_number',
                ]);
            foreach ($rows as $row) {
                if (count($items) >= self::LIMIT) {
                    break;
                }
                if (! $this->commentAccess->canRead($user, $projectId, (array) $row)) {
                    continue;
                }
                $items[] = [
                    'id' => (string) $row->id,
                    'kind' => 'design-comment',
                    'code' => 'design-comment-new',
                    'drawingNumber' => (string) $row->drawing_number,
                    'revisionCode' => null,
                    'targetPath' => '/dashboard/projects/'.$project.'/design/comments/'.rawurlencode((string) $row->id),
                    'occurredAt' => $row->recorded_at,
                ];
            }
        }

        if ($disciplines !== []) {
            $rows = DB::table('design_drawing_revisions as revisions')
                ->join('design_drawings as drawings', 'drawings.id', '=', 'revisions.drawing_id')
                ->whereNull('drawings.removed_at')
                ->where('revisions.project_id', $projectId)
                ->whereIn('revisions.discipline', $disciplines)
                ->where('revisions.recorded_at', '>=', $since)
                ->where('revisions.recorded_by_customer_account_id', '!=', $accountId)
                ->orderByDesc('revisions.recorded_at')
                ->limit(self::LIMIT)
                ->get(['revisions.id', 'revisions.drawing_id', 'revisions.revision_code', 'revisions.recorded_at', 'drawings.drawing_number']);
            foreach ($rows as $row) {
                $items[] = [
                    'id' => (string) $row->id,
                    'kind' => 'design-revision',
                    'code' => 'design-revision-new',
                    'drawingNumber' => (string) $row->drawing_number,
                    'revisionCode' => (string) $row->revision_code,
                    'targetPath' => '/dashboard/projects/'.$project.'/design/drawings/'.rawurlencode((string) $row->drawing_id)
                        .'/revisions#revision-'.rawurlencode((string) $row->id),
                    'occurredAt' => $row->recorded_at,
                ];
            }
        }

        return $items;
    }
}
