<?php

namespace App\Modules\Contracts\DTOs;

use Illuminate\Support\Facades\DB;

/**
 * Where a contract stood when both parties agreed payment rules after it was signed (spec 363, section 7). The percentages
 * apply to work after this point; the advance and the retention limit count these figures too.
 */
final readonly class PaymentRulesStart
{
    /**
     * The four amounts are what happened outside the certificates of this app's payment rules, as both parties confirmed.
     * Certificates up to $afterCertificateNumber were worked out by earlier rules.
     */
    public function __construct(
        public int $workMinor = 0,
        public int $advancePaidMinor = 0,
        public int $advanceRecoveredMinor = 0,
        public int $retentionHeldMinor = 0,
        public int $afterCertificateNumber = 0,
    ) {}

    /** Null when the contract has no rules, or the ones it was signed with. */
    public static function forContract(string $contractId): ?self
    {
        $row = DB::table('contract_payment_rules')->where('contract_id', $contractId)->orderByDesc('rules_version')->first();

        return $row === null ? null : self::fromRow($row);
    }

    public static function fromRow(object $row): ?self
    {
        return $row->proposal_id === null ? null : new self(
            (int) $row->start_work_minor, (int) $row->start_advance_paid_minor, (int) $row->start_advance_recovered_minor,
            (int) $row->start_retention_held_minor, (int) $row->after_certificate_number,
        );
    }

    /** @return array{work_minor:int,advance_paid_minor:int,advance_recovered_minor:int,retention_held_minor:int}|null null when nothing had happened yet */
    public function figures(): ?array
    {
        $figures = [
            'work_minor' => $this->workMinor, 'advance_paid_minor' => $this->advancePaidMinor,
            'advance_recovered_minor' => $this->advanceRecoveredMinor, 'retention_held_minor' => $this->retentionHeldMinor,
        ];

        return array_sum($figures) === 0 ? null : $figures;
    }
}
