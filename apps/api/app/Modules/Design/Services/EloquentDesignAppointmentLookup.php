<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignAppointmentRepository;
use App\Modules\IdentityAccess\Appointments\DesignAppointmentLookup;
use Illuminate\Support\Carbon;

final readonly class EloquentDesignAppointmentLookup implements DesignAppointmentLookup
{
    public function __construct(private DesignAppointmentRepository $appointments) {}

    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return $this->appointments->hasEffectiveForCompanyProjectRole($companyId, $projectId, $roleId, $at);
    }
}
