<?php

namespace App\Modules\Tender\BoqSheet;

/**
 * Checks and tidies a BOQ sheet sent by the page (spec 358). Quantities and provisional amounts travel as decimal
 * strings so nothing is lost to floating point. Returns null when anything is not allowed.
 */
final class BoqSheetValues
{
    public const MAX_SECTIONS = 60;

    public const MAX_LINES = 3000;

    /** @var list<string> */
    public const LINE_KINDS = ['item', 'provisional', 'rateOnly'];

    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    /** @return array{title:string,currency:string,sections:list<array<string,mixed>>}|null */
    public static function normalize(mixed $input): ?array
    {
        if (! is_array($input) || array_diff(array_keys($input), ['title', 'currency', 'sections']) !== []) {
            return null;
        }
        $title = self::text($input['title'] ?? null, 200, false);
        $currency = $input['currency'] ?? null;
        $sections = $input['sections'] ?? null;
        if ($title === null || ! is_string($currency) || ! preg_match('/^[A-Z]{3}$/', $currency)
            || ! is_array($sections) || ! array_is_list($sections) || count($sections) > self::MAX_SECTIONS) {
            return null;
        }
        $ids = [];
        $lineCount = 0;
        $out = [];
        foreach ($sections as $section) {
            if (! is_array($section) || array_diff(array_keys($section), ['id', 'title', 'lines']) !== []) {
                return null;
            }
            $id = $section['id'] ?? null;
            $sectionTitle = self::text($section['title'] ?? null, 200, false);
            $lines = $section['lines'] ?? null;
            if (! is_string($id) || ! preg_match(self::UUID, $id) || isset($ids[$id]) || $sectionTitle === null
                || ! is_array($lines) || ! array_is_list($lines)) {
                return null;
            }
            $ids[$id] = true;
            $lineCount += count($lines);
            if ($lineCount > self::MAX_LINES) {
                return null;
            }
            $outLines = [];
            foreach ($lines as $line) {
                $clean = self::line($line);
                if ($clean === null || isset($ids[$clean['id']])) {
                    return null;
                }
                $ids[$clean['id']] = true;
                $outLines[] = $clean;
            }
            $out[] = ['id' => $id, 'title' => $sectionTitle, 'lines' => $outLines];
        }

        return ['title' => $title, 'currency' => $currency, 'sections' => $out];
    }

    /** @return array{lineCount:int,sectionCount:int,provisionalTotal:string} */
    public static function summary(array $sections): array
    {
        $lines = 0;
        $provisionalMinor = 0;
        foreach ($sections as $section) {
            foreach ($section['lines'] as $line) {
                $lines++;
                if ($line['kind'] === 'provisional' && $line['amount'] !== null) {
                    [$whole, $fraction] = array_pad(explode('.', $line['amount']), 2, '');
                    $provisionalMinor += (int) $whole * 100 + (int) str_pad(substr($fraction, 0, 2), 2, '0');
                }
            }
        }

        return [
            'lineCount' => $lines,
            'sectionCount' => count($sections),
            'provisionalTotal' => intdiv($provisionalMinor, 100).'.'.str_pad((string) ($provisionalMinor % 100), 2, '0', STR_PAD_LEFT),
        ];
    }

    /** @return array{id:string,ref:string,description:string,unit:string,quantity:?string,kind:string,amount:?string}|null */
    private static function line(mixed $line): ?array
    {
        if (! is_array($line) || array_diff(array_keys($line), ['id', 'ref', 'description', 'unit', 'quantity', 'kind', 'amount']) !== []) {
            return null;
        }
        $id = $line['id'] ?? null;
        $kind = $line['kind'] ?? 'item';
        $ref = self::text($line['ref'] ?? '', 20, true);
        $description = self::text($line['description'] ?? '', 2000, true);
        $unit = self::text($line['unit'] ?? '', 20, true);
        $quantity = self::decimal($line['quantity'] ?? null, 3);
        $amount = self::decimal($line['amount'] ?? null, 2);
        if (! is_string($id) || ! preg_match(self::UUID, $id) || ! in_array($kind, self::LINE_KINDS, true)
            || $ref === null || $description === null || $unit === null || $quantity === false || $amount === false) {
            return null;
        }
        // Only a provisional sum carries a fixed amount; a rate-only line has no quantity.
        if ($kind !== 'provisional') {
            $amount = null;
        }
        if ($kind === 'rateOnly') {
            $quantity = null;
        }

        return ['id' => $id, 'ref' => $ref, 'description' => $description, 'unit' => $unit, 'quantity' => $quantity, 'kind' => $kind, 'amount' => $amount];
    }

    private static function text(mixed $value, int $max, bool $allowEmpty): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $value = trim(preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', ' ', $value) ?? '');
        if ((! $allowEmpty && $value === '') || mb_strlen($value) > $max) {
            return null;
        }

        return $value;
    }

    /** Null stays null; a non-negative decimal string (or number) with at most $places decimals; false when not allowed. */
    private static function decimal(mixed $value, int $places): string|null|false
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_int($value) || is_float($value)) {
            $value = rtrim(rtrim(number_format((float) $value, $places, '.', ''), '0'), '.');
        }
        if (! is_string($value) || ! preg_match('/^\d{1,12}(\.\d{1,'.$places.'})?$/', $value)) {
            return false;
        }
        if (str_contains($value, '.')) {
            $value = rtrim(rtrim($value, '0'), '.');
        }
        $value = ltrim($value, '0');
        if ($value === '' || $value[0] === '.') {
            $value = '0'.$value;
        }

        return $value;
    }
}
