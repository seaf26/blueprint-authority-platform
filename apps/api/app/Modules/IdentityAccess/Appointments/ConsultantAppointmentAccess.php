<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

/**
 * Published read boundary for appointments owned by Design and Contracts.
 *
 * Implementations must use their owning module's authoritative records; Identity
 * does not persist, mutate, or infer appointment state.
 */
interface ConsultantAppointmentAccess
{
    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool;

    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool;
}
