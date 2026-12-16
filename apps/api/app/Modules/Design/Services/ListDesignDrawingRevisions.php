<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;

final readonly class ListDesignDrawingRevisions
{
    public function __construct(
        private DesignWorkspaceAccess $access,
        private DesignDrawingRepository $drawings,
        private DesignDrawingRevisionRepository $revisions,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignCommentRepository $comments,
        private DesignDecisionRepository $decisions,
        private CurrentCustomerAuthority $authority,
        private DesignDecisionService $decisionService,
        private DesignRevisionViewerEligibility $viewer,
    ) {}

    /** @return array{project_id: string, drawing_id: string, can_submit:bool, revisions: list<array<string, mixed>>}|null */
    public function forCurrentUser(User $user, string $projectId, string $drawingId): ?array
    {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($drawing === null) {
            return null;
        }

        $canReadWorkspace = in_array($drawing->discipline, $this->access->visibleDisciplinesForCurrentUser($user, $projectId), true);
        $canApproveAsCeo = $this->decisionService->currentUserCanDecideAsCeoOnDiscipline($user, $projectId, $drawing->discipline, 'design.ceo.approve');
        $canRejectAsCeo = $this->decisionService->currentUserCanDecideAsCeoOnDiscipline($user, $projectId, $drawing->discipline, 'design.ceo.reject');
        if (! $canReadWorkspace && ! $canApproveAsCeo && ! $canRejectAsCeo) {
            return null;
        }

        $account = $this->authority->customerAccountFor($user);
        $canApproveAsCeo = $canApproveAsCeo && $account !== null;
        $canRejectAsCeo = $canRejectAsCeo && $account !== null;
        $role = $account === null ? null : $this->authority->roleForProjectAction(
            $user,
            'design.drawing.submit',
            $projectId,
            AppointmentRequirement::Design,
            ['consultant-discipline-engineer'],
            phase: 'Design',
            designDisciplines: [$drawing->discipline],
        );
        $canSubmit = $account !== null && $role !== null
            && $this->assignments->isActiveFor($projectId, $account->id, $drawing->discipline);
        $reviewerRole = $account === null ? null : $this->authority->roleForProjectAction(
            $user,
            'design.comment.raise',
            $projectId,
            AppointmentRequirement::None,
            ['owner-technical-reviewer'],
            phase: 'Design',
            designDisciplines: [$drawing->discipline],
        );
        // Owner report 16 Dec 2026: only the assigned owner technical reviewer is offered the sign-off button.
        $signoffRole = $account === null ? null : $this->authority->roleForProjectAction(
            $user,
            'design.signoff.record',
            $projectId,
            AppointmentRequirement::None,
            ['owner-technical-reviewer'],
            phase: 'Design',
            designDisciplines: [$drawing->discipline],
        );
        $leadAccountId = $this->comments->configuredLeadForDiscipline($projectId, $drawing->discipline);
        $canRaiseComment = $account !== null && $reviewerRole !== null && $leadAccountId !== null
            && $this->authority->customerAccountCanPerformProjectAction(
                $leadAccountId,
                'design.comment.respond',
                $projectId,
                AppointmentRequirement::Design,
                ['consultant-discipline-engineer'],
                phase: 'Design',
                designDisciplines: [$drawing->discipline],
            );

        $items = [];
        $supersededBy = [];
        $openReservations = $this->revisions->listOpenReservations($projectId, $drawingId);
        $listedRevisions = $this->revisions->listForDrawing($projectId, $drawingId);
        $decisionHistories = $this->decisions->decisionHistoriesForRevisions(
            $projectId,
            $drawingId,
            array_map(static fn (object $revision): string => $revision->id, $listedRevisions),
        );
        foreach ($listedRevisions as $revision) {
            if ($revision->supersedes_revision_id !== null) {
                $supersededBy[$revision->supersedes_revision_id] = [
                    'revision_id' => $revision->id,
                    'revision_code' => $revision->revision_code,
                ];
            }
        }
        foreach ($openReservations as $reservation) {
            $items[] = [
                'revision_id' => $reservation->id,
                'drawing_id' => $reservation->drawing_id,
                'revision_code' => $reservation->revision_code,
                'supersedes_revision_id' => $reservation->supersedes_revision_id,
                'superseded_by' => null,
                'status' => 'awaiting_evidence',
                'file_version_id' => null,
                'viewer_available' => false,
                'evidence_uploader_actor_id' => null,
                'evidence_uploaded_at' => null,
                'submission_id' => null,
                'submitted_at' => null,
                'can_raise_comment' => false,
                'can_approve_ceo' => $canApproveAsCeo,
                'can_reject_ceo' => $canRejectAsCeo,
                'record_version' => (int) $reservation->record_version,
                'business_version' => 1,
                'decision_history' => ['technical_signoff' => null, 'ceo_decision' => null],
                'created_at' => CarbonImmutable::parse((string) $reservation->getRawOriginal('reserved_at'))->toIso8601String(),
            ];
        }

        foreach ($listedRevisions as $revision) {
            $submission = $this->revisions->findSubmissionForRevision($projectId, $drawingId, $revision->id);
            $status = $submission !== null && $revision->status === 'draft' ? 'submitted' : $revision->status;
            $signoff = $decisionHistories[$revision->id]['technical_signoff'] ?? null;
            $canCurrentUserDecide = $account !== null
                && ($signoff === null || $signoff['signed_by_customer_account_id'] !== $account->id);
            $items[] = [
                'revision_id' => $revision->id,
                'drawing_id' => $revision->drawing_id,
                'revision_code' => $revision->revision_code,
                'supersedes_revision_id' => $revision->supersedes_revision_id,
                'superseded_by' => $supersededBy[$revision->id] ?? null,
                'status' => $status,
                'submission_id' => $submission['id'] ?? null,
                'submitted_at' => $submission['submitted_at'] ?? null,
                'can_raise_comment' => $canRaiseComment
                    && $this->comments->assignedReviewerCanReviewRevision($projectId, $revision->id, $account->id),
                'can_signoff' => $signoffRole !== null
                    && $this->comments->assignedReviewerCanReviewRevision($projectId, $revision->id, $account->id) === true,
                'can_approve_ceo' => $canApproveAsCeo && $canCurrentUserDecide,
                'can_reject_ceo' => $canRejectAsCeo && $canCurrentUserDecide,
                'file_version_id' => $revision->file_version_id,
                'viewer_available' => $this->viewer->revisionIsViewable($projectId, $revision),
                'evidence_uploader_actor_id' => $revision->evidence_uploader_actor_id,
                'evidence_uploaded_at' => $revision->getRawOriginal('evidence_uploaded_at') === null
                    ? null
                    : CarbonImmutable::parse((string) $revision->getRawOriginal('evidence_uploaded_at'))->toIso8601String(),
                'record_version' => (int) $revision->record_version,
                'business_version' => (int) $revision->business_revision,
                'decision_history' => $decisionHistories[$revision->id] ?? ['technical_signoff' => null, 'ceo_decision' => null],
                'created_at' => CarbonImmutable::parse((string) $revision->getRawOriginal('recorded_at'))->toIso8601String(),
            ];
        }

        usort($items, static fn (array $left, array $right): int => strcmp($left['created_at'], $right['created_at']) ?: strcmp($left['revision_id'], $right['revision_id']));

        return ['project_id' => $projectId, 'drawing_id' => $drawingId, 'can_submit' => $canSubmit, 'revisions' => $items];
    }
}
