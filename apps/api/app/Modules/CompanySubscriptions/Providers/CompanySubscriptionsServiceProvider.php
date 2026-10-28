<?php

namespace App\Modules\CompanySubscriptions\Providers;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanyMutationEntitlementRepository;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionProviderCallbackRepository;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionReadRepository;
use App\Modules\CompanySubscriptions\Repositories\Eloquent\EloquentCompanyMutationEntitlementRepository;
use App\Modules\CompanySubscriptions\Repositories\Eloquent\EloquentCompanySubscriptionProviderCallbackRepository;
use App\Modules\CompanySubscriptions\Repositories\Eloquent\EloquentCompanySubscriptionReadRepository;
use Illuminate\Support\ServiceProvider;

final class CompanySubscriptionsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(CompanySubscriptionReadRepository::class, EloquentCompanySubscriptionReadRepository::class);
        $this->app->bind(CompanySubscriptionProviderCallbackRepository::class, EloquentCompanySubscriptionProviderCallbackRepository::class);
        $this->app->bind(CompanyMutationEntitlementRepository::class, EloquentCompanyMutationEntitlementRepository::class);
    }
}
