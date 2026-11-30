<?php

namespace App\Support;

/**
 * Compares JSON-shaped values the way MySQL stores them.
 *
 * MySQL JSON columns return object keys in their own canonical order (shorter keys
 * first), so a value read back from the database is not `===` to the array that was
 * written. Object key order is ignored here; list order stays significant.
 */
final class Json
{
    public static function sameValue(mixed $left, mixed $right): bool
    {
        return self::canonical($left) === self::canonical($right);
    }

    private static function canonical(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        foreach ($value as $key => $item) {
            $value[$key] = self::canonical($item);
        }
        if (! array_is_list($value)) {
            ksort($value, SORT_STRING);
        }

        return $value;
    }
}
