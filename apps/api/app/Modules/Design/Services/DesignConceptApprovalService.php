<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

final readonly class DesignConceptApprovalService
{
    private const SUBMIT_PERMISSION = 'design.concept.submit';

    private const APPROVE_PERMISSION = 'design.concept.approve';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignConceptApprovalRepository $concepts,
        private FileVersionRepository $fileVersions,
        private UploadScopedEvidenceFileVersion $fileUploads,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @return array{status:string,record?:array<string,mixed>} */
    public function submit(User $user, string $projectId, string $commandId, UploadedFile $file): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $role = $this->currentRole($user, self::SUBMIT_PERMISSION, $projectId, $account?->id, $account?->company_id);
        if ($account === null || $project === null || $role === null) {
            return ['status' => 'denied'];
        }

        // Derive the record identity from the UUID idempotency command so a
        // retry uses the same ControlledEvidence owner and upload fingerprint.
        $submissionId = $commandId;
        $upload = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id,
            projectId: $projectId,
            owningRecordType: 'design.concept',
            owningRecordId: $submissionId,
            businessVersion: 1,
            stillAuthorized: function (bool $isReplay) use ($user, $projectId, $account): bool {
                return $this->currentRole($user, self::SUBMIT_PERMISSION, $projectId, $account->id, $account->company_id) !== null;
            },
            scopeCompanyId: $account->company_id,
            evidenceKind: 'architectural-concept',
            onCreated: function (FileVersionMetadata $metadata) use ($user, $projectId, $submissionId, $commandId, $account): void {
                $currentRole = $this->currentRole($user, self::SUBMIT_PERMISSION, $projectId, $account->id, $account->company_id);
                if ($currentRole === null) {
                    throw new \RuntimeException('Concept submission authority changed during upload.');
                }
                $this->concepts->lockProject($projectId);
                $latest = $this->concepts->latestSubmissionForProjectForUpdate($projectId);
                $sequence = $latest === null ? 1 : ((int) $latest['sequence']) + 1;
                $now = now();
                $fingerprint = $this->uploadFingerprint($projectId, $submissionId, $metadata->id, $commandId, $metadata->evidenceRef['checksumSha256']);
                $submission = $this->concepts->createSubmission([
                    'project_id' => $projectId,
                    'sequence' => $sequence,
                    'file_version_id' => $metadata->id,
                    'business_version' => 1,
                    'filename' => $metadata->filename,
                    'media_type' => $metadata->mediaType,
                    'submitted_by_customer_account_id' => $account->id,
                    'submitted_by_company_id' => $account->company_id,
                    'submitted_at' => $now,
                    'command_id' => $commandId,
                    'command_fingerprint' => $fingerprint,
                ]);
                $this->concepts->recordChange([
                    'transition' => 'design.concept.submitted',
                    'record_id' => $submission['id'],
                    'project_id' => $projectId,
                    'business_version' => 1,
                    'actor_id' => $account->id,
                    'company_id' => $account->company_id,
                    'role_reference' => $currentRole,
                    'command_id' => $commandId,
                    'file_version_id' => $metadata->id,
                    'evidence_ref' => $metadata->evidenceRef,
                    'state' => 'pending-review',
                ]);
            },
            commandContext: ['submission_id' => $submissionId, 'evidence_kind' => 'architectural-concept'],
        ));

        if ($upload->status === 'retry-conflict') {
            return ['status' => 'retry-conflict'];
        }
        if (! in_array($upload->status, ['created', 'replayed'], true) || $upload->record === null) {
            return ['status' => 'denied'];
        }
        $submission = $this->concepts->findSubmissionByCommand($commandId);
        if ($submission === null || $submission['file_version_id'] !== $upload->record['file_version_id']) {
            return ['status' => 'unavailable'];
        }

        return ['status' => $upload->status, 'record' => $this->submissionProjection($submission, null)];
    }

    /** @return array{status:string,items?:list<array<string,mixed>>,capabilities?:array{can_submit:bool,can_decide:bool}} */
    public function history(User $user, string $projectId): array
    {
        if (! in_array('architectural', $this->workspaceAccess->visibleDisciplinesForCurrentUser($user, $projectId), true)) {
            return ['status' => 'denied'];
        }
        $account = $this->authority->customerAccountFor($user);

        return [
            'status' => 'available',
            'items' => array_map(fn (array $row): array => $this->submissionProjection($row, $row['decision']), $this->concepts->history($projectId)),
            'capabilities' => [
                'can_submit' => $this->currentRole($user, self::SUBMIT_PERMISSION, $projectId, $account?->id, $account?->company_id) !== null,
                'can_decide' => $this->currentRole($user, self::APPROVE_PERMISSION, $projectId, $account?->id, $account?->company_id) !== null,
            ],
        ];
    }

    /** @param array{command_id:string,business_version:int,file_version_id:string,decision:string} $input
     * @return array{status:string,record?:array<string,mixed>}
     */
    public function decide(User $user, string $projectId, string $submissionId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        $role = $this->currentRole($user, self::APPROVE_PERMISSION, $projectId, $account?->id, $account?->company_id);
        if ($account === null || $role === null) {
            return ['status' => 'denied'];
        }
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'submission_id' => $submissionId,
            'business_version' => $input['business_version'],
            'file_version_id' => $input['file_version_id'],
            'decision' => $input['decision'],
            'actor_id' => $account->id,
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $account, $role, $projectId, $submissionId, $input, $fingerprint): array {
                $currentRole = $this->currentRole($user, self::APPROVE_PERMISSION, $projectId, $account->id, $account->company_id);
                if ($currentRole === null) {
                    return ['status' => 'denied'];
                }
                $prior = $this->concepts->findDecisionByCommand($input['command_id']);
                if ($prior !== null) {
                    if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $source = $this->concepts->findSubmission($projectId, $submissionId);
                    if ($source === null || $source['file_version_id'] !== $input['file_version_id']
                        || (int) $source['business_version'] !== $input['business_version']
                        || $prior['submission_id'] !== $submissionId
                        || $prior['file_version_id'] !== $input['file_version_id']
                        || (int) $prior['business_version'] !== $input['business_version']
                        || $prior['decision'] !== $input['decision']) {
                        return ['status' => 'denied'];
                    }
                    $metadata = $this->fileVersions->findOriginalVersionForOwner(
                        $input['file_version_id'], $projectId, $source['submitted_by_company_id'],
                        'design.concept', self::fileOwnerId($source), $input['business_version'], null,
                    );
                    if ($metadata === null) {
                        return ['status' => 'denied'];
                    }

                    return ['status' => 'replayed', 'record' => $this->decisionProjection($source, $prior)];
                }

                $this->concepts->lockProject($projectId);
                $latest = $this->concepts->latestSubmissionForProjectForUpdate($projectId);
                if ($latest === null || $latest['id'] !== $submissionId
                    || $latest['file_version_id'] !== $input['file_version_id']
                    || (int) $latest['business_version'] !== $input['business_version']) {
                    return ['status' => 'stale'];
                }
                if ($this->concepts->findDecisionForSubmission($submissionId) !== null) {
                    return ['status' => 'already-decided'];
                }
                $metadata = $this->fileVersions->findOriginalVersionForOwner(
                    $input['file_version_id'], $projectId, $latest['submitted_by_company_id'],
                    'design.concept', self::fileOwnerId($latest), $input['business_version'], null, true,
                );
                if ($metadata === null || $metadata->uploaderCompanyId !== $latest['submitted_by_company_id']) {
                    return ['status' => 'inaccessible'];
                }

                $now = now();
                $decision = $this->concepts->createDecision([
                    'project_id' => $projectId,
                    'submission_id' => $submissionId,
                    'file_version_id' => $input['file_version_id'],
                    'business_version' => $input['business_version'],
                    'decision' => $input['decision'],
                    'decided_by_customer_account_id' => $account->id,
                    'decided_by_company_id' => $account->company_id,
                    'role_reference' => $currentRole ?: $role,
                    'decided_at' => $now,
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                ]);
                $eventId = $this->concepts->recordChange([
                    'transition' => $input['decision'] === 'approved'
                        ? 'design.concept.approved'
                        : 'design.concept.returned-for-revision',
                    'record_id' => $submissionId,
                    'project_id' => $projectId,
                    'business_version' => $input['business_version'],
                    'actor_id' => $account->id,
                    'company_id' => $account->company_id,
                    'role_reference' => $currentRole ?: $role,
                    'command_id' => $input['command_id'],
                    'file_version_id' => $metadata->id,
                    'evidence_ref' => $metadata->evidenceRef,
                    'state' => $input['decision'],
                ]);
                $this->projectNotifications->recordIfCurrent(
                    $eventId,
                    $projectId,
                    $latest['submitted_by_customer_account_id'],
                    DesignConceptDecisionNoticeResolver::SOURCE_TYPE,
                    $submissionId,
                    (int) $input['business_version'],
                );

                return ['status' => 'decided', 'record' => $this->decisionProjection($latest, $decision)];
            });
        } catch (QueryException $exception) {
            if ($this->currentRole($user, self::APPROVE_PERMISSION, $projectId, $account->id, $account->company_id) === null) {
                return ['status' => 'denied'];
            }
            $prior = $this->concepts->findDecisionByCommand($input['command_id']);
            if ($prior !== null) {
                if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $source = $this->concepts->findSubmission($projectId, $submissionId);
                if ($source === null || $source['file_version_id'] !== $input['file_version_id']
                    || (int) $source['business_version'] !== $input['business_version']
                    || $prior['submission_id'] !== $submissionId
                    || $prior['file_version_id'] !== $input['file_version_id']
                    || (int) $prior['business_version'] !== $input['business_version']
                    || $prior['decision'] !== $input['decision']) {
                    return ['status' => 'denied'];
                }
                $metadata = $this->fileVersions->findOriginalVersionForOwner(
                    $input['file_version_id'], $projectId, $source['submitted_by_company_id'],
                    'design.concept', self::fileOwnerId($source), $input['business_version'], null,
                );
                if ($metadata === null) {
                    return ['status' => 'denied'];
                }

                return ['status' => 'replayed', 'record' => $this->decisionProjection($source, $prior)];
            }
            if ($this->concepts->findDecisionForSubmission($submissionId) !== null) {
                return ['status' => 'already-decided'];
            }
            throw $exception;
        }
    }

    /** @return array<string,mixed>|null */
    public function currentApprovedForIssue(string $projectId): ?array
    {
        $approved = $this->concepts->latestApprovedForProjectForUpdate($projectId);
        if ($approved === null) {
            return null;
        }
        $submission = $approved['submission'];
        $decision = $approved['decision'];
        $metadata = $this->fileVersions->findOriginalVersionForOwner(
            $submission['file_version_id'], $projectId, $submission['submitted_by_company_id'],
            'design.concept', self::fileOwnerId($submission), (int) $submission['business_version'], null, true,
        );
        if ($metadata === null || $metadata->id !== $decision['file_version_id']
            || (int) $decision['business_version'] !== (int) $submission['business_version']) {
            return null;
        }

        return ['submission' => $submission, 'decision' => $decision, 'evidence_ref' => $metadata->evidenceRef];
    }

    private function currentRole(User $user, string $permission, string $projectId, ?string $accountId, ?string $companyId): ?string
    {
        if ($accountId === null || $companyId === null) {
            return null;
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->id !== $accountId || $account->company_id !== $companyId) {
            return null;
        }

        return $this->authority->roleForProjectAction(
            $user,
            $permission,
            $projectId,
            AppointmentRequirement::Design,
            null,
            'Design',
            designDisciplines: ['architectural'],
        );
    }

    /**
     * @param  array<string, mixed>  $submission
     * @param  array<string, mixed>|null  $decision
     * @return array<string, mixed>
     */
    private function submissionProjection(array $submission, ?array $decision): array
    {
        return [
            'id' => $submission['id'],
            'sequence' => (int) $submission['sequence'],
            'file_version_id' => $submission['file_version_id'],
            'business_version' => (int) $submission['business_version'],
            'filename' => $submission['filename'],
            'media_type' => $submission['media_type'],
            'submitted_by_customer_account_id' => $submission['submitted_by_customer_account_id'],
            'submitted_at' => $submission['submitted_at'],
            'state' => $decision['decision'] ?? 'pending-review',
            'linked_drawings' => $submission['linked_drawings'] ?? [],
            'linked_drawing_count' => (int) ($submission['linked_drawing_count'] ?? 0),
            'linked_drawings_truncated' => (bool) ($submission['linked_drawings_truncated'] ?? false),
            'decision' => $decision === null ? null : [
                'id' => $decision['id'],
                'file_version_id' => $decision['file_version_id'],
                'business_version' => (int) $decision['business_version'],
                'decision' => $decision['decision'],
                'decided_by_customer_account_id' => $decision['decided_by_customer_account_id'],
                'decided_at' => $decision['decided_at'],
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $submission
     * @param  array<string, mixed>  $decision
     * @return array<string, mixed>
     */
    private function decisionProjection(array $submission, array $decision): array
    {
        return $this->submissionProjection($submission, $decision);
    }

    private function uploadFingerprint(string $projectId, string $submissionId, string $fileVersionId, string $commandId, string $checksum): string
    {
        return hash('sha256', json_encode([$projectId, $submissionId, $fileVersionId, $commandId, $checksum], JSON_THROW_ON_ERROR));
    }

    /**
     * The concept file is stored under the upload command id (the submission row keeps it as command_id), while
     * the row itself gets its own id. Fix 16 Dec 2026: look the file up by command_id, so the director can
     * approve and preview concepts, including ones already submitted.
     *
     * @param  array<string, mixed>  $submission
     */
    public static function fileOwnerId(array $submission): string
    {
        return (string) ($submission['command_id'] ?? $submission['id']);
    }
}
