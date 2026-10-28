<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Models\DesignAppointment;
use App\Modules\Design\Repositories\Contracts\DesignAppointmentRepository;
use Illuminate\Support\Carbon;

final class EloquentDesignAppointmentRepository implements DesignAppointmentRepository
{
    public function hasEffectiveForCompanyProjectRole(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return DesignAppointment::query()
            ->where('consultant_company_id', $companyId)
            ->where('project_id', $projectId)
            ->where('status', 'active')
            ->where('effective_from', '<=', $at)
            ->where('effective_until', '>', $at)
            ->whereJsonContains('authorised_role_ids', $roleId)
            ->exists();
    }
}
