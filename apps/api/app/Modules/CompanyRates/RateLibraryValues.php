<?php

namespace App\Modules\CompanyRates;

/**
 * Checks and sums for a company's private unit-rate library and its price build-ups (spec 346). A rate item is one unit
 * of work (for example 1 m³ of raft concrete) made of materials, labour and equipment, each with a quantity per unit,
 * a waste percentage and a unit cost, plus the crew's normal output per day. A price build-up is a list of BOQ lines,
 * each priced from a rate item (or by hand), with overhead and profit added on top.
 */
final class RateLibraryValues
{
    public const KINDS = ['material', 'labour', 'equipment'];

    public const DISCIPLINES = ['structural', 'architectural', 'mechanical', 'electrical', 'plumbing', 'civil', 'landscape', 'general'];

    public const MAX_PARTS = 30;

    public const MAX_LINES = 500;

    private const ITEM_KEYS = ['code', 'crew', 'description', 'discipline', 'notes', 'outputPerDay', 'parts', 'unit'];

    /** Spec 359: the same item with its subcategory and both languages in place of the one description. */
    private const GROUPED_ITEM_KEYS = [
        'code', 'crew', 'defaultQuantity', 'descriptionAr', 'descriptionEn', 'discipline', 'nameAr', 'nameEn', 'notes',
        'outputPerDay', 'parts', 'subcategoryId', 'unit',
    ];

    private const PART_KEYS = ['kind', 'name', 'quantity', 'unit', 'unitCost', 'wastePct'];

    private const BUILDUP_KEYS = ['currency', 'lines', 'overheadPct', 'profitPct', 'reference', 'title'];

    private const LINE_KEYS = ['description', 'manualRate', 'quantity', 'rateItemId', 'ref', 'unit'];

    /** @return array<string,mixed>|null the tidied item, or null when anything is not allowed */
    public static function normalizeItem(mixed $input): ?array
    {
        $grouped = null;
        if (self::hasKeys($input, self::GROUPED_ITEM_KEYS)) {
            $descriptionAr = self::text($input['descriptionAr'], 300);
            $descriptionEn = self::text($input['descriptionEn'], 300);
            $nameAr = self::text($input['nameAr'], 200);
            $nameEn = self::text($input['nameEn'], 200);
            $subcategoryId = $input['subcategoryId'];
            $quantity = $input['defaultQuantity'];
            if (in_array(false, [$descriptionAr, $descriptionEn, $nameAr, $nameEn], true)
                || ($descriptionAr === null && $descriptionEn === null)
                || ($subcategoryId !== null && (! is_string($subcategoryId)
                    || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $subcategoryId) !== 1))
                || ($quantity !== null && (! self::isNumber($quantity) || $quantity < 0 || $quantity > 1_000_000_000))) {
                return null;
            }
            $grouped = [
                'subcategoryId' => $subcategoryId, 'nameAr' => $nameAr, 'nameEn' => $nameEn,
                'descriptionAr' => $descriptionAr, 'descriptionEn' => $descriptionEn,
                'defaultQuantity' => $quantity === null ? null : round((float) $quantity, 3),
            ];
            // The one-language description other features read (build-ups, output check, AI matching).
            $input['description'] = $descriptionAr ?? $descriptionEn;
        } elseif (! self::hasKeys($input, self::ITEM_KEYS)) {
            return null;
        }
        $code = is_string($input['code']) ? trim($input['code']) : '';
        if (preg_match('/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,39}$/', $code) !== 1) {
            return null;
        }
        $description = self::text($input['description'], 300, true);
        $unit = self::text($input['unit'], 20, true);
        $crew = self::text($input['crew'], 160);
        $notes = self::text($input['notes'], 2000);
        $discipline = $input['discipline'];
        if (in_array(false, [$description, $unit, $crew, $notes], true)
            || ($discipline !== null && ! in_array($discipline, self::DISCIPLINES, true))) {
            return null;
        }
        $output = $input['outputPerDay'];
        if ($output !== null && (! self::isNumber($output) || $output <= 0 || $output > 10_000_000)) {
            return null;
        }
        $parts = $input['parts'];
        if (! is_array($parts) || ! array_is_list($parts) || count($parts) > self::MAX_PARTS) {
            return null;
        }
        $clean = [];
        foreach ($parts as $part) {
            if (! self::hasKeys($part, self::PART_KEYS) || ! in_array($part['kind'], self::KINDS, true)) {
                return null;
            }
            $name = self::text($part['name'], 160, true);
            $partUnit = self::text($part['unit'], 20, true);
            if ($name === false || $partUnit === false
                || ! self::isNumber($part['quantity']) || $part['quantity'] <= 0 || $part['quantity'] > 1_000_000
                || ! self::isNumber($part['wastePct']) || $part['wastePct'] < 0 || $part['wastePct'] > 100
                || ! self::isNumber($part['unitCost']) || $part['unitCost'] < 0 || $part['unitCost'] > 1_000_000_000) {
                return null;
            }
            $clean[] = [
                'kind' => $part['kind'], 'name' => $name, 'unit' => $partUnit,
                'quantity' => round((float) $part['quantity'], 6), 'wastePct' => round((float) $part['wastePct'], 2),
                'unitCost' => round((float) $part['unitCost'], 2),
            ];
        }

