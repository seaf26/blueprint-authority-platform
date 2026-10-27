<?php

namespace App\Modules\Tender\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * @property string $id
 * @property string $tender_package_id
 * @property CarbonImmutable $initial_deadline
 * @property CarbonImmutable $resubmission_deadline
 * @property CarbonImmutable|null $bid_deadline
 * @property CarbonImmutable|null $opening_at
 * @property bool $bid_bond_required
 * @property string|null $bid_bond_requirement_text
 * @property list<string>|null $required_evidence_kinds
 * @property array<string, list<string>>|null $required_evidence_formats
 * @property string $configured_by_customer_account_id
 */
final class TenderPrequalificationConfiguration extends Model
{
    use HasUuids;

    public const MAX_ATTEMPTS = 2;

    /** @var list<string> */
    public const BASE_REQUIRED_EVIDENCE_KINDS = [
        'companyRegistration',
        'projectHistory',
        'employeeCount',
        'equipment',
        'financialStatements',
        'solvencyLetter',
    ];

    public const BID_BOND_EVIDENCE_KIND = 'bidBond';

    protected $table = 'tender_prequalification_configurations';

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected static function booted(): void
    {
        self::updating(static function (): never {
            throw new LogicException('Tender prequalification configuration is immutable.');
        });

        self::deleting(static function (): never {
            throw new LogicException('Tender prequalification configuration is immutable.');
        });
    }

    /** @return BelongsTo<TenderPackage, $this> */
    public function tenderPackage(): BelongsTo
    {
        return $this->belongsTo(TenderPackage::class, 'tender_package_id');
    }

    /** @return list<string> */
    public static function requiredEvidenceKindsFor(bool $bidBondRequired): array
    {
        return $bidBondRequired
            ? [...self::BASE_REQUIRED_EVIDENCE_KINDS, self::BID_BOND_EVIDENCE_KIND]
            : self::BASE_REQUIRED_EVIDENCE_KINDS;
    }

    protected function casts(): array
    {
        return [
            'initial_deadline' => 'immutable_datetime',
            'resubmission_deadline' => 'immutable_datetime',
            'bid_deadline' => 'immutable_datetime',
            'opening_at' => 'immutable_datetime',
            'bid_bond_required' => 'boolean',
            'required_evidence_kinds' => 'array',
            'required_evidence_formats' => 'array',
            'created_at' => 'immutable_datetime',
        ];
    }
}
