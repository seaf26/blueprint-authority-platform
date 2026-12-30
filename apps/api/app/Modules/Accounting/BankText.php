<?php

namespace App\Modules\Accounting;

/** Words that come from a bank's file (spec 384). An account number in them is cut before anything is saved. */
final class BankText
{
    private const DIGITS = ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9'];

    /**
     * Cuts every number of nine digits or more to its last four, also when it is written in groups.
     *
     * @param  array<string,true>  $known  digits that stay, because they are the reference of a payment the company recorded
     */
    public static function cut(?string $text, array $known = []): ?string
    {
        return $text === null ? null : (string) preg_replace_callback('/\d{9,}|\d{3,}(?:[ \-\/]\d{3,})+/', static function (array $found) use ($known): string {
            $digits = (string) preg_replace('/\D/', '', $found[0]);

            return strlen($digits) < 9 || isset($known[$digits]) ? $found[0] : '••••'.substr($digits, -4);
        }, strtr($text, self::DIGITS));
    }

    /** Whether the bank's words carry the number written on the recorded payment. */
    public static function carries(?string $reference, ?string $bankReference, ?string $description): bool
    {
        $wanted = self::plain($reference);
        if (strlen($wanted) < 3) {
            return false;
        }
        $words = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower(strtr($bankReference.' '.$description, self::DIGITS)), -1, PREG_SPLIT_NO_EMPTY) ?: [];

        return self::plain($bankReference) === $wanted || in_array($wanted, array_map(self::plain(...), $words), true);
    }

    private static function plain(?string $value): string
    {
        return $value === null || $value === '' ? '' : ltrim(AccountingInput::key($value), '0');
    }
}
