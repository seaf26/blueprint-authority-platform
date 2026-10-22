<?php

namespace App\Modules\Foundation\Repositories\Contracts;

interface FoundationStatusRepository
{
    public function databaseIsReachable(): bool;
}
