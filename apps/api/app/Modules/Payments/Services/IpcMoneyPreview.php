<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Indicative money for a claim awaiting the Owner's approval (owner decision 2026-12-01): each line's certified quantity
 * times the contract unit rate, less the contract retention. It is a read-only help for the Owner approval form; the
 * approved payable amount is still the Owner's recorded decision with its evidence.
 */
final readonly class IpcMoneyPreview
{
    public function __construct(private ListPendingOwnerIpcClaims $pending) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $claimId): array
    {
        $result = $this->pending->execute($user, $contractId);
        if ($result['status'] !== 'ok') {
            return ['status' => $result['status']];
        }
        $claim = collect($result['items'] ?? [])->firstWhere('claimId', $claimId);
        if (! is_array($claim)) {
            return ['status' => 'not-found'];
        }
        $contract = DB::table('contracts')->where('id', $contractId)->first(['currency', 'retention_basis_points', 'payment_period_days']);
        if ($contract === null) {
            return ['status' => 'not-found'];
        }
        $rates = DB::table('contract_work_items')->whereIn('id', array_column($claim['lines'], 'workItemId'))->pluck('unit_rate_minor', 'id');
        $lines = array_map(static fn (array $line): array => [
            'work_item_id' => (string) $line['workItemId'],
            // The QS line decision is the certified quantity; an undecided line falls back to the submitted quantity.
            'quantity' => (string) ($line['qsLineDecision']['certifiedQuantity'] ?? $line['submittedQuantity']),
            'unit_rate_minor' => isset($rates[$line['workItemId']]) ? (int) $rates[$line['workItemId']] : null,
        ], $claim['lines']);

        $periodDays = $contract->payment_period_days === null ? null : (int) $contract->payment_period_days;

        return ['status' => 'ok', 'data' => [
            'claim_id' => $claimId,
            ...self::calculate($lines, $contract->currency, (int) $contract->retention_basis_points),
            'payment_period_days' => $periodDays,
            'payment_due_date' => self::dueDate(is_string($claim['reCertifiedAt'] ?? null) ? $claim['reCertifiedAt'] : null, $periodDays),
        ]];
    }

    /** The payment is due the contract's payment period after the Resident Engineer certified the claim (owner decision 2026-12-01). */
    public static function dueDate(?string $reCertifiedAt, ?int $paymentPeriodDays): ?string
    {
        if ($reCertifiedAt === null || $paymentPeriodDays === null) {
            return null;
        }

        return CarbonImmutable::parse($reCertifiedAt, 'UTC')->utc()->addDays($paymentPeriodDays)->toDateString();
    }

    /**
     * @param  list<array{work_item_id:string,quantity:string,unit_rate_minor:?int}>  $lines
     * @return array{currency:?string,retention_basis_points:int,gross_minor:int,retention_minor:int,net_minor:int,complete:bool,lines:list<array<string,mixed>>}
     */
    public static function calculate(array $lines, ?string $currency, int $retentionBasisPoints): array
    {
        $gross = 0;
        $complete = $currency !== null && $lines !== [];
        $presented = [];
        foreach ($lines as $line) {
            $amount = $line['unit_rate_minor'] === null ? null : Money::lineAmountMinor($line['quantity'], $line['unit_rate_minor']);
            $complete = $complete && $amount !== null;
            $gross += $amount ?? 0;
            $presented[] = ['work_item_id' => $line['work_item_id'], 'quantity' => $line['quantity'], 'unit_rate_minor' => $line['unit_rate_minor'], 'amount_minor' => $amount];
        }
        $retention = Money::basisPointShareMinor($gross, $retentionBasisPoints);

        return [
            'currency' => $currency, 'retention_basis_points' => $retentionBasisPoints, 'gross_minor' => $gross,
            'retention_minor' => $retention, 'net_minor' => $gross - $retention, 'complete' => $complete, 'lines' => $presented,
        ];
    }
}
