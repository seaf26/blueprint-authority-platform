<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;

/**
 * Design records disciplines as codes (architectural, structural, mep, low-current, civil) while Site, its API contract
 * and discipline grants use Architectural, Structural, Mechanical, Electrical and Plumbing. Only the two names that
 * mean the same thing in both lists are translated; every other code passes through unchanged, so Site keeps refusing
 * it exactly as before until the Owner decides how mep, low-current and civil map onto Site.
 */
final readonly class SiteDisciplineApprovedDesignRevisionReader implements ApprovedDesignRevisionReader
{
    private const DESIGN_TO_SITE = [
        'architectural' => 'Architectural',
        'structural' => 'Structural',
    ];

    public function __construct(private ApprovedDesignRevisionReader $design) {}

    public static function siteDiscipline(string $designDiscipline): string
    {
        return self::DESIGN_TO_SITE[$designDiscipline] ?? $designDiscipline;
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
