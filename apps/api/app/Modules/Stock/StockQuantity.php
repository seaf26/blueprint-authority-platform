<?php

namespace App\Modules\Stock;

/** Quantities are counted in thousandths of a unit (whole numbers), so adding and taking away never rounds. */
final class StockQuantity
{
    private const LIMIT = 1_000_000_000;

    /** Null when it is not a number from 0 up to the limit with at most three decimals. */
    public static function parse(mixed $value): ?int
    {
        if (! is_int($value) && ! is_float($value) || ! is_finite((float) $value) || $value < 0 || $value > self::LIMIT) {
            return null;
        }
        $thousandths = (int) round($value * 1000);

        return abs($value * 1000 - $thousandths) < 0.0001 ? $thousandths : null;
    }

    /** From a DECIMAL(18,3) column. */
    public static function stored(mixed $value): int
    {
        return (int) round((float) $value * 1000);
    }

    public static function decimal(int $thousandths): string
    {
        return ($thousandths < 0 ? '-' : '').intdiv(abs($thousandths), 1000).'.'.str_pad((string) (abs($thousandths) % 1000), 3, '0', STR_PAD_LEFT);
    }

    public static function number(mixed $stored): ?float
    {
        return $stored === null ? null : self::stored($stored) / 1000;
    }
}
