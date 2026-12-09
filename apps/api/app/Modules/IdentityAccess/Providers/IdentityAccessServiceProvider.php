<?php

namespace App\Modules\IdentityAccess\Providers;

use App\Modules\IdentityAccess\Appointments\CompositeConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Appointments\DenyingDesignAppointmentLookup;
use App\Modules\IdentityAccess\Appointments\DenyingExecutionAppointmentLookup;
use App\Modules\IdentityAccess\Services\ClientAddress;
use App\Modules\IdentityAccess\Appointments\DesignAppointmentLookup;
use App\Modules\IdentityAccess\Appointments\ExecutionAppointmentLookup;
use App\Modules\IdentityAccess\Authorisation\EloquentScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Console\BootstrapPlatformAdministratorCommand;
use App\Modules\IdentityAccess\Console\BootstrapTenderSetupAuthorityCommand;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\Handover\ContractHandoverSignerDirectory;
use App\Modules\IdentityAccess\Handover\EloquentContractHandoverSignerDirectory;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Projects\DenyingProjectReadReferenceReader;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\IdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedGrantMutationFactRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentCompanyRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentCustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentCustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentIdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Repositories\Eloquent\EloquentScopedGrantMutationFactRepository;
use App\Modules\IdentityAccess\Services\BffSessionStore;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

final class IdentityAccessServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(BffSessionStore::class);
        $this->app->bind(CurrentCustomerAccountReader::class, CurrentCustomerAuthority::class);
        $this->app->bind(ScopedAccessAuthorizer::class, ScopedAccessPolicy::class);
        $this->app->bind(CompanyRepository::class, EloquentCompanyRepository::class);
        $this->app->bind(CustomerAccountRepository::class, EloquentCustomerAccountRepository::class);
        $this->app->bind(CustomerAccountLoginIdentityRepository::class, EloquentCustomerAccountLoginIdentityRepository::class);
        $this->app->bind(ScopedAccessGrantRepository::class, EloquentScopedAccessGrantRepository::class);
        $this->app->bind(ScopedGrantMutationFactRepository::class, EloquentScopedGrantMutationFactRepository::class);
        $this->app->bind(IdentityAccessAuditRepository::class, EloquentIdentityAccessAuditRepository::class);
        $this->app->bind(ProjectReadReferenceReader::class, DenyingProjectReadReferenceReader::class);
        $this->app->bind(DesignAppointmentLookup::class, DenyingDesignAppointmentLookup::class);
        $this->app->bind(ExecutionAppointmentLookup::class, DenyingExecutionAppointmentLookup::class);
        $this->app->bind(ContractHandoverSignerDirectory::class, EloquentContractHandoverSignerDirectory::class);
        $this->app->bind(ConsultantAppointmentAccess::class, CompositeConsultantAppointmentAccess::class);
        $this->app->bind(ScopedGrantMutationAuthorizer::class, EloquentScopedGrantMutationAuthorizer::class);
    }

    public function boot(): void
    {
        $this->commands([BootstrapTenderSetupAuthorityCommand::class, BootstrapPlatformAdministratorCommand::class]);

        // Public onboarding endpoints (invitation accept, password reset) are limited per client address.
        RateLimiter::for('onboarding', static fn (Request $request): Limit => Limit::perMinute(10)->by(ClientAddress::of($request)));

        // Spec 349: sign-in steps are limited per visitor address and, separately, per account (or per code), so one
        // address cannot grind through passwords for a person and a crowd cannot lock everybody out together.
        RateLimiter::for('sign-in', static fn (Request $request): array => [
            Limit::perMinute(30)->by('addr:'.ClientAddress::of($request)),
            Limit::perMinute(8)->by('who:'.hash('sha256', mb_strtolower(trim((string) $request->input('email', $request->input('challengeId', '')))))),
        ]);

        // Password-reset emails link to the web app, not the API host.
        ResetPassword::createUrlUsing(static fn ($user, string $token): string => rtrim((string) config('identity_access.onboarding.web_url'), '/')
            .'/auth/v2/reset-password?token='.$token.'&email='.urlencode($user->getEmailForPasswordReset()));
    }
}
