<?php

namespace App\Support;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/** Exact money arithmetic in integer minor units (no floating point). */
final class Money
{
    /** Quantity (decimal string) times unit rate (minor units), half-up to a whole minor unit. */
    public static function lineAmountMinor(string $quantity, int $unitRateMinor): int
    {
        return BigDecimal::of($quantity)->multipliedBy($unitRateMinor)->toScale(0, RoundingMode::HalfUp)->toInt();
    }

    /** A basis-point share of an amount (10000 bp = 100%), half-up to a whole minor unit. */
    public static function basisPointShareMinor(int $amountMinor, int $basisPoints): int
    {
        return BigDecimal::of($amountMinor)->multipliedBy($basisPoints)->dividedBy(10000, 0, RoundingMode::HalfUp)->toInt();
    }
}
