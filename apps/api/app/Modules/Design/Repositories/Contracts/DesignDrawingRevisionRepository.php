<?php

namespace App\Modules\Design\Repositories\Contracts;

use App\Modules\Design\Models\DesignDrawingRevision;
use App\Modules\Design\Models\DesignRevisionReservation;

interface DesignDrawingRevisionRepository
{
    /** @return array<string, mixed>|null */
    public function findCommand(string $commandId): ?array;

    public function findReservationForUpdate(string $drawingId, string $normalizedCode): ?DesignRevisionReservation;

    public function findReservationByIdForUpdate(string $revisionId, string $drawingId): ?DesignRevisionReservation;

    public function findReservationById(string $revisionId, string $drawingId): ?DesignRevisionReservation;

    public function findByIdForUpdate(string $projectId, string $revisionId): ?DesignDrawingRevision;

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
    public function recordChange(array $change): void;
}
