<?php

namespace App\Modules\Projects\Repositories\Eloquent;

use App\Modules\Projects\Models\Project;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;

final class EloquentProjectRepository implements ProjectRepository
{
    public function find(string $projectId): ?Project
    {
        return Project::query()->find($projectId);
    }

    public function findForUpdate(string $projectId): ?Project
    {
        return Project::query()->whereKey($projectId)->lockForUpdate()->first();
    }

    /**
     * @param  list<string>  $projectIds
     * @return list<Project>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array
    {
        return Project::query()
            ->whereIn('id', $projectIds)
            ->when($projectId !== null, fn ($query) => $query->where('id', '>', $projectId))
            ->orderBy('id')
            ->limit($limit)
            ->get()
            ->all();
    }
}
