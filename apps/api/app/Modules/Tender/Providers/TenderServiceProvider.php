<?php

namespace App\Modules\Tender\Providers;

use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use App\Modules\Tender\Repositories\Contracts\TenderClarificationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderOpeningRepository;
use App\Modules\Tender\Repositories\Contracts\TenderPackageRepository;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;
use App\Modules\Tender\Repositories\Contracts\TenderSetupRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentIssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderAddendumRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderClarificationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderOpeningRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderPackageRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderPrequalificationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderRegistrationRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderSealedBidRepository;
use App\Modules\Tender\Repositories\Eloquent\EloquentTenderSetupRepository;
use Illuminate\Support\ServiceProvider;

final class TenderServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(TenderPackageRepository::class, EloquentTenderPackageRepository::class);
        $this->app->bind(TenderOpeningRepository::class, EloquentTenderOpeningRepository::class);
        $this->app->bind(TenderAddendumRepository::class, EloquentTenderAddendumRepository::class);
        $this->app->bind(TenderClarificationRepository::class, EloquentTenderClarificationRepository::class);
        $this->app->bind(TenderRegistrationRepository::class, EloquentTenderRegistrationRepository::class);
        $this->app->bind(IssuedTenderDocumentsRepository::class, EloquentIssuedTenderDocumentsRepository::class);
        $this->app->bind(TenderPrequalificationRepository::class, EloquentTenderPrequalificationRepository::class);
        $this->app->bind(TenderSealedBidRepository::class, EloquentTenderSealedBidRepository::class);
        $this->app->bind(TenderSetupRepository::class, EloquentTenderSetupRepository::class);
    }
}
