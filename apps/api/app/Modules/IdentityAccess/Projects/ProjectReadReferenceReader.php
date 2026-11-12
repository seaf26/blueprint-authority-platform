<?php

namespace App\Modules\IdentityAccess\Projects;

interface ProjectReadReferenceReader
{
    public function find(string $projectId): ?ProjectReadReference;

    public function findForUpdate(string $projectId): ?ProjectReadReference;

    /**
     * @param  list<string>  $projectIds
     * @return list<ProjectReadReference>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array;
}
