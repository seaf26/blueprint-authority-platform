<?php

namespace App\Modules\IdentityAccess\Repositories\Eloquent;

use App\Modules\IdentityAccess\Models\IdentityAccessAudit;
use App\Modules\IdentityAccess\Repositories\Contracts\IdentityAccessAuditRepository;

final class EloquentIdentityAccessAuditRepository implements IdentityAccessAuditRepository
{
    public function save(IdentityAccessAudit $audit): IdentityAccessAudit
    {
        $audit->save();

        return $audit;
    }
}
