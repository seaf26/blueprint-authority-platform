<?php

namespace App\Modules\Design\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $id
 * @property string $project_id
 * @property string $consultant_company_id
 * @property string $recipient_company_id
 * @property string $created_by_customer_account_id
 * @property list<array{revision_id:string,drawing_id:string,discipline:string,revision_code:string,business_version:int,file_version_id:string,evidence_ref:array<string,mixed>}> $included_revision_snapshot
 * @property string|null $cover_letter_file_version_id
 * @property array<string,mixed>|null $cover_letter_evidence_ref
 * @property string $status
 * @property string|null $issue_number
 * @property string|null $issued_by_customer_account_id
 * @property CarbonImmutable|null $sent_at
 * @property string $create_command_id
 * @property string $create_command_fingerprint
 * @property array<string,mixed>|null $create_command_result
 * @property string|null $issue_command_id
 * @property string|null $issue_command_fingerprint
 * @property int $record_version
 * @property int $business_revision
 */
final class DesignTransmittal extends Model
{
    use HasUuids;

    protected $table = 'design_transmittals';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'included_revision_snapshot' => 'array',
            'cover_letter_evidence_ref' => 'array',
            'create_command_result' => 'array',
            'sent_at' => 'immutable_datetime',
            'record_version' => 'integer',
            'business_revision' => 'integer',
        ];
    }
}
