<?php

use App\Modules\Foundation\Http\Middleware\UtcApiTimestamps;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    // Instant team chat (owner request 18 Dec 2026): POST /api/broadcasting/auth, signed in through the API guard.
    ->withBroadcasting(__DIR__.'/../routes/channels.php', ['prefix' => 'api', 'middleware' => ['auth:api']])
    ->withSchedule(function (Schedule $schedule): void {
        $schedule->command('site:notifications:scan-overdue')->everyMinute()->withoutOverlapping();
        $schedule->command('site:itp:scan-overdue')->hourly()->withoutOverlapping()->onOneServer();
        $schedule->command('site:quality-report:notify')->hourly()->withoutOverlapping()->onOneServer();
        $schedule->command('blocker-help:deliver-chat')->everyFifteenMinutes()->withoutOverlapping()->onOneServer();
        $schedule->command('notifications:send-daily-digests')->everyFifteenMinutes()->withoutOverlapping()->onOneServer();
        $schedule->command('equipment:send-paper-warnings')->everyFifteenMinutes()->withoutOverlapping()->onOneServer();
        $schedule->command('outbox:relay --limit=100')->everyMinute()->withoutOverlapping()->onOneServer();
        $schedule->command('access:sync-company-wide-roles')->everyMinute()->withoutOverlapping()->onOneServer();
    })
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->api(append: [UtcApiTimestamps::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