        return [
            'code' => $code, 'description' => $description, 'unit' => $unit, 'discipline' => $discipline, 'crew' => $crew,
            'outputPerDay' => $output === null ? null : round((float) $output, 3), 'notes' => $notes, 'parts' => $clean,
            'grouped' => $grouped,
        ];
    }

    /**
     * Direct cost of one unit: each part's quantity, plus its waste, times its unit cost; by kind and in total.
     *
     * @param  list<array<string,mixed>>  $parts  already normalized
     * @return array{material:float,labour:float,equipment:float,total:float}
     */
    public static function cost(array $parts): array
    {
        $sums = ['material' => 0.0, 'labour' => 0.0, 'equipment' => 0.0];
        foreach ($parts as $part) {
            $sums[$part['kind']] += (float) $part['quantity'] * (1 + (float) $part['wastePct'] / 100) * (float) $part['unitCost'];
        }
        $sums = array_map(static fn (float $sum): float => round($sum, 2), $sums);

        return $sums + ['total' => round(array_sum($sums), 2)];
    }

    /** @return array<string,mixed>|null */
    public static function normalizeBuildup(mixed $input): ?array
    {
        if (! self::hasKeys($input, self::BUILDUP_KEYS)) {
            return null;
        }
        $title = self::text($input['title'], 200, true);
        $reference = self::text($input['reference'], 120);
        if ($title === false || $reference === false || ! is_string($input['currency']) || preg_match('/^[A-Z]{3}$/', $input['currency']) !== 1) {
            return null;
        }
        foreach (['overheadPct', 'profitPct'] as $key) {
            if (! self::isNumber($input[$key]) || $input[$key] < 0 || $input[$key] > 100) {
                return null;
            }
        }
        $lines = $input['lines'];
        if (! is_array($lines) || ! array_is_list($lines) || count($lines) > self::MAX_LINES) {
            return null;
        }
        $clean = [];
        foreach ($lines as $line) {
            if (! self::hasKeys($line, self::LINE_KEYS)) {
                return null;
            }
            $ref = self::text($line['ref'], 40);
            $description = self::text($line['description'], 300, true);
            $unit = self::text($line['unit'], 20);
            $itemId = $line['rateItemId'];
            $quantity = $line['quantity'];
            $manual = $line['manualRate'];
            if ($ref === false || $description === false || $unit === false
                || ($itemId !== null && (! is_string($itemId) || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $itemId) !== 1))
                || ($quantity !== null && (! self::isNumber($quantity) || $quantity < 0 || $quantity > 1_000_000_000))
                || ($manual !== null && (! self::isNumber($manual) || $manual < 0 || $manual > 1_000_000_000))) {
                return null;
            }
            $clean[] = [
                'ref' => $ref, 'description' => $description, 'unit' => $unit,
                'quantity' => $quantity === null ? null : round((float) $quantity, 3), 'rateItemId' => $itemId,
                'manualRate' => $manual === null ? null : round((float) $manual, 2),
            ];
        }

        return [
            'title' => $title, 'reference' => $reference, 'currency' => $input['currency'],
            'overheadPct' => round((float) $input['overheadPct'], 2), 'profitPct' => round((float) $input['profitPct'], 2), 'lines' => $clean,
        ];
    }

    /**
     * Prices every line: the direct cost comes from the linked rate item (as the library is now) or the hand-typed rate;
     * the unit rate adds overhead and then profit; the amount is the unit rate times the quantity.
     *
     * @param  array<string,mixed>  $buildup  already normalized
     * @param  array<string,array{code:string,unit:string,cost:array{total:float}}>  $items  the company's rate items by id
     * @return array{lines:list<array<string,mixed>>,direct:float,total:float,unpriced:int}
     */
    public static function price(array $buildup, array $items): array
    {
        $factor = (1 + (float) $buildup['overheadPct'] / 100) * (1 + (float) $buildup['profitPct'] / 100);
        $lines = [];
        $direct = 0.0;
        $total = 0.0;
        $unpriced = 0;
        foreach ($buildup['lines'] as $line) {
            $item = $line['rateItemId'] !== null ? ($items[$line['rateItemId']] ?? null) : null;
            $cost = $item !== null ? $item['cost']['total'] : $line['manualRate'];
            $unitRate = $cost === null ? null : round((float) $cost * $factor, 2);
            $amount = $unitRate === null || $line['quantity'] === null ? null : round($unitRate * (float) $line['quantity'], 2);
            if ($amount === null) {
                $unpriced++;
            } else {
                $direct += round((float) $cost * (float) $line['quantity'], 2);
                $total += $amount;
            }
            $lines[] = $line + [
                'rateItemCode' => $item['code'] ?? null,
                'rateItemMissing' => $line['rateItemId'] !== null && $item === null,
                'directCost' => $cost === null ? null : round((float) $cost, 2),
                'unitRate' => $unitRate, 'amount' => $amount,
            ];
        }

        return ['lines' => $lines, 'direct' => round($direct, 2), 'total' => round($total, 2), 'unpriced' => $unpriced];
    }

    /** @param  list<string>  $keys  sorted */
    private static function hasKeys(mixed $input, array $keys): bool
    {
        if (! is_array($input) || (array_is_list($input) && $input !== [])) {
            return false;
        }
        $given = array_keys($input);
        sort($given);

        return $given === $keys;
    }

    private static function isNumber(mixed $value): bool
    {
        return (is_int($value) || is_float($value)) && is_finite((float) $value);
    }

    private static function text(mixed $value, int $max, bool $required = false): string|null|false
    {
        if ($value === null) {
            return $required ? false : null;
        }
        if (! is_string($value) || mb_strlen($value) > $max || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1) {
            return false;
        }
        $value = trim($value);
        if ($value === '') {
            return $required ? false : null;
        }

        return $value;
    }
}
