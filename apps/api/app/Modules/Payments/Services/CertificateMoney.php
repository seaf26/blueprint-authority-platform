<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Support\Money;

/**
 * The money on a payment certificate (spec 363, section 4). Everything is worked out to date and the previous approved
 * certificate is taken off afterwards, so the advance, the retention limit and the rounding always agree over the whole
 * contract. All amounts are whole minor units. `apps/web/src/lib/certificate-money.mjs` does the same sum for the live
 * example in the contract draft; both are held to `contracts/fixtures/certificate-money.fixture.json`.
 */
final class CertificateMoney
{
    /**
     * Rules agreed after the contract was signed (section 7) apply to the work after they started: what the certificates had
     * reached by then ($atStart) stays as it is, and the advance and the retention limit also count the starting figures.
     *
     * @param  int|null  $retentionClosedAtMinor  all the retention ever taken, once the rest of it has been returned: no more is taken
     * @param  array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}|null  $atStart
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function toDate(ContractPaymentRules $rules, int $contractValueMinor, int $advancePaidMinor, int $boqMinor, int $variationsMinor, ?int $retentionClosedAtMinor = null, ?array $atStart = null): array
    {
        $work = $boqMinor + $variationsMinor - ($atStart['work'] ?? 0);
        $recoveredBefore = ($rules->start->advanceRecoveredMinor ?? 0) + ($atStart['recovery'] ?? 0);
        $heldBefore = ($rules->start->retentionHeldMinor ?? 0) + ($atStart['retention'] ?? 0);
        $recovery = min(Money::basisPointShareMinor($work, $rules->recoveryBasisPoints), max(0, $advancePaidMinor - $recoveredBefore));
        $retention = Money::basisPointShareMinor($work, $rules->retentionBasisPoints);
        if ($rules->retentionLimitBasisPoints !== null) {
            $retention = min($retention, max(0, Money::basisPointShareMinor($contractValueMinor, $rules->retentionLimitBasisPoints) - $heldBefore));
        }
        if ($retentionClosedAtMinor !== null) {
            $retention = min($retention, max(0, $retentionClosedAtMinor - $heldBefore));
        }
        $net = $work - $recovery - $retention;
        $vat = 0;
        if ($rules->vat !== null) {
            $base = $work - ($rules->vat['after_recovery'] ? $recovery : 0) - ($rules->vat['after_retention'] ? $retention : 0);
            $vat = Money::basisPointShareMinor($base, $rules->vat['basis_points']);
        }
        $deductions = array_map(static fn (array $line): int => Money::basisPointShareMinor(
            $line['base'] === ContractPaymentRules::BASE_NET ? $net : $work, $line['basis_points'],
        ), $rules->deductions);

        $since = ['recovery' => $recovery, 'retention' => $retention, 'net' => $net, 'vat' => $vat, 'to_pay' => $net + $vat - array_sum($deductions)];

        return [
            'boq' => $boqMinor, 'variations' => $variationsMinor, 'work' => $boqMinor + $variationsMinor, 'recovery' => $since['recovery'] + ($atStart['recovery'] ?? 0),
            'retention' => $since['retention'] + ($atStart['retention'] ?? 0), 'net' => $since['net'] + ($atStart['net'] ?? 0), 'vat' => $since['vat'] + ($atStart['vat'] ?? 0),
            'deductions' => array_map(static fn (int $amount, int $index): int => $amount + ($atStart['deductions'][$index] ?? 0), $deductions, array_keys($deductions)),
            'to_pay' => $since['to_pay'] + ($atStart['to_pay'] ?? 0),
        ];
    }

    /**
     * This certificate: each line to date less the same line on the previous approved certificate.
     *
     * @param  array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}  $toDate
     * @param  array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}|null  $previous
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function thisCertificate(array $toDate, ?array $previous): array
    {
        if ($previous === null) {
            return $toDate;
        }
        $deductions = [];
        foreach ($toDate['deductions'] as $index => $amount) {
            $deductions[] = $amount - ($previous['deductions'][$index] ?? 0);
        }

        return [
            'boq' => $toDate['boq'] - $previous['boq'], 'variations' => $toDate['variations'] - $previous['variations'],
            'work' => $toDate['work'] - $previous['work'], 'recovery' => $toDate['recovery'] - $previous['recovery'],
            'retention' => $toDate['retention'] - $previous['retention'], 'net' => $toDate['net'] - $previous['net'],
            'vat' => $toDate['vat'] - $previous['vat'], 'deductions' => $deductions, 'to_pay' => $toDate['to_pay'] - $previous['to_pay'],
        ];
    }

    /**
     * The advance payment. VAT that is worked out after recovery is due here instead, and so is a deduction on what is
     * left after recovery and retention.
     *
     * @return array{amount:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function advance(ContractPaymentRules $rules, int $contractValueMinor): array
    {
        return self::outsideCertificate($rules, Money::basisPointShareMinor($contractValueMinor, $rules->advanceBasisPoints), $rules->vat['after_recovery'] ?? false);
    }

    /**
     * Retention given back. The same as for the advance: what was left out of the certificates is due now.
     *
     * @return array{amount:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function retentionRelease(ContractPaymentRules $rules, int $amountMinor): array
    {
        return self::outsideCertificate($rules, $amountMinor, $rules->vat['after_retention'] ?? false);
    }

    /** @return array{amount:int,vat:int,deductions:list<int>,to_pay:int} */
    private static function outsideCertificate(ContractPaymentRules $rules, int $amount, bool $vatDue): array
    {
        $vat = $vatDue && $rules->vat !== null ? Money::basisPointShareMinor($amount, $rules->vat['basis_points']) : 0;
        $deductions = array_map(static fn (array $line): int => $line['base'] === ContractPaymentRules::BASE_NET ? Money::basisPointShareMinor($amount, $line['basis_points']) : 0, $rules->deductions);

        return ['amount' => $amount, 'vat' => $vat, 'deductions' => $deductions, 'to_pay' => $amount + $vat - array_sum($deductions)];
    }
}
