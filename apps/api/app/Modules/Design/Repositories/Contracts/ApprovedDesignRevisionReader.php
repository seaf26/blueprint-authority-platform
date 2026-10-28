<?php

namespace App\Modules\Design\Repositories\Contracts;

use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;

/** Published read-only contract for downstream modules that pin a current approved Design drawing revision. */
interface ApprovedDesignRevisionReader
{
    public function findCurrentApproved(
        string $projectId,
        string $drawingId,
        string $revisionId,
        int $businessVersion,
        string $fileVersionId,
    ): ?ApprovedDesignRevisionSnapshot;

    /** Resolve the current approved Design source without exposing Design persistence to consumers. */
    public function findCurrentApprovedByRevision(
        string $projectId,
        string $revisionId,
        int $businessVersion,
    ): ?ApprovedDesignRevisionSnapshot;

    /** @return list<ApprovedDesignRevisionSnapshot> */
    public function currentApprovedForProject(string $projectId): array;
}
