<?php

namespace App\Modules\Contracts\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

final class ContractWorkItem extends Model
{
    use HasUuids;

    protected $table = 'contract_work_items';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';
}
