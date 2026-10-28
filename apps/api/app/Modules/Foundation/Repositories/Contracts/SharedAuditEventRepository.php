<?php

namespace App\Modules\Foundation\Repositories\Contracts;

interface SharedAuditEventRepository
{
    /** @param array<string,mixed> $event */
    public function append(array $event): void;
}
