<?php

namespace App\Modules\Foundation\Providers;

use App\Modules\Foundation\Console\RelayWorkflowOutboxCommand;
use App\Modules\Foundation\Repositories\Contracts\FoundationStatusRepository;
use App\Modules\Foundation\Repositories\Contracts\SharedAuditEventRepository;
use App\Modules\Foundation\Repositories\Eloquent\DatabaseFoundationStatusRepository;
use App\Modules\Foundation\Repositories\Eloquent\EloquentSharedAuditEventRepository;
use App\Modules\Foundation\Services\LaravelWorkflowOutboxEventBus;
use App\Modules\Foundation\Services\WorkflowOutboxEventBus;
use Illuminate\Contracts\Events\Dispatcher;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\ServiceProvider;

final class FoundationServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FoundationStatusRepository::class, DatabaseFoundationStatusRepository::class);
        $this->app->bind(SharedAuditEventRepository::class, EloquentSharedAuditEventRepository::class);
        $this->app->bind(WorkflowOutboxEventBus::class, fn (Application $app): LaravelWorkflowOutboxEventBus => new LaravelWorkflowOutboxEventBus(
            $app->make(Dispatcher::class),
            $app->tagged('workflow.outbox.consumer'),
        ));
    }

    public function boot(): void
    {
        $this->commands([RelayWorkflowOutboxCommand::class]);
    }
}
