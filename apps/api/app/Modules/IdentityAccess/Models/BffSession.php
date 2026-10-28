<?php

namespace App\Modules\IdentityAccess\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $access_token_id
 * @property string $access_token_encrypted
 * @property string $refresh_token_encrypted
 * @property CarbonImmutable $access_token_expires_at
 * @property CarbonImmutable|null $refresh_token_expires_at
 */
final class BffSession extends Model
{
    use HasUuids;

    protected $table = 'identity_bff_sessions';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'access_token_expires_at' => 'immutable_datetime',
            'refresh_token_expires_at' => 'immutable_datetime',
        ];
    }
}
