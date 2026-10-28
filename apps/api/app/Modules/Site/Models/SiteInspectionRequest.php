<?php

namespace App\Modules\Site\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

final class SiteInspectionRequest extends Model
{
    use HasUuids;

    protected $table = 'site_inspection_requests';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';
}
