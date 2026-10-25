<?php

namespace App\Modules\IdentityAccess\Repositories\Contracts;

use App\Modules\IdentityAccess\Models\IdentityAccessAudit;

interface IdentityAccessAuditRepository
{
    public function save(IdentityAccessAudit $audit): IdentityAccessAudit;
}
