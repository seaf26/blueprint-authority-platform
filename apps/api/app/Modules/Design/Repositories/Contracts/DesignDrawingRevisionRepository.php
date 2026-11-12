<?php

namespace App\Modules\Design\Repositories\Contracts;

use App\Modules\Design\Models\DesignDrawingRevision;
use App\Modules\Design\Models\DesignRevisionReservation;

interface DesignDrawingRevisionRepository
{
    /** @return array<string, mixed>|null */
    public function findCommand(string $commandId): ?array;

    public function findReservationForUpdate(string $drawingId, string $normalizedCode): ?DesignRevisionReservation;

    public function lockUnsupersededRevisionForDrawing(string $projectId, string $drawingId, string $revisionId, ?string $exceptReservationId = null): bool;

    public function findReservationByIdForUpdate(string $revisionId, string $drawingId): ?DesignRevisionReservation;

    public function findReservationById(string $revisionId, string $drawingId): ?DesignRevisionReservation;

    public function findByIdForUpdate(string $projectId, string $revisionId): ?DesignDrawingRevision;

    public function findForDrawing(string $projectId, string $drawingId, string $revisionId): ?DesignDrawingRevision;

    /** @return array<string,mixed>|null */
    public function findSubmissionByCommand(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function findSubmissionForRevision(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array;

    /**
     * @param  array<string, mixed>  $submission
     * @param  array<string, mixed>  $expected
     */
    public function submissionHasExactRecordedSources(array $submission, array $expected): bool;

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    public function createSubmission(array $attributes): array;

    /** @param array<string, mixed> $audit */
    public function recordEvidenceDeliveryAudit(array $audit): void;

    /** @return list<DesignRevisionReservation> */
    public function listOpenReservations(string $projectId, string $drawingId): array;

    /** @return list<DesignDrawingRevision> */
    public function listForDrawing(string $projectId, string $drawingId): array;

    /** @param array<string, mixed> $attributes */
    public function reserve(array $attributes): DesignRevisionReservation;

    public function consume(DesignRevisionReservation $reservation): void;

    /** @param array<string, mixed> $attributes */
    public function createRevision(array $attributes): DesignDrawingRevision;

    /** @param array<string, mixed> $change */
    public function recordChange(array $change): string;
}
