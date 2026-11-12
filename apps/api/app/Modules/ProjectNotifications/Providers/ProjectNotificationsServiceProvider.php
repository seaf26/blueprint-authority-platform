<?php

namespace App\Modules\ProjectNotifications\Providers;

use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use App\Modules\ProjectNotifications\Services\ProjectNotificationResolverRegistry;
use Illuminate\Support\ServiceProvider;

final class ProjectNotificationsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(ProjectNotificationResolverRegistry::class, function ($app): ProjectNotificationResolverRegistry {
            return new ProjectNotificationResolverRegistry($app->tagged(ProjectNotificationSourceResolver::class));
        });
    }
}
