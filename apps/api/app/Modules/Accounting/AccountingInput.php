<?php

namespace App\Modules\Accounting;

use Carbon\CarbonImmutable;

/** Small checks shared by the accounting commands. Every command takes exactly the keys it knows. */
final class AccountingInput
{
    /** One trillion pounds: far above any contract, far below what the browser counts exactly. */
    public const MAX_MINOR = 100_000_000_000_000;

    /** Dates on papers are read by the date in Egypt, whatever the time zone of the server. */
    public const TIME_ZONE = 'Africa/Cairo';

    /** @param  list<string>  $keys */
    public static function has(mixed $input, array $keys): bool
    {
        return is_array($input) && array_diff($keys, array_keys($input)) === [] && count($input) === count($keys);
    }

    public static function uuid(mixed $value): bool
    {
        return is_string($value) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) === 1;
    }

    /** Whole piastres, never a decimal. */
    public static function minor(mixed $value, int $least = 0): bool
    {
        return is_int($value) && $value >= $least && $value <= self::MAX_MINOR;
    }

    /** Trimmed text, null when empty, false when it is not text or too long. */
    public static function text(mixed $value, int $max): string|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value)) {
            return false;
        }
        $clean = trim((string) preg_replace('/\s+/u', ' ', $value));

        return mb_strlen($clean) > $max ? false : ($clean === '' ? null : $clean);
    }

    public static function date(mixed $value): ?string
    {
        if (! is_string($value) || preg_match('/^(20\d{2})-(\d{2})-(\d{2})$/', $value, $part) !== 1) {
            return null;
        }

        return checkdate((int) $part[2], (int) $part[3], (int) $part[1]) ? $value : null;
    }

    /** A date that has already come. */
    public static function pastDate(mixed $value): ?string
    {
        $date = self::date($value);

        return $date !== null && $date <= self::today() ? $date : null;
    }

    public static function today(): string
    {
        return CarbonImmutable::now(self::TIME_ZONE)->toDateString();
    }

    public static function day(mixed $timestamp): string
    {
        return CarbonImmutable::parse((string) $timestamp, 'UTC')->setTimezone(self::TIME_ZONE)->toDateString();
    }

    /** The phone's "saved on site at", for information only. A phone with a wrong clock still files its work: as now. */
    public static function savedAt(mixed $value): CarbonImmutable|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/', $value) !== 1) {
            return false;
        }
        try {
            $at = CarbonImmutable::parse($value);
        } catch (\Throwable) {
            return false;
        }

        return $at->gt(now()->addMinutes(10)) || $at->lt(now()->subDays(8)) ? CarbonImmutable::now() : $at;
    }

    /** One spelling for comparing names and numbers: letters and digits only, Arabic digits as western ones. */
    public static function key(string $value): string
    {
        $western = strtr($value, array_combine(mb_str_split('٠١٢٣٤٥٦٧٨٩'), mb_str_split('0123456789')));
        $plain = strtr(mb_strtolower($western), ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ة' => 'ه', 'ى' => 'ي', 'ـ' => '']);
        $key = (string) preg_replace('/[^\p{L}\p{N}]+/u', '', $plain);

        return $key === '' ? $plain : $key;
    }
}
