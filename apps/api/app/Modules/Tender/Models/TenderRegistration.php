<?php

namespace App\Modules\Tender\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

final class TenderRegistration extends Model
{
    use HasUuids;

    protected $table = 'tender_registrations';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';
}
