<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\Facades\DB;

final readonly class DesignDecisionService
{
    private const REVIEWER = 'owner-technical-reviewer';

    private const CEO = 'owner-ceo';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private ProjectReadReferenceReader $projects,
        private DesignCommentRepository $comments,
        private DesignDecisionRepository $decisions,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array{command_id:string,revision_id:string,target_business_version:int,expected_record_version:int} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function recordTechnicalSignoff(User $user, string $projectId, string $drawingId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $revision = $this->decisions->revisionForProject($projectId, $drawingId, $input['revision_id']);
        if ($actor === null || $project === null || $revision === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        if (! $this->authorizedReviewer($user, $projectId, $revision)) {
            return ['status' => 'denied', 'record' => null];
        }
        if ($this->comments->assignedReviewerCanReviewRevision($projectId, $revision['id'], $actor->id) !== true) {
            return ['status' => 'unassigned', 'record' => null];
        }
        if ($this->decisions->hasOpenMajorComments($drawingId)) {
            return ['status' => 'major-comments-open', 'record' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'projectId' => $projectId,
            'drawingId' => $drawingId,
            'revisionId' => $input['revision_id'],
            'targetBusinessVersion' => $input['target_business_version'],
            'expectedConcurrencyVersion' => $input['expected_record_version'],
            'commandType' => 'design.signoff.record',
        ], JSON_THROW_ON_ERROR));
        $result = null;
        $decision = $this->actionGuard->execute(
            new ActionAuthorizationRequest(
                'design.signoff.record',
                new ActionScope($projectId, $project->ownerCompanyId),
                $revision['id'],
            ),
            function () use (&$result, $user, $actor, $projectId, $drawingId, $input, $fingerprint, $project): void {
                $result = DB::transaction(function () use ($user, $actor, $projectId, $drawingId, $input, $fingerprint, $project): array {
                    $revision = $this->decisions->revisionForProject($projectId, $drawingId, $input['revision_id'], true);
                    $currentActor = $this->authority->customerAccountFor($user);
                    if ($revision === null || $currentActor === null || $currentActor->id !== $actor->id
                        || $currentActor->company_id !== $actor->company_id) {
                        return ['status' => 'inaccessible', 'record' => null];
                    }
                    if (! $this->authorizedReviewer($user, $projectId, $revision)
                        || ! $this->comments->assignedReviewerCanReviewRevision($projectId, $revision['id'], $actor->id)) {
                        return ['status' => 'denied', 'record' => null];
                    }

                    $prior = $this->decisions->signoffCommand($input['command_id']);
                    if ($prior !== null) {
                        return $prior['actor_id'] === $actor->id && hash_equals($prior['fingerprint'], $fingerprint)
                            ? ['status' => 'replayed', 'record' => $prior['result']]
                            : ['status' => 'retry-conflict', 'record' => null];
                    }
                    if (! $this->submittedExactRevision(
                        $this->decisions->submissionForRevision($projectId, $drawingId, $revision['id'], true),
                        $revision,
                        $input['target_business_version'],
                    )) {
                        return ['status' => 'submission-required', 'record' => null];
                    }
                    if ((int) $revision['record_version'] !== $input['expected_record_version']
                        || (int) $revision['business_revision'] !== $input['target_business_version']) {
                        return ['status' => 'stale', 'record' => null];
                    }
                    if ($revision['status'] !== 'draft' || $this->decisions->signoffExists($revision['id'])) {
                        return ['status' => 'already-decided', 'record' => null];
                    }
                    if ($this->decisions->hasOpenMajorComments($drawingId)) {
                        return ['status' => 'major-comments-open', 'record' => null];
                    }

                    return [
                        'status' => 'signed-off',
                        'record' => $this->decisions->recordSignoff([
                            'revision' => $revision,
                            'project_id' => $projectId,
                            'company_id' => $project->ownerCompanyId,
                            'actor_id' => $actor->id,
                            'command_id' => $input['command_id'],
                            'fingerprint' => $fingerprint,
                        ]),
                    ];
                });
            },
        );

        return ! $decision->allowed || $result === null ? ['status' => 'denied', 'record' => null] : $result;
    }

    /**
     * @param  array<string, mixed>|null  $submission
     * @param  array<string, mixed>  $revision
     */
    private function submittedExactRevision(?array $submission, array $revision, int $businessVersion): bool
    {
        return $submission !== null
            && $submission['revision_id'] === $revision['id']
            && $submission['drawing_id'] === $revision['drawing_id']
            && $submission['project_id'] === $revision['project_id']
            && $submission['file_version_id'] === ($revision['file_version_id'] ?? null)
            && (int) $submission['business_version'] === $businessVersion
            && (int) $revision['business_revision'] >= $businessVersion;
    }

    /** @param array{command_id:string,revision_id:string,target_business_version:int,expected_record_version:int,decision:string,reason:?string} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function decideAsCeo(User $user, string $projectId, string $drawingId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $revision = $this->decisions->revisionForProject($projectId, $drawingId, $input['revision_id']);
        if ($actor === null || $project === null || $revision === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        $action = $input['decision'] === 'approved' ? 'design.ceo.approve' : 'design.ceo.reject';
        if (! $this->authorizedCeo($user, $projectId, $revision, $action)) {
            return ['status' => 'denied', 'record' => null];
        }
        $signoff = $this->decisions->signoffForRevision($revision['id']);
        if ($signoff === null) {
            return ['status' => 'signoff-required', 'record' => null];
        }
        if ($signoff['signed_by_customer_account_id'] === $actor->id) {
            return ['status' => 'separation-denied', 'record' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'projectId' => $projectId,
            'drawingId' => $drawingId,
            'revisionId' => $input['revision_id'],
            'targetBusinessVersion' => $input['target_business_version'],
            'expectedConcurrencyVersion' => $input['expected_record_version'],
            'decision' => $input['decision'],
            'reason' => $input['reason'],
        ], JSON_THROW_ON_ERROR));
        $result = null;
        $authorization = $this->actionGuard->execute(
            new ActionAuthorizationRequest($action, new ActionScope($projectId, $project->ownerCompanyId), $revision['id']),
            function () use (&$result, $user, $actor, $projectId, $drawingId, $input, $fingerprint, $project, $action): void {
                $result = DB::transaction(function () use ($user, $actor, $projectId, $drawingId, $input, $fingerprint, $project, $action): array {
                    $revision = $this->decisions->revisionForProject($projectId, $drawingId, $input['revision_id'], true);
                    $currentActor = $this->authority->customerAccountFor($user);
                    if ($revision === null || $currentActor === null || $currentActor->id !== $actor->id
                        || $currentActor->company_id !== $actor->company_id) {
                        return ['status' => 'inaccessible', 'record' => null];
                    }
                    if (! $this->authorizedCeo($user, $projectId, $revision, $action)) {
                        return ['status' => 'denied', 'record' => null];
                    }
                    $signoff = $this->decisions->signoffForRevision($revision['id']);
                    if ($signoff === null) {
                        return ['status' => 'signoff-required', 'record' => null];
                    }
                    if ($signoff['signed_by_customer_account_id'] === $actor->id) {
                        return ['status' => 'separation-denied', 'record' => null];
                    }

                    $prior = $this->decisions->ceoDecisionCommand($input['command_id']);
                    if ($prior !== null) {
                        return $prior['actor_id'] === $actor->id && hash_equals($prior['fingerprint'], $fingerprint)
                            ? ['status' => 'replayed', 'record' => $prior['result']]
                            : ['status' => 'retry-conflict', 'record' => null];
                    }
                    if ((int) $revision['record_version'] !== $input['expected_record_version']
                        || (int) $revision['business_revision'] !== $input['target_business_version']) {
                        return ['status' => 'stale', 'record' => null];
                    }
                    if ($revision['status'] !== 'pending-ceo-approval' || $this->decisions->ceoDecisionExists($revision['id'])) {
                        return ['status' => 'already-decided', 'record' => null];
                    }

                    // The technical sign-off advances the revision by one business version, so the exact submission
                    // is pinned to the version that was signed off, and the CEO decides the version the sign-off produced.
                    $submission = $this->decisions->submissionForRevision($projectId, $drawingId, $revision['id'], true);
                    $signedVersion = (int) $signoff['source_business_version'];
                    if ($signedVersion + 1 !== $input['target_business_version']
                        || ! $this->submittedExactRevision($submission, $revision, $signedVersion)) {
                        return ['status' => 'submission-required', 'record' => null];
                    }

                    $record = $this->decisions->recordCeoDecision([
                        'revision' => $revision,
                        'project_id' => $projectId,
                        'company_id' => $project->ownerCompanyId,
                        'actor_id' => $actor->id,
                        'technical_signer_id' => $signoff['signed_by_customer_account_id'],
                        'command_id' => $input['command_id'],
                        'fingerprint' => $fingerprint,
                        'decision' => $input['decision'],
                        'reason' => $input['reason'],
                    ]);
                    $this->projectNotifications->record(
                        $record['result']['eventId'],
                        $projectId,
                        $submission['submitted_by_customer_account_id'],
                        DesignRevisionCeoDecisionNoticeResolver::SOURCE_TYPE,
                        $revision['id'],
                        $input['target_business_version'],
                    );

                    return [
                        'status' => 'decided',
                        'record' => $record,
                    ];
                });
            },
        );

        return ! $authorization->allowed || $result === null ? ['status' => 'denied', 'record' => null] : $result;
    }

    /** @param array<string,mixed> $revision */
    private function authorizedReviewer(User $user, string $projectId, array $revision): bool
    {
        return $this->authority->roleForProjectAction(
            $user,
            'design.signoff.record',
            $projectId,
            AppointmentRequirement::None,
            [self::REVIEWER],
            phase: 'Design',
            designDisciplines: [$revision['discipline']],
        ) === self::REVIEWER;
    }

    /** @param array<string,mixed> $revision */
    private function authorizedCeo(User $user, string $projectId, array $revision, string $action): bool
    {
        return $this->currentUserCanDecideAsCeoOnDiscipline($user, $projectId, $revision['discipline'], $action);
    }

    public function currentUserCanDecideAsCeoOnDiscipline(User $user, string $projectId, string $discipline, string $action): bool
    {
        if (! in_array($action, ['design.ceo.approve', 'design.ceo.reject'], true)) {
            return false;
        }

        return $this->authority->roleForProjectAction(
            $user,
            $action,
            $projectId,
            AppointmentRequirement::None,
            [self::CEO],
            phase: 'Design',
            designDisciplines: [$discipline],
        ) === self::CEO;
    }
}
