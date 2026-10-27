<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

/** Published read contract; Contracts owns execution appointment records. */
interface ExecutionAppointmentLookup
{
    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool;
}
