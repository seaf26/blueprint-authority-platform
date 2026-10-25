<?php

namespace App\Modules\IdentityAccess\Projects;

final class DenyingProjectReadReferenceReader implements ProjectReadReferenceReader
{
    public function find(string $projectId): ?ProjectReadReference
    {
        return null;
    }
}
