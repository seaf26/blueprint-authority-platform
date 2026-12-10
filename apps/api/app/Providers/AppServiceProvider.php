<?php

namespace App\Providers;

use App\Support\RequestLookupMemo;
use DateInterval;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Foundation\Http\Events\RequestHandled;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;
use Laravel\Passport\Passport;
use LogicException;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->scoped(RequestLookupMemo::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Passport::$deviceCodeGrantEnabled = false;
        Passport::enablePasswordGrant();
        Passport::authorizationView('oauth.authorize');
        Passport::tokensExpireIn($this->configuredTokenLifetime('access_token_ttl_minutes', 15));
        Passport::refreshTokensExpireIn($this->configuredTokenLifetime('refresh_token_ttl_minutes', 120));

        // Any write to a remembered table, or a rolled-back transaction, empties the per-request lookup memory.
        $forget = function (): void {
            if ($this->app->resolved(RequestLookupMemo::class)) {
                $this->app->make(RequestLookupMemo::class)->forgetAll();
            }
        };
        Event::listen(QueryExecuted::class, static function (QueryExecuted $query) use ($forget): void {
            if (RequestLookupMemo::writesRememberedTable($query->sql)) {
                $forget();
            }
        });
        Event::listen(TransactionRolledBack::class, $forget);
        // Never carry answers from one request into the next (long-running servers, tests sending several requests).
        Event::listen(RequestHandled::class, $forget);
    }

    private function configuredTokenLifetime(string $setting, int $nonProductionFallbackMinutes): DateInterval
    {
        $configured = config("identity_access.passport.{$setting}");

        $minutes = filter_var($configured, FILTER_VALIDATE_INT);

        if ($minutes === false || $minutes < 1) {
            if ($this->app->environment('production') && ! $this->app->runningInConsole()) {
                throw new LogicException(
                    "Identity Access Passport {$setting} must be a positive, explicitly configured owner-reviewed value before production."
                );
            }

            return DateInterval::createFromDateString("{$nonProductionFallbackMinutes} minutes");
        }

        return DateInterval::createFromDateString($minutes.' minutes');
    }
}
