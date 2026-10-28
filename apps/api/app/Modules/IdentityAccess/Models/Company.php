<?php

namespace App\Modules\IdentityAccess\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** @property list<string> $company_types */
final class Company extends Model
{
    use HasUuids;

    protected $table = 'companies';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['company_types' => 'array'];
    }

    /** @return HasMany<CustomerAccount, $this> */
    public function customerAccounts(): HasMany
    {
        return $this->hasMany(CustomerAccount::class);
    }
}
