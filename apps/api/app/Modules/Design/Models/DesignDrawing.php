<?php

namespace App\Modules\Design\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** @property string $id */
final class DesignDrawing extends Model
{
    use HasUuids;

    protected $table = 'design_drawings';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'registered_at' => 'immutable_datetime',
            'removal_requested_at' => 'immutable_datetime',
            'removed_at' => 'immutable_datetime',
            'record_version' => 'integer',
            'business_revision' => 'integer',
        ];
    }
}
