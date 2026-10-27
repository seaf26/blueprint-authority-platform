<?php

namespace App\Modules\Contracts\Appointments;

use App\Modules\IdentityAccess\Appointments\ExecutionAppointmentLookup;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentExecutionAppointmentLookup implements ExecutionAppointmentLookup
{
    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool
    {
        return DB::table('execution_appointments as appointment')
            ->join('contracts', 'contracts.id', '=', 'appointment.contract_id')
            ->where('appointment.company_id', $companyId)
            ->where('appointment.project_id', $projectId)
            ->where('appointment.contract_id', $contractId)
            ->where('contracts.project_id', $projectId)
            ->where('contracts.state', 'Active')
            ->where('appointment.status', 'active')
            ->where('appointment.effective_from', '<=', $at)
            ->where('appointment.effective_until', '>', $at)
            ->exists();
    }
}
