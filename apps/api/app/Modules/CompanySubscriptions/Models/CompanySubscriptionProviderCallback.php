<?php

namespace App\Modules\CompanySubscriptions\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class CompanySubscriptionProviderCallback extends Model
{
    use HasUuids;

    protected $table = 'company_subscription_provider_callbacks';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'received_at' => 'immutable_datetime',
            'event_success' => 'boolean',
            'event_pending' => 'boolean',
            'event_refunded' => 'boolean',
            'event_voided' => 'boolean',
        ];
    }

    /** @return BelongsTo<CompanySubscriptionCheckoutRequest, $this> */
    public function checkoutRequest(): BelongsTo
    {
        return $this->belongsTo(CompanySubscriptionCheckoutRequest::class, 'checkout_request_id');
    }
}
