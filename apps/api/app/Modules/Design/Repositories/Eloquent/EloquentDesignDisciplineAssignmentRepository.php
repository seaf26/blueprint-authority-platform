<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentDesignDisciplineAssignmentRepository implements DesignDisciplineAssignmentRepository
{
    public function isActiveFor(string $projectId, string $customerAccountId, string $discipline): bool
    {
        return DB::table('design_discipline_assignments')
            ->where('project_id', $projectId)
            ->where('customer_account_id', $customerAccountId)
            ->where('discipline', $discipline)
            ->where('status', 'active')
            ->exists();
    }

    public function isActiveForUpdate(string $projectId, string $customerAccountId, string $discipline): bool
    {
        return DB::table('design_discipline_assignments')
            ->where('project_id', $projectId)
            ->where('customer_account_id', $customerAccountId)
            ->where('discipline', $discipline)
            ->where('status', 'active')
            ->lockForUpdate()
            ->first() !== null;
    }
}
