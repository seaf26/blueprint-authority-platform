<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use Illuminate\Support\Facades\DB;

final readonly class EloquentApprovedDesignRevisionReader implements ApprovedDesignRevisionReader
{
    public function __construct(private FileVersionRepository $fileVersions) {}

    public function findCurrentApprovedByRevision(
        string $projectId,
        string $revisionId,
        int $businessVersion,
    ): ?ApprovedDesignRevisionSnapshot {
        $revision = DB::table('design_drawing_revisions')
            ->where('id', $revisionId)
            ->where('project_id', $projectId)
            ->first(['drawing_id', 'file_version_id']);
        if ($revision === null) {
            return null;
        }

        return $this->findCurrentApproved(
            $projectId,
            $revision->drawing_id,
            $revisionId,
            $businessVersion,
            $revision->file_version_id,
        );
    }

    public function findCurrentApproved(
        string $projectId,
        string $drawingId,
        string $revisionId,
        int $businessVersion,
        string $fileVersionId,
    ): ?ApprovedDesignRevisionSnapshot {
        $drawing = DB::table('design_drawings')
            ->where('id', $drawingId)
            ->where('project_id', $projectId)
            ->first(['id', 'discipline']);
        if ($drawing === null) {
            return null;
        }

        $latest = DB::table('design_drawing_revisions')
            ->where('drawing_id', $drawingId)
            ->orderByDesc('recorded_at')
            ->orderByDesc('id')
            ->first();
        $signoff = DB::table('design_revision_signoffs')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->where('revision_id', $revisionId)
            ->first(['signed_by_customer_account_id']);
        $ceoDecision = DB::table('design_revision_ceo_decisions')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->where('revision_id', $revisionId)
            ->where('decision', 'approved')
            ->first(['decided_by_customer_account_id']);
        if ($latest === null || $latest->id !== $revisionId || $latest->project_id !== $projectId
            || $latest->status !== 'approved' || (int) $latest->business_revision !== $businessVersion
            || $latest->file_version_id !== $fileVersionId
            || $ceoDecision === null) {
            return null;
        }
        if (DB::table('design_comments')
            ->where('drawing_id', $drawingId)
            ->where('classification', 'major')
            ->where('state', '!=', 'closed')
            ->exists()) {
            return null;
        }

        $evidence = $this->fileVersions->findOriginalDesignRevisionVersion(
            $fileVersionId,
            $projectId,
            $latest->uploader_company_id,
            $revisionId,
            $businessVersion,
        );
        if ($evidence === null) {
            // The technical sign-off advances the revision's business version after the file was attached, so the
            // exact file is owned by the version recorded on the submission of that same file.
            $submittedVersion = DB::table('design_drawing_submissions')
                ->where('project_id', $projectId)
                ->where('drawing_id', $drawingId)
                ->where('revision_id', $revisionId)
                ->where('file_version_id', $fileVersionId)
                ->value('business_version');
            $evidence = $submittedVersion === null || (int) $submittedVersion >= $businessVersion ? null : $this->fileVersions->findOriginalDesignRevisionVersion(
                $fileVersionId,
                $projectId,
                $latest->uploader_company_id,
                $revisionId,
                (int) $submittedVersion,
            );
        }
        if ($evidence === null) {
            return null;
        }

        return new ApprovedDesignRevisionSnapshot(
            $projectId,
            $drawingId,
            $revisionId,
            $businessVersion,
            $drawing->discipline,
            $fileVersionId,
            $evidence->evidenceRef,
            $signoff?->signed_by_customer_account_id,
            $ceoDecision->decided_by_customer_account_id,
        );
    }

    public function currentApprovedForProject(string $projectId): array
    {
        $revisions = DB::table('design_drawing_revisions')
            ->where('project_id', $projectId)
            ->where('status', 'approved')
            ->orderBy('drawing_id')
            ->orderByDesc('recorded_at')
            ->orderByDesc('id')
            ->get();

        $current = [];
        foreach ($revisions as $revision) {
            if (isset($current[$revision->drawing_id])) {
                continue;
            }
            $snapshot = $this->findCurrentApproved(
                $projectId,
                $revision->drawing_id,
                $revision->id,
                (int) $revision->business_revision,
                $revision->file_version_id,
            );
            if ($snapshot !== null) {
                $current[$revision->drawing_id] = $snapshot;
            }
        }

        return array_values($current);
    }
}
