<?php

namespace App\Modules\Purchasing\Services;

/** Typed text in Purchasing: trimmed, bounded, no control characters. */
final class PurchasingText
{
    /** The clean text, null when empty and allowed to be, false when not allowed. */
    public static function clean(mixed $value, int $max, bool $required = false, bool $lines = false): string|false|null
    {
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return $required ? false : null;
        }
        if (! is_string($value) || ! mb_check_encoding($value, 'UTF-8')) {
            return false;
        }
        $value = trim($value);

        return mb_strlen($value) > $max || preg_match($lines ? '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/' : '/[\x00-\x1F\x7F]/', $value) === 1 ? false : $value;
    }

    /** The same word written with other spaces or capitals counts as the same. */
    public static function key(string $value): string
    {
        return mb_strtolower((string) preg_replace('/\s+/u', ' ', trim($value)));
    }
}
