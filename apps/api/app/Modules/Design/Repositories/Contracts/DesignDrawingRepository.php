<?php

namespace App\Modules\Design\Repositories\Contracts;

use App\Modules\Design\Models\DesignDrawing;
use Illuminate\Support\Collection;

interface DesignDrawingRepository
{
    public function findForProject(string $projectId, string $drawingId): ?DesignDrawing;

    public function findForProjectForUpdate(string $projectId, string $drawingId): ?DesignDrawing;

    public function findByCommandId(string $commandId): ?DesignDrawing;

    public function findByProjectNumber(string $projectId, string $normalizedNumber): ?DesignDrawing;

    /** @return Collection<int, DesignDrawing> */
    public function listForProject(string $projectId): Collection;

    /** @param list<string> $disciplines
     * @return Collection<int, DesignDrawing>
     */
    public function listForProjectInDisciplines(string $projectId, array $disciplines): Collection;

    /** @param array<string, mixed> $attributes */
    public function create(array $attributes): DesignDrawing;
}
