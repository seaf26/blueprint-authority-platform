<?php

namespace App\Modules\Contracts\DTOs;

use Illuminate\Support\Facades\DB;

/**
 * The money rules both parties sign with the contract (spec 363): advance, recovery, retention, VAT and deductions.
 * Percentages are basis points (10000 = 100%). A null VAT means the parties answered "no VAT"; it is never a default.
 */
final readonly class ContractPaymentRules
{
    public const BASE_WORK = 'work';

    public const BASE_NET = 'net';

    /**
     * @param  array{basis_points:int,after_recovery:bool,after_retention:bool}|null  $vat
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $deductions
     */
    public function __construct(
        public int $advanceBasisPoints,
        public int $recoveryBasisPoints,
        public int $retentionBasisPoints,
        public ?int $retentionLimitBasisPoints,
        public int $completionReleaseBasisPoints,
        public ?array $vat,
        public array $deductions,
    ) {}

    /** The rules of a contract, or null when it has none and keeps the way of working from before spec 363. */
    public static function forContract(string $contractId, int $retentionBasisPoints): ?self
    {
        $row = DB::table('contract_payment_rules')->where('contract_id', $contractId)->orderByDesc('rules_version')->first();
        if ($row === null) {
            return null;
        }
        $deductions = array_map(static fn (array $line): array => [
            'name_en' => (string) $line['name_en'], 'name_ar' => (string) $line['name_ar'], 'basis_points' => (int) $line['basis_points'], 'base' => (string) $line['base'],
        ], json_decode((string) $row->deductions, true, 8, JSON_THROW_ON_ERROR));

        return new self(
            (int) $row->advance_basis_points, (int) $row->recovery_basis_points, $retentionBasisPoints,
            $row->retention_limit_basis_points === null ? null : (int) $row->retention_limit_basis_points, (int) $row->completion_release_basis_points,
            $row->has_vat ? ['basis_points' => (int) $row->vat_basis_points, 'after_recovery' => (bool) $row->vat_after_recovery, 'after_retention' => (bool) $row->vat_after_retention] : null,
            array_values($deductions),
        );
    }

    /** Recovery, retention and deductions together may not take more than the value of work, or a certificate would go below zero. */
    public function takesMoreThanTheWork(): bool
    {
        return $this->recoveryBasisPoints + $this->retentionBasisPoints + array_sum(array_column($this->deductions, 'basis_points')) > 10000;
    }

    /**
     * The rules as shown and signed. Retention is left out: it is one of the commercial terms, which are signed as well.
     *
     * @return array<string,mixed>
     */
    public function toArray(): array
    {
        return [
            'advance_basis_points' => $this->advanceBasisPoints, 'recovery_basis_points' => $this->recoveryBasisPoints,
            'retention_limit_basis_points' => $this->retentionLimitBasisPoints, 'completion_release_basis_points' => $this->completionReleaseBasisPoints,
            'vat' => $this->vat, 'deductions' => $this->deductions,
        ];
    }
}
