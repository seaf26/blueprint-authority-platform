<?php

namespace App\Modules\Projects\Repositories\Contracts;

use App\Modules\Projects\Models\Project;

interface ProjectRepository
{
    public function find(string $projectId): ?Project;

    public function findForUpdate(string $projectId): ?Project;

    /**
     * @param  list<string>  $projectIds
     * @return list<Project>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array;
}
