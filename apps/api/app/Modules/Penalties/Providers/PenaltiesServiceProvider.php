<?php

namespace App\Modules\Penalties\Providers;

use App\Modules\Penalties\Repositories\Contracts\PenaltyRulesVersionProvenanceSource;
use App\Modules\Penalties\Repositories\Eloquent\EloquentPenaltyRulesVersionProvenanceSource;
use App\Modules\Penalties\Services\RecordConsultantSlaPenaltyCandidateSource;
use App\Modules\Penalties\Services\RecordShopDrawingPenaltyCandidateSource;
use App\Modules\Penalties\Services\RecordNcrDeadlinePenaltyCandidateSource;
use App\Modules\Penalties\Services\RecordMilestoneDateVarianceCandidateSource;
use Illuminate\Support\ServiceProvider;

final class PenaltiesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(RecordConsultantSlaPenaltyCandidateSource::class, 'workflow.outbox.consumer');
        $this->app->tag(RecordShopDrawingPenaltyCandidateSource::class, 'workflow.outbox.consumer');
        $this->app->tag(RecordNcrDeadlinePenaltyCandidateSource::class, 'workflow.outbox.consumer');
        $this->app->tag(RecordMilestoneDateVarianceCandidateSource::class, 'workflow.outbox.consumer');
        $this->app->bind(PenaltyRulesVersionProvenanceSource::class, EloquentPenaltyRulesVersionProvenanceSource::class);
    }
}
