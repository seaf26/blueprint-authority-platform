<?php

namespace App\Modules\Foundation\Providers;

use App\Modules\Foundation\Repositories\Contracts\FoundationStatusRepository;
use App\Modules\Foundation\Repositories\Eloquent\DatabaseFoundationStatusRepository;
use Illuminate\Support\ServiceProvider;

final class FoundationServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FoundationStatusRepository::class, DatabaseFoundationStatusRepository::class);
    }
}
