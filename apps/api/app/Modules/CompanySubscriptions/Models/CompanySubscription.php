<?php

namespace App\Modules\CompanySubscriptions\Models;

use App\Modules\IdentityAccess\Models\Company;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class CompanySubscription extends Model
{
    use HasUuids;

    protected $table = 'company_subscriptions';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    /** @return BelongsTo<Company, $this> */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /** @return BelongsTo<PlatformPlanVersion, $this> */
    public function currentPlanVersion(): BelongsTo
    {
        return $this->belongsTo(PlatformPlanVersion::class, 'current_plan_version_id');
    }

    /** @return HasMany<CompanySubscriptionPeriod, $this> */
    public function periods(): HasMany
    {
        return $this->hasMany(CompanySubscriptionPeriod::class);
    }

    /** @return HasMany<CompanySubscriptionAcceptance, $this> */
    public function acceptances(): HasMany
    {
        return $this->hasMany(CompanySubscriptionAcceptance::class);
    }

    /** @return HasMany<PlatformSubscriptionLedgerEntry, $this> */
    public function ledgerEntries(): HasMany
    {
        return $this->hasMany(PlatformSubscriptionLedgerEntry::class);
    }

    /** @return HasMany<CompanySubscriptionCheckoutRequest, $this> */
    public function checkoutRequests(): HasMany
    {
        return $this->hasMany(CompanySubscriptionCheckoutRequest::class);
    }
}
