<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Stitch diagram M6/M7 dashboard numbers for one project's design, read-only.
 *
 * Counted only over the disciplines the caller can already read in the design workspace, so the numbers never
 * reveal another discipline's drawings. Each drawing is counted by its newest live revision:
 * - approved: the CEO approved it;
 * - in review: submitted, under the Owner's review, or waiting for the CEO;
 * - needs resubmission: rejected, waiting for the consultant's next revision;
 * - in progress: registered but not yet submitted.
 * Review days run from the Owner's recorded receipt of the transmittal that carried the revision to the CEO's
 * decision. No target or pass mark is applied: the product has no agreed review deadline beyond each package's SLA.
 */
final readonly class DesignProgressMetrics
{
    public const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    private const IN_REVIEW = ['under-review', 'pending-ceo-approval'];

    public function __construct(private DesignWorkspaceAccess $access) {}

    /** @return array{status:'available',disciplines:list<array<string,mixed>>,totals:array<string,mixed>}|array{status:'not-found'} */
    public function read(User $user, string $projectId): array
    {
        $visible = $this->access->visibleDisciplinesForCurrentUser($user, $projectId);
        $visible = array_values(array_filter(self::DISCIPLINES, static fn (string $d): bool => in_array($d, $visible, true)));
        if ($visible === []) {
            return ['status' => 'not-found'];
        }

        $drawings = DB::table('design_drawings')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $visible)
            ->pluck('discipline', 'id');

        // Newest live revision per drawing (a superseded revision is history, not the drawing's state).
        $revisions = DB::table('design_drawing_revisions')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $visible)
            ->whereNotIn('status', ['superseded'])
            ->orderBy('recorded_at')
            ->orderBy('id')
            ->get(['id', 'drawing_id', 'status']);
        $current = [];
        foreach ($revisions as $revision) {
            $current[(string) $revision->drawing_id] = $revision;
        }
        $submitted = DB::table('design_drawing_submissions')
            ->whereIn('revision_id', array_map(static fn (object $r): string => (string) $r->id, array_values($current)))
            ->pluck('revision_id')
            ->flip();

        $lastSubmission = DB::table('design_drawing_submissions as submissions')
            ->join('design_drawings as drawings', 'drawings.id', '=', 'submissions.drawing_id')
            ->where('submissions.project_id', $projectId)
            ->whereIn('drawings.discipline', $visible)
            ->groupBy('drawings.discipline')
            ->selectRaw('drawings.discipline as discipline, MAX(submissions.submitted_at) as last_at')
            ->pluck('last_at', 'discipline');

        $openComments = DB::table('design_comments')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $visible)
            ->where('state', '!=', 'closed')
            ->groupBy('discipline')
            ->selectRaw('discipline, COUNT(*) as open_count, SUM(CASE WHEN classification = ? THEN 1 ELSE 0 END) as major_count', ['major'])
            ->get()
            ->keyBy('discipline');

        $reviewDays = $this->reviewDays($projectId, $visible);

        $empty = ['drawings' => 0, 'approved' => 0, 'inReview' => 0, 'awaitingCeo' => 0, 'needsResubmission' => 0, 'inProgress' => 0];
        $counts = array_fill_keys($visible, $empty);
        foreach ($drawings as $drawingId => $discipline) {
            $discipline = (string) $discipline;
            $counts[$discipline]['drawings']++;
            $revision = $current[(string) $drawingId] ?? null;
            $status = $revision === null ? null : (string) $revision->status;
            if ($status === 'approved') {
                $counts[$discipline]['approved']++;
            } elseif ($status === 'rejected') {
                $counts[$discipline]['needsResubmission']++;
            } elseif (in_array($status, self::IN_REVIEW, true) || ($revision !== null && $submitted->has((string) $revision->id))) {
                $counts[$discipline]['inReview']++;
                if ($status === 'pending-ceo-approval') {
                    $counts[$discipline]['awaitingCeo']++;
                }
            } else {
                $counts[$discipline]['inProgress']++;
            }
        }

        $items = [];
        foreach ($visible as $discipline) {
            $comments = $openComments->get($discipline);
            $days = $reviewDays[$discipline] ?? [];
            $last = $lastSubmission->get($discipline);
            $items[] = [
                'discipline' => $discipline,
                ...$counts[$discipline],
                'approvedPercent' => $this->percent($counts[$discipline]['approved'], $counts[$discipline]['drawings']),
                'openComments' => $comments === null ? 0 : (int) $comments->open_count,
                'openMajorComments' => $comments === null ? 0 : (int) $comments->major_count,
                'decidedReviews' => count($days),
                'averageReviewDays' => $this->average($days),
                'lastSubmissionAt' => $last === null ? null : CarbonImmutable::parse((string) $last)->toISOString(),
            ];
        }

        $totals = ['disciplines' => count($visible)];
        foreach (['drawings', 'approved', 'inReview', 'awaitingCeo', 'needsResubmission', 'inProgress', 'openComments', 'openMajorComments', 'decidedReviews'] as $key) {
            $totals[$key] = array_sum(array_column($items, $key));
        }
        $totals['approvedPercent'] = $this->percent($totals['approved'], $totals['drawings']);
        $totals['averageReviewDays'] = $this->average(array_merge(...array_values($reviewDays ?: [[]])));
        $lastTimes = array_filter(array_column($items, 'lastSubmissionAt'));
        $totals['lastSubmissionAt'] = $lastTimes === [] ? null : max($lastTimes);

        return ['status' => 'available', 'disciplines' => $items, 'totals' => $totals];
    }

    /**
     * Days from the Owner's receipt of the carrying transmittal to the CEO's decision, per discipline.
     *
     * @param  list<string>  $visible
     * @return array<string,list<float>>
     */
    private function reviewDays(string $projectId, array $visible): array
    {
        $received = [];
        $transmittals = DB::table('design_transmittals as transmittals')
            ->join('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->get(['transmittals.included_revision_snapshot', 'receipts.received_at']);
        foreach ($transmittals as $row) {
            $snapshot = json_decode((string) $row->included_revision_snapshot, true);
            if (! is_array($snapshot)) {
                continue;
            }
            $at = CarbonImmutable::parse((string) $row->received_at);
            foreach ($snapshot as $entry) {
                $revisionId = is_array($entry) ? ($entry['revision_id'] ?? null) : null;
                if (is_string($revisionId) && (! isset($received[$revisionId]) || $at->lt($received[$revisionId]))) {
                    $received[$revisionId] = $at;
                }
            }
        }
        if ($received === []) {
            return [];
        }

        $days = [];
        $decisions = DB::table('design_revision_ceo_decisions as decisions')
            ->join('design_drawing_revisions as revisions', 'revisions.id', '=', 'decisions.revision_id')
            ->where('decisions.project_id', $projectId)
            ->whereIn('revisions.discipline', $visible)
            ->whereIn('decisions.revision_id', array_keys($received))
            ->get(['decisions.revision_id', 'decisions.decided_at', 'revisions.discipline']);
        foreach ($decisions as $decision) {
            $start = $received[(string) $decision->revision_id];
            $seconds = max(0, CarbonImmutable::parse((string) $decision->decided_at)->getTimestamp() - $start->getTimestamp());
            $days[(string) $decision->discipline][] = $seconds / 86400;
        }

        return $days;
    }

    private function percent(int $part, int $whole): ?int
    {
        return $whole === 0 ? null : (int) floor($part * 100 / $whole);
    }

    /** @param  list<float>  $values */
    private function average(array $values): ?float
    {
        return $values === [] ? null : round(array_sum($values) / count($values), 3);
    }
}
