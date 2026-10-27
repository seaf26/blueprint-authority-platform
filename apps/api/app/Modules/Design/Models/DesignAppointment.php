<?php

namespace App\Modules\Design\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** @property list<string> $authorised_role_ids */
final class DesignAppointment extends Model
{
    use HasUuids;

    protected $table = 'design_appointments';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'effective_from' => 'immutable_datetime',
            'effective_until' => 'immutable_datetime',
            'authorised_role_ids' => 'array',
        ];
    }
}
