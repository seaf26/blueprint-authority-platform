<?php

namespace App\Modules\Design\Services;

use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;

/**
 * Finds the exact original file pinned on a Design revision. The file is owned by the business version current
 * when it was attached; the technical sign-off and CEO decision then advance the revision's business version, so
 * a later lookup falls back to the version recorded on the submission of that same file (as the approved
 * revision reader does). The pinned FileVersion ID, project, uploader company and revision must still match.
 */
final readonly class DesignRevisionEvidenceFile
{
    public function __construct(
        private FileVersionRepository $fileVersions,
        private DesignDrawingRevisionRepository $revisions,
    ) {}

    public function find(string $projectId, object $revision): ?FileVersionMetadata
    {
        $fileVersionId = $revision->file_version_id ?? null;
        if (! is_string($fileVersionId) || $fileVersionId === '') {
            return null;
        }

        $currentVersion = (int) $revision->business_revision;
        $metadata = $this->lookup($fileVersionId, $projectId, $revision, $currentVersion);
        if ($metadata !== null) {
            return $metadata;
        }

        $submission = $this->revisions->findSubmissionForRevision($projectId, (string) $revision->drawing_id, (string) $revision->id);
        if ($submission === null || ($submission['file_version_id'] ?? null) !== $fileVersionId) {
            return null;
        }
        $submittedVersion = (int) ($submission['business_version'] ?? 0);

        return $submittedVersion < 1 || $submittedVersion >= $currentVersion
            ? null
            : $this->lookup($fileVersionId, $projectId, $revision, $submittedVersion);
    }

    private function lookup(string $fileVersionId, string $projectId, object $revision, int $businessVersion): ?FileVersionMetadata
    {
        return $this->fileVersions->findOriginalDesignRevisionVersion(
            $fileVersionId,
            $projectId,
            (string) $revision->uploader_company_id,
            (string) $revision->id,
            $businessVersion,
        );
    }
}
