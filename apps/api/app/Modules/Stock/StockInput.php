<?php

namespace App\Modules\Stock;

use Illuminate\Support\Carbon;

/** Small checks shared by the stock commands. Every command takes exactly the keys it knows. */
final class StockInput
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    /** @param  list<string>  $keys */
    public static function has(mixed $input, array $keys): bool
    {
        return is_array($input) && array_diff($keys, array_keys($input)) === [] && count($input) === count($keys);
    }

    /**
     * Takes out one key that an older page or a phone's kept work does not send, so both shapes are accepted.
     *
     * @return array{0:mixed,1:mixed} the rest, and the value or null
     */
    public static function without(mixed $input, string $key): array
    {
        if (! is_array($input)) {
            return [$input, null];
        }
        $value = $input[$key] ?? null;
        unset($input[$key]);

        return [$input, $value];
    }

    public static function uuid(mixed $value): bool
    {
        return is_string($value) && preg_match(self::UUID, $value) === 1;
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

    /** The phone's "saved on site at", for information only. A phone with a wrong clock still files its work: as now. */
    public static function savedAt(mixed $value): Carbon|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/', $value) !== 1) {
            return false;
        }
        try {
            $at = Carbon::parse($value);
        } catch (\Throwable) {
            return false;
        }

        return $at->gt(now()->addMinutes(10)) || $at->lt(now()->subDays(8)) ? now() : $at;
    }
}
