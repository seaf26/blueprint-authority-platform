<?php

namespace App\Modules\CompanySubscriptions\Models;

use App\Modules\IdentityAccess\Models\Company;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class CompanySubscriptionCheckoutRequest extends Model
{
    use HasUuids;

    protected $table = 'company_subscription_checkout_requests';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['requested_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<Company, $this> */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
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

    /** @return HasMany<CompanySubscriptionProviderCallback, $this> */
    public function callbacks(): HasMany
    {
        return $this->hasMany(CompanySubscriptionProviderCallback::class, 'checkout_request_id');
    }
}
