<?php

namespace App\Modules\IdentityAccess\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property list<string> $permission_ids
 * @property array<string, mixed>|null $context
 * @property array<string, mixed>|null $restrictions
 * @property CarbonInterface $effective_from
 * @property CarbonInterface $effective_until
 * @property CarbonInterface|null $revoked_at
 */
final class ScopedAccessGrant extends Model
{
    use HasUuids;

    protected $table = 'scoped_access_grants';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'permission_ids' => 'array',
            'context' => 'array',
            'restrictions' => 'array',
            'effective_from' => 'immutable_datetime',
            'effective_until' => 'immutable_datetime',
            'revoked_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<CustomerAccount, $this> */
    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }
}
