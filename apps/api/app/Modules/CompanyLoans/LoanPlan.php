<?php

namespace App\Modules\CompanyLoans;

/** The arithmetic of a loan (spec 379), in piastres and months. No interest and no fee: what was paid is what comes back. */
final class LoanPlan
{
    public const MOST_MONTHS = 120;

    /** Every month but the last. Rounded up to a piastre, so the last one is never the largest. */
    public static function instalment(int $amount, int $months): int
    {
        return intdiv($amount + $months - 1, $months);
    }

    /** Whether something is left for the last month. */
    public static function fits(int $amount, int $months): bool
    {
        return $months >= 1 && $months <= self::MOST_MONTHS && $amount > self::instalment($amount, $months) * ($months - 1);
    }

    /**
     * What is still to be taken, one instalment a month until nothing is left.
     *
     * @return array<string,int> month => piastres
     */
    public static function coming(int $left, int $instalment, string $first): array
    {
        $lines = [];
        for ($month = $first; $left > 0; $month = self::after($month)) {
            $lines[$month] = min($left, $instalment);
            $left -= $lines[$month];
        }

        return $lines;
    }

    /** The most that may be taken from one month's salary, or null when the pay is needed and missing. */
    public static function most(object $rules, ?int $pay): ?int
    {
        if ($rules->most_share !== null && $pay === null) {
            return null;
        }
        $limits = [
            ...($rules->most_share === null ? [] : [intdiv($pay * (int) $rules->most_share, 10000)]),
            ...($rules->most_minor === null ? [] : [(int) $rules->most_minor]),
        ];

        return min($limits);
    }

    public static function after(string $month, int $count = 1): string
    {
        $number = (int) substr($month, 0, 4) * 12 + (int) substr($month, 5, 2) - 1 + $count;

        return sprintf('%04d-%02d', intdiv($number, 12), $number % 12 + 1);
    }

    public static function isMonth(mixed $value): bool
    {
        return is_string($value) && preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $value) === 1;
    }

    /** At most ten million pounds: more is a typing mistake. */
    public static function isAmount(mixed $value): bool
    {
        return is_int($value) && $value >= 1 && $value <= 1_000_000_000;
    }
}
