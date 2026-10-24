<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

/**
 * Safe default until Design and Contracts publish their appointment readers.
 */
final class DenyingConsultantAppointmentAccess implements ConsultantAppointmentAccess
{
    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return false;
    }

    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool
    {
        return false;
    }
}
