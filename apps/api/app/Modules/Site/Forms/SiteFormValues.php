<?php

namespace App\Modules\Site\Forms;

/**
 * Checks and tidies the values of one part of a site form against its field definitions (see SiteFormCatalogue).
 * Unknown keys or values of the wrong shape make the whole part invalid; a missing key is the same as empty; text is
 * trimmed; table rows and checklist lines that are completely empty are dropped.
 */
final class SiteFormValues
{
    /**
     * @param  list<array<string,mixed>>  $fields
     * @return array<string,mixed>|null
     */
    public static function normalize(array $fields, mixed $input): ?array
    {
        if ($input === [] || $input === null) {
            $input = [];
        } elseif (! is_array($input) || array_is_list($input)) {
            return null;
        }
        $known = [];
        $clean = [];
        foreach ($fields as $field) {
            if ($field['kind'] === 'note') {
                continue;
            }
            $key = $field['key'];
            $known[] = $key;
            $value = self::value($field, $input[$key] ?? null);
            if ($value === false) {
                return null;
            }
            $clean[$key] = $value;
        }
        foreach (array_keys($input) as $key) {
            if (! in_array($key, $known, true)) {
                return null;
            }
        }

        return $clean;
    }

    /**
     * Keys of required fields that are still empty.
     *
     * @param  list<array<string,mixed>>  $fields
     * @param  array<string,mixed>  $values
     * @return list<string>
     */
    public static function missingRequired(array $fields, array $values): array
    {
        $missing = [];
        foreach ($fields as $field) {
            if (($field['required'] ?? false) !== true) {
                continue;
            }
            $value = $values[$field['key']] ?? null;
            if ($value === null || $value === []) {
                $missing[] = $field['key'];
            }
        }

        return $missing;
    }

    /** @param  array<string,mixed>  $field */
    private static function value(array $field, mixed $value): mixed
    {
        return match ($field['kind']) {
            'text', 'longtext' => self::text($value, (int) $field['max']),
            'date' => self::date($value),
            'time' => self::time($value),
            'number' => self::number($value, $field),
            'choice' => self::choice($value, $field),
            'counts' => self::counts($value, $field['cells']),
            'table' => self::table($value, $field),
            'checklist' => self::checklist($value, $field),
            'workItem' => self::workItem($value),
            default => false,
        };
    }

