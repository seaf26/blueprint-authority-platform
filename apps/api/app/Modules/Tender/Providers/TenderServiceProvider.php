<?php

namespace App\Modules\Tender\Providers;

use App\Modules\Tender\Contracts\IssuedTenderDocumentsReader;
use App\Modules\Tender\Contracts\TenderClarificationEmailGateway;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderClarificationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderEvaluationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderOpeningRepository;
use App\Modules\Tender\Repositories\Contracts\TenderPackageRepository;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;
use App\Modules\Tender\Repositories\Contracts\TenderSetupRepository;
use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentIssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderAddendumRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderBidderClarificationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderClarificationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderEvaluationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderOpeningRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderPackageRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderPrequalificationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderRegistrationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderSealedBidRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderSetupRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderStatusRepository;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use App\Modules\Tender\Services\MaterializeTenderPrequalificationDecisionNotification;
use App\Modules\Tender\Services\OutboxTenderClarificationEmailGateway;
use App\Modules\Tender\Services\ReadIssuedTenderDocuments;
use App\Modules\Tender\Services\TenderDeadlineExtensionNoticeResolver;
use App\Modules\Tender\Services\TenderAddendumIssueNoticeResolver;
use App\Modules\Tender\Services\TenderClarificationAnswerNoticeResolver;
use App\Modules\Tender\Services\TenderPrequalificationDecisionNoticeResolver;
use App\Modules\Tender\Services\TenderEvaluationConfigurationNoticeResolver;
use App\Modules\Tender\Services\TenderAlternativeDecisionNoticeResolver;
use Illuminate\Support\ServiceProvider;

final class TenderServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(MaterializeTenderPrequalificationDecisionNotification::class, 'workflow.outbox.consumer');
        $this->app->tag(TenderDeadlineExtensionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(TenderAddendumIssueNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(TenderClarificationAnswerNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(TenderPrequalificationDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(TenderEvaluationConfigurationNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->tag(TenderAlternativeDecisionNoticeResolver::class, ProjectNotificationSourceResolver::class);
        $this->app->bind(TenderPackageRepository::class, EloquentTenderPackageRepository::class);
        $this->app->bind(TenderOpeningRepository::class, EloquentTenderOpeningRepository::class);
        $this->app->bind(TenderAddendumRepository::class, EloquentTenderAddendumRepository::class);
        $this->app->bind(TenderClarificationRepository::class, EloquentTenderClarificationRepository::class);
        $this->app->bind(TenderBidderClarificationRepository::class, EloquentTenderBidderClarificationRepository::class);
        $this->app->bind(TenderClarificationEmailGateway::class, OutboxTenderClarificationEmailGateway::class);
        $this->app->bind(TenderRegistrationRepository::class, EloquentTenderRegistrationRepository::class);
        $this->app->bind(IssuedTenderDocumentsRepository::class, EloquentIssuedTenderDocumentsRepository::class);
        $this->app->bind(TenderPrequalificationRepository::class, EloquentTenderPrequalificationRepository::class);
        $this->app->bind(TenderSealedBidRepository::class, EloquentTenderSealedBidRepository::class);
        $this->app->bind(TenderEvaluationRepository::class, EloquentTenderEvaluationRepository::class);
        $this->app->bind(TenderSetupRepository::class, EloquentTenderSetupRepository::class);
        $this->app->bind(TenderStatusRepository::class, EloquentTenderStatusRepository::class);
        $this->app->bind(IssuedTenderDocumentsReader::class, ReadIssuedTenderDocuments::class);
    }
}
