<?php

namespace App\Modules\IdentityAccess\Providers;

use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Appointments\DenyingConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Authorisation\DenyingScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\IdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentCompanyRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentCustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentIdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentScopedAccessGrantRepository;
use Illuminate\Support\ServiceProvider;

final class IdentityAccessServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(CompanyRepository::class, EloquentCompanyRepository::class);
        $this->app->bind(CustomerAccountRepository::class, EloquentCustomerAccountRepository::class);
        $this->app->bind(ScopedAccessGrantRepository::class, EloquentScopedAccessGrantRepository::class);
        $this->app->bind(IdentityAccessAuditRepository::class, EloquentIdentityAccessAuditRepository::class);
        $this->app->bind(ConsultantAppointmentAccess::class, DenyingConsultantAppointmentAccess::class);
        $this->app->bind(ScopedGrantMutationAuthorizer::class, DenyingScopedGrantMutationAuthorizer::class);
    }
}
