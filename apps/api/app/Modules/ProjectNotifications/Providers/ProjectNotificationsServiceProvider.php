<?php

namespace App\Modules\ProjectNotifications\Providers;

use App\Modules\ProjectNotifications\Contracts\ProjectNotificationLister;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use App\Modules\ProjectNotifications\Services\ProjectNotificationResolverRegistry;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\ServiceProvider;

final class ProjectNotificationsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ProjectNotificationLister::class, ProjectNotifications::class);
        $this->app->singleton(ProjectNotificationResolverRegistry::class, function ($app): ProjectNotificationResolverRegistry {
            return new ProjectNotificationResolverRegistry($app->tagged(ProjectNotificationSourceResolver::class));
        });
    }
}
