<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

/** Published read contract; Design owns the appointment record and its lifecycle. */
interface DesignAppointmentLookup
{
    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool;
}
