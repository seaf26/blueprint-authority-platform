<?php

namespace App\Modules\Contracts\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** @property array<string, mixed> $accepted_loa_ref
 * @property array<string, mixed>|null $required_handover_ref
 */
final class Contract extends Model
{
    use HasUuids;

    protected $table = 'contracts';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'accepted_loa_ref' => 'array',
            'required_handover_ref' => 'array',
        ];
    }
}
