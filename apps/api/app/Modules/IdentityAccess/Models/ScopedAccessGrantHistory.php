<?php

namespace App\Modules\IdentityAccess\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * Immutable mutation snapshots. The mutable grant row remains the current
 * projection, while this record preserves its source versions for audit.
 *
 * @property array<string,mixed>|null $previous_snapshot
 * @property array<string,mixed>|null $next_snapshot
 */
final class ScopedAccessGrantHistory extends Model
{
    use HasUuids;

    protected $table = 'scoped_access_grant_histories';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return [
            'previous_snapshot' => 'array',
            'next_snapshot' => 'array',
            'effective_at' => 'immutable_datetime',
        ];
    }
}
