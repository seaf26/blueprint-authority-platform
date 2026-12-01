<?php

namespace App\Modules\IdentityAccess\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $id
 * @property string $company_id
 * @property string $email
 * @property string $account_label
 * @property list<string> $capabilities
 * @property string $token_hash
 * @property string $status
 * @property string|null $invited_by_customer_account_id
 * @property CarbonImmutable $expires_at
 * @property int $record_version
 */
final class CompanyUserInvitation extends Model
{
    use HasUuids;

    protected $table = 'company_user_invitations';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'capabilities' => 'array',
            'expires_at' => 'immutable_datetime',
            'accepted_at' => 'immutable_datetime',
            'revoked_at' => 'immutable_datetime',
        ];
    }
}
