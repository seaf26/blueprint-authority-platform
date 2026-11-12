<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignDisciplineAssignmentRepository
{
    /**
     * The active assignment is a live authority fact and must be re-read on each call.
     *
     * @phpstan-impure
     */
    public function isActiveFor(string $projectId, string $customerAccountId, string $discipline): bool;

    public function isActiveForUpdate(string $projectId, string $customerAccountId, string $discipline): bool;
}
