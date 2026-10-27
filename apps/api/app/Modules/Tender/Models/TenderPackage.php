<?php

namespace App\Modules\Tender\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * @property string $id
 * @property string $project_id
 * @property string $owner_company_id
 * @property string $package_number
 * @property string $state
 * @property int $business_version
 * @property int $record_version
 */
final class TenderPackage extends Model
{
    use HasUuids;

    protected $table = 'tender_packages';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'section_refs' => 'array',
            'business_version' => 'integer',
            'record_version' => 'integer',
            'issued_at' => 'immutable_datetime',
        ];
    }

    /** @return HasOne<TenderPrequalificationConfiguration, $this> */
    public function prequalificationConfiguration(): HasOne
    {
        return $this->hasOne(TenderPrequalificationConfiguration::class, 'tender_package_id');
    }
}
