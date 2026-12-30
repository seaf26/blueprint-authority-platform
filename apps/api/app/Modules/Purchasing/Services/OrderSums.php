<?php

namespace App\Modules\Purchasing\Services;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/**
 * An order's sums in piastres (spec 382). A VAT rate is only ever one the company typed itself: without it there is no
 * VAT amount and no total with VAT, just the total before tax.
 */
final class OrderSums
{
    /**
     * @param  list<array{quantity:string,unitPriceMinor:int}>  $lines
     * @return array{materialsMinor:int,totalMinor:int}|null null when it is too large to be real
     */
    public static function total(array $lines, int $deliveryMinor): ?array
    {
        $materials = 0;
        foreach ($lines as $line) {
            $amount = OfferTotals::amount($line['quantity'], $line['unitPriceMinor']);
            if ($amount === null || $materials + $amount + $deliveryMinor > OfferTotals::MAX_TOTAL_MINOR) {
                return null;
            }
            $materials += $amount;
        }

        return ['materialsMinor' => $materials, 'totalMinor' => $materials + $deliveryMinor];
    }

    /** @return array{materialsPercent:?string,deliveryPercent:?string,amountMinor:?int,totalMinor:?int} */
    public static function vat(int $materialsMinor, int $deliveryMinor, ?string $materialsPercent, ?string $deliveryPercent): array
    {
        $known = ($materialsMinor === 0 || $materialsPercent !== null) && ($deliveryMinor === 0 || $deliveryPercent !== null);
        $amount = $known ? self::part($materialsMinor, $materialsPercent) + self::part($deliveryMinor, $deliveryPercent) : null;

        return [
            'materialsPercent' => $materialsPercent, 'deliveryPercent' => $deliveryPercent,
            'amountMinor' => $amount, 'totalMinor' => $amount === null ? null : $materialsMinor + $deliveryMinor + $amount,
        ];
    }

    /** "14.00" from the database reads "14"; null stays null. */
    public static function percent(mixed $stored): ?string
    {
        if ($stored === null) {
            return null;
        }
        $text = (string) $stored;

        return str_contains($text, '.') ? rtrim(rtrim($text, '0'), '.') : $text;
    }

    /** What the company typed: null for "not set yet", false when it is not a percentage from 0 to 100. */
    public static function typedPercent(mixed $value): string|false|null
    {
        if ($value === null) {
            return null;
        }

        return is_string($value) && preg_match('/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/', $value) === 1 ? $value : false;
    }

    private static function part(int $minor, ?string $percent): int
    {
        return $percent === null ? 0 : BigDecimal::of($minor)->multipliedBy($percent)->dividedBy(100, 0, RoundingMode::HalfUp)->toInt();
    }
}
