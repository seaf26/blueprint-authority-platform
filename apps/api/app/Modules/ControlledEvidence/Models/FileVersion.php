<?php

namespace App\Modules\ControlledEvidence\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use LogicException;

/**
 * Read-only Eloquent projection of immutable FileVersion metadata.
 *
 * @property string $id
 * @property string $file_version_id
 * @property string $file_id
 * @property string $filename
 * @property string $media_type
 * @property string $uploader_actor_id
 * @property string $uploader_company_id
 * @property CarbonImmutable $server_recorded_at
 * @property string $object_version_id
 * @property string $checksum_sha256
 * @property string $project_id
 * @property string|null $scope_company_id
 * @property string|null $scope_contract_id
 * @property string|null $scope_tender_id
 * @property string $owning_record_type
 * @property string $owning_record_id
 * @property int $owning_business_version
 * @property string $lifecycle
 * @property string|null $evidence_kind
 * @property CarbonImmutable|null $expires_at
 * @property string|null $replaces_file_version_id
 * @property array<string, mixed>|null $source_design_evidence_ref
 * @property array<string, mixed>|null $correction
 */
final class FileVersion extends Model
{
    protected $table = 'controlled_file_versions';

    protected $guarded = ['*'];

    protected $primaryKey = 'id';

    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected static function booted(): void
    {
        self::updating(static function (self $version): void {
            throw new LogicException('FileVersion metadata is immutable.');
        });

        self::deleting(static function (self $version): void {
            throw new LogicException('FileVersion metadata is immutable.');
        });
    }

    protected function casts(): array
    {
        return [
            'server_recorded_at' => 'immutable_datetime',
            'scope_company_id' => 'string',
            'scope_contract_id' => 'string',
            'scope_tender_id' => 'string',
            'owning_business_version' => 'integer',
            'correction' => 'array',
            'source_design_evidence_ref' => 'array',
            'expires_at' => 'immutable_date',
        ];
    }
}
