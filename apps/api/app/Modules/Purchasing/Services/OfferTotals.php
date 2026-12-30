<?php

namespace App\Modules\Purchasing\Services;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/** Sums of money on offers, in piastres and without tax (spec 364, part 5). */
final class OfferTotals
{
    /** The largest total a browser can still hold exactly. */
    public const MAX_TOTAL_MINOR = 9_000_000_000_000_000;

    /** Quantity × unit price, rounded to the piastre; null when it is too large to be real. */
    public static function amount(string $quantity, int|string $unitPriceMinor): ?int
    {
        $amount = BigDecimal::of($quantity)->multipliedBy($unitPriceMinor)->toScale(0, RoundingMode::HalfUp);

        return $amount->isGreaterThan(self::MAX_TOTAL_MINOR) ? null : $amount->toInt();
    }

    /**
     * The total of an offer with its delivery, or null while a material has no price.
     *
     * @param  array<string,string>  $quantities  line id => quantity
     * @param  array<string,int>  $prices  line id => unit price
     */
    public static function total(array $quantities, array $prices, int $deliveryMinor): ?int
    {
        $total = $deliveryMinor;
        foreach ($quantities as $lineId => $quantity) {
            $amount = isset($prices[$lineId]) ? self::amount($quantity, $prices[$lineId]) : null;
            if ($amount === null || $total + $amount > self::MAX_TOTAL_MINOR) {
                return null;
            }
            $total += $amount;
        }

        return $total;
    }
}
