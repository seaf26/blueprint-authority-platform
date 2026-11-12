<?php

namespace App\Modules\Projects\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** @property string|null $timezone
 * @property string|null $currency
 * @property string|null $country
 * @property list<string> $settings_source_refs
 * @property string|null $ui_locale
 */
final class Project extends Model
{
    use HasUuids;

    protected $table = 'projects';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['settings_source_refs' => 'array'];
    }
}
