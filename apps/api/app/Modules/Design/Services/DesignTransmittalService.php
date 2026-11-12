<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\Design\Models\DesignTransmittal;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectConceptGateRepository;
use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DesignTransmittalService
{
    private const PERMISSION = 'design.transmittal.issue';

    private const ROLE = 'consultant-document-controller';

    private const OWNER_DOCUMENT_CONTROLLER_ROLE = 'owner-document-controller';

    private const OWNER_TECHNICAL_REVIEWER_ROLE = 'owner-technical-reviewer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private ProjectReadReferenceReader $projects,
        private ScopedAccessGrantRepository $grants,
        private DesignDrawingRevisionRepository $revisions,
        private DesignProjectConceptGateRepository $conceptGates,
        private DesignConceptApprovalRepository $conceptApprovals,
        private DesignConceptApprovalService $conceptApprovalService,
        private DesignTransmittalRepository $transmittals,
        private DesignTransmittalReviewQueueProjectionCache $reviewQueueProjections,
        private FileVersionRepository $fileVersions,
        private UploadScopedEvidenceFileVersion $fileUploads,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array{command_id: string, included_revision_ids: list<string>} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function createDraft(User $user, string $projectId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || $project->ownerCompanyId === null) {
            return ['status' => 'denied', 'record' => null];
        }

        $revisionIds = $input['included_revision_ids'];
        if ($revisionIds === [] || count($revisionIds) !== count(array_unique($revisionIds))) {
            return ['status' => 'invalid', 'record' => null];
        }
        $fingerprint = $this->fingerprint(['project_id' => $projectId, 'included_revision_ids' => $revisionIds]);
        $result = null;
        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(self::PERMISSION, new ActionScope($projectId, $account->company_id), $input['command_id']),
                function () use (&$result, $user, $projectId, $account, $project, $revisionIds, $input, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $projectId, $account, $project, $revisionIds, $input, $fingerprint): array {
                        $snapshot = $this->revisionSnapshot($projectId, $account->company_id, $revisionIds);
                        if ($snapshot === null) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }
                        if (! $this->currentConsultantDocumentControllerAuthority(
                            $user,
                            $projectId,
                            $account->id,
                            $account->company_id,
                            array_column($snapshot, 'discipline'),
                        )) {
                            return ['status' => 'denied', 'record' => null];
                        }
                        $prior = $this->transmittals->findCommand($input['command_id']);
                        if ($prior !== null) {
                            return hash_equals($prior['fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => $prior['result']]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        $transmittal = $this->transmittals->create([
                            'project_id' => $projectId,
                            'consultant_company_id' => $account->company_id,
                            'recipient_company_id' => $project->ownerCompanyId,
                            'created_by_customer_account_id' => $account->id,
                            'included_revision_snapshot' => $snapshot,
                            'cover_letter_file_version_id' => null,
                            'cover_letter_evidence_ref' => null,
                            'status' => 'draft',
                            'issue_number' => null,
                            'issued_by_customer_account_id' => null,
                            'sent_at' => null,
                            'create_command_id' => $input['command_id'],
                            'create_command_fingerprint' => $fingerprint,
                            'issue_command_id' => null,
                            'issue_command_fingerprint' => null,
                            'record_version' => 1,
                            'business_revision' => 1,
                        ]);
                        $record = $this->draftResult($transmittal);
                        $this->transmittals->recordChange([
                            'transition' => 'design.transmittal.draft.create',
                            'transmittal' => $transmittal,
                            'actor_id' => $account->id,
                            'company_id' => $account->company_id,
                            'command_id' => $input['command_id'],
                            'evidence_refs' => array_column($snapshot, 'evidence_ref'),
                            'metadata' => ['included_revision_ids' => $revisionIds, 'recipient_company_id' => $project->ownerCompanyId],
                        ]);

                        return ['status' => 'created', 'record' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            $snapshot = $this->revisionSnapshot($projectId, $account->company_id, $revisionIds);
            if ($snapshot === null || ! $this->currentConsultantDocumentControllerAuthority(
                $user,
                $projectId,
                $account->id,
                $account->company_id,
                array_column($snapshot, 'discipline'),
            )) {
                return ['status' => 'denied', 'record' => null];
            }
            $prior = $this->transmittals->findCommand($input['command_id']);
            if ($prior !== null) {
                return hash_equals($prior['fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $prior['result']]
                    : ['status' => 'retry-conflict', 'record' => null];
            }
            throw $exception;
        }
    }

    /** @return array{status: string, record: array<string, mixed>|null} */
    public function uploadCoverLetter(User $user, string $projectId, string $transmittalId, string $commandId, UploadedFile $file): array
    {
        $transmittal = $this->transmittals->findForProject($projectId, $transmittalId);
        if ($transmittal === null || $transmittal->status !== 'draft') {
            return ['status' => 'inaccessible', 'record' => null];
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->company_id !== $transmittal->consultant_company_id
            || ! $this->authorized($user, $projectId, array_column($transmittal->included_revision_snapshot, 'discipline'))) {
            return ['status' => 'denied', 'record' => null];
        }

        $upload = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id,
            projectId: $projectId,
            owningRecordType: 'design-transmittal',
            owningRecordId: $transmittalId,
            businessVersion: 1,
            stillAuthorized: fn (bool $isReplay): bool => $this->coverLetterUploadStillAuthorized($user, $account->id, $projectId, $transmittalId, $isReplay),
            scopeCompanyId: $account->company_id,
        ));

        if (! in_array($upload->status, ['created', 'replayed'], true) || $upload->record === null) {
            return ['status' => $upload->status, 'record' => null];
        }
        $fileVersionId = $upload->record['file_version_id'];
        $metadata = $this->fileVersions->findOriginalVersionForOwner(
            $fileVersionId,
            $projectId,
            $account->company_id,
            'design-transmittal',
            $transmittalId,
            1,
        );
        if ($metadata === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }

        $attached = DB::transaction(function () use ($user, $account, $projectId, $transmittalId, $fileVersionId, $commandId, $metadata): bool {
            $current = $this->transmittals->findForProjectForUpdate($projectId, $transmittalId);
            if ($current === null || $current->consultant_company_id !== $account->company_id
                || ! $this->coverLetterUploadStillAuthorized($user, $account->id, $projectId, $transmittalId, true)) {
                return false;
            }
            $alreadyAttached = $current->cover_letter_file_version_id === $fileVersionId;
            if (! $this->transmittals->attachCoverLetter($current, $fileVersionId, $metadata->evidenceRef)) {
                return false;
            }
            if (! $alreadyAttached) {
                $this->transmittals->recordChange([
                    'transition' => 'design.transmittal.cover-letter.attach',
                    'transmittal' => $current,
                    'actor_id' => $account->id,
                    'company_id' => $account->company_id,
                    'command_id' => $commandId,
                    'evidence_refs' => [$metadata->evidenceRef],
                    'metadata' => ['file_version_id' => $fileVersionId],
                ]);
            }

            return true;
        });
        if (! $attached) {
            return ['status' => 'uploaded', 'record' => ['file_version_id' => $fileVersionId]];
        }

        return ['status' => $upload->status === 'created' ? 'created' : 'replayed', 'record' => [
            'id' => $transmittalId,
            'status' => 'draft',
            'cover_letter_file_version_id' => $fileVersionId,
        ]];
    }

    /** @param array{command_id: string, expected_record_version: int, file_version_ids: list<string>} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function issue(User $user, string $projectId, string $transmittalId, array $input): array
    {
        $transmittal = $this->transmittals->findForProject($projectId, $transmittalId);
        if ($transmittal === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        $disciplines = array_column($transmittal->included_revision_snapshot, 'discipline');
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->company_id !== $transmittal->consultant_company_id || ! $this->authorized($user, $projectId, $disciplines)) {
            return ['status' => 'denied', 'record' => null];
        }
        $fingerprint = $this->fingerprint([
            'project_id' => $projectId,
            'transmittal_id' => $transmittalId,
            'expected_record_version' => $input['expected_record_version'],
            'file_version_ids' => $input['file_version_ids'],
        ]);
        $result = null;
        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(self::PERMISSION, new ActionScope($projectId, $account->company_id), $input['command_id']),
                function () use (&$result, $user, $account, $projectId, $transmittalId, $disciplines, $input, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $account, $projectId, $transmittalId, $disciplines, $input, $fingerprint): array {
                        if (! $this->currentConsultantDocumentControllerAuthority(
                            $user,
                            $projectId,
                            $account->id,
                            $account->company_id,
                            $disciplines,
                        )) {
                            return ['status' => 'denied', 'record' => null];
                        }
                        $prior = $this->transmittals->findCommand($input['command_id']);
                        if ($prior !== null) {
                            return hash_equals($prior['fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => $prior['result']]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        $draft = $this->transmittals->findForProjectForUpdate($projectId, $transmittalId);
                        if ($draft === null || $draft->status !== 'draft') {
                            return ['status' => 'inaccessible', 'record' => null];
                        }
                        if ((int) $draft->record_version !== $input['expected_record_version']) {
                            return ['status' => 'stale', 'record' => null];
                        }
                        if ($draft->cover_letter_file_version_id === null || $draft->included_revision_snapshot === []) {
                            return ['status' => 'invalid', 'record' => null];
                        }
                        $expectedFiles = array_column($draft->included_revision_snapshot, 'file_version_id');
                        if ($input['file_version_ids'] !== $expectedFiles) {
                            return ['status' => 'invalid', 'record' => null];
                        }
                        if (! $this->authorized($user, $projectId, array_column($draft->included_revision_snapshot, 'discipline'))) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        foreach ($draft->included_revision_snapshot as $pinned) {
                            $revision = $this->revisions->findByIdForUpdate($projectId, $pinned['revision_id']);
                            if ($revision === null || $revision->drawing_id !== $pinned['drawing_id']
                                || $revision->file_version_id !== $pinned['file_version_id']
                                || (int) $revision->business_revision !== (int) $pinned['business_version']) {
                                return ['status' => 'stale', 'record' => null];
                            }
                            if ($this->fileVersions->findOriginalDesignRevisionVersion(
                                $pinned['file_version_id'], $projectId, $account->company_id,
                                $pinned['revision_id'], (int) $pinned['business_version'],
                            ) === null) {
                                return ['status' => 'inaccessible', 'record' => null];
                            }
                        }
                        if ($this->fileVersions->findOriginalVersionForOwner(
                            $draft->cover_letter_file_version_id, $projectId, $account->company_id,
                            'design-transmittal', $transmittalId, 1,
                        ) === null) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }

                        $lockedDisciplines = array_column($draft->included_revision_snapshot, 'discipline');
                        $approvedConcept = null;
                        if (in_array('architectural', $lockedDisciplines, true)) {
                            $this->conceptGates->lockProject($projectId);
                            $conceptGate = $this->conceptGates->findForProjectForUpdate($projectId);
                            if ($conceptGate === null || $conceptGate['enabled'] === null) {
                                return ['status' => 'concept-gate-unconfigured', 'record' => null];
                            }
                            if ((bool) $conceptGate['enabled']) {
                                $approvedConcept = $this->conceptApprovalService->currentApprovedForIssue($projectId);
                                if ($approvedConcept === null) {
                                    return ['status' => 'concept-approval-required', 'record' => null];
                                }
                                $submission = $approvedConcept['submission'];
                                $decision = $approvedConcept['decision'];
                                $this->conceptApprovals->linkIssue([
                                    'transmittal_id' => $draft->id,
                                    'project_id' => $projectId,
                                    'submission_id' => $submission['id'],
                                    'decision_id' => $decision['id'],
                                    'file_version_id' => $submission['file_version_id'],
                                    'business_version' => (int) $submission['business_version'],
                                ]);
                            }
                        }

                        $issueNumber = $this->transmittals->allocateIssueNumber($projectId);
                        $this->transmittals->issue($draft, $issueNumber, $account->id, $input['command_id'], $fingerprint);
                        $evidenceRefs = array_column($draft->included_revision_snapshot, 'evidence_ref');
                        if ($approvedConcept !== null) {
                            $evidenceRefs[] = $approvedConcept['evidence_ref'];
                        }
                        $events = $this->transmittals->recordChange([
                            'transition' => 'design.transmittal.issue',
                            'transmittal' => $draft,
                            'actor_id' => $account->id,
                            'company_id' => $account->company_id,
                            'command_id' => $input['command_id'],
                            'evidence_refs' => $evidenceRefs,
                            'metadata' => ['issue_number' => $issueNumber, 'recipient_company_id' => $draft->recipient_company_id],
                        ]);
                        $record = $this->issueResult($draft, $events['event_id']);
                        $this->transmittals->saveCommand($input['command_id'], $draft->id, $fingerprint, $record);

                        return ['status' => 'issued', 'record' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            if (! $this->currentConsultantDocumentControllerAuthority(
                $user,
                $projectId,
                $account->id,
                $account->company_id,
                $disciplines,
            )) {
                return ['status' => 'denied', 'record' => null];
            }
            $prior = $this->transmittals->findCommand($input['command_id']);
            if ($prior !== null) {
                return hash_equals($prior['fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $prior['result']]
                    : ['status' => 'retry-conflict', 'record' => null];
            }
            throw $exception;
        }
    }

    /** @param array{command_id:string,target_business_version:int,expected_record_version:int,reviewer_account_ids:list<string>} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function receive(User $user, string $projectId, string $transmittalId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $transmittal = $this->transmittals->findForProject($projectId, $transmittalId);
        if ($account === null || $project === null || $transmittal === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        if ($project->ownerCompanyId === null || $account->company_id !== $project->ownerCompanyId) {
            return ['status' => 'denied', 'record' => null];
        }
        if (! $this->hasOwnerDocumentControllerAuthority($user, $projectId)) {
            return ['status' => 'denied', 'record' => null];
        }

        $reviewerAccountIds = $input['reviewer_account_ids'];
        if ($reviewerAccountIds === [] || count($reviewerAccountIds) !== count(array_unique($reviewerAccountIds))) {
            return ['status' => 'invalid', 'record' => null];
        }
        sort($reviewerAccountIds);
        $fingerprint = $this->fingerprint([
            'project_id' => $projectId,
            'transmittal_id' => $transmittalId,
            'target_business_version' => $input['target_business_version'],
            'expected_record_version' => $input['expected_record_version'],
            'reviewer_account_ids' => $reviewerAccountIds,
        ]);

        $result = null;
        try {
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    'design.transmittal.receive',
                    new ActionScope($projectId, $account->company_id),
                    $transmittalId,
                ),
                function () use (&$result, $user, $account, $project, $projectId, $transmittalId, $input, $reviewerAccountIds, $fingerprint): void {
                    $result = DB::transaction(function () use ($user, $account, $project, $projectId, $transmittalId, $input, $reviewerAccountIds, $fingerprint): array {
                        if (! $this->currentOwnerDocumentControllerAuthority($user, $projectId, $account->id, $project->ownerCompanyId)) {
                            return ['status' => 'denied', 'record' => null];
                        }
                        $prior = $this->transmittals->findCommand($input['command_id']);
                        if ($prior !== null) {
                            return hash_equals($prior['fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => $prior['result']]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        $currentAccount = $this->authority->customerAccountFor($user);
                        $issued = $this->transmittals->findForProjectForUpdate($projectId, $transmittalId);
                        if ($currentAccount === null || $currentAccount->id !== $account->id
                            || $currentAccount->company_id !== $project->ownerCompanyId) {
                            return ['status' => 'denied', 'record' => null];
                        }
                        if ($issued === null) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }
                        if ($issued->status !== 'sent' || $this->transmittals->hasReceipt($transmittalId)) {
                            return ['status' => 'already-received', 'record' => null];
                        }
                        if ((int) $issued->business_revision !== $input['target_business_version']
                            || (int) $issued->record_version !== $input['expected_record_version']) {
                            return ['status' => 'stale', 'record' => null];
                        }
                        if ($issued->recipient_company_id !== $project->ownerCompanyId
                            || ! $this->hasOwnerDocumentControllerAuthority($user, $projectId)) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        if (! $this->transmittals->lockProjectForUpdate($projectId)) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }

                        foreach ($reviewerAccountIds as $reviewerAccountId) {
                            if ($reviewerAccountId === $account->id) {
                                return ['status' => 'reviewer-ineligible', 'record' => null];
                            }
                            $reviewer = $this->authority->activeCustomerAccountForId($reviewerAccountId);
                            if ($reviewer === null || $reviewer->company_id !== $project->ownerCompanyId
                                || ! $this->authority->customerAccountCanPerformProjectAction(
                                    $reviewerAccountId,
                                    'design.workspace.read',
                                    $projectId,
                                    AppointmentRequirement::None,
                                    [self::OWNER_TECHNICAL_REVIEWER_ROLE],
                                    phase: 'Design',
                                )) {
                                return ['status' => 'reviewer-ineligible', 'record' => null];
                            }
                        }

                        $receivedAt = now();
                        $reviewSlaDurationSeconds = $this->transmittals->reviewSlaDurationSecondsForProjectForUpdate($projectId);
                        $reviewDueAt = $reviewSlaDurationSeconds === null
                            ? null
                            : Carbon::parse($receivedAt)->addSeconds($reviewSlaDurationSeconds);
                        $receiptId = (string) Str::uuid();
                        $this->transmittals->createReceiptAndAssignments([
                            'id' => $receiptId,
                            'transmittal_id' => $transmittalId,
                            'owner_company_id' => $project->ownerCompanyId,
                            'received_by_customer_account_id' => $account->id,
                            'source_business_version' => (int) $issued->business_revision,
                            'received_at' => $receivedAt,
                            'review_sla_duration_seconds' => $reviewSlaDurationSeconds,
                            'review_due_at' => $reviewDueAt,
                            'status' => 'under-review',
                            'record_version' => 1,
                        ], $reviewerAccountIds, $account->id);
                        $events = $this->transmittals->recordChange([
                            'transition' => 'design.transmittal.receive',
                            'transmittal' => $issued,
                            'actor_id' => $account->id,
                            'company_id' => $account->company_id,
                            'scope_company_id' => $issued->consultant_company_id,
                            'source_business_version' => (int) $issued->business_revision,
                            'role_reference' => self::OWNER_DOCUMENT_CONTROLLER_ROLE,
                            'command_id' => $input['command_id'],
                            'evidence_refs' => [],
                            'metadata' => [
                                'receipt_id' => $receiptId,
                                'received_at' => $receivedAt->toISOString(),
                                'review_sla_duration_seconds' => $reviewSlaDurationSeconds,
                                'review_due_at' => $reviewDueAt?->toISOString(),
                                'reviewer_account_ids' => $reviewerAccountIds,
                            ],
                        ]);
                        foreach ($reviewerAccountIds as $reviewerAccountId) {
                            $this->projectNotifications->record(
                                $events['event_id'],
                                $projectId,
                                $reviewerAccountId,
                                DesignTransmittalReviewerNoticeResolver::SOURCE_TYPE,
                                $transmittalId,
                                (int) $issued->business_revision,
                            );
                        }
                        $record = [
                            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $events['event_id']],
                            'outcome' => 'committed',
                            'record' => [
                                'recordType' => 'design.transmittal',
                                'recordId' => $transmittalId,
                                'businessVersion' => (int) $issued->business_revision,
                            ],
                            'versions' => [
                                'businessVersion' => (int) $issued->business_revision,
                                'concurrencyVersion' => (int) $issued->record_version,
                            ],
                            'receipt' => [
                                'status' => 'under-review',
                                'receivedAt' => $receivedAt->toISOString(),
                                'reviewSlaDurationSeconds' => $reviewSlaDurationSeconds,
                                'reviewDueAt' => $reviewDueAt?->toISOString(),
                                'reviewSlaStatus' => $reviewSlaDurationSeconds === null ? 'not-configured' : 'within-sla',
                                'overdue' => $reviewSlaDurationSeconds === null ? null : false,
                                'assignedReviewerCustomerAccountIds' => $reviewerAccountIds,
                            ],
                        ];
                        $this->transmittals->saveCommand($input['command_id'], $transmittalId, $fingerprint, $record);
                        DB::afterCommit(fn () => $this->reviewQueueProjections->invalidateProject($projectId));

                        return ['status' => 'received', 'record' => $record];
                    });
                },
            );
            if (! $decision->allowed || $result === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $result;
        } catch (QueryException $exception) {
            if (! $this->currentOwnerDocumentControllerAuthority($user, $projectId, $account->id, $project->ownerCompanyId)) {
                return ['status' => 'denied', 'record' => null];
            }
            $prior = $this->transmittals->findCommand($input['command_id']);
            if ($prior !== null) {
                return hash_equals($prior['fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $prior['result']]
                    : ['status' => 'retry-conflict', 'record' => null];
            }
            throw $exception;
        }
    }

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function reviewQueue(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }
        if ($project->ownerCompanyId === null || $account->company_id !== $project->ownerCompanyId
            || ! $this->authority->canPerformProjectAction(
                $user,
                'design.workspace.read',
                $projectId,
                AppointmentRequirement::None,
                [self::OWNER_TECHNICAL_REVIEWER_ROLE],
                phase: 'Design',
            )) {
            return ['status' => 'denied', 'items' => []];
        }

        $activeGrants = $this->grants->activeForCustomerAccountAt($account->id, now());
        $grantFacts = $activeGrants->map(static fn ($grant): array => [
            'id' => $grant->id,
            'grantVersion' => (int) $grant->grant_version,
            'recordVersion' => (int) $grant->record_version,
            'companyId' => $grant->company_id,
            'scope' => [$grant->scope_kind, $grant->scope_company_id, $grant->scope_project_id, $grant->scope_tender_id, $grant->scope_contract_id],
            'roleId' => $grant->role_id,
            'permissionIds' => $grant->permission_ids,
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
            'effectiveFrom' => $grant->effective_from,
            'effectiveUntil' => $grant->effective_until,
        ])->sortBy('id')->values()->all();
        $grantFingerprint = hash('sha256', json_encode($grantFacts, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $candidateIds = $this->reviewQueueProjections->get(
            $account->id,
            $account->company_id,
            $projectId,
            $project->recordVersion,
            $grantFingerprint,
        );
        $items = $this->transmittals->reviewQueue($projectId, $account->id, $candidateIds);
        if ($candidateIds === null) {
            $candidateIds = array_values(array_unique(array_map(static fn (array $item): string => (string) $item['transmittalId'], $items)));
            $this->reviewQueueProjections->put(
                $account->id,
                $account->company_id,
                $projectId,
                $project->recordVersion,
                $grantFingerprint,
                $candidateIds,
            );
        }
        foreach ($items as &$item) {
            $item['sentAt'] = Carbon::parse($item['sentAt'])->toISOString();
            $item['receivedAt'] = Carbon::parse($item['receivedAt'])->toISOString();
            $item['reviewDueAt'] = $item['reviewDueAt'] === null ? null : Carbon::parse($item['reviewDueAt'])->toISOString();
            $isConfigured = $item['reviewSlaDurationSeconds'] !== null && $item['reviewDueAt'] !== null;
            $item['reviewSlaStatus'] = ! $isConfigured
                ? 'not-configured'
                : (Carbon::parse($item['reviewDueAt'])->isPast() ? 'overdue' : 'within-sla');
            $item['overdue'] = $isConfigured ? $item['reviewSlaStatus'] === 'overdue' : null;
        }

        return ['status' => 'available', 'items' => $items];
    }

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function receiptInbox(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }
        if ($project->ownerCompanyId === null || $account->company_id !== $project->ownerCompanyId
            || ! $this->hasOwnerDocumentControllerAuthority($user, $projectId)) {
            return ['status' => 'denied', 'items' => []];
        }

        $items = $this->transmittals->receiptInbox($projectId);
        foreach ($items as &$item) {
            $item['sentAt'] = Carbon::parse($item['sentAt'])->toISOString();
        }

        return ['status' => 'available', 'items' => $items];
    }

    /** @return array{status:string,reviewers:list<array{customerAccountId:string,label:string}>} */
    public function eligibleReviewers(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return ['status' => 'inaccessible', 'reviewers' => []];
        }
        if ($project->ownerCompanyId === null || $account->company_id !== $project->ownerCompanyId
            || ! $this->hasOwnerDocumentControllerAuthority($user, $projectId)) {
            return ['status' => 'denied', 'reviewers' => []];
        }

        $reviewers = $this->authority->activeCustomerAccountsForProjectAction(
            $project->ownerCompanyId,
            'design.workspace.read',
            $projectId,
            AppointmentRequirement::None,
            [self::OWNER_TECHNICAL_REVIEWER_ROLE],
            phase: 'Design',
        );
        $eligible = [];
        foreach ($reviewers as $reviewer) {
            if ($reviewer->id !== $account->id) {
                $eligible[] = ['customerAccountId' => $reviewer->id, 'label' => $reviewer->label];
            }
        }
        usort($eligible, static fn (array $left, array $right): int => [$left['label'], $left['customerAccountId']] <=> [$right['label'], $right['customerAccountId']]);

        return ['status' => 'available', 'reviewers' => $eligible];
    }

    private function hasOwnerDocumentControllerAuthority(User $user, string $projectId): bool
    {
        return $this->authority->roleForProjectAction(
            $user,
            'design.transmittal.receive',
            $projectId,
            AppointmentRequirement::None,
            [self::OWNER_DOCUMENT_CONTROLLER_ROLE],
            phase: 'Design',
        ) === self::OWNER_DOCUMENT_CONTROLLER_ROLE;
    }

    /** @param list<string> $disciplines */
    private function currentConsultantDocumentControllerAuthority(
        User $user,
        string $projectId,
        string $accountId,
        string $companyId,
        array $disciplines,
    ): bool {
        $currentAccount = $this->authority->customerAccountFor($user);

        return $currentAccount !== null
            && $currentAccount->id === $accountId
            && $currentAccount->company_id === $companyId
            && $this->authorized($user, $projectId, $disciplines);
    }

    private function currentOwnerDocumentControllerAuthority(
        User $user,
        string $projectId,
        string $accountId,
        ?string $ownerCompanyId,
    ): bool {
        $currentAccount = $this->authority->customerAccountFor($user);

        return $ownerCompanyId !== null
            && $currentAccount !== null
            && $currentAccount->id === $accountId
            && $currentAccount->company_id === $ownerCompanyId
            && $this->hasOwnerDocumentControllerAuthority($user, $projectId);
    }

    /** @param list<string> $revisionIds
     * @return list<array<string, mixed>>|null
     */
    private function revisionSnapshot(string $projectId, string $companyId, array $revisionIds): ?array
    {
        $snapshot = [];
        foreach ($revisionIds as $revisionId) {
            $revision = $this->revisions->findByIdForUpdate($projectId, $revisionId);
            if ($revision === null) {
                return null;
            }
            $evidence = $this->fileVersions->findOriginalDesignRevisionVersion(
                $revision->file_version_id, $projectId, $companyId, $revision->id, (int) $revision->business_revision,
            );
            if ($evidence === null) {
                return null;
            }
            $snapshot[] = [
                'revision_id' => $revision->id,
                'drawing_id' => $revision->drawing_id,
                'discipline' => $revision->discipline,
                'revision_code' => $revision->revision_code,
                'business_version' => (int) $revision->business_revision,
                'file_version_id' => $revision->file_version_id,
                'evidence_ref' => $evidence->evidenceRef,
            ];
        }

        return $snapshot;
    }

    /** @param list<string> $disciplines */
    private function authorized(User $user, string $projectId, array $disciplines): bool
    {
        return $this->authority->canPerformProjectAction(
            $user,
            self::PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::ROLE],
            phase: 'Design',
            designDisciplines: array_values(array_unique($disciplines)),
        );
    }

    private function coverLetterUploadStillAuthorized(User $user, string $accountId, string $projectId, string $transmittalId, bool $isReplay): bool
    {
        $current = $this->transmittals->findForProject($projectId, $transmittalId);
        if ($current === null || $current->created_by_customer_account_id !== $accountId || $current->status !== 'draft') {
            return false;
        }
        if (! $isReplay && $current->cover_letter_file_version_id !== null) {
            return false;
        }
        if ($isReplay && $current->cover_letter_file_version_id !== null) {
            $receipt = $this->fileVersions->findOriginalVersionForOwner(
                $current->cover_letter_file_version_id, $projectId, $current->consultant_company_id,
                'design-transmittal', $transmittalId, 1,
            );
            if ($receipt === null) {
                return false;
            }
        }

        return $this->authorized($user, $projectId, array_column($current->included_revision_snapshot, 'discipline'));
    }

    /** @return array<string, mixed> */
    private function draftResult(DesignTransmittal $transmittal): array
    {
        return [
            'id' => $transmittal->id,
            'project_id' => $transmittal->project_id,
            'status' => 'draft',
            'recipient_company_id' => $transmittal->recipient_company_id,
            'included_revision_ids' => array_column($transmittal->included_revision_snapshot, 'revision_id'),
            'cover_letter_file_version_id' => $transmittal->cover_letter_file_version_id,
            'record_version' => (int) $transmittal->record_version,
        ];
    }

    /** @return array<string, mixed> */
    private function issueResult(DesignTransmittal $transmittal, string $eventId): array
    {
        return [
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'outcome' => 'committed',
            'record' => [
                'recordType' => 'design.transmittal',
                'recordId' => $transmittal->id,
                'businessVersion' => (int) $transmittal->business_revision,
            ],
            'versions' => [
                'businessVersion' => (int) $transmittal->business_revision,
                'concurrencyVersion' => (int) $transmittal->record_version,
            ],
            'issuedTransmittalNumber' => $transmittal->issue_number,
        ];
    }

    /** @param array<string, mixed> $facts */
    private function fingerprint(array $facts): string
    {
        return hash('sha256', json_encode($facts, JSON_THROW_ON_ERROR));
    }
}
