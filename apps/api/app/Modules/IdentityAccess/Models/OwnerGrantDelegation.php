<?php

namespace App\Modules\IdentityAccess\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;

/** @property CarbonInterface $effective_from
 * @property CarbonInterface $effective_until
 * @property list<string>|null $permission_ids
 */
final class OwnerGrantDelegation extends Model
{
    protected $table = 'owner_grant_delegations';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'effective_from' => 'immutable_datetime',
            'effective_until' => 'immutable_datetime',
            'permission_ids' => 'array',
        ];
    }
}
