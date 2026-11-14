<?php

namespace App\Modules\Contracts\Providers;

use App\Modules\Contracts\Appointments\EloquentExecutionAppointmentLookup;
use App\Modules\Contracts\Repositories\Contracts\ContractCompletionRepository;
use App\Modules\Contracts\Repositories\Contracts\ContractReadRepository;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\Contracts\Repositories\Contracts\ReportedMilestoneVarianceSourceReader;
use App\Modules\Contracts\Repositories\Contracts\SiteContractInspectionSlaReader;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Repositories\Eloquent\EloquentContractCompletionRepository;
use App\Modules\Contracts\Repositories\Eloquent\EloquentContractReadRepository;
use App\Modules\Contracts\Repositories\Eloquent\EloquentContractSiteHandoverRepository;
use App\Modules\Contracts\Repositories\Eloquent\EloquentReportedMilestoneVarianceSourceReader;
use App\Modules\Contracts\Repositories\Eloquent\EloquentSiteContractSourceReader;
use App\Modules\Contracts\Services\ContractProgrammeDecisionNoticeResolver;
use App\Modules\IdentityAccess\Appointments\ExecutionAppointmentLookup;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\ServiceProvider;

final class ContractsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(ContractProgrammeDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->bind(ExecutionAppointmentLookup::class, EloquentExecutionAppointmentLookup::class);
        $this->app->bind(ContractReadRepository::class, EloquentContractReadRepository::class);
        $this->app->bind(ContractCompletionRepository::class, EloquentContractCompletionRepository::class);
        $this->app->bind(ContractSiteHandoverRepository::class, EloquentContractSiteHandoverRepository::class);
        $this->app->bind(ReportedMilestoneVarianceSourceReader::class, EloquentReportedMilestoneVarianceSourceReader::class);
        $this->app->bind(SiteContractSourceReader::class, EloquentSiteContractSourceReader::class);
        $this->app->bind(SiteContractInspectionSlaReader::class, EloquentSiteContractSourceReader::class);
    }
}
