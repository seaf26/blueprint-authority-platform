<?php

namespace App\Modules\Site\Providers;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use App\Modules\Site\Contracts\ApprovedContractFieldDocumentReader;
use App\Modules\Site\Contracts\EloquentApprovedContractFieldDocumentReader;
use App\Modules\Site\Contracts\EloquentSiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\Contracts\SiteDisciplineApprovedDesignRevisionReader;
use App\Modules\Site\Services\Assistant\ClaudeSiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Contracts\SiteDisciplineContractSourceReader;
use App\Modules\Site\Repositories\Contracts\ManualNcrDeadlineSourceReader;
use App\Modules\Site\Repositories\Contracts\NegativeDrawingReviewSourceReader;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiAttachmentAuditRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentManualNcrDeadlineSourceReader;
use App\Modules\Site\Repositories\Eloquent\EloquentNegativeDrawingReviewSourceReader;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteContractorDrawingRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteDailyReportRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteInspectionRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteManualNcrRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteMeetingMinutesRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteRfiAttachmentAuditRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteRfiRepository;
use App\Modules\Site\Repositories\Eloquent\EloquentSiteTeamApprovalRepository;
use App\Modules\Site\Services\MaterializeInAppNotification;
use App\Modules\Site\Services\MaterializeSiteMeetingActionProjectNotification;
use App\Modules\Site\Services\MaterializeSiteRfiAnswerProjectNotification;
use App\Modules\Site\Services\SiteMeetingActionProjectNotificationResolver;
use App\Modules\Site\Services\SiteRfiAnswerProjectNotificationResolver;
use Illuminate\Support\ServiceProvider;

final class SiteServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(SiteAssistantModel::class, ClaudeSiteAssistantModel::class);
        $this->app->tag(MaterializeInAppNotification::class, 'workflow.outbox.consumer');
        $this->app->tag(MaterializeSiteRfiAnswerProjectNotification::class, 'workflow.outbox.consumer');
        $this->app->tag(MaterializeSiteMeetingActionProjectNotification::class, 'workflow.outbox.consumer');
        $this->app->tag(SiteRfiAnswerProjectNotificationResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(SiteMeetingActionProjectNotificationResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->bind(ApprovedContractFieldDocumentReader::class, EloquentApprovedContractFieldDocumentReader::class);
        $this->app->bind(SiteAcceptedQuantityForPaymentReader::class, EloquentSiteAcceptedQuantityForPaymentReader::class);
        $this->app->bind(SiteContractorDrawingRepository::class, EloquentSiteContractorDrawingRepository::class);
        $this->app->bind(SiteDailyReportRepository::class, EloquentSiteDailyReportRepository::class);
        $this->app->bind(SiteInspectionRepository::class, EloquentSiteInspectionRepository::class);
        $this->app->bind(SiteMeetingMinutesRepository::class, EloquentSiteMeetingMinutesRepository::class);
        $this->app->bind(SiteGradeDNcrRepository::class, EloquentSiteGradeDNcrRepository::class);
        $this->app->bind(SiteManualNcrRepository::class, EloquentSiteManualNcrRepository::class);
        $this->app->bind(ManualNcrDeadlineSourceReader::class, EloquentManualNcrDeadlineSourceReader::class);
        $this->app->bind(NegativeDrawingReviewSourceReader::class, EloquentNegativeDrawingReviewSourceReader::class);
        $this->app->bind(SiteRfiRepository::class, EloquentSiteRfiRepository::class);
        $this->app->bind(SiteRfiAttachmentAuditRepository::class, EloquentSiteRfiAttachmentAuditRepository::class);
        $this->app->bind(SiteTeamApprovalRepository::class, EloquentSiteTeamApprovalRepository::class);
        // Site is the only reader of approved Design revisions and speaks its own discipline names.
        $this->app->extend(
            ApprovedDesignRevisionReader::class,
            fn (ApprovedDesignRevisionReader $reader): ApprovedDesignRevisionReader => $reader instanceof SiteDisciplineApprovedDesignRevisionReader
                ? $reader
                : new SiteDisciplineApprovedDesignRevisionReader($reader),
        );
        $this->app->extend(
            SiteContractSourceReader::class,
            fn (SiteContractSourceReader $reader): SiteContractSourceReader => $reader instanceof SiteDisciplineContractSourceReader
                ? $reader
                : new SiteDisciplineContractSourceReader($reader),
        );
    }
}
