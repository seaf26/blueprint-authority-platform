<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\Design\Models\DesignDrawingRevision;
use App\Modules\Design\Models\DesignRevisionReservation;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DesignDrawingRevisionService
{
    /** @var list<string> */
    private const ALLOWED_ROLE_IDS = ['consultant-discipline-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignDrawingRepository $drawings,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignDisciplineFreezeRepository $freezes,
        private DesignDrawingRevisionRepository $revisions,
        private FileVersionRepository $fileVersions,
        private UploadScopedEvidenceFileVersion $fileUploads,
    ) {}

    /** @param array{command_id: string, revision_code: string, supersedes_revision_id?: ?string} $input */
    public function reserve(User $user, string $projectId, string $drawingId, array $input): DesignDrawingRevisionOutcome
    {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($drawing === null) {
            return DesignDrawingRevisionOutcome::denied();
        }

        [$account, $role] = $this->authorizedActor($user, $projectId, $drawing->discipline);
        if ($account === null || $role === null) {
            return DesignDrawingRevisionOutcome::denied();
        }
        if (! $this->assignments->isActiveFor($projectId, $account->id, $drawing->discipline)) {
            return DesignDrawingRevisionOutcome::forbidden();
        }

        $code = trim($input['revision_code']);
        $normalizedCode = mb_strtoupper($code);
        $supersedesRevisionId = isset($input['supersedes_revision_id']) ? strtolower($input['supersedes_revision_id']) : null;
        $fingerprintFacts = ['projectId' => $projectId, 'drawingId' => $drawingId, 'revisionCode' => $normalizedCode];
        if ($supersedesRevisionId !== null) {
            $fingerprintFacts['supersedesRevisionId'] = $supersedesRevisionId;
        }
        $fingerprint = $this->fingerprint($fingerprintFacts);

        try {
            return DB::transaction(function () use ($user, $account, $role, $projectId, $drawing, $input, $code, $normalizedCode, $fingerprint, $supersedesRevisionId): DesignDrawingRevisionOutcome {
                $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $drawing->discipline);
                if ($authorizationFailure !== null) {
                    return $authorizationFailure;
                }

                $retry = $this->revisions->findCommand($input['command_id']);
                if ($retry !== null) {
                    return hash_equals($retry['command_fingerprint'], $fingerprint)
                        ? DesignDrawingRevisionOutcome::replayed($retry['record'])
                        : DesignDrawingRevisionOutcome::retryConflict();
                }
                if ($this->freezes->isFrozenForUpdate($projectId, $drawing->discipline)) {
                    return DesignDrawingRevisionOutcome::frozen();
                }

                $id = (string) Str::uuid();
                if ($supersedesRevisionId !== null
                    && ($supersedesRevisionId === $id
                        || ! $this->revisions->lockUnsupersededRevisionForDrawing($projectId, $drawing->id, $supersedesRevisionId))) {
                    return DesignDrawingRevisionOutcome::superseded();
                }

                $duplicate = $this->revisions->findReservationForUpdate($drawing->id, $normalizedCode);
                if ($duplicate !== null) {
                    return DesignDrawingRevisionOutcome::duplicate($this->reservationResult($duplicate));
                }

                $reservation = $this->revisions->reserve([
                    'id' => $id,
                    'project_id' => $projectId,
                    'drawing_id' => $drawing->id,
                    'discipline' => $drawing->discipline,
                    'revision_code' => $code,
                    'revision_code_normalized' => $normalizedCode,
                    'supersedes_revision_id' => $supersedesRevisionId,
                    'reserved_by_customer_account_id' => $account->id,
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'status' => 'reserved',
                    'record_version' => 1,
                    'reserved_at' => now(),
                ]);
                $result = $this->reservationResult($reservation);
                $this->revisions->recordChange($this->changeFacts(
                    'design.revision.reserve', $id, $projectId, $account->id, $account->company_id, $role,
                    $input['command_id'], 1, [], [
                        'revision_code' => $code,
                        'status' => 'awaiting_evidence',
                        'supersedes_revision_id' => $supersedesRevisionId,
                    ],
                ));

                return DesignDrawingRevisionOutcome::created($result);
            });
        } catch (QueryException $exception) {
            $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $drawing->discipline);
            if ($authorizationFailure !== null) {
                return $authorizationFailure;
            }

            $retry = $this->revisions->findCommand($input['command_id']);
            if ($retry !== null) {
                return hash_equals($retry['command_fingerprint'], $fingerprint)
                    ? DesignDrawingRevisionOutcome::replayed($retry['record'])
                    : DesignDrawingRevisionOutcome::retryConflict();
            }
            if ($supersedesRevisionId !== null
                && ! $this->revisions->lockUnsupersededRevisionForDrawing($projectId, $drawing->id, $supersedesRevisionId)) {
                return DesignDrawingRevisionOutcome::superseded();
            }
            $duplicate = $this->revisions->findReservationForUpdate($drawing->id, $normalizedCode);
            if ($duplicate !== null) {
                return DesignDrawingRevisionOutcome::duplicate($this->reservationResult($duplicate));
            }

            throw $exception;
        }
    }

    public function uploadEvidenceFile(
        User $user,
        string $projectId,
        string $drawingId,
        string $revisionId,
        string $commandId,
        UploadedFile $file,
    ): DesignDrawingRevisionOutcome {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($drawing === null) {
            return DesignDrawingRevisionOutcome::denied();
        }

        [$account, $role] = $this->authorizedActor($user, $projectId, $drawing->discipline);
        if ($account === null || $role === null) {
            return DesignDrawingRevisionOutcome::denied();
        }
        if (! $this->assignments->isActiveFor($projectId, $account->id, $drawing->discipline)) {
            return DesignDrawingRevisionOutcome::forbidden();
        }

        $reservation = $this->revisions->findReservationById($revisionId, $drawingId);
        if ($reservation === null || $reservation->project_id !== $projectId
            || ! in_array($reservation->status, ['reserved', 'consumed'], true)) {
            return DesignDrawingRevisionOutcome::denied();
        }

        $result = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id,
            projectId: $projectId,
            owningRecordType: 'design-drawing-revision',
            owningRecordId: $reservation->id,
            businessVersion: 1,
            stillAuthorized: function (bool $isReplay) use ($user, $projectId, $drawingId, $revisionId, $drawing, $account): bool {
                $currentDrawing = $this->drawings->findForProject($projectId, $drawingId);
                if ($currentDrawing === null
                    || $currentDrawing->discipline !== $drawing->discipline) {
                    return false;
                }

                [$currentAccount, $currentRole] = $this->authorizedActor($user, $projectId, $currentDrawing->discipline);
                if ($currentAccount === null || $currentRole === null || $currentAccount->id !== $account->id
                    || $currentAccount->company_id !== $account->company_id
                    || ! $this->assignments->isActiveFor($projectId, $currentAccount->id, $currentDrawing->discipline)) {
                    return false;
                }
                if ($this->freezes->isFrozenForUpdate($projectId, $currentDrawing->discipline)) {
                    return false;
                }

                $currentReservation = $this->revisions->findReservationByIdForUpdate($revisionId, $drawingId);

                return $currentReservation !== null && $currentReservation->project_id === $projectId
                    && ($isReplay
                        ? in_array($currentReservation->status, ['reserved', 'consumed'], true)
                        : $currentReservation->status === 'reserved');
            },
        ));

        return match ($result->status) {
            'created' => DesignDrawingRevisionOutcome::created($result->record ?? []),
            'replayed' => DesignDrawingRevisionOutcome::replayed($result->record ?? []),
            'retry-conflict' => DesignDrawingRevisionOutcome::retryConflict(),
            default => DesignDrawingRevisionOutcome::denied(),
        };
    }

    /** @param array{command_id: string, file_version_id: string} $input */
    public function attachEvidence(User $user, string $projectId, string $drawingId, string $revisionId, array $input): DesignDrawingRevisionOutcome
    {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($drawing === null) {
            return DesignDrawingRevisionOutcome::denied();
        }

        [$account, $role] = $this->authorizedActor($user, $projectId, $drawing->discipline);
        if ($account === null || $role === null) {
            return DesignDrawingRevisionOutcome::denied();
        }
        if (! $this->assignments->isActiveFor($projectId, $account->id, $drawing->discipline)) {
            return DesignDrawingRevisionOutcome::forbidden();
        }

        $fingerprint = $this->fingerprint([
            'projectId' => $projectId,
            'drawingId' => $drawingId,
            'revisionId' => $revisionId,
            'fileVersionId' => $input['file_version_id'],
        ]);

        try {
            return DB::transaction(function () use ($user, $account, $role, $projectId, $drawing, $revisionId, $input, $fingerprint): DesignDrawingRevisionOutcome {
                $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $drawing->discipline);
                if ($authorizationFailure !== null) {
                    return $authorizationFailure;
                }

                $retry = $this->revisions->findCommand($input['command_id']);
                if ($retry !== null) {
                    return hash_equals($retry['command_fingerprint'], $fingerprint)
                        ? DesignDrawingRevisionOutcome::replayed($retry['record'])
                        : DesignDrawingRevisionOutcome::retryConflict();
                }
                if ($this->freezes->isFrozenForUpdate($projectId, $drawing->discipline)) {
                    return DesignDrawingRevisionOutcome::frozen();
                }

                $reservation = $this->revisions->findReservationByIdForUpdate($revisionId, $drawing->id);
                if ($reservation === null || $reservation->project_id !== $projectId || $reservation->status !== 'reserved') {
                    return DesignDrawingRevisionOutcome::denied();
                }

                // Exact evidence lookup occurs only after current grant, appointment, assignment and reservation checks.
                $fileVersion = $this->fileVersions->findOriginalDesignRevisionVersion(
                    $input['file_version_id'],
                    $projectId,
                    $account->company_id,
                    $reservation->id,
                    1,
                );
                if ($fileVersion === null) {
                    return DesignDrawingRevisionOutcome::evidenceUnavailable();
                }

                $evidenceRef = $fileVersion->evidenceRef;
                $owner = $evidenceRef['owningBusinessVersion'] ?? null;
                $scope = $evidenceRef['scope'] ?? null;
                $evidenceMatches = is_array($owner) && is_array($scope)
                    && ($owner['recordType'] ?? null) === 'design-drawing-revision'
                    && ($owner['recordId'] ?? null) === $reservation->id
                    && ($owner['businessVersion'] ?? null) === 1
                    && ($scope['projectId'] ?? null) === $projectId
                    && (! isset($scope['companyId']) || $scope['companyId'] === $account->company_id)
                    && $fileVersion->uploaderCompanyId === $account->company_id
                    && $fileVersion->lifecycle === 'original'
                    && $fileVersion->replacesFileVersionId === null;
                if (! $evidenceMatches) {
                    // Do not expose whether a FileVersion exists in another scope or belongs to another record.
                    return DesignDrawingRevisionOutcome::evidenceUnavailable();
                }

                if ($reservation->supersedes_revision_id !== null
                    && ! $this->revisions->lockUnsupersededRevisionForDrawing($projectId, $drawing->id, $reservation->supersedes_revision_id, $reservation->id)) {
                    return DesignDrawingRevisionOutcome::superseded();
                }

                $revision = $this->revisions->createRevision([
                    'id' => $reservation->id,
                    'project_id' => $projectId,
                    'drawing_id' => $drawing->id,
                    'discipline' => $drawing->discipline,
                    'revision_code' => $reservation->revision_code,
                    'revision_code_normalized' => $reservation->revision_code_normalized,
                    'supersedes_revision_id' => $reservation->supersedes_revision_id,
                    'file_version_id' => $fileVersion->id,
                    'evidence_ref' => $evidenceRef,
                    'recorded_by_customer_account_id' => $account->id,
                    'uploader_company_id' => $fileVersion->uploaderCompanyId,
                    'evidence_uploader_actor_id' => $fileVersion->uploaderActorId,
                    'evidence_uploaded_at' => $fileVersion->serverRecordedAt,
                    'status' => 'draft',
                    'record_version' => 2,
                    'business_revision' => 1,
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'recorded_at' => now(),
                ]);
                $this->revisions->consume($reservation);
                $result = $this->revisionResult($revision);
                $this->revisions->recordChange($this->changeFacts(
                    'design.revision.attach-evidence', $revision->id, $projectId, $account->id, $account->company_id, $role,
                    $input['command_id'], 1, [$evidenceRef], ['file_version_id' => $fileVersion->id, 'status' => 'draft'],
                ));

                return DesignDrawingRevisionOutcome::created($result);
            });
        } catch (QueryException $exception) {
            $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $drawing->discipline);
            if ($authorizationFailure !== null) {
                return $authorizationFailure;
            }

            $retry = $this->revisions->findCommand($input['command_id']);
            if ($retry !== null) {
                return hash_equals($retry['command_fingerprint'], $fingerprint)
                    ? DesignDrawingRevisionOutcome::replayed($retry['record'])
                    : DesignDrawingRevisionOutcome::retryConflict();
            }
            $reservation = $this->revisions->findReservationById($revisionId, $drawingId);
            if ($reservation?->supersedes_revision_id !== null
                && ! $this->revisions->lockUnsupersededRevisionForDrawing($projectId, $drawing->id, $reservation->supersedes_revision_id, $reservation->id)) {
                return DesignDrawingRevisionOutcome::superseded();
            }
            throw $exception;
        }
    }

    /** @return array{0: CustomerAccount|null, 1: string|null} */
    private function authorizedActor(User $user, string $projectId, string $discipline): array
    {
        $account = $this->authority->customerAccountFor($user);
        $role = $this->authority->roleForProjectAction(
            $user,
            'design.revision.upload',
            $projectId,
            AppointmentRequirement::Design,
            self::ALLOWED_ROLE_IDS,
            phase: 'Design',
            designDisciplines: [$discipline],
        );

        return [$account, $role];
    }

    private function currentWriteAuthorizationFailure(
        User $user,
        CustomerAccount $actor,
        string $projectId,
        string $discipline,
    ): ?DesignDrawingRevisionOutcome {
        [$currentAccount, $currentRole] = $this->authorizedActor($user, $projectId, $discipline);
        if ($currentAccount === null
            || $currentRole === null
            || $currentAccount->id !== $actor->id
            || $currentAccount->company_id !== $actor->company_id) {
            return DesignDrawingRevisionOutcome::denied();
        }

        return $this->assignments->isActiveFor($projectId, $currentAccount->id, $discipline)
            ? null
            : DesignDrawingRevisionOutcome::forbidden();
    }

    /** @return array<string, mixed> */
    private function reservationResult(DesignRevisionReservation $reservation): array
    {
        return [
            'revision_id' => $reservation->id,
            'drawing_id' => $reservation->drawing_id,
            'revision_code' => $reservation->revision_code,
            'supersedes_revision_id' => $reservation->supersedes_revision_id,
            'status' => $reservation->status === 'consumed' ? 'draft' : 'awaiting_evidence',
            'record_version' => (int) $reservation->record_version,
            'evidence_uploader_actor_id' => null,
            'evidence_uploaded_at' => null,
        ];
    }

    /** @return array<string, mixed> */
    private function revisionResult(DesignDrawingRevision $revision): array
    {
        return [
            'revision_id' => $revision->id,
            'drawing_id' => $revision->drawing_id,
            'revision_code' => $revision->revision_code,
            'supersedes_revision_id' => $revision->supersedes_revision_id,
            'status' => $revision->status,
            'file_version_id' => $revision->file_version_id,
            'evidence_uploader_actor_id' => $revision->evidence_uploader_actor_id,
            'evidence_uploaded_at' => $revision->getRawOriginal('evidence_uploaded_at') === null
                ? null
                : CarbonImmutable::parse((string) $revision->getRawOriginal('evidence_uploaded_at'))->toIso8601String(),
            'record_version' => (int) $revision->record_version,
            'business_revision' => (int) $revision->business_revision,
        ];
    }

    /** @param array<string, mixed> $facts */
    private function fingerprint(array $facts): string
    {
        return hash('sha256', json_encode($facts, JSON_THROW_ON_ERROR));
    }

    /** @param list<array<string, mixed>> $evidenceRefs
     * @param  array<string, mixed>  $metadata
     * @return array<string, mixed>
     */
    private function changeFacts(string $transition, string $recordId, string $projectId, string $actorId, string $companyId, string $role, string $commandId, int $businessVersion, array $evidenceRefs, array $metadata): array
    {
        return [
            'transition' => $transition,
            'record_id' => $recordId,
            'project_id' => $projectId,
            'actor_id' => $actorId,
            'company_id' => $companyId,
            'role_reference' => $role,
            'command_id' => $commandId,
            'business_version' => $businessVersion,
            'evidence_refs' => $evidenceRefs,
            'metadata' => $metadata,
        ];
    }
}