    /**
     * A bill of quantities line as {id, code}; whether it belongs to the contract is checked by the caller.
     *
     * @return array{id:string,code:string}|null|false
     */
    private static function workItem(mixed $value): array|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_array($value) || array_diff(array_keys($value), ['id', 'code']) !== [] || ! is_string($value['id'] ?? null)
            || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $value['id']) !== 1) {
            return false;
        }
        $code = $value['code'] ?? '';
        if (! is_string($code) || mb_strlen($code) > 128) {
            return false;
        }

        return ['id' => strtolower($value['id']), 'code' => trim($code)];
    }

    /**
     * The BOQ lines a part refers to, so the caller can check they belong to the contract.
     *
     * @param  list<array<string,mixed>>  $fields
     * @param  array<string,mixed>  $values
     * @return list<string>
     */
    public static function workItemIds(array $fields, array $values): array
    {
        $ids = [];
        foreach ($fields as $field) {
            $value = $values[$field['key']] ?? null;
            if ($field['kind'] === 'workItem' && is_array($value) && is_string($value['id'] ?? null)) {
                $ids[] = $value['id'];
            }
        }

        return array_values(array_unique($ids));
    }

    private static function text(mixed $value, int $max): string|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > $max || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1) {
            return false;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }

    private static function date(mixed $value): string|null|false
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (! is_string($value) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) !== 1 || ! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return false;
        }

        return $value;
    }

    private static function time(mixed $value): string|null|false
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_string($value) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $value) === 1 ? $value : false;
    }

    /** @param  array<string,mixed>  $field */
    private static function number(mixed $value, array $field): int|float|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_int($value) && ! is_float($value) || ! is_finite((float) $value)) {
            return false;
        }
        $decimals = (int) ($field['decimals'] ?? 0);
        if ($decimals === 0 && ! is_int($value) && floor($value) !== $value) {
            return false;
        }
        if ($value < ($field['min'] ?? 0) || $value > ($field['max'] ?? 1000000)) {
            return false;
        }

        return $decimals === 0 ? (int) $value : round((float) $value, $decimals);
    }

    /**
     * @param  array<string,mixed>  $field
     * @return string|list<string>|null|false
     */
    private static function choice(mixed $value, array $field): string|array|null|false
    {
        $allowed = array_column($field['options'], 'value');
        if (($field['multiple'] ?? false) === true) {
            if ($value === null) {
                return [];
            }
            if (! is_array($value) || ! array_is_list($value) || count($value) > count($allowed)) {
                return false;
            }
            foreach ($value as $one) {
                if (! is_string($one) || ! in_array($one, $allowed, true)) {
                    return false;
                }
            }

            return array_values(array_filter($allowed, fn (string $option): bool => in_array($option, $value, true)));
        }
        if ($value === null) {
            return null;
        }

        return is_string($value) && in_array($value, $allowed, true) ? $value : false;
    }

    /**
     * @param  list<array<string,mixed>>  $cells
     * @return array<string,int|null>|false
     */
    private static function counts(mixed $value, array $cells): array|false
    {
        $value ??= [];
        if (! is_array($value) || $value !== [] && array_is_list($value)) {
            return false;
        }
        $keys = array_column($cells, 'key');
        $clean = [];
        foreach ($keys as $key) {
            $count = $value[$key] ?? null;
            if ($count !== null && (! is_int($count) || $count < 0 || $count > 100000)) {
                return false;
            }
            $clean[$key] = $count;
        }

        return array_diff(array_keys($value), $keys) === [] ? $clean : false;
    }

    /**
     * @param  array<string,mixed>  $field
     * @return list<array<string,mixed>>|false
     */
    private static function table(mixed $value, array $field): array|false
    {
        $value ??= [];
        if (! is_array($value) || ! array_is_list($value) || count($value) > (int) $field['maxRows']) {
            return false;
        }
        $columns = array_values(array_filter($field['columns'], fn (array $column): bool => $column['kind'] !== 'computed'));
        $keys = array_column($columns, 'key');
        $rows = [];
        foreach ($value as $row) {
            if (! is_array($row) || $row !== [] && array_is_list($row) || array_diff(array_keys($row), $keys) !== []) {
                return false;
            }
            $clean = [];
            $blank = true;
            foreach ($columns as $column) {
                $cell = self::value($column + ['max' => 300], $row[$column['key']] ?? null);
                if ($cell === false) {
                    return false;
                }
                $clean[$column['key']] = $cell;
                $blank = $blank && $cell === null;
            }
            if (! $blank) {
                $rows[] = $clean;
            }
        }

        return $rows;
    }

    /**
     * @param  array<string,mixed>  $field
     * @return array<string,array{result:string|null,remarks:string|null}>|false
     */
    private static function checklist(mixed $value, array $field): array|false
    {
        $value ??= [];
        if (! is_array($value) || $value !== [] && array_is_list($value)) {
            return false;
        }
        $items = [];
        foreach ($field['items'] as $item) {
            $items[$item['key']] = array_column($item['results'] ?? $field['results'], 'value');
        }
        $clean = [];
        foreach ($value as $key => $line) {
            if (! is_string($key) || ! isset($items[$key]) || ! is_array($line) || array_diff(array_keys($line), ['result', 'remarks']) !== []) {
                return false;
            }
            $result = $line['result'] ?? null;
            if ($result !== null && (! is_string($result) || ! in_array($result, $items[$key], true))) {
                return false;
            }
            $remarks = self::text($line['remarks'] ?? null, 300);
            if ($remarks === false) {
                return false;
            }
            if ($result !== null || $remarks !== null) {
                $clean[$key] = ['result' => $result, 'remarks' => $remarks];
            }
        }

        return $clean;
    }
}
