<?php

namespace App\Modules\IdentityAccess\Appointments;

enum AppointmentRequirement: string
{
    case None = 'none';
    case Design = 'design';
    case Execution = 'execution';
}
