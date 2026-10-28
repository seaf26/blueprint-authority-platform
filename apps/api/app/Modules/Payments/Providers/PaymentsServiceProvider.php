<?php

namespace App\Modules\Payments\Providers;

use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Eloquent\EloquentIpcClaimRepository;
use Illuminate\Support\ServiceProvider;

final class PaymentsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(IpcClaimRepository::class, EloquentIpcClaimRepository::class);
    }
}
