<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

final class DenyingDesignAppointmentLookup implements DesignAppointmentLookup
{
    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return false;
    }
}
