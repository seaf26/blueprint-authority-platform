<?php

namespace App\Providers;

use DateInterval;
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
        //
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
