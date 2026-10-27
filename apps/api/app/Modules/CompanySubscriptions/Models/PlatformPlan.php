<?php

namespace App\Modules\CompanySubscriptions\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class PlatformPlan extends Model
{
    use HasUuids;

    protected $table = 'platform_plans';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    /** @return HasMany<PlatformPlanVersion, $this> */
    public function versions(): HasMany
    {
        return $this->hasMany(PlatformPlanVersion::class);
    }
}
