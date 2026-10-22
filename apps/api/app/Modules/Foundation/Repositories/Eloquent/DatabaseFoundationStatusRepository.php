<?php

namespace App\Modules\Foundation\Repositories\Eloquent;

use App\Modules\Foundation\Repositories\Contracts\FoundationStatusRepository;
use Illuminate\Database\DatabaseManager;
use Throwable;

final readonly class DatabaseFoundationStatusRepository implements FoundationStatusRepository
{
    public function __construct(private DatabaseManager $database) {}

    public function databaseIsReachable(): bool
    {
        try {
            $this->database->connection()->getPdo();

            return true;
        } catch (Throwable) {
            return false;
        }
    }
}
