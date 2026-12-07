<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;

/**
 * Site reads approved Design revisions under its own trade names, using {@see SiteDisciplineMap}. One-to-one codes
 * are renamed (low-current reads as Electrical, civil as Structural); an MEP revision keeps its "mep" code because it
 * serves Mechanical, Electrical and Plumbing alike, and Site services check it with SiteDisciplineMap::covers().
 */
final readonly class SiteDisciplineApprovedDesignRevisionReader implements ApprovedDesignRevisionReader
{
    public function __construct(private ApprovedDesignRevisionReader $design) {}

    public static function siteDiscipline(string $designDiscipline): string
    {
        return SiteDisciplineMap::singleSiteDiscipline($designDiscipline);
    }

    public function findCurrentApproved(
        string $projectId,
        string $drawingId,
        string $revisionId,
        int $businessVersion,
        string $fileVersionId,
    ): ?ApprovedDesignRevisionSnapshot {
        $snapshot = $this->design->findCurrentApproved($projectId, $drawingId, $revisionId, $businessVersion, $fileVersionId);

        return $snapshot === null ? null : $this->translate($snapshot);
    }

    public function findCurrentApprovedByRevision(string $projectId, string $revisionId, int $businessVersion): ?ApprovedDesignRevisionSnapshot
    {
        $snapshot = $this->design->findCurrentApprovedByRevision($projectId, $revisionId, $businessVersion);

        return $snapshot === null ? null : $this->translate($snapshot);
    }

    public function currentApprovedForProject(string $projectId): array
    {
        return array_map(
            fn (ApprovedDesignRevisionSnapshot $snapshot): ApprovedDesignRevisionSnapshot => $this->translate($snapshot),
            $this->design->currentApprovedForProject($projectId),
        );
    }

    private function translate(ApprovedDesignRevisionSnapshot $snapshot): ApprovedDesignRevisionSnapshot
    {
        $discipline = self::siteDiscipline($snapshot->discipline);

        return $discipline === $snapshot->discipline ? $snapshot : new ApprovedDesignRevisionSnapshot(
            $snapshot->projectId,
            $snapshot->drawingId,
            $snapshot->revisionId,
            $snapshot->businessVersion,
            $discipline,
            $snapshot->fileVersionId,
            $snapshot->evidenceRef,
            $snapshot->designSignerCustomerAccountId,
            $snapshot->ceoDecisionCustomerAccountId,
        );
    }
}
