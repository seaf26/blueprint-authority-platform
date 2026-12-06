<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Stitch M5/M7 approval log: every recorded CEO decision on a drawing revision, newest first, read-only.
 *
 * Only the disciplines the caller can already read in the design workspace are listed, the same rule as the
 * revision history, which already shows these decisions and their reasons. Names replace the account IDs that
 * history shows. Each decision also carries its review time (Owner's first receipt to decision), which the
 * review-time report summarises. Nothing here approves or changes a record.
 */
final readonly class DesignApprovalLog
{
    public const LIST_LIMIT = 500;

    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private DesignWorkspaceAccess $access,
        private DesignRevisionReceipts $receipts,
    ) {}

    /** @return array{status:'available',items:list<array<string,mixed>>,truncated:bool,disciplines:int}|array{status:'not-found'} */
    public function read(User $user, string $projectId): array
    {
        $visible = $this->access->visibleDisciplinesForCurrentUser($user, $projectId);
        $visible = array_values(array_filter(self::DISCIPLINES, static fn (string $d): bool => in_array($d, $visible, true)));
        if ($visible === []) {
            return ['status' => 'not-found'];
        }

        $rows = DB::table('design_revision_ceo_decisions as decision')
            ->join('design_drawing_revisions as revision', 'revision.id', '=', 'decision.revision_id')
            ->join('design_drawings as drawing', 'drawing.id', '=', 'decision.drawing_id')
            ->leftJoin('customer_accounts as decider', 'decider.id', '=', 'decision.decided_by_customer_account_id')
            ->leftJoin('customer_accounts as signer', 'signer.id', '=', 'decision.technical_signer_customer_account_id')
            ->where('decision.project_id', $projectId)
            ->where('revision.project_id', $projectId)
            ->where('drawing.project_id', $projectId)
            ->whereIn('drawing.discipline', $visible)
            ->orderByDesc('decision.decided_at')
            ->orderByDesc('decision.id')
            ->limit(self::LIST_LIMIT + 1)
            ->get([
                'decision.id',
                'decision.drawing_id',
                'decision.revision_id',
                'decision.decision',
                'decision.reason',
                'decision.decided_at',
                'drawing.drawing_number',
                'drawing.title',
                'drawing.discipline',
                'revision.revision_code',
                'decider.label as decider_label',
                'signer.label as signer_label',
            ]);

        $received = $this->receipts->firstReceivedAt($projectId);
        $items = [];
        foreach ($rows->take(self::LIST_LIMIT) as $row) {
            $decidedAt = CarbonImmutable::parse((string) $row->decided_at);
            $receivedAt = $received[(string) $row->revision_id] ?? null;
            $items[] = [
                'decisionId' => (string) $row->id,
                'drawingId' => (string) $row->drawing_id,
                'drawingNumber' => (string) $row->drawing_number,
                'drawingTitle' => (string) $row->title,
                'discipline' => (string) $row->discipline,
                'revisionId' => (string) $row->revision_id,
                'revisionCode' => (string) $row->revision_code,
                // Stored as approved/rejected; older synthetic rows may hold the command word approve/reject.
                'decision' => str_starts_with((string) $row->decision, 'approve') ? 'approved' : 'rejected',
                'reason' => $row->reason === null || trim((string) $row->reason) === '' ? null : (string) $row->reason,
                'technicalSignerLabel' => $row->signer_label === null ? null : (string) $row->signer_label,
                'decidedByLabel' => $row->decider_label === null ? null : (string) $row->decider_label,
                'decidedAt' => $decidedAt->toISOString(),
                // Review time: from the Owner's first recorded receipt of the revision to this decision.
                'receivedAt' => $receivedAt?->toISOString(),
                'reviewDays' => $receivedAt === null ? null : DesignRevisionReceipts::days($receivedAt, $decidedAt),
            ];
        }

        return [
            'status' => 'available',
            'items' => $items,
            'truncated' => $rows->count() > self::LIST_LIMIT,
            'disciplines' => count($visible),
        ];
    }
}
