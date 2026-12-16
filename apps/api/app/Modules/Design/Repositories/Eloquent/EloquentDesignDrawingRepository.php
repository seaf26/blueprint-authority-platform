<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use Illuminate\Support\Collection;

final readonly class EloquentDesignDrawingRepository implements DesignDrawingRepository
{
    public function findForProject(string $projectId, string $drawingId): ?DesignDrawing
    {
        // Owner decision 16 Dec 2026: a deleted drawing is kept in the history but no longer opens.
        return DesignDrawing::query()
            ->where('project_id', $projectId)
            ->whereKey($drawingId)
            ->whereNull('removed_at')
            ->first();
    }

    public function findForProjectForUpdate(string $projectId, string $drawingId): ?DesignDrawing
    {
        return DesignDrawing::query()
            ->where('project_id', $projectId)
            ->whereKey($drawingId)
            ->whereNull('removed_at')
            ->lockForUpdate()
            ->first();
    }

    public function findByCommandId(string $commandId): ?DesignDrawing
    {
        return DesignDrawing::query()->where('command_id', $commandId)->first();
    }

    public function findByProjectNumber(string $projectId, string $normalizedNumber): ?DesignDrawing
    {
        return DesignDrawing::query()
            ->where('project_id', $projectId)
            ->where('drawing_number_normalized', $normalizedNumber)
            ->first();
    }

    public function listForProject(string $projectId): Collection
    {
        return DesignDrawing::query()
            ->where('project_id', $projectId)
            ->whereNull('removed_at')
            ->orderBy('drawing_number_normalized')
            ->orderBy('id')
            ->get();
    }

    public function listForProjectInDisciplines(string $projectId, array $disciplines): Collection
    {
        if ($disciplines === []) {
            return collect();
        }

        return DesignDrawing::query()
            ->where('project_id', $projectId)
            ->whereIn('discipline', $disciplines)
            ->whereNull('removed_at')
            ->orderBy('drawing_number_normalized')
            ->orderBy('id')
            ->get();
    }

    public function create(array $attributes): DesignDrawing
    {
        return DesignDrawing::query()->create($attributes);
    }
}
