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
     * @param  int|null  $retentionClosedAtMinor  all the retention ever taken, once the rest of it has been returned: no more is taken
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function toDate(ContractPaymentRules $rules, int $contractValueMinor, int $advancePaidMinor, int $boqMinor, int $variationsMinor, ?int $retentionClosedAtMinor = null): array
    {
        $work = $boqMinor + $variationsMinor;
        $recovery = min(Money::basisPointShareMinor($work, $rules->recoveryBasisPoints), $advancePaidMinor);
        $retention = Money::basisPointShareMinor($work, $rules->retentionBasisPoints);
        if ($rules->retentionLimitBasisPoints !== null) {
            $retention = min($retention, Money::basisPointShareMinor($contractValueMinor, $rules->retentionLimitBasisPoints));
        }
        $retention = min($retention, $retentionClosedAtMinor ?? $retention);
        $net = $work - $recovery - $retention;
        $vat = 0;
        if ($rules->vat !== null) {
            $base = $work - ($rules->vat['after_recovery'] ? $recovery : 0) - ($rules->vat['after_retention'] ? $retention : 0);
            $vat = Money::basisPointShareMinor($base, $rules->vat['basis_points']);
        }
        $deductions = array_map(static fn (array $line): int => Money::basisPointShareMinor(
            $line['base'] === ContractPaymentRules::BASE_NET ? $net : $work, $line['basis_points'],
        ), $rules->deductions);

        return [
            'boq' => $boqMinor, 'variations' => $variationsMinor, 'work' => $work, 'recovery' => $recovery, 'retention' => $retention,
            'net' => $net, 'vat' => $vat, 'deductions' => $deductions, 'to_pay' => $net + $vat - array_sum($deductions),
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
