<?php

namespace App\Modules\ControlledEvidence\Providers;

use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\ScopedEvidenceContentDeliveryRepository;
use App\Modules\ControlledEvidence\Repositories\Eloquent\EloquentFileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Eloquent\EloquentPrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Repositories\Eloquent\EloquentScopedEvidenceContentDeliveryRepository;
use App\Modules\ControlledEvidence\Services\LocalPrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Support\ServiceProvider;

final class ControlledEvidenceServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FileVersionRepository::class, EloquentFileVersionRepository::class);
        $this->app->bind(PrivateEvidenceDeliveryRepository::class, EloquentPrivateEvidenceDeliveryRepository::class);
        $this->app->bind(ScopedEvidenceContentDeliveryRepository::class, EloquentScopedEvidenceContentDeliveryRepository::class);
        $this->app->bind(PrivateEvidenceObjectStore::class, LocalPrivateEvidenceObjectStore::class);
    }
}
