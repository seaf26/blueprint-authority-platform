<?php

declare(strict_types=1);

namespace App\Modules\CompanyRates\WorkItems;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 359 part 3: the library's Excel rows, checked and saved all or nothing.
 *
 * The browser reads the workbook and sends plain rows (the columns it found are listed in `columns`). Every row is
 * checked first; one bad row stops the whole file and the first ten problems are returned. A row whose Key (item id)
 * or code matches an item updates it (only the columns the file has); other rows add items. Missing categories and
 * subcategories are created; a row with no category and no subcategory is "Not grouped" (an updated item keeps its own).
 */
final readonly class WorkItemImport
{
    public const MAX_ROWS = 2000;

    /** @var list<string> */
    public const FIELDS = [
        'categoryAr', 'categoryEn', 'code', 'csiCode', 'defaultQuantity', 'descriptionAr', 'descriptionEn', 'key', 'notes',
        'subcategoryAr', 'subcategoryEn', 'unit',
    ];

    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    private const CODE = '/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,39}$/';

    private const CSI = '/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/';

    /**
     * @return array{status:'invalid'}|array{status:'checked'|'saved',result:array<string,mixed>}
     */
    public function run(string $companyId, string $accountId, mixed $columns, mixed $rows, bool $save): array
    {
        if (! is_array($columns) || ! array_is_list($columns) || array_diff($columns, self::FIELDS) !== []
            || count(array_unique($columns)) !== count($columns) || ! in_array('code', $columns, true)
            || ! is_array($rows) || ! array_is_list($rows) || $rows === [] || count($rows) > self::MAX_ROWS) {
            return ['status' => 'invalid'];
        }
        $expected = [...self::FIELDS, 'line'];
        sort($expected);
        foreach ($rows as $row) {
            if (! is_array($row) || array_is_list($row)) {
                return ['status' => 'invalid'];
            }
            $keys = array_keys($row);
            sort($keys);
            if ($keys !== $expected || ! is_int($row['line']) || $row['line'] < 1) {
                return ['status' => 'invalid'];
            }
        }

        $has = array_fill_keys($columns, true);
        $plan = new WorkItemImportPlan($companyId);
        $problems = [];
        $seenCodes = [];
        $seenKeys = [];
        $actions = [];
        foreach ($rows as $row) {
            $problem = $this->checkRow($row, $has, $plan, $seenCodes, $seenKeys, $actions);
            if ($problem !== null) {
                $problems[] = ['line' => $row['line'], 'problem' => $problem];
            }
        }

        $summary = [
            'rows' => count($rows),
            'added' => count(array_filter($actions, static fn (array $action): bool => $action['itemId'] === null)),
            'updated' => count(array_filter($actions, static fn (array $action): bool => $action['itemId'] !== null)),
            'newCategories' => count($plan->newCategories),
            'newSubcategories' => count($plan->newSubcategories),
            'notGrouped' => count(array_filter($actions, static fn (array $action): bool => $action['itemId'] === null && $action['subcategoryId'] === null)),
            'problemCount' => count($problems),
            'problems' => array_slice($problems, 0, 10),
            'saved' => false,
        ];
        if (! $save || $problems !== []) {
            return ['status' => 'checked', 'result' => $summary];
        }

        DB::transaction(fn () => $this->apply($companyId, $accountId, $plan, $actions, $has));

        return ['status' => 'saved', 'result' => ['saved' => true] + $summary];
    }

    /**
     * @param  array<string,mixed>  $row
     * @param  array<string,bool>  $has
     * @param  array<string,int>  $seenCodes
     * @param  array<string,int>  $seenKeys
     * @param  list<array<string,mixed>>  $actions
     */
    private function checkRow(array $row, array $has, WorkItemImportPlan $plan, array &$seenCodes, array &$seenKeys, array &$actions): ?string
    {
        $text = [];
        foreach (['code' => 40, 'descriptionAr' => 300, 'descriptionEn' => 300, 'unit' => 20, 'notes' => 2000,
            'categoryAr' => 200, 'categoryEn' => 200, 'subcategoryAr' => 200, 'subcategoryEn' => 200, 'csiCode' => 20, 'key' => 36] as $field => $max) {
            $value = isset($has[$field]) ? $row[$field] : null;
            if ($value !== null && ! is_string($value)) {
                return 'notText';
            }
            $value = $value === null ? null : trim($value);
            if ($value !== null && preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1) {
                return 'notText';
            }
            if ($value !== null && mb_strlen($value) > $max) {
                return 'tooLong';
            }
            $text[$field] = $value === '' ? null : $value;
        }
        $code = $text['code'];
        if ($code === null || preg_match(self::CODE, $code) !== 1) {
            return 'codeBad';
        }
        $codeKey = mb_strtolower($code);
        if (isset($seenCodes[$codeKey])) {
            return 'codeTwice';
        }
        $seenCodes[$codeKey] = $row['line'];
        if ($text['csiCode'] !== null && preg_match(self::CSI, $text['csiCode']) !== 1) {
            return 'csiBad';
        }
        $quantity = null;
        if (isset($has['defaultQuantity'])) {
            $quantity = $this->quantity($row['defaultQuantity']);
            if ($quantity === false) {
                return 'quantityBad';
            }
        }

        // Which item: the Key column first, then the code.
        $target = null;
        if ($text['key'] !== null) {
            $target = preg_match(self::UUID, mb_strtolower($text['key'])) === 1 ? $plan->itemById(mb_strtolower($text['key'])) : null;
            if ($target === null) {
                return 'keyUnknown';
            }
            if (isset($seenKeys[(string) $target->id])) {
                return 'codeTwice';
            }
            $other = $plan->itemByCode($codeKey);
            if ($other !== null && (string) $other->id !== (string) $target->id) {
                return 'codeTaken';
            }
        } else {
            $target = $plan->itemByCode($codeKey);
        }
        if ($target !== null) {
            $seenKeys[(string) $target->id] = $row['line'];
        }

        $descriptionAr = isset($has['descriptionAr']) ? $text['descriptionAr'] : ($target->description_ar ?? null);
        $descriptionEn = isset($has['descriptionEn']) ? $text['descriptionEn'] : ($target->description_en ?? null);
        if ($descriptionAr === null && $descriptionEn === null) {
            return 'descriptionMissing';
        }
        $unit = isset($has['unit']) ? $text['unit'] : ($target->unit ?? null);
        if ($unit === null) {
            return 'unitMissing';
        }

        $group = $plan->resolve($text['categoryAr'], $text['categoryEn'], $text['subcategoryAr'], $text['subcategoryEn'], $text['csiCode'],
            $target === null ? null : ($target->subcategory_id === null ? null : (string) $target->subcategory_id));
        if (is_string($group)) {
            return $group;
        }

        $actions[] = [
            'itemId' => $target === null ? null : (string) $target->id,
            'version' => $target === null ? 0 : (int) $target->record_version,
            'code' => $code, 'descriptionAr' => $descriptionAr, 'descriptionEn' => $descriptionEn, 'unit' => $unit,
            'defaultQuantity' => $quantity, 'notes' => $text['notes'],
            // null group: no category or subcategory in the row. A new item is then not grouped; an old one keeps its own.
            'subcategoryId' => $group['subcategoryId'], 'regroup' => $group['given'],
        ];

        return null;
    }

    private function quantity(mixed $value): float|false|null
    {
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return null;
        }
        if (is_string($value)) {
            $clean = str_replace([',', ' ', '٬'], '', strtr(trim($value), '٠١٢٣٤٥٦٧٨٩٫', '0123456789.'));
            if (preg_match('/^\d+(\.\d+)?$/', $clean) !== 1) {
                return false;
            }
            $value = (float) $clean;
        }
        if ((! is_int($value) && ! is_float($value)) || ! is_finite((float) $value) || $value < 0 || $value > 1_000_000_000) {
            return false;
        }

        return round((float) $value, 3);
    }

    /**
     * @param  list<array<string,mixed>>  $actions
     * @param  array<string,bool>  $has
     */
    private function apply(string $companyId, string $accountId, WorkItemImportPlan $plan, array $actions, array $has): void
    {
        $now = now();
        $stamp = ['updated_by_account_id' => $accountId, 'updated_at' => $now];
        $new = ['company_id' => $companyId, 'starter_key' => null, 'notes' => null, 'is_active' => true, 'record_version' => 1,
            'created_by_account_id' => $accountId, 'created_at' => $now] + $stamp;
        $order = (int) DB::table('company_work_categories')->where('company_id', $companyId)->max('sort_order');
        foreach ($plan->newCategories as $category) {
            DB::table('company_work_categories')->insert($new + [
                'id' => $category['id'], 'csi_code' => null, 'name_ar' => $category['nameAr'], 'name_en' => $category['nameEn'],
                'sort_order' => ++$order,
            ]);
        }
        foreach ($plan->newSubcategories as $subcategory) {
            $subOrder = (int) DB::table('company_work_subcategories')->where('category_id', $subcategory['categoryId'])->max('sort_order');
            DB::table('company_work_subcategories')->insert($new + [
                'id' => $subcategory['id'], 'category_id' => $subcategory['categoryId'], 'csi_code' => $subcategory['csiCode'],
                'name_ar' => $subcategory['nameAr'], 'name_en' => $subcategory['nameEn'], 'sort_order' => $subOrder + 1,
            ]);
        }
        foreach ($actions as $action) {
            $values = [
                'code' => $action['code'], 'unit' => $action['unit'],
                'description_ar' => $action['descriptionAr'], 'description_en' => $action['descriptionEn'],
                // The one-language description other features read (build-ups, output check, AI matching).
                'description' => $action['descriptionAr'] ?? $action['descriptionEn'],
            ] + $stamp;
            if ($action['itemId'] === null) {
                DB::table('company_rate_items')->insert($values + [
                    'id' => (string) Str::uuid(), 'company_id' => $companyId, 'subcategory_id' => $action['subcategoryId'],
                    'default_quantity' => $action['defaultQuantity'], 'notes' => $action['notes'], 'name_ar' => null, 'name_en' => null,
                    'discipline' => null, 'crew' => null, 'output_per_day' => null, 'parts' => '[]', 'is_active' => true,
                    'record_version' => 1, 'created_by_account_id' => $accountId, 'created_at' => $now,
                ]);

                continue;
            }
            if (isset($has['defaultQuantity'])) {
                $values['default_quantity'] = $action['defaultQuantity'];
            }
            if (isset($has['notes'])) {
                $values['notes'] = $action['notes'];
            }
            if ($action['regroup']) {
                $values['subcategory_id'] = $action['subcategoryId'];
            }
            DB::table('company_rate_items')->where('id', $action['itemId'])->where('company_id', $companyId)
                ->update($values + ['record_version' => DB::raw('record_version + 1')]);
        }
    }
}
