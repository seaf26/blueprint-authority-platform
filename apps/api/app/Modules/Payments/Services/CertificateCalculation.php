<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use App\Modules\Payments\Contracts\AdvancePaymentReader;
use App\Support\Money;
use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

/**
 * Works out the next payment certificate of a contract from one certified claim (spec 363, sections 4 and 5). Quantities
 * are added up per bill item over the approved certificates, priced, and the previous certificate is taken off afterwards.
 */
final readonly class CertificateCalculation
{
    public const BLOCKED_ADVANCE = 'advance-unpaid';

    public const BLOCKED_PRICES = 'prices-missing';

    public function __construct(private AdvancePaymentReader $advance) {}

    /**
     * The certificate this claim would become now, or null when the contract has no payment rules.
     *
     * With $forUpdate the approved certificates are read as they are at this moment, not as they were when the
     * transaction started: another approval may have been saved while this one waited for the contract row.
     *
     * @return array<string,mixed>|null
     */
    public function forClaim(string $contractId, object $claim, bool $forUpdate = false): ?array
    {
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        $rules = $contract === null ? null : ContractPaymentRules::forContract($contractId, (int) $contract->retention_basis_points);
        if ($rules === null) {
            return null;
        }
        $latest = DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->orderByDesc('certificate_number')
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())->first();
        $previous = $latest === null ? null : json_decode((string) $latest->calculation, true, 32, JSON_THROW_ON_ERROR);
        $previousFigures = $previous === null ? null : self::figures($previous['to_date']);

        [$lines, $priced] = $this->lines($claim, $previous['lines'] ?? []);
        $variationLines = $this->variationLines($claim, $previous['variation_lines'] ?? []);
        $contractValue = ContractDraftAdministration::contentDigest($contract)['contract_value_minor'];
        $advanceDue = Money::basisPointShareMinor($contractValue, $rules->advanceBasisPoints);
        $advancePaid = $advanceDue === 0 ? 0 : $this->advance->paidMinor($contractId);
        $retentionClosedAt = RetentionRelease::closedAtMinor($contractId, $forUpdate);
        $toDate = CertificateMoney::toDate($rules, $contractValue, $advancePaid,
            array_sum(array_column($lines, 'amount_to_date_minor')), array_sum(array_column($variationLines, 'amount_to_date_minor')), $retentionClosedAt);
        $calculation = [
            'certificate_number' => ($latest === null ? 0 : (int) $latest->certificate_number) + 1,
            'currency' => $contract->currency === null ? null : (string) $contract->currency,
            'rules_version' => (int) DB::table('contract_payment_rules')->where('contract_id', $contractId)->max('rules_version'),
            'rules' => ['retention_basis_points' => $rules->retentionBasisPoints, ...$rules->toArray()],
            'contract_value_minor' => $contractValue,
            'advance_paid_minor' => $advancePaid,
            'lines' => $lines,
            'variation_lines' => $variationLines,
            'before' => $previousFigures ?? self::zero(count($rules->deductions)),
            'this_certificate' => CertificateMoney::thisCertificate($toDate, $previousFigures),
            'to_date' => $toDate,
            // Only on certificates after the retention went back, so the ones before keep their saved form.
            ...($retentionClosedAt === null ? [] : ['retention_closed' => true]),
        ];
        $digest = hash('sha256', json_encode([(string) $claim->id, (int) $claim->business_version, $calculation], JSON_THROW_ON_ERROR));
        $blocked = match (true) {
            ! $priced || ($lines === [] && $variationLines === []) || $calculation['currency'] === null => self::BLOCKED_PRICES,
            $advancePaid < $advanceDue => self::BLOCKED_ADVANCE,
            default => null,
        };

        return [...$calculation, 'digest' => $digest, 'blocked_reason' => $blocked];
    }

    /** What the Owner has approved below (or, if negative, above) the calculated amounts of this contract so far. */
    public static function unsettledMinor(string $contractId): int
    {
        $difference = (int) DB::table('payment_certificate_calculations')->where('contract_id', $contractId)
            ->selectRaw('COALESCE(SUM(calculated_minor), 0) - CAST(COALESCE(SUM(approved_minor), 0) AS SIGNED) as difference')->value('difference');

        // Less what the Owner has since settled by a payment of its own.
        return $difference - (int) DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::SETTLEMENT)->sum('base_minor');
    }

    /**
     * @param  list<array<string,mixed>>  $previousLines
     * @return array{0:list<array<string,mixed>>,1:bool}
     */
    private function lines(object $claim, array $previousLines): array
    {
        $claimed = DB::table('payment_ipc_claim_lines as line')
            ->leftJoin('payment_ipc_claim_qs_line_decisions as qs_line', function ($join): void {
                $join->on('qs_line.claim_id', '=', 'line.claim_id')->on('qs_line.claim_line_id', '=', 'line.id');
            })
            ->where('line.claim_id', $claim->id)->orderBy('line.id')
            ->get(['line.contract_work_item_id', 'line.claimed_quantity', 'qs_line.certified_quantity']);
        // A one-line claim may have been decided on its total, without a decision on the line.
        $total = $claimed->count() === 1
            ? DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim->id)->value('certified_quantity')
            : null;
        $now = [];
        foreach ($claimed as $line) {
            $quantity = (string) ($line->certified_quantity ?? $total ?? $line->claimed_quantity);
            $item = (string) $line->contract_work_item_id;
            $now[$item] = isset($now[$item]) ? $now[$item]->plus($quantity) : BigDecimal::of($quantity);
        }
        $before = array_column($previousLines, null, 'work_item_id');
        $items = DB::table('contract_work_items')->whereIn('id', array_keys($now + $before))->orderBy('item_code')->orderBy('id')
            ->get(['id', 'item_code', 'description', 'unit', 'unit_rate_minor']);
        $priced = true;
        $lines = [];
        foreach ($items as $item) {
            $id = (string) $item->id;
            $quantityBefore = BigDecimal::of((string) ($before[$id]['quantity_to_date'] ?? '0'));
            $quantityNow = $now[$id] ?? BigDecimal::zero();
            $quantityToDate = $quantityBefore->plus($quantityNow);
            $priced = $priced && $item->unit_rate_minor !== null;
            $rate = (int) $item->unit_rate_minor;
            $amountBefore = (int) ($before[$id]['amount_to_date_minor'] ?? 0);
            $amountToDate = Money::lineAmountMinor((string) $quantityToDate, $rate);
            $lines[] = [
                'work_item_id' => $id, 'item_code' => (string) $item->item_code, 'description' => (string) $item->description,
                'unit' => (string) $item->unit, 'unit_rate_minor' => $rate,
                'quantity_before' => self::plain($quantityBefore), 'quantity_this' => self::plain($quantityNow), 'quantity_to_date' => self::plain($quantityToDate),
                'amount_before_minor' => $amountBefore, 'amount_this_minor' => $amountToDate - $amountBefore, 'amount_to_date_minor' => $amountToDate,
            ];
        }

        return [$lines, $priced];
    }

    /**
     * Each variation that has been on a certificate, or is on this claim: its approved value times the % certified to date.
     *
     * @param  list<array<string,mixed>>  $previousLines
     * @return list<array<string,mixed>>
     */
    private function variationLines(object $claim, array $previousLines): array
    {
        $lines = array_column($previousLines, null, 'variation_order_id');
        foreach ($lines as &$line) {
            $line = [...$line, 'basis_points_before' => $line['basis_points_to_date'], 'amount_before_minor' => $line['amount_to_date_minor'], 'amount_this_minor' => 0];
        }
        unset($line);
        $now = DB::table('payment_ipc_claim_variation_lines as line')
            ->join('payment_variation_order_versions as version', function ($join): void {
                $join->on('version.variation_order_id', '=', 'line.variation_order_id')->on('version.business_version', '=', 'line.variation_business_version');
            })
            ->where('line.claim_id', $claim->id)->whereNotNull('line.certified_basis_points')
            ->first(['line.variation_order_id', 'line.value_minor', 'line.certified_basis_points', 'version.work_item_code', 'version.changed_scope']);
        if ($now !== null) {
            $id = (string) $now->variation_order_id;
            $before = (int) ($lines[$id]['amount_before_minor'] ?? 0);
            $amount = Money::basisPointShareMinor((int) $now->value_minor, (int) $now->certified_basis_points);
            $lines[$id] = [
                'variation_order_id' => $id, 'item_code' => (string) $now->work_item_code, 'description' => (string) $now->changed_scope,
                'value_minor' => (int) $now->value_minor, 'basis_points_before' => (int) ($lines[$id]['basis_points_before'] ?? 0),
                'basis_points_to_date' => (int) $now->certified_basis_points, 'amount_before_minor' => $before,
                'amount_this_minor' => $amount - $before, 'amount_to_date_minor' => $amount,
            ];
        }
        ksort($lines);

        // One order of keys whether the line is new or came back from saved JSON: the digest depends on it.
        return array_map(static fn (array $line): array => [
            'variation_order_id' => (string) $line['variation_order_id'], 'item_code' => (string) $line['item_code'], 'description' => (string) $line['description'],
            'value_minor' => (int) $line['value_minor'], 'basis_points_before' => (int) $line['basis_points_before'],
            'basis_points_to_date' => (int) $line['basis_points_to_date'], 'amount_before_minor' => (int) $line['amount_before_minor'],
            'amount_this_minor' => (int) $line['amount_this_minor'], 'amount_to_date_minor' => (int) $line['amount_to_date_minor'],
        ], array_values($lines));
    }

    private static function plain(BigDecimal $quantity): string
    {
        $text = (string) $quantity;

        return str_contains($text, '.') ? rtrim(rtrim($text, '0'), '.') : $text;
    }

    /**
     * Saved JSON comes back with its keys in another order; put them in the one order the digest uses.
     *
     * @param  array<string,mixed>  $saved
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}
     */
    public static function figures(array $saved): array
    {
        return [
            'boq' => (int) $saved['boq'], 'variations' => (int) $saved['variations'], 'work' => (int) $saved['work'], 'recovery' => (int) $saved['recovery'],
            'retention' => (int) $saved['retention'], 'net' => (int) $saved['net'], 'vat' => (int) $saved['vat'],
            'deductions' => array_map(intval(...), array_values($saved['deductions'])), 'to_pay' => (int) $saved['to_pay'],
        ];
    }

    /** @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int} */
    private static function zero(int $deductions): array
    {
        return [
            'boq' => 0, 'variations' => 0, 'work' => 0, 'recovery' => 0, 'retention' => 0, 'net' => 0, 'vat' => 0,
            'deductions' => array_fill(0, $deductions, 0), 'to_pay' => 0,
        ];
    }
}
