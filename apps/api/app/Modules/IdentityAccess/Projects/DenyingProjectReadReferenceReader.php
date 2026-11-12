<?php

namespace App\Modules\IdentityAccess\Projects;

final class DenyingProjectReadReferenceReader implements ProjectReadReferenceReader
{
    public function find(string $projectId): ?ProjectReadReference
    {
        return null;
    }

    public function findForUpdate(string $projectId): ?ProjectReadReference
    {
        return null;
    }

    /**
     * @param  list<string>  $projectIds
     * @return list<ProjectReadReference>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array
    {
        return [];
    }
}
