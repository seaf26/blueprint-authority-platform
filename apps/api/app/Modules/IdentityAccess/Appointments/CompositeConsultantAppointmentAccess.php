<?php

namespace App\Modules\IdentityAccess\Appointments;

use Illuminate\Support\Carbon;

final readonly class CompositeConsultantAppointmentAccess implements ConsultantAppointmentAccess
{
    public function __construct(
        private DesignAppointmentLookup $design,
        private ExecutionAppointmentLookup $execution,
    ) {}

    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return $this->design->hasEffectiveDesignAppointment($companyId, $projectId, $roleId, $at);
    }

    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool
    {
        return $this->execution->hasEffectiveExecutionAppointment($companyId, $projectId, $contractId, $at);
    }
}
