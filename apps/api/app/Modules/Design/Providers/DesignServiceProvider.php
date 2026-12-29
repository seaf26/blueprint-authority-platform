<?php

namespace App\Modules\Design\Providers;

use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\Design\Repositories\Contracts\DesignAppointmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignDependencyRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectConceptGateRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectDisciplineRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectDrawingPrefixRepository;
use App\Modules\Design\Repositories\Contracts\DesignProjectTransmittalReviewSlaRepository;
use App\Modules\Design\Repositories\Contracts\DesignSiteNoteRepository;
use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use App\Modules\Design\Repositories\Contracts\DesignViewerDerivativeRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentApprovedDesignRevisionReader;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignAppointmentRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignCommentRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignConceptApprovalRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDecisionRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDependencyRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDrawingRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignProjectConceptGateRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignProjectDisciplineRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignProjectDrawingPrefixRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignProjectTransmittalReviewSlaRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignSiteNoteRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignTransmittalRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignViewerDerivativeRepository;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;
use App\Modules\Design\Services\Autodesk\HttpAutodeskViewerGateway;
use App\Modules\Design\Services\DesignCommentAssignmentNoticeResolver;
use App\Modules\Design\Services\DesignCommentReviewActionNoticeResolver;
use App\Modules\Design\Services\DesignConceptDecisionNoticeResolver;
use App\Modules\Design\Services\DesignRevisionCeoDecisionNoticeResolver;
use App\Modules\Design\Services\DesignTransmittalReviewerNoticeResolver;
use App\Modules\Design\Services\EloquentDesignAppointmentLookup;
use App\Modules\Design\Services\SettleDesignNoticeRequest;
use App\Modules\IdentityAccess\Appointments\DesignAppointmentLookup;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\ServiceProvider;

final class DesignServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(SettleDesignNoticeRequest::class, 'workflow.outbox.consumer');
        $this->app->tag(DesignTransmittalReviewerNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(DesignConceptDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(DesignCommentAssignmentNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(DesignCommentReviewActionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(DesignRevisionCeoDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->bind(DesignAppointmentRepository::class, EloquentDesignAppointmentRepository::class);
        $this->app->bind(ApprovedDesignRevisionReader::class, EloquentApprovedDesignRevisionReader::class);
        $this->app->bind(DesignTransmittalRepository::class, EloquentDesignTransmittalRepository::class);
        $this->app->bind(DesignDisciplineAssignmentRepository::class, EloquentDesignDisciplineAssignmentRepository::class);
        $this->app->bind(DesignDependencyRepository::class, EloquentDesignDependencyRepository::class);
        $this->app->bind(DesignDecisionRepository::class, EloquentDesignDecisionRepository::class);
        $this->app->bind(DesignDisciplineFreezeRepository::class, EloquentDesignDisciplineFreezeRepository::class);
        $this->app->bind(DesignCommentRepository::class, EloquentDesignCommentRepository::class);
        $this->app->bind(DesignDrawingRepository::class, EloquentDesignDrawingRepository::class);
        $this->app->bind(DesignDrawingRevisionRepository::class, EloquentDesignDrawingRevisionRepository::class);
        $this->app->bind(DesignProjectDisciplineRepository::class, EloquentDesignProjectDisciplineRepository::class);
        $this->app->bind(DesignProjectConceptGateRepository::class, EloquentDesignProjectConceptGateRepository::class);
        $this->app->bind(DesignConceptApprovalRepository::class, EloquentDesignConceptApprovalRepository::class);
        $this->app->bind(DesignProjectDrawingPrefixRepository::class, EloquentDesignProjectDrawingPrefixRepository::class);
        $this->app->bind(DesignProjectTransmittalReviewSlaRepository::class, EloquentDesignProjectTransmittalReviewSlaRepository::class);
        $this->app->bind(DesignAppointmentLookup::class, EloquentDesignAppointmentLookup::class);
        $this->app->bind(DesignViewerDerivativeRepository::class, EloquentDesignViewerDerivativeRepository::class);
        $this->app->bind(DesignSiteNoteRepository::class, EloquentDesignSiteNoteRepository::class);
        $this->app->bind(AutodeskViewerGateway::class, HttpAutodeskViewerGateway::class);
    }
}
