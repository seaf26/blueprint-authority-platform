<?php

namespace App\Modules\CompanySubscriptions\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class CompanySubscriptionPeriod extends Model
{
    use HasUuids;

    protected $table = 'company_subscription_periods';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['starts_at' => 'immutable_datetime', 'ends_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<CompanySubscription, $this> */
    public function subscription(): BelongsTo
    {
        return $this->belongsTo(CompanySubscription::class, 'company_subscription_id');
    }

    /** @return BelongsTo<PlatformPlanVersion, $this> */
    public function planVersion(): BelongsTo
    {
        return $this->belongsTo(PlatformPlanVersion::class, 'platform_plan_version_id');
    }
}
