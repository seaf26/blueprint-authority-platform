<?php

namespace App\Modules\IdentityAccess\DTOs;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Carbon;

final readonly class ScopedAccessRequest
{
    public function __construct(
        public string $customerAccountId,
        public string $permissionId,
        public ScopedGrantScope $scope,
        public AppointmentRequirement $appointmentRequirement,
        public Carbon $at,
    ) {}
}
