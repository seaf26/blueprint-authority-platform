<?php

namespace App\Modules\IdentityAccess\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** @property CarbonImmutable $expires_at */
final class BffAuthorizationTransaction extends Model
{
    use HasUuids;

    protected $table = 'identity_bff_authorization_transactions';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['expires_at' => 'immutable_datetime'];
    }
}
