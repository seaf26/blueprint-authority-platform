<?php

use App\Modules\CompanySubscriptions\Providers\CompanySubscriptionsServiceProvider;
use App\Modules\Contracts\Providers\ContractsServiceProvider;
use App\Modules\ControlledEvidence\Providers\ControlledEvidenceServiceProvider;
use App\Modules\Design\Providers\DesignServiceProvider;
use App\Modules\Foundation\Providers\FoundationServiceProvider;
use App\Modules\IdentityAccess\Providers\IdentityAccessServiceProvider;
use App\Modules\Payments\Providers\PaymentsServiceProvider;
use App\Modules\Penalties\Providers\PenaltiesServiceProvider;
use App\Modules\ProjectNotifications\Providers\ProjectNotificationsServiceProvider;
use App\Modules\Projects\Providers\ProjectsServiceProvider;
use App\Modules\Site\Providers\SiteServiceProvider;
use App\Modules\Tender\Providers\TenderServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    FoundationServiceProvider::class,
    IdentityAccessServiceProvider::class,
    ProjectsServiceProvider::class,
    DesignServiceProvider::class,
    ProjectNotificationsServiceProvider::class,
    ControlledEvidenceServiceProvider::class,
    TenderServiceProvider::class,
    ContractsServiceProvider::class,
    CompanySubscriptionsServiceProvider::class,
    SiteServiceProvider::class,
    PaymentsServiceProvider::class,
    PenaltiesServiceProvider::class,
];
