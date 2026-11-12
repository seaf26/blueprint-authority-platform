<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignDisciplineAssignmentRepository
{
    public function isActiveFor(string $projectId, string $customerAccountId, string $discipline): bool;

    public function isActiveForUpdate(string $projectId, string $customerAccountId, string $discipline): bool;
}
