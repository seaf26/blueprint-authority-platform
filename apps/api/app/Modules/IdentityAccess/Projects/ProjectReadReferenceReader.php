<?php

namespace App\Modules\IdentityAccess\Projects;

interface ProjectReadReferenceReader
{
    public function find(string $projectId): ?ProjectReadReference;
}
