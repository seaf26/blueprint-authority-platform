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
        public int $version = 1,
        public ?PaymentRulesStart $start = null,
    ) {}

    /**
     * The rules of a contract as they are now, or null when it has none and keeps the way of working from before spec 363.
     * A command that waited for the contract row passes $forUpdate: rules agreed while it waited must count.
     */
    public static function forContract(string $contractId, int $retentionBasisPoints, bool $forUpdate = false): ?self
    {
        $row = DB::table('contract_payment_rules')->where('contract_id', $contractId)->orderByDesc('rules_version')
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())->first();

        return $row === null ? null : self::fromRow($row, $retentionBasisPoints);
    }

    /** The rules signed inside the contract itself, whatever was agreed later. */
    public static function signedWith(string $contractId, int $retentionBasisPoints): ?self
    {
        $row = DB::table('contract_payment_rules')->where('contract_id', $contractId)->whereNull('proposal_id')->first();

        return $row === null ? null : self::fromRow($row, $retentionBasisPoints);
    }

    private static function fromRow(object $row, int $retentionBasisPoints): self
    {
        return new self(
            (int) $row->advance_basis_points, (int) $row->recovery_basis_points, $retentionBasisPoints,
            $row->retention_limit_basis_points === null ? null : (int) $row->retention_limit_basis_points, (int) $row->completion_release_basis_points,
            $row->has_vat ? ['basis_points' => (int) $row->vat_basis_points, 'after_recovery' => (bool) $row->vat_after_recovery, 'after_retention' => (bool) $row->vat_after_retention] : null,
            self::deductionLines(json_decode((string) $row->deductions, true, 8, JSON_THROW_ON_ERROR)),
            (int) $row->rules_version, PaymentRulesStart::fromRow($row),
        );
    }

    /**
     * Rules as `toArray` gives them, back from saved JSON or a checked request.
     *
     * @param  array<string,mixed>  $rules
     */
    public static function fromArray(array $rules, int $retentionBasisPoints): self
    {
        return new self(
            (int) $rules['advance_basis_points'], (int) $rules['recovery_basis_points'], $retentionBasisPoints,
            $rules['retention_limit_basis_points'] === null ? null : (int) $rules['retention_limit_basis_points'], (int) $rules['completion_release_basis_points'],
            $rules['vat'] === null ? null : ['basis_points' => (int) $rules['vat']['basis_points'], 'after_recovery' => (bool) $rules['vat']['after_recovery'], 'after_retention' => (bool) $rules['vat']['after_retention']],
            self::deductionLines($rules['deductions']),
        );
    }

    /**
     * Saved JSON comes back with its keys in another order; this is the one order digests use.
     *
     * @param  array<int,array<string,mixed>>  $lines
     * @return list<array{name_en:string,name_ar:string,basis_points:int,base:string}>
     */
    public static function deductionLines(array $lines): array
    {
        return array_values(array_map(static fn (array $line): array => [
            'name_en' => (string) $line['name_en'], 'name_ar' => (string) $line['name_ar'], 'basis_points' => (int) $line['basis_points'], 'base' => (string) $line['base'],
        ], $lines));
    }

    /** The same rules with other deduction lines. @param list<array{name_en:string,name_ar:string,basis_points:int,base:string}> $deductions */
    public function withDeductions(array $deductions): self
    {
        return new self(
            $this->advanceBasisPoints, $this->recoveryBasisPoints, $this->retentionBasisPoints, $this->retentionLimitBasisPoints,
            $this->completionReleaseBasisPoints, $this->vat, $deductions, $this->version, $this->start,
        );
    }

    /** How the rules are saved in contract_payment_rules. @return array<string,mixed> */
    public function columns(): array
    {
        return [
            'advance_basis_points' => $this->advanceBasisPoints, 'recovery_basis_points' => $this->recoveryBasisPoints,
            'retention_limit_basis_points' => $this->retentionLimitBasisPoints, 'completion_release_basis_points' => $this->completionReleaseBasisPoints,
            'has_vat' => $this->vat !== null, 'vat_basis_points' => $this->vat['basis_points'] ?? null,
            'vat_after_recovery' => $this->vat['after_recovery'] ?? null, 'vat_after_retention' => $this->vat['after_retention'] ?? null,
            'deductions' => json_encode($this->deductions, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ];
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
