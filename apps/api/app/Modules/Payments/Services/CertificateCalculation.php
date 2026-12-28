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
        $rules = $contract === null ? null : ContractPaymentRules::forContract($contractId, (int) $contract->retention_basis_points, $forUpdate);
        if ($rules === null) {
            return null;
        }
        $latest = DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->orderByDesc('certificate_number')
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())->first();
        $previous = $latest === null ? null : json_decode((string) $latest->calculation, true, 32, JSON_THROW_ON_ERROR);
        $previousLines = $previous === null ? [] : ContractPaymentRules::deductionLines($previous['rules']['deductions']);
        // A deduction that newer rules no longer have keeps its line at 0%, so what was taken for it still shows.
        $rules = $rules->withDeductions([...$rules->deductions, ...array_map(
            static fn (array $line): array => [...$line, 'basis_points' => 0], self::missingFrom($rules->deductions, $previousLines),
        )]);
        $previousFigures = $previous === null ? null : self::aligned(self::figures($previous['to_date']), $previousLines, $rules->deductions);

        [$lines, $priced] = $this->lines($claim, $previous['lines'] ?? []);
        $variationLines = $this->variationLines($claim, $previous['variation_lines'] ?? []);
        $contractValue = ContractDraftAdministration::contentDigest($contract)['contract_value_minor'];
        $advanceDue = Money::basisPointShareMinor($contractValue, $rules->advanceBasisPoints);
        $start = $rules->start;
        $advancePaid = $advanceDue === 0 && $start === null ? 0 : $this->advance->paidMinor($contractId);
        $retentionClosedAt = RetentionRelease::closedAtMinor($contractId, $forUpdate);
        $toDate = CertificateMoney::toDate($rules, $contractValue, $advancePaid,
            array_sum(array_column($lines, 'amount_to_date_minor')), array_sum(array_column($variationLines, 'amount_to_date_minor')), $retentionClosedAt,
            $this->atStart($contractId, $rules));
        $calculation = [
            'certificate_number' => ($latest === null ? 0 : (int) $latest->certificate_number) + 1,
            'currency' => $contract->currency === null ? null : (string) $contract->currency,
            'rules_version' => $rules->version,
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
            ...($start?->figures() === null ? [] : ['starting_figures' => $start->figures()]),
        ];
        $digest = hash('sha256', json_encode([(string) $claim->id, (int) $claim->business_version, $calculation], JSON_THROW_ON_ERROR));
        $blocked = match (true) {
            ! $priced || ($lines === [] && $variationLines === []) || $calculation['currency'] === null => self::BLOCKED_PRICES,
            $advancePaid < $advanceDue => self::BLOCKED_ADVANCE,
            default => null,
        };

        return [...$calculation, 'digest' => $digest, 'blocked_reason' => $blocked];
    }

    /**
     * Certificates approved the way it worked before the payment rules: how many, and what their certified quantities come to
     * at the contract rates. It helps the person who prepares the starting figures; nothing is filled in from it.
     *
     * @return array{certificates:int,work_minor:int}
     */
    public function approvedBeforeRules(string $contractId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->join('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'claim.id')
            ->leftJoin('payment_certificate_calculations as certificate', 'certificate.instruction_id', '=', 'instruction.id')
            ->where('claim.contract_id', $contractId)->whereNull('certificate.id')->orderBy('instruction.issued_at')->orderBy('claim.id')->get(['claim.id']);
        $lines = [];
        foreach ($claims as $claim) {
            [$lines] = $this->lines($claim, $lines);
        }

        return ['certificates' => $claims->count(), 'work_minor' => array_sum(array_column($lines, 'amount_to_date_minor'))];
    }

    /**
     * What the certificates had reached when the current rules started, on the deduction lines used now.
     *
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}|null
     */
    private function atStart(string $contractId, ContractPaymentRules $rules): ?array
    {
        $number = $rules->start->afterCertificateNumber ?? 0;
        if ($number === 0) {
            return null;
        }
        $saved = json_decode((string) DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->where('certificate_number', $number)->value('calculation'), true, 32, JSON_THROW_ON_ERROR);

        return self::aligned(self::figures($saved['to_date']), ContractPaymentRules::deductionLines($saved['rules']['deductions']), $rules->deductions);
    }

    /**
     * Two deductions are the same when they have the same names; a second one of that name is the second again.
     *
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $lines
     * @return list<string>
     */
    private static function keys(array $lines): array
    {
        $seen = [];
        $keys = [];
        foreach ($lines as $line) {
            $name = json_encode([$line['name_en'], $line['name_ar']], JSON_THROW_ON_ERROR);
            $seen[$name] = ($seen[$name] ?? 0) + 1;
            $keys[] = $name.$seen[$name];
        }

        return $keys;
    }

    /**
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $current
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $earlier
     * @return list<array{name_en:string,name_ar:string,basis_points:int,base:string}>
     */
    private static function missingFrom(array $current, array $earlier): array
    {
        $kept = self::keys($current);
        $keys = self::keys($earlier);

        return array_values(array_filter($earlier, static fn (array $line, int $index): bool => ! in_array($keys[$index], $kept, true), ARRAY_FILTER_USE_BOTH));
    }

    /**
     * Saved figures with their deductions put on the lines used now.
     *
     * @param  array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}  $figures
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $from
     * @param  list<array{name_en:string,name_ar:string,basis_points:int,base:string}>  $to
     * @return array{boq:int,variations:int,work:int,recovery:int,retention:int,net:int,vat:int,deductions:list<int>,to_pay:int}
     */
    private static function aligned(array $figures, array $from, array $to): array
    {
        $amounts = [];
        foreach (self::keys($from) as $index => $key) {
            $amounts[$key] = $figures['deductions'][$index] ?? 0;
        }

        return [...$figures, 'deductions' => array_map(static fn (string $key): int => $amounts[$key] ?? 0, self::keys($to))];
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
