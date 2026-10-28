<?php

namespace App\Modules\Design\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

final class DesignDrawingRevision extends Model
{
    use HasUuids;

    protected $table = 'design_drawing_revisions';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'evidence_ref' => 'array',
            'record_version' => 'integer',
            'business_revision' => 'integer',
            'recorded_at' => 'immutable_datetime',
            'evidence_uploaded_at' => 'immutable_datetime',
        ];
    }
}
