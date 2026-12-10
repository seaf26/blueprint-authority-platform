<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DesignCommentService
{
    private const OWNER_REVIEWER = 'owner-technical-reviewer';

    private const CONSULTANT_ENGINEER = 'consultant-discipline-engineer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private ProjectReadReferenceReader $projects,
        private DesignCommentRepository $comments,
        private DesignDisciplineFreezeRepository $freezes,
        private DesignCommentReadAccess $readAccess,
        private FileVersionRepository $fileVersions,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array{command_id:string,classification:string,text:string,anchor?:array{x:float,y:float,z:float}|null} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    public function raise(User $user, string $projectId, string $revisionId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $revision = $this->comments->revisionForProject($projectId, $revisionId);
        if ($account === null || $project === null || $revision === null || $project->ownerCompanyId !== $account->company_id) {
            return ['status' => 'inaccessible', 'comment' => null];
        }
        if (! in_array($input['classification'], ['major', 'minor'], true) || trim($input['text']) === '') {
            return ['status' => 'invalid', 'comment' => null];
        }

        $authorized = fn (): bool => $this->reviewerCanRaise($user, $projectId, $revisionId, $revision['discipline'], $account->id);
        $engineerId = $this->comments->configuredLeadForDiscipline($projectId, $revision['discipline']);
        if (! $authorized() || $engineerId === null || ! $this->authority->customerAccountCanPerformProjectAction(
            $engineerId,
            'design.comment.respond',
            $projectId,
            AppointmentRequirement::Design,
            [self::CONSULTANT_ENGINEER],
            phase: 'Design',
            designDisciplines: [$revision['discipline']],
        )) {
            return ['status' => 'denied', 'comment' => null];
        }

        $text = trim($input['text']);
        $anchor = $input['anchor'] ?? null;
        $fingerprintFacts = [
            'project_id' => $projectId,
            'revision_id' => $revisionId,
            'classification' => $input['classification'],
            'text' => $text,
        ];
        if ($anchor !== null) {
            // Only pinned comments add the spot, so receipts of earlier unpinned comments still match.
            $fingerprintFacts['anchor'] = $anchor;
        }
        $fingerprint = hash('sha256', json_encode($fingerprintFacts, JSON_THROW_ON_ERROR));
        $result = null;

        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    'design.comment.raise',
                    new ActionScope($projectId, $account->company_id),
                    $input['command_id'],
                ),
                function () use (&$result, $user, $account, $projectId, $revisionId, $revision, $engineerId, $input, $text, $anchor, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $account, $projectId, $revisionId, $revision, $engineerId, $input, $text, $anchor, $fingerprint): array {
                        $currentAccount = $this->authority->customerAccountFor($user);
                        $currentProject = $this->projects->find($projectId);
                        $currentRevision = $this->comments->revisionForProject($projectId, $revisionId);
                        $currentEngineerId = $currentRevision === null
                            ? null
                            : $this->comments->configuredLeadForDiscipline($projectId, $currentRevision['discipline']);
                        if ($currentAccount === null || $currentAccount->id !== $account->id
                            || $currentAccount->company_id !== $account->company_id
                            || $currentProject === null || $currentProject->ownerCompanyId !== $account->company_id
                            || $currentRevision === null || $currentRevision['drawing_id'] !== $revision['drawing_id']
                            || $currentRevision['discipline'] !== $revision['discipline']
                            || (int) $currentRevision['business_revision'] !== (int) $revision['business_revision']
                            || ! $this->reviewerCanRaise($user, $projectId, $revisionId, $currentRevision['discipline'], $account->id)
                            || $currentEngineerId === null || $currentEngineerId !== $engineerId
                            || ! $this->authority->customerAccountCanPerformProjectAction(
                                $currentEngineerId,
                                'design.comment.respond',
                                $projectId,
                                AppointmentRequirement::Design,
                                [self::CONSULTANT_ENGINEER],
                                phase: 'Design',
                                designDisciplines: [$currentRevision['discipline']],
                            )
                            || $this->authority->activeCustomerAccountForId($currentEngineerId) === null) {
                            return ['status' => 'denied', 'comment' => null];
                        }
                        $prior = $this->comments->command($input['command_id'], $projectId, $account->id);
                        if ($prior !== null) {
                            if (! hash_equals($prior['fingerprint'], $fingerprint)) {
                                return ['status' => 'retry-conflict', 'comment' => null];
                            }
                            $priorComment = $this->comments->findCommentForUpdate($projectId, $prior['result']['id']);
                            if ($priorComment === null || $priorComment['author_customer_account_id'] !== $account->id
                                || ! $this->commentRevisionMatches($projectId, $priorComment)
                                || ! $this->commentReceiptStillCurrent($priorComment, $prior)) {
                                return ['status' => 'stale', 'comment' => null];
                            }

                            return ['status' => 'replayed', 'comment' => $prior['result']];
                        }
                        if ($this->comments->commandExists($input['command_id'])) {
                            return ['status' => 'retry-conflict', 'comment' => null];
                        }
                        if ($input['classification'] === 'major' && $this->freezes->isFrozenForUpdate($projectId, $revision['discipline'])) {
                            return ['status' => 'frozen', 'comment' => null];
                        }
                        $consultant = $this->authority->activeCustomerAccountForId($engineerId);
                        if ($consultant === null) {
                            return ['status' => 'denied', 'comment' => null];
                        }

                        $now = now();
                        $record = $this->comments->create([
                            'project_id' => $projectId,
                            'drawing_id' => $revision['drawing_id'],
                            'revision_id' => $revisionId,
                            'discipline' => $revision['discipline'],
                            'classification' => $input['classification'],
                            'text' => $text,
                            'anchor' => DesignCommentAnchor::encode($anchor),
                            'state' => 'open',
                            'author_customer_account_id' => $account->id,
                            'assigned_reviewer_customer_account_id' => $account->id,
                            'assigned_engineer_customer_account_id' => $engineerId,
                            'record_version' => 1,
                            'business_revision' => 1,
                            'create_command_id' => $input['command_id'],
                            'create_command_fingerprint' => $fingerprint,
                            'recorded_at' => $now,
                        ]);
                        $record['drawing_number'] = $revision['drawing_number'];
                        $comment = $this->toResult($record);
                        $comment['history'] = [[
                            'transition' => 'raised',
                            'fromState' => null,
                            'toState' => 'open',
                            'actorCustomerAccountId' => $account->id,
                            'explanation' => null,
                            'occurredAt' => $now->format(DATE_ATOM),
                        ]];
                        $eventId = (string) Str::uuid();
                        $this->comments->recordRaised([
                            'record' => $record,
                            'result' => $comment,
                            'project_id' => $projectId,
                            'actor_id' => $account->id,
                            'company_id' => $account->company_id,
                            'consultant_company_id' => $consultant->company_id,
                            'source_event_id' => $eventId,
                            'command_id' => $input['command_id'],
                            'fingerprint' => $fingerprint,
                        ]);
                        $this->projectNotifications->recordIfCurrent(
                            $eventId,
                            $projectId,
                            $engineerId,
                            DesignCommentAssignmentNoticeResolver::SOURCE_TYPE,
                            $record['id'],
                            (int) $record['business_revision'],
                        );

                        return ['status' => 'raised', 'comment' => $comment];
                    });
                },
            );

            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'comment' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            $recovery = $this->currentRaiseCommandReceipt(
                $user, $projectId, $revisionId, $revision, $engineerId, $account->id, $account->company_id,
                $input['command_id'], $fingerprint,
            );
            if ($recovery !== null) {
                return $recovery;
            }

            throw $exception;
        }
    }

    private function reviewerCanRaise(User $user, string $projectId, string $revisionId, string $discipline, string $accountId): bool
    {
        return $this->authority->canPerformProjectAction(
            $user,
            'design.comment.raise',
            $projectId,
            AppointmentRequirement::None,
            [self::OWNER_REVIEWER],
            phase: 'Design',
            designDisciplines: [$discipline],
        ) && $this->comments->assignedReviewerCanReviewRevision($projectId, $revisionId, $accountId);
    }

    /** @param array<string,mixed> $comment
     * @return array<string,mixed>|null
     */
    private function correctionForComment(string $projectId, array $comment, string $revisionId, string $actorId, string $companyId): ?array
    {
        $revision = $this->comments->revisionForProject($projectId, $revisionId);
        if ($revision === null || $revisionId === $comment['revision_id'] || $revision['drawing_id'] !== $comment['drawing_id']
            || $revision['discipline'] !== $comment['discipline']
            || $revision['recorded_by_customer_account_id'] !== $actorId
            || $revision['uploader_company_id'] !== $companyId) {
            return null;
        }

        $lookup = new ScopedFileVersionLookup(
            projectId: $projectId,
            uploaderActorId: $actorId,
            uploaderCompanyId: $companyId,
            scopeCompanyId: $companyId,
            owningRecordType: 'design-drawing-revision',
            owningRecordId: $revisionId,
            businessVersion: (int) $revision['business_revision'],
        );
        if ($this->fileVersions->findByFileVersionId($revision['file_version_id'], $lookup) === null) {
            return null;
        }

        return $revision;
    }

    /** @return array{status:string,comment:array<string,mixed>|null} */
    public function show(User $user, string $projectId, string $commentId): array
    {
        $record = $this->comments->findCommentForProject($projectId, $commentId);
        if ($record === null) {
            return ['status' => 'inaccessible', 'comment' => null];
        }
        if (! $this->readAccess->canRead($user, $projectId, $record)) {
            return ['status' => 'inaccessible', 'comment' => null];
        }

        $result = $this->toResult($record);
        $result['viewerActions'] = $this->readAccess->viewerActions($user, $projectId, $record);
        $result['eligibleCorrectionRevisions'] = [];
        $result['latestCorrectingFileVersionId'] = null;

        $latestResponse = $record['responses'][array_key_last($record['responses'])] ?? null;
        if ($latestResponse !== null && is_string($latestResponse['correcting_revision_id'] ?? null)) {
            $latestCorrection = $this->comments->revisionForProject($projectId, $latestResponse['correcting_revision_id']);
            if ($latestCorrection !== null
                && $latestCorrection['drawing_id'] === $record['drawing_id']
                && $latestCorrection['discipline'] === $record['discipline']
                && $this->hasAttachedFileVersion($projectId, $latestCorrection)) {
                $result['latestCorrectingFileVersionId'] = $latestCorrection['file_version_id'];
            }
        }

        $account = $this->authority->customerAccountFor($user);
        if ($account !== null && $record['assigned_engineer_customer_account_id'] === $account->id
            && in_array('design.comment.respond', $result['viewerActions'], true)) {
            $candidates = $this->comments->correctionRevisionCandidatesForComment(
                $projectId,
                $record['drawing_id'],
                $record['discipline'],
                $record['revision_id'],
                $account->id,
                $account->company_id,
            );
            $result['eligibleCorrectionRevisions'] = array_values(array_map(
                static fn (array $revision): array => [
                    'revisionId' => $revision['revision_id'],
                    'revisionCode' => $revision['revision_code'],
                    'businessVersion' => (int) $revision['business_revision'],
                ],
                array_filter($candidates, fn (array $revision): bool => $this->hasAttachedFileVersion($projectId, $revision)),
            ));
        }

        return ['status' => 'available', 'comment' => $result];
    }

    /** @param array<string,mixed> $revision */
    private function hasAttachedFileVersion(string $projectId, array $revision): bool
    {
        if (! is_string($revision['file_version_id'] ?? null)
            || ! is_string($revision['recorded_by_customer_account_id'] ?? null)
            || ! is_string($revision['uploader_company_id'] ?? null)
            || ! is_string($revision['revision_id'] ?? $revision['id'] ?? null)
            || ! is_numeric($revision['business_revision'] ?? null)) {
            return false;
        }

        $revisionId = $revision['revision_id'] ?? $revision['id'];
        $lookup = new ScopedFileVersionLookup(
            projectId: $projectId,
            uploaderActorId: $revision['recorded_by_customer_account_id'],
            uploaderCompanyId: $revision['uploader_company_id'],
            scopeCompanyId: $revision['uploader_company_id'],
            owningRecordType: 'design-drawing-revision',
            owningRecordId: $revisionId,
            businessVersion: (int) $revision['business_revision'],
        );

        return $this->fileVersions->findByFileVersionId($revision['file_version_id'], $lookup) !== null;
    }

    /** @param array{command_id:string,expected_record_version:int,text:string,correcting_revision_id:string} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    public function respond(User $user, string $projectId, string $commentId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $comment = $this->comments->findCommentForProject($projectId, $commentId);
        if ($actor === null || $comment === null) {
            return ['status' => 'inaccessible', 'comment' => null];
        }
        if ($comment['assigned_engineer_customer_account_id'] !== $actor->id || ! $this->authority->canPerformProjectAction(
            $user,
            'design.comment.respond',
            $projectId,
            AppointmentRequirement::Design,
            [self::CONSULTANT_ENGINEER],
            phase: 'Design',
            designDisciplines: [$comment['discipline']],
        )) {
            return ['status' => 'denied', 'comment' => null];
        }
        $text = trim($input['text']);
        if ($text === '') {
            return ['status' => 'invalid', 'comment' => null];
        }
        if ($this->correctionForComment($projectId, $comment, $input['correcting_revision_id'], $actor->id, $actor->company_id) === null) {
            return ['status' => 'correction-ineligible', 'comment' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'comment_id' => $commentId,
            'expected_record_version' => $input['expected_record_version'],
            'text' => $text,
            'correcting_revision_id' => $input['correcting_revision_id'],
        ], JSON_THROW_ON_ERROR));
        $result = null;
        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    'design.comment.respond',
                    new ActionScope($projectId, $actor->company_id),
                    $input['command_id'],
                ),
                function () use (&$result, $user, $actor, $projectId, $commentId, $comment, $input, $text, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $actor, $projectId, $commentId, $comment, $input, $text, $fingerprint): array {
                        $current = $this->comments->findCommentForUpdate($projectId, $commentId);
                        if ($current === null || ! $this->currentCommentActorCanAct(
                            $user, $actor->id, $actor->company_id, $projectId, $current, 'design.comment.respond',
                            AppointmentRequirement::Design, self::CONSULTANT_ENGINEER,
                            'assigned_engineer_customer_account_id',
                        ) || ! $this->commentRevisionMatches($projectId, $current)) {
                            return ['status' => 'denied', 'comment' => null];
                        }
                        if ($this->correctionForComment(
                            $projectId, $current, $input['correcting_revision_id'], $actor->id, $actor->company_id,
                        ) === null) {
                            return ['status' => 'correction-ineligible', 'comment' => null];
                        }
                        $prior = $this->comments->command($input['command_id'], $projectId, $actor->id);
                        if ($prior !== null) {
                            if (! hash_equals($prior['fingerprint'], $fingerprint)) {
                                return ['status' => 'retry-conflict', 'comment' => null];
                            }
                            if (! $this->commentReceiptStillCurrent($current, $prior)) {
                                return ['status' => 'stale', 'comment' => null];
                            }

                            return ['status' => 'replayed', 'comment' => $prior['result']];
                        }
                        if ($this->comments->commandExists($input['command_id'])) {
                            return ['status' => 'retry-conflict', 'comment' => null];
                        }
                        if (! in_array($current['state'], ['open', 'in-progress', 'disputed'], true)) {
                            return ['status' => 'denied', 'comment' => null];
                        }
                        if ((int) $current['record_version'] !== $input['expected_record_version']) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        if ($this->correctionForComment($projectId, $comment, $input['correcting_revision_id'], $actor->id, $actor->company_id) === null) {
                            return ['status' => 'correction-ineligible', 'comment' => null];
                        }

                        if (! $this->comments->transitionState($commentId, $input['expected_record_version'], 'in-progress')) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        $response = $this->comments->appendResponse($commentId, $actor->id, $text, $input['correcting_revision_id']);
                        $updated = $this->comments->findCommentForProject($projectId, $commentId);
                        if ($updated === null) {
                            return ['status' => 'inaccessible', 'comment' => null];
                        }
                        $record = $this->toResult($updated);
                        $record = $this->comments->recordTransition([
                            'record' => $updated,
                            'result' => $record,
                            'project_id' => $projectId,
                            'actor_id' => $actor->id,
                            'company_id' => $actor->company_id,
                            'role_reference' => self::CONSULTANT_ENGINEER,
                            'transition' => 'design.comment.respond',
                            'history_transition' => 'responded',
                            'from_state' => $current['state'],
                            'to_state' => 'in-progress',
                            'explanation' => null,
                            'metadata' => [
                                'response_id' => $response['id'],
                                'correcting_revision_id' => $input['correcting_revision_id'],
                                'record_version' => (int) $updated['record_version'],
                            ],
                            'evidence_refs' => [],
                            'notification_action' => null,
                            'notification_recipient_id' => null,
                            'notification_company_id' => null,
                            'command_id' => $input['command_id'],
                            'fingerprint' => $fingerprint,
                        ]);

                        return ['status' => 'responded', 'comment' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'comment' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            $prior = $this->currentCommandReceipt(
                $user, $projectId, $commentId, $actor->id, $actor->company_id, 'design.comment.respond',
                AppointmentRequirement::Design, self::CONSULTANT_ENGINEER, 'assigned_engineer_customer_account_id',
                null, $input['command_id'], $fingerprint,
            );
            if ($prior !== null) {
                return $prior;
            }

            throw $exception;
        }
    }

    /** @param array{command_id:string,expected_record_version:int,expected_business_version:int,file_version_ids:list<string>} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    public function resolve(User $user, string $projectId, string $commentId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $comment = $this->comments->findCommentForProject($projectId, $commentId);
        if ($actor === null || $comment === null) {
            return ['status' => 'inaccessible', 'comment' => null];
        }
        if ($comment['assigned_engineer_customer_account_id'] !== $actor->id || ! $this->authority->canPerformProjectAction(
            $user,
            'design.comment.resolve',
            $projectId,
            AppointmentRequirement::Design,
            [self::CONSULTANT_ENGINEER],
            phase: 'Design',
            designDisciplines: [$comment['discipline']],
        )) {
            return ['status' => 'denied', 'comment' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'comment_id' => $commentId,
            'expected_record_version' => $input['expected_record_version'],
            'expected_business_version' => $input['expected_business_version'],
            'file_version_ids' => $input['file_version_ids'],
        ], JSON_THROW_ON_ERROR));
        $result = null;
        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    'design.comment.resolve',
                    new ActionScope($projectId, $actor->company_id),
                    $input['command_id'],
                ),
                function () use (&$result, $user, $actor, $projectId, $commentId, $comment, $input, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $actor, $projectId, $commentId, $comment, $input, $fingerprint): array {
                        $current = $this->comments->findCommentForUpdate($projectId, $commentId);
                        if ($current === null || ! $this->currentCommentActorCanAct(
                            $user, $actor->id, $actor->company_id, $projectId, $current, 'design.comment.resolve',
                            AppointmentRequirement::Design, self::CONSULTANT_ENGINEER,
                            'assigned_engineer_customer_account_id',
                        ) || ! $this->commentRevisionMatches($projectId, $current)) {
                            return ['status' => 'denied', 'comment' => null];
                        }
                        $prior = $this->comments->command($input['command_id'], $projectId, $actor->id);
                        if ($prior !== null) {
                            if (! hash_equals($prior['fingerprint'], $fingerprint)) {
                                return ['status' => 'retry-conflict', 'comment' => null];
                            }
                            if (! $this->commentReceiptStillCurrent($current, $prior)) {
                                return ['status' => 'stale', 'comment' => null];
                            }

                            return ['status' => 'replayed', 'comment' => $prior['result']];
                        }
                        if ($this->comments->commandExists($input['command_id'])) {
                            return ['status' => 'retry-conflict', 'comment' => null];
                        }
                        if ((int) $current['business_revision'] !== $input['expected_business_version']) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        if ((int) $current['record_version'] !== $input['expected_record_version']
                            || (int) $current['business_revision'] !== $input['expected_business_version']) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        $latestResponse = $current['responses'][array_key_last($current['responses'])] ?? null;
                        if (! in_array($current['state'], ['open', 'in-progress', 'disputed'], true)
                            || $latestResponse === null
                            || trim($latestResponse['text']) === ''
                            || $latestResponse['correcting_revision_id'] === null) {
                            return ['status' => 'response-incomplete', 'comment' => null];
                        }
                        $correction = $this->correctionForComment(
                            $projectId,
                            $comment,
                            $latestResponse['correcting_revision_id'],
                            $actor->id,
                            $actor->company_id,
                        );
                        if ($correction === null || $input['file_version_ids'] !== [$correction['file_version_id']]) {
                            return ['status' => 'correction-ineligible', 'comment' => null];
                        }
                        $project = $this->projects->find($projectId);
                        if ($project === null) {
                            return ['status' => 'inaccessible', 'comment' => null];
                        }
                        if (! $this->comments->transitionState($commentId, $input['expected_record_version'], 'resolved')) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        $updated = $this->comments->findCommentForProject($projectId, $commentId);
                        if ($updated === null) {
                            return ['status' => 'inaccessible', 'comment' => null];
                        }
                        $record = $this->toResult($updated);
                        $eventId = (string) Str::uuid();
                        $record = $this->comments->recordTransition([
                            'record' => $updated,
                            'result' => $record,
                            'project_id' => $projectId,
                            'actor_id' => $actor->id,
                            'company_id' => $actor->company_id,
                            'role_reference' => self::CONSULTANT_ENGINEER,
                            'transition' => 'design.comment.resolve',
                            'history_transition' => 'resolved',
                            'from_state' => $current['state'],
                            'to_state' => 'resolved',
                            'explanation' => null,
                            'metadata' => [
                                'response_id' => $latestResponse['id'],
                                'correcting_revision_id' => $correction['revision_id'],
                                'file_version_id' => $correction['file_version_id'],
                                'record_version' => (int) $updated['record_version'],
                            ],
                            'evidence_refs' => [],
                            'notification_action' => 'design.verify-comment',
                            'notification_recipient_id' => $current['assigned_reviewer_customer_account_id'],
                            'notification_company_id' => $project->ownerCompanyId,
                            'source_event_id' => $eventId,
                            'command_id' => $input['command_id'],
                            'fingerprint' => $fingerprint,
                        ]);
                        $this->projectNotifications->recordIfCurrent(
                            $eventId,
                            $projectId,
                            $current['assigned_reviewer_customer_account_id'],
                            DesignCommentReviewActionNoticeResolver::SOURCE_TYPE,
                            $commentId,
                            (int) $updated['business_revision'],
                        );

                        return ['status' => 'resolved', 'comment' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'comment' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            $recovery = $this->currentCommandReceipt(
                $user, $projectId, $commentId, $actor->id, $actor->company_id, 'design.comment.resolve',
                AppointmentRequirement::Design, self::CONSULTANT_ENGINEER, 'assigned_engineer_customer_account_id',
                $input['expected_business_version'], $input['command_id'], $fingerprint,
            );
            if ($recovery !== null) {
                return $recovery;
            }

            throw $exception;
        }
    }

    /** @param array{command_id:string,expected_record_version:int,expected_business_version:int,explanation?:string} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    public function close(User $user, string $projectId, string $commentId, array $input): array
    {
        return $this->reviewDecision($user, $projectId, $commentId, $input, 'design.comment.close', 'closed', null);
    }

    /** @param array{command_id:string,expected_record_version:int,expected_business_version:int,explanation:string} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    public function dispute(User $user, string $projectId, string $commentId, array $input): array
    {
        return $this->reviewDecision(
            $user,
            $projectId,
            $commentId,
            $input,
            'design.comment.dispute',
            'disputed',
            trim($input['explanation']),
        );
    }

    /** @param array{command_id:string,expected_record_version:int,expected_business_version:int,explanation?:string} $input
     * @return array{status:string,comment:array<string,mixed>|null}
     */
    private function reviewDecision(
        User $user,
        string $projectId,
        string $commentId,
        array $input,
        string $action,
        string $toState,
        ?string $explanation,
    ): array {
        $actor = $this->authority->customerAccountFor($user);
        $comment = $this->comments->findCommentForProject($projectId, $commentId);
        if ($actor === null || $comment === null) {
            return ['status' => 'inaccessible', 'comment' => null];
        }
        if ($comment['assigned_reviewer_customer_account_id'] !== $actor->id
            || $comment['assigned_engineer_customer_account_id'] === $actor->id
            || ! $this->authority->canPerformProjectAction(
                $user,
                $action,
                $projectId,
                AppointmentRequirement::None,
                [self::OWNER_REVIEWER],
                phase: 'Design',
                designDisciplines: [$comment['discipline']],
            )) {
            return ['status' => 'denied', 'comment' => null];
        }
        if ($toState === 'disputed' && ($explanation === null || $explanation === '')) {
            return ['status' => 'invalid', 'comment' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'comment_id' => $commentId,
            'action' => $action,
            'expected_record_version' => $input['expected_record_version'],
            'expected_business_version' => $input['expected_business_version'],
            'explanation' => $explanation,
        ], JSON_THROW_ON_ERROR));
        $result = null;

        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest($action, new ActionScope($projectId, $actor->company_id), $input['command_id']),
                function () use (&$result, $user, $actor, $projectId, $commentId, $comment, $input, $action, $toState, $explanation, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $actor, $projectId, $commentId, $comment, $input, $action, $toState, $explanation, $fingerprint): array {
                        $current = $this->comments->findCommentForUpdate($projectId, $commentId);
                        $currentActor = $this->authority->customerAccountFor($user);
                        if ($current === null || $currentActor === null || $currentActor->id !== $actor->id
                            || $currentActor->company_id !== $actor->company_id
                            || $current['assigned_reviewer_customer_account_id'] !== $actor->id
                            || $current['assigned_engineer_customer_account_id'] === $actor->id
                            || ! $this->authority->customerAccountCanPerformProjectAction(
                                $actor->id,
                                $action,
                                $projectId,
                                AppointmentRequirement::None,
                                [self::OWNER_REVIEWER],
                                phase: 'Design',
                                designDisciplines: [$current['discipline']],
                            ) || ! $this->commentRevisionMatches($projectId, $current)) {
                            return ['status' => 'denied', 'comment' => null];
                        }
                        $prior = $this->comments->command($input['command_id'], $projectId, $actor->id);
                        if ($prior !== null) {
                            if (! $this->commentReceiptStillCurrent($current, $prior)) {
                                return ['status' => 'stale', 'comment' => null];
                            }

                            return hash_equals($prior['fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'comment' => $prior['result']]
                                : ['status' => 'retry-conflict', 'comment' => null];
                        }
                        if ($this->comments->commandExists($input['command_id'])) {
                            return ['status' => 'retry-conflict', 'comment' => null];
                        }
                        if ((int) $current['business_revision'] !== $input['expected_business_version']) {
                            return ['status' => 'stale', 'comment' => null];
                        }

                        if ((int) $current['record_version'] !== $input['expected_record_version']
                            || (int) $current['business_revision'] !== $input['expected_business_version']) {
                            return ['status' => 'stale', 'comment' => null];
                        }
                        if ($current['state'] !== 'resolved') {
                            return ['status' => 'state-invalid', 'comment' => null];
                        }

                        $latestResponse = $current['responses'][array_key_last($current['responses'])] ?? null;
                        if ($latestResponse === null || $latestResponse['correcting_revision_id'] === null) {
                            return ['status' => 'response-incomplete', 'comment' => null];
                        }
                        $engineer = $this->authority->activeCustomerAccountForId($current['assigned_engineer_customer_account_id']);
                        $correction = $engineer === null ? null : $this->correctionForComment(
                            $projectId,
                            $current,
                            $latestResponse['correcting_revision_id'],
                            $engineer->id,
                            $engineer->company_id,
                        );
                        if ($correction === null) {
                            return ['status' => 'correction-ineligible', 'comment' => null];
                        }
                        if ($toState === 'disputed' && ! $this->authority->customerAccountCanPerformProjectAction(
                            $engineer->id,
                            'design.comment.respond',
                            $projectId,
                            AppointmentRequirement::Design,
                            [self::CONSULTANT_ENGINEER],
                            phase: 'Design',
                            designDisciplines: [$comment['discipline']],
                        )) {
                            return ['status' => 'assignment-unavailable', 'comment' => null];
                        }
                        if (! $this->comments->transitionState($commentId, $input['expected_record_version'], $toState)) {
                            return ['status' => 'stale', 'comment' => null];
                        }

                        $updated = $this->comments->findCommentForProject($projectId, $commentId);
                        if ($updated === null) {
                            return ['status' => 'inaccessible', 'comment' => null];
                        }
                        $record = $this->toResult($updated);
                        $ownerNotificationAccount = $toState === 'disputed' ? $engineer : null;
                        $eventId = $ownerNotificationAccount === null ? null : (string) Str::uuid();
                        $record = $this->comments->recordTransition([
                            'record' => $updated,
                            'result' => $record,
                            'project_id' => $projectId,
                            'actor_id' => $actor->id,
                            'company_id' => $actor->company_id,
                            'role_reference' => self::OWNER_REVIEWER,
                            'transition' => $action,
                            'history_transition' => $toState,
                            'from_state' => $current['state'],
                            'to_state' => $toState,
                            'explanation' => $explanation,
                            'metadata' => [
                                'drawing_id' => $current['drawing_id'],
                                'original_revision_id' => $current['revision_id'],
                                'correcting_revision_id' => $correction['revision_id'],
                                'file_version_id' => $correction['file_version_id'],
                                'record_version' => (int) $updated['record_version'],
                            ],
                            'evidence_refs' => [],
                            'notification_action' => $ownerNotificationAccount === null ? null : 'design.respond-comment',
                            'notification_recipient_id' => $ownerNotificationAccount?->id,
                            'notification_company_id' => $ownerNotificationAccount?->company_id,
                            'source_event_id' => $eventId,
                            'command_id' => $input['command_id'],
                            'fingerprint' => $fingerprint,
                        ]);
                        if ($eventId !== null) {
                            $this->projectNotifications->recordIfCurrent(
                                $eventId,
                                $projectId,
                                $ownerNotificationAccount->id,
                                DesignCommentReviewActionNoticeResolver::SOURCE_TYPE,
                                $commentId,
                                (int) $updated['business_revision'],
                            );
                        }

                        return ['status' => $toState, 'comment' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'comment' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            $recovery = $this->currentCommandReceipt(
                $user, $projectId, $commentId, $actor->id, $actor->company_id, $action,
                AppointmentRequirement::None, self::OWNER_REVIEWER, 'assigned_reviewer_customer_account_id',
                $input['expected_business_version'], $input['command_id'], $fingerprint,
                excludeAssignedEngineer: true,
            );
            if ($recovery !== null) {
                return $recovery;
            }

            throw $exception;
        }
    }

    /** @return array{status:string,comment:array<string,mixed>|null}|null */
    private function currentCommandReceipt(
        User $user,
        string $projectId,
        string $commentId,
        string $actorId,
        string $companyId,
        string $action,
        AppointmentRequirement $appointment,
        string $role,
        string $assignmentField,
        ?int $expectedBusinessVersion,
        string $commandId,
        string $fingerprint,
        bool $excludeAssignedEngineer = false,
    ): ?array {
        return DB::transaction(function () use (
            $user, $projectId, $commentId, $actorId, $companyId, $action, $appointment, $role, $assignmentField,
            $expectedBusinessVersion, $commandId, $fingerprint, $excludeAssignedEngineer,
        ): ?array {
            $current = $this->comments->findCommentForUpdate($projectId, $commentId);
            if ($current === null || ! $this->currentCommentActorCanAct(
                $user, $actorId, $companyId, $projectId, $current, $action, $appointment, $role, $assignmentField,
                $excludeAssignedEngineer,
            ) || ! $this->commentRevisionMatches($projectId, $current)) {
                return ['status' => 'denied', 'comment' => null];
            }
            $prior = $this->comments->command($commandId, $projectId, $actorId);
            if ($prior === null) {
                if ($expectedBusinessVersion !== null && (int) $current['business_revision'] !== $expectedBusinessVersion) {
                    return ['status' => 'stale', 'comment' => null];
                }

                return null;
            }
            if (! hash_equals($prior['fingerprint'], $fingerprint)) {
                return ['status' => 'retry-conflict', 'comment' => null];
            }
            if (! $this->commentReceiptStillCurrent($current, $prior)) {
                return ['status' => 'stale', 'comment' => null];
            }

            return ['status' => 'replayed', 'comment' => $prior['result']];
        });
    }

    /**
     * @param  array<string, mixed>  $comment
     */
    private function currentCommentActorCanAct(
        User $user,
        string $actorId,
        string $companyId,
        string $projectId,
        array $comment,
        string $action,
        AppointmentRequirement $appointment,
        string $role,
        string $assignmentField,
        bool $excludeAssignedEngineer = false,
    ): bool {
        $currentActor = $this->authority->customerAccountFor($user);

        return $currentActor !== null
            && $currentActor->id === $actorId
            && $currentActor->company_id === $companyId
            && $comment[$assignmentField] === $actorId
            && (! $excludeAssignedEngineer || $comment['assigned_engineer_customer_account_id'] !== $actorId)
            && $this->authority->customerAccountCanPerformProjectAction(
                $actorId,
                $action,
                $projectId,
                $appointment,
                [$role],
                phase: 'Design',
                designDisciplines: [$comment['discipline']],
            );
    }

    /**
     * @param  array<string, mixed>  $comment
     */
    private function commentRevisionMatches(string $projectId, array $comment): bool
    {
        $revision = $this->comments->revisionForProject($projectId, $comment['revision_id']);

        return $revision !== null
            && $revision['drawing_id'] === $comment['drawing_id']
            && $revision['discipline'] === $comment['discipline'];
    }

    /**
     * @param  array{fingerprint:string,result:array<string,mixed>}  $receipt
     * @param  array<string, mixed>  $comment
     */
    private function commentReceiptStillCurrent(array $comment, array $receipt): bool
    {
        $result = $receipt['result'];

        return ($result['id'] ?? null) === $comment['id']
            && ($result['projectId'] ?? null) === $comment['project_id']
            && is_numeric($result['recordVersion'] ?? null)
            && (int) $comment['record_version'] >= (int) $result['recordVersion']
            && is_numeric($result['businessVersion'] ?? null)
            && (int) $comment['business_revision'] >= (int) $result['businessVersion'];
    }

    /**
     * @param  array<string, mixed>  $revision
     * @return array{status:string,comment:array<string,mixed>|null}|null
     */
    private function currentRaiseCommandReceipt(
        User $user,
        string $projectId,
        string $revisionId,
        array $revision,
        string $engineerId,
        string $actorId,
        string $companyId,
        string $commandId,
        string $fingerprint,
    ): ?array {
        return DB::transaction(function () use (
            $user, $projectId, $revisionId, $revision, $engineerId, $actorId, $companyId, $commandId, $fingerprint,
        ): ?array {
            $currentActor = $this->authority->customerAccountFor($user);
            $project = $this->projects->find($projectId);
            $currentRevision = $this->comments->revisionForProject($projectId, $revisionId);
            if ($currentActor === null || $currentActor->id !== $actorId || $currentActor->company_id !== $companyId
                || $project === null || $project->ownerCompanyId !== $companyId
                || $currentRevision === null || $currentRevision['drawing_id'] !== $revision['drawing_id']
                || $currentRevision['discipline'] !== $revision['discipline']
                || (int) $currentRevision['business_revision'] !== (int) $revision['business_revision']
                || ! $this->reviewerCanRaise($user, $projectId, $revisionId, $currentRevision['discipline'], $actorId)
                || $this->comments->configuredLeadForDiscipline($projectId, $currentRevision['discipline']) !== $engineerId
                || ! $this->authority->customerAccountCanPerformProjectAction(
                    $engineerId,
                    'design.comment.respond',
                    $projectId,
                    AppointmentRequirement::Design,
                    [self::CONSULTANT_ENGINEER],
                    phase: 'Design',
                    designDisciplines: [$currentRevision['discipline']],
                ) || $this->authority->activeCustomerAccountForId($engineerId) === null) {
                return ['status' => 'denied', 'comment' => null];
            }

            $prior = $this->comments->command($commandId, $projectId, $actorId);
            if ($prior === null) {
                return null;
            }
            if (! hash_equals($prior['fingerprint'], $fingerprint)) {
                return ['status' => 'retry-conflict', 'comment' => null];
            }
            $priorComment = $this->comments->findCommentForUpdate($projectId, $prior['result']['id']);
            if ($priorComment === null || $priorComment['author_customer_account_id'] !== $actorId
                || ! $this->commentRevisionMatches($projectId, $priorComment)
                || ! $this->commentReceiptStillCurrent($priorComment, $prior)) {
                return ['status' => 'stale', 'comment' => null];
            }

            return ['status' => 'replayed', 'comment' => $prior['result']];
        });
    }

    /** @param array<string,mixed> $record
     * @return array<string,mixed>
     */
    private function toResult(array $record): array
    {
        return [
            'id' => $record['id'],
            'projectId' => $record['project_id'],
            'drawingId' => $record['drawing_id'],
            'drawingNumber' => $record['drawing_number'],
            'revisionId' => $record['revision_id'],
            'discipline' => $record['discipline'],
            'classification' => $record['classification'],
            'text' => $record['text'],
            'anchor' => DesignCommentAnchor::decode($record['anchor'] ?? null),
            'state' => $record['state'],
            'authorCustomerAccountId' => $record['author_customer_account_id'],
            'assignedReviewerCustomerAccountId' => $record['assigned_reviewer_customer_account_id'],
            'assignedEngineerCustomerAccountId' => $record['assigned_engineer_customer_account_id'],
            'recordVersion' => (int) $record['record_version'],
            'businessVersion' => (int) $record['business_revision'],
            'recordedAt' => $record['recorded_at'] instanceof \DateTimeInterface
                ? $record['recorded_at']->format(DATE_ATOM)
                : (string) $record['recorded_at'],
            'responses' => array_map(static fn (array $response): array => [
                'cycleNumber' => (int) $response['cycle_number'],
                'authorCustomerAccountId' => $response['author_customer_account_id'],
                'text' => $response['text'],
                'correctingRevisionId' => $response['correcting_revision_id'],
                'recordedAt' => $response['recorded_at'],
            ], $record['responses'] ?? []),
            'history' => array_map(static fn (array $event): array => [
                'transition' => $event['transition'],
                'fromState' => $event['from_state'],
                'toState' => $event['to_state'],
                'actorCustomerAccountId' => $event['actor_customer_account_id'],
                'explanation' => $event['explanation'],
                'occurredAt' => $event['occurred_at'],
            ], $record['history'] ?? []),
        ];
    }
}
