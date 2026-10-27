<?php

namespace App\Modules\Design\Repositories\Contracts;

use Illuminate\Support\Carbon;

interface DesignAppointmentRepository
{
    public function hasEffectiveForCompanyProjectRole(string $companyId, string $projectId, string $roleId, Carbon $at): bool;
}
