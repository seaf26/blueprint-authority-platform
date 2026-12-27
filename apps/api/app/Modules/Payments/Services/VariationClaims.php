<?php

namespace App\Modules\Payments\Services;

use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

/**
 * What the rest of Payments needs to know about variation claims (spec 363, part 4). A variation claim is a payment claim
 * with no bill-item line: it asks for a % done of one approved variation order.
 */
final class VariationClaims
{
    /** Both approvals of spec 009 are on the variation's current version. */
    public const APPROVED = 'approvals-recorded-work-start-unverified';

    public static function is(string $claimId): bool
    {
        return DB::table('payment_ipc_claim_variation_lines')->where('claim_id', $claimId)->exists();
    }

    /**
     * The value of a variation in minor units, or null when the app would have to guess: it was typed as free text, in
     * another currency than the contract's, or with more than 2 decimals.
     */
    public static function valueMinor(string $value, string $currency, ?string $contractCurrency): ?int
    {
        $value = trim($value);
        if ($contractCurrency === null || strtoupper(trim($currency)) !== strtoupper($contractCurrency) || preg_match('/\A\d{1,12}(\.\d{1,2})?\z/', $value) !== 1) {
            return null;
        }
        $minor = BigDecimal::of($value)->multipliedBy(100)->toBigInteger()->toInt();

        return $minor > 0 ? $minor : null;
    }

    /** The % done on the latest approved certificate of this variation, in basis points. */
    public static function approvedBasisPoints(string $variationOrderId): int
    {
        return (int) DB::table('payment_ipc_claim_variation_lines as line')
            ->join('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'line.claim_id')
            ->where('line.variation_order_id', $variationOrderId)->max('line.certified_basis_points');
    }

    /** The claim of this variation that is still on its way to the Owner's approval, if there is one. */
    public static function openLine(string $variationOrderId, bool $forUpdate = false): ?object
    {
        return DB::table('payment_ipc_claim_variation_lines as line')
            ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'line.claim_id')
            ->where('line.variation_order_id', $variationOrderId)->whereNull('line.returned_at')->whereNull('instruction.id')
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())
            ->first(['line.*']);
    }
}
