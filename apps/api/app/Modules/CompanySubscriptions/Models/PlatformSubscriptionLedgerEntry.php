<?php

namespace App\Modules\CompanySubscriptions\Models;

use App\Modules\IdentityAccess\Models\Company;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class PlatformSubscriptionLedgerEntry extends Model
{
    use HasUuids;

    protected $table = 'platform_subscription_ledger_entries';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['occurred_at' => 'immutable_datetime'];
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

    /** @return BelongsTo<CompanySubscriptionPeriod, $this> */
    public function period(): BelongsTo
    {
        return $this->belongsTo(CompanySubscriptionPeriod::class, 'subscription_period_id');
    }
}
