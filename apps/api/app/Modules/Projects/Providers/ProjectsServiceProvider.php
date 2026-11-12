<?php

namespace App\Modules\Projects\Providers;

use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentContentDeliveryRepository;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;
use App\Modules\Projects\Repositories\Eloquent\EloquentProjectDocumentContentDeliveryRepository;
use App\Modules\Projects\Repositories\Eloquent\EloquentProjectDocumentRepository;
use App\Modules\Projects\Repositories\Eloquent\EloquentProjectRepository;
use App\Modules\Projects\Services\EloquentProjectReadReferenceReader;
use Illuminate\Support\ServiceProvider;

final class ProjectsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ProjectRepository::class, EloquentProjectRepository::class);
        $this->app->bind(ProjectDocumentRepository::class, EloquentProjectDocumentRepository::class);
        $this->app->bind(ProjectDocumentContentDeliveryRepository::class, EloquentProjectDocumentContentDeliveryRepository::class);
        $this->app->bind(ProjectReadReferenceReader::class, EloquentProjectReadReferenceReader::class);
    }
}
