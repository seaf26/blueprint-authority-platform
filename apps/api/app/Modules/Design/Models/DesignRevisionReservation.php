<?php

namespace App\Modules\Design\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

final class DesignRevisionReservation extends Model
{
    use HasUuids;

    protected $table = 'design_revision_reservations';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['record_version' => 'integer', 'reserved_at' => 'immutable_datetime'];
    }
}
