<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

final class DenyingExecutionAppointmentLookup implements ExecutionAppointmentLookup
{
    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool
    {
        return false;
    }
}
