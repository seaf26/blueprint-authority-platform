<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Models\DesignDrawingRevision;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectConceptGateRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class SubmitDesignDrawingRevision
{
    private const PERMISSION = 'design.drawing.submit';

    private const ROLE_IDS = ['consultant-discipline-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignDrawingRepository $drawings,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignDisciplineFreezeRepository $freezes,
        private DesignDrawingRevisionRepository $revisions,
        private FileVersionRepository $fileVersions,
        private DesignProjectConceptGateRepository $conceptGates,
        private DesignConceptApprovalRepository $conceptRecords,
        private DesignConceptApprovalService $conceptApprovals,
    ) {}

    /** @param array{command_id:string,command_type:string,target_record_type:string,target_record_id:string,target_business_version:int,expected_concurrency_version:int,file_version_ids:list<string>,revision_id:string} $input
     * @return array{status:string,record?:array<string,mixed>}
     */
    public function execute(User $user, string $projectId, string $drawingId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null
            || $input['command_type'] !== self::PERMISSION
            || $input['target_record_type'] !== 'design.drawing-revision'
            || $input['target_record_id'] !== $input['revision_id']
            || $input['file_version_ids'] !== []) {
            return ['status' => 'inaccessible'];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'drawing_id' => $drawingId,
            'revision_id' => $input['revision_id'],
            'business_version' => $input['target_business_version'],
            'expected_concurrency_version' => $input['expected_concurrency_version'],
            'file_version_ids' => $input['file_version_ids'],
            'command_type' => $input['command_type'],
            'actor_id' => $account->id,
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $account, $projectId, $drawingId, $input, $fingerprint): array {
                // Lock authoritative scope and discipline facts before deriving authority from them.
                if ($this->projects->findForUpdate($projectId) === null) {
                    return ['status' => 'inaccessible'];
                }
                $drawing = $this->drawings->findForProjectForUpdate($projectId, $drawingId);
                if ($drawing === null) {
                    return ['status' => 'inaccessible'];
                }

                $currentRole = $this->currentRole($user, $projectId, $drawing->discipline, $account->id, $account->company_id);
                if ($currentRole === null) {
                    return ['status' => 'denied'];
                }
                if (! $this->assignments->isActiveForUpdate($projectId, $account->id, $drawing->discipline)) {
                    return ['status' => 'unassigned'];
                }
                if ($this->freezes->isFrozenForUpdate($projectId, $drawing->discipline)) {
                    return ['status' => 'frozen'];
                }

                $revision = $this->revisions->findByIdForUpdate($projectId, $input['revision_id']);
                if ($revision === null || $revision->drawing_id !== $drawingId
                    || $revision->file_version_id === '' || (int) $revision->business_revision < $input['target_business_version']) {
                    return ['status' => 'inaccessible'];
                }

                // Match the existing transmittal issue lock order: exact revision first, project concept gate second.
                if ($drawing->discipline === 'architectural') {
                    $this->conceptGates->lockProject($projectId);
                }

                $source = $this->fileVersions->findOriginalDesignRevisionVersion(
                    $revision->file_version_id,
                    $projectId,
                    $account->company_id,
                    $revision->id,
                    1,
                    true,
                );
                if ($source === null || $source->id !== $revision->file_version_id
                    || $source->uploaderCompanyId !== $account->company_id) {
                    return ['status' => 'evidence-unavailable'];
                }

                $prior = $this->revisions->findSubmissionByCommand($input['command_id']);
                if ($prior !== null) {
                    if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                        return ['status' => 'retry-conflict'];
                    }
                    if (! $this->isExactSubmission($prior, $revision, $account->id, $account->company_id, $currentRole, $input)) {
                        return ['status' => 'inaccessible'];
                    }
                    if (! $this->revisions->submissionHasExactRecordedSources($prior, [
                        'project_id' => $projectId,
                        'revision_id' => $revision->id,
                        'file_version_id' => $revision->file_version_id,
                        'business_version' => (int) $prior['business_version'],
                        'actor_id' => $account->id,
                        'company_id' => $account->company_id,
                        'role_reference' => $currentRole,
                        'command_id' => $input['command_id'],
                        'evidence_ref' => $source->evidenceRef,
                    ])) {
                        return ['status' => 'source-unavailable'];
                    }

                    return ['status' => 'replayed', 'record' => $this->submissionProjection($prior, 'historical-result')];
                }

                if ((int) $revision->record_version !== $input['expected_concurrency_version']
                    || (int) $revision->business_revision !== $input['target_business_version']) {
                    return ['status' => 'stale'];
                }
                if ($revision->status !== 'draft') {
                    return ['status' => 'already-decided'];
                }
                if ($this->revisions->findSubmissionForRevision($projectId, $drawingId, $revision->id, true) !== null) {
                    return ['status' => 'already-submitted'];
                }

                $approvedConcept = null;
                if ($drawing->discipline === 'architectural') {
                    $gate = $this->conceptGates->findForProjectForUpdate($projectId);
                    if ($gate === null || $gate['enabled'] === null) {
                        return ['status' => 'concept-gate-unconfigured'];
                    }
                    if ((bool) $gate['enabled']) {
                        $approvedConcept = $this->conceptApprovals->currentApprovedForIssue($projectId);
                        if ($approvedConcept === null) {
                            return ['status' => 'concept-approval-required'];
                        }
                    }
                }

                $record = $this->revisions->createSubmission([
                    'id' => (string) Str::uuid(),
                    'project_id' => $projectId,
                    'drawing_id' => $drawingId,
                    'revision_id' => $revision->id,
                    'file_version_id' => $revision->file_version_id,
                    'business_version' => (int) $revision->business_revision,
                    'expected_concurrency_version' => (int) $revision->record_version,
                    'submitted_by_customer_account_id' => $account->id,
                    'company_id' => $account->company_id,
                    'role_reference' => $currentRole,
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'result_id' => (string) Str::uuid(),
                    'event_id' => (string) Str::uuid(),
                ]);
                if ($approvedConcept !== null) {
                    $conceptSubmission = $approvedConcept['submission'];
                    $conceptDecision = $approvedConcept['decision'];
                    $this->conceptRecords->linkDrawingSubmission([
                        'drawing_submission_id' => $record['id'],
                        'project_id' => $projectId,
                        'concept_submission_id' => $conceptSubmission['id'],
                        'concept_decision_id' => $conceptDecision['id'],
                        'concept_file_version_id' => $conceptSubmission['file_version_id'],
                        'concept_business_version' => (int) $conceptSubmission['business_version'],
                    ]);
                }
                $eventId = $this->revisions->recordChange([
                    'event_id' => $record['event_id'],
                    'transition' => 'design.drawing.submit',
                    'record_id' => $revision->id,
                    'project_id' => $projectId,
                    'actor_id' => $account->id,
                    'company_id' => $account->company_id,
                    'role_reference' => $currentRole,
                    'command_id' => $input['command_id'],
                    'business_version' => (int) $revision->business_revision,
                    'evidence_refs' => [$source->evidenceRef],
                    'metadata' => ['submission_id' => $record['id'], 'file_version_id' => $revision->file_version_id],
                ]);

                return ['status' => 'submitted', 'record' => $this->submissionProjection($record, 'committed', $eventId)];
            });
        } catch (QueryException $exception) {
            $drawing = $this->drawings->findForProject($projectId, $drawingId);
            if ($drawing === null) {
                return ['status' => 'inaccessible'];
            }
            $currentRole = $this->currentRole($user, $projectId, $drawing->discipline, $account->id, $account->company_id);
            if ($currentRole === null) {
                return ['status' => 'denied'];
            }
            if (! $this->assignments->isActiveFor($projectId, $account->id, $drawing->discipline)) {
                return ['status' => 'unassigned'];
            }
            $prior = $this->revisions->findSubmissionByCommand($input['command_id']);
            if ($prior !== null) {
                $revision = $this->revisions->findForDrawing($projectId, $drawingId, $input['revision_id']);
                if (! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                if ($revision === null || ! $this->isExactSubmission($prior, $revision, $account->id, $account->company_id, $currentRole, $input)) {
                    return ['status' => 'inaccessible'];
                }

                $source = $this->fileVersions->findOriginalDesignRevisionVersion(
                    $revision->file_version_id,
                    $projectId,
                    $account->company_id,
                    $revision->id,
                    1,
                );
                if ($source === null || $source->id !== $revision->file_version_id
                    || $source->uploaderCompanyId !== $account->company_id
                    || ! $this->revisions->submissionHasExactRecordedSources($prior, [
                        'project_id' => $projectId,
                        'revision_id' => $revision->id,
                        'file_version_id' => $revision->file_version_id,
                        'business_version' => (int) $prior['business_version'],
                        'actor_id' => $account->id,
                        'company_id' => $account->company_id,
                        'role_reference' => $currentRole,
                        'command_id' => $input['command_id'],
                        'evidence_ref' => $source->evidenceRef,
                    ])) {
                    return ['status' => 'source-unavailable'];
                }

                return ['status' => 'replayed', 'record' => $this->submissionProjection($prior, 'historical-result')];
            }
            throw $exception;
        }
    }

    private function currentRole(User $user, string $projectId, string $discipline, string $accountId, string $companyId): ?string
    {
        $current = $this->authority->customerAccountFor($user);
        if ($current === null || $current->id !== $accountId || $current->company_id !== $companyId) {
            return null;
        }

        return $this->authority->roleForProjectAction(
            $user,
            self::PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            self::ROLE_IDS,
            phase: 'Design',
            designDisciplines: [$discipline],
        );
    }

    /**
     * @param  array<string, mixed>  $submission
     * @param  array{target_business_version:int,expected_concurrency_version:int}  $input
     */
    private function isExactSubmission(array $submission, DesignDrawingRevision $revision, string $accountId, string $companyId, ?string $roleReference, array $input): bool
    {
        return $submission['project_id'] === $revision->project_id
            && $submission['drawing_id'] === $revision->drawing_id
            && $submission['revision_id'] === $revision->id
            && $submission['file_version_id'] === $revision->file_version_id
            && $submission['submitted_by_customer_account_id'] === $accountId
            && $submission['company_id'] === $companyId
            && $roleReference !== null
            && $submission['role_reference'] === $roleReference
            && (int) $submission['business_version'] === $input['target_business_version']
            && (int) $submission['expected_concurrency_version'] === $input['expected_concurrency_version']
            && (int) $revision->business_revision >= $input['target_business_version'];
    }

    /**
     * @param  array<string, mixed>  $submission
     * @return array<string, mixed>
     */
    private function submissionProjection(array $submission, string $outcome = 'historical-result', ?string $eventId = null): array
    {
        return [
            'result' => ['resultId' => $submission['result_id'], 'eventId' => $eventId ?? $submission['event_id']],
            'outcome' => $outcome,
            'record' => [
                'recordType' => 'design.drawing-revision',
                'recordId' => $submission['revision_id'],
                'businessVersion' => (int) $submission['business_version'],
            ],
            'versions' => [
                'businessVersion' => (int) $submission['business_version'],
                'concurrencyVersion' => (int) $submission['expected_concurrency_version'],
            ],
        ];
    }
}
