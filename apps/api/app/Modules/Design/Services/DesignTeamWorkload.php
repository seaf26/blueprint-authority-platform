<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Stitch "team workload" for one project's design, read-only.
 *
 * Owner decision 2026-12-06: each company sees only its own people, and only its managers may open it (the Owner CEO
 * and Project Manager; the consultant's Project Director). Work is counted only in the disciplines where the caller
 * holds that manager role, so the view never reveals a discipline the caller cannot already read. Per person:
 * - comments to answer: assigned to them as engineer, open, in progress or disputed (the engineer acts next);
 * - comments to close: assigned to them as reviewer and resolved (the reviewer closes or disputes next);
 * - reviews waiting: transmittals under the Owner's review that they are assigned to;
 * - the disciplines they lead and the disciplines they are assigned to.
 * No target or limit is applied: the product has no agreed per-person capacity.
 */
final readonly class DesignTeamWorkload
{
    private const OWNER_MANAGERS = ['owner-ceo', 'owner-project-manager'];

    private const CONSULTANT_MANAGERS = ['consultant-project-director'];

    private const TO_ANSWER = ['open', 'in-progress', 'disputed'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignWorkspaceAccess $access,
    ) {}

    /** @return array{status:'available',workload:array<string,mixed>}|array{status:'not-found'|'denied'} */
    public function read(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return ['status' => 'not-found'];
        }
        $visible = array_values(array_filter(
            DesignProgressMetrics::DISCIPLINES,
            fn (string $d): bool => in_array($d, $this->access->visibleDisciplinesForCurrentUser($user, $projectId), true),
        ));
        if ($visible === []) {
            return ['status' => 'not-found'];
        }

        $isOwner = $account->company_id === $project->ownerCompanyId;
        $managed = [];
        foreach ($visible as $discipline) {
            if ($this->authority->roleForProjectAction(
                $user,
                'design.workspace.read',
                $projectId,
                $isOwner ? AppointmentRequirement::None : AppointmentRequirement::Design,
                $isOwner ? self::OWNER_MANAGERS : self::CONSULTANT_MANAGERS,
                phase: 'Design',
                designDisciplines: [$discipline],
            ) !== null) {
                $managed[] = $discipline;
            }
        }
        if ($managed === []) {
            return ['status' => 'denied'];
        }

        return ['status' => 'available', 'workload' => $this->workload($projectId, (string) $account->company_id, $managed)];
    }

    /**
     * The caller's own open design work (for their daily digest), in the disciplines they can read; null when they
     * cannot read this project's design. Same counting rules as the team view.
     *
     * @return array{comments_to_answer:int,comments_to_close:int,reviews_waiting:int}|null
     */
    public function ownQueue(User $user, string $projectId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $this->projects->find($projectId) === null) {
            return null;
        }
        $readable = $this->access->visibleDisciplinesForCurrentUser($user, $projectId);
        $visible = array_values(array_filter(DesignProgressMetrics::DISCIPLINES, static fn (string $d): bool => in_array($d, $readable, true)));
        if ($visible === []) {
            return null;
        }
        $row = null;
        foreach ($this->workload($projectId, (string) $account->company_id, $visible, (string) $account->id)['people'] as $person) {
            if (is_array($person) && ($person['person_id'] ?? null) === (string) $account->id) {
                $row = $person;
            }
        }

        return [
            'comments_to_answer' => (int) ($row['comments_to_answer'] ?? 0),
            'comments_to_close' => (int) ($row['comments_to_close'] ?? 0),
            'reviews_waiting' => (int) ($row['reviews_waiting'] ?? 0),
        ];
    }

    /**
     * @param  list<string>  $disciplines
     * @return array<string,mixed>
     */
    private function workload(string $projectId, string $companyId, array $disciplines, ?string $onlyAccountId = null): array
    {
        $now = CarbonImmutable::now();
        $people = [];
        $touch = static function (string $id) use (&$people): void {
            $people[$id] ??= ['answer' => 0, 'major' => 0, 'close' => 0, 'reviews' => 0, 'leads' => [], 'assigned' => [], 'oldest' => null, 'roles' => []];
        };
        $older = static function (string $id, mixed $at) use (&$people): void {
            if ($at === null) {
                return;
            }
            $time = CarbonImmutable::parse((string) $at);
            if ($people[$id]['oldest'] === null || $time->lt($people[$id]['oldest'])) {
                $people[$id]['oldest'] = $time;
            }
        };
        $members = DB::table('customer_accounts')->where('company_id', $companyId)
            ->when($onlyAccountId !== null, static fn ($query) => $query->where('id', $onlyAccountId));

        // Everyone in the company with a current grant on this project, so people with nothing waiting still show.
        $grants = DB::table('scoped_access_grants')
            ->where('scope_kind', 'project')
            ->where('scope_project_id', $projectId)
            ->where('company_id', $companyId)
            ->where('status', 'active')
            ->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)
            ->where('effective_until', '>', $now)
            ->whereIn('customer_account_id', (clone $members)->select('id'))
            ->orderBy('role_id')
            ->get(['customer_account_id', 'role_id']);
        foreach ($grants as $grant) {
            $id = (string) $grant->customer_account_id;
            $touch($id);
            if (! in_array((string) $grant->role_id, $people[$id]['roles'], true)) {
                $people[$id]['roles'][] = (string) $grant->role_id;
            }
        }

        $toAnswer = DB::table('design_comments')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $disciplines)
            ->whereIn('state', self::TO_ANSWER)
            ->whereIn('assigned_engineer_customer_account_id', (clone $members)->select('id'))
            ->get(['assigned_engineer_customer_account_id as person', 'classification', 'recorded_at']);
        foreach ($toAnswer as $comment) {
            $id = (string) $comment->person;
            $touch($id);
            $people[$id]['answer']++;
            if ($comment->classification === 'major') {
                $people[$id]['major']++;
            }
            $older($id, $comment->recorded_at);
        }

        $toClose = DB::table('design_comments as comments')
            ->where('comments.project_id', $projectId)
            ->whereIn('comments.discipline', $disciplines)
            ->where('comments.state', 'resolved')
            ->whereIn('comments.assigned_reviewer_customer_account_id', (clone $members)->select('id'))
            ->leftJoinSub(
                DB::table('design_comment_history')->where('to_state', 'resolved')->groupBy('comment_id')
                    ->selectRaw('comment_id, MAX(occurred_at) as resolved_at'),
                'resolved',
                'resolved.comment_id',
                '=',
                'comments.id',
            )
            ->get(['comments.assigned_reviewer_customer_account_id as person', 'resolved.resolved_at', 'comments.recorded_at']);
        foreach ($toClose as $comment) {
            $id = (string) $comment->person;
            $touch($id);
            $people[$id]['close']++;
            $older($id, $comment->resolved_at ?? $comment->recorded_at);
        }

        $reviews = DB::table('design_transmittal_review_assignments as assignments')
            ->join('design_transmittals as transmittals', 'transmittals.id', '=', 'assignments.transmittal_id')
            ->join('design_transmittal_receipts as receipts', static function ($join): void {
                $join->on('receipts.transmittal_id', '=', 'transmittals.id')
                    ->on('receipts.owner_company_id', '=', 'transmittals.recipient_company_id')
                    ->on('receipts.source_business_version', '=', 'transmittals.business_revision');
            })
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->where('receipts.status', 'under-review')
            ->whereIn('assignments.reviewer_customer_account_id', (clone $members)->select('id'))
            ->get(['assignments.reviewer_customer_account_id as person', 'assignments.assigned_at', 'transmittals.included_revision_snapshot']);
        foreach ($reviews as $review) {
            if (! $this->touchesDisciplines((string) $review->included_revision_snapshot, $disciplines)) {
                continue;
            }
            $id = (string) $review->person;
            $touch($id);
            $people[$id]['reviews']++;
            $older($id, $review->assigned_at);
        }

        $leads = DB::table('design_project_disciplines')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $disciplines)
            ->whereIn('lead_customer_account_id', (clone $members)->select('id'))
            ->get(['lead_customer_account_id as person', 'discipline']);
        foreach ($leads as $lead) {
            $id = (string) $lead->person;
            $touch($id);
            $people[$id]['leads'][] = (string) $lead->discipline;
        }

        $assignments = DB::table('design_discipline_assignments')
            ->where('project_id', $projectId)
            ->whereIn('discipline', $disciplines)
            ->where('status', 'active')
            ->whereIn('customer_account_id', (clone $members)->select('id'))
            ->get(['customer_account_id as person', 'discipline']);
        foreach ($assignments as $assignment) {
            $id = (string) $assignment->person;
            $touch($id);
            $people[$id]['assigned'][] = (string) $assignment->discipline;
        }

        $labels = $people === [] ? collect() : DB::table('customer_accounts')->whereIn('id', array_keys($people))->pluck('label', 'id');
        $order = array_flip(DesignProgressMetrics::DISCIPLINES);
        $sortDisciplines = static function (array $list) use ($order): array {
            $list = array_values(array_unique($list));
            usort($list, static fn (string $a, string $b): int => ($order[$a] ?? 99) <=> ($order[$b] ?? 99));

            return $list;
        };

        $rows = [];
        foreach ($people as $id => $person) {
            $open = $person['answer'] + $person['close'] + $person['reviews'];
            $rows[] = [
                'person_id' => $id,
                'name' => (string) ($labels[$id] ?? ''),
                'roles' => $person['roles'],
                'comments_to_answer' => $person['answer'],
                'major_comments_to_answer' => $person['major'],
                'comments_to_close' => $person['close'],
                'reviews_waiting' => $person['reviews'],
                'open_items' => $open,
                'oldest_waiting_since' => $person['oldest']?->toISOString(),
                'leads' => $sortDisciplines($person['leads']),
                'disciplines' => $sortDisciplines($person['assigned']),
            ];
        }
        usort($rows, static fn (array $a, array $b): int => [$b['open_items'], $a['name'], $a['person_id']] <=> [$a['open_items'], $b['name'], $b['person_id']]);

        return [
            'project_id' => $projectId,
            'disciplines' => $disciplines,
            'people' => $rows,
            'totals' => [
                'people' => count($rows),
                'comments_to_answer' => array_sum(array_column($rows, 'comments_to_answer')),
                'comments_to_close' => array_sum(array_column($rows, 'comments_to_close')),
                'reviews_waiting' => array_sum(array_column($rows, 'reviews_waiting')),
            ],
        ];
    }

    /** @param list<string> $disciplines */
    private function touchesDisciplines(string $snapshot, array $disciplines): bool
    {
        $revisions = json_decode($snapshot, true);
        if (! is_array($revisions)) {
            return false;
        }
        foreach ($revisions as $revision) {
            if (is_array($revision) && in_array($revision['discipline'] ?? null, $disciplines, true)) {
                return true;
            }
        }

        return false;
    }
}
