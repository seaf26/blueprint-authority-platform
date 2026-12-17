<?php

namespace App\Modules\CompanyRates\WorkItems;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 359: a company's Category → Subcategory tree. The Egypt starter set is copied in the first time the company's
 * library is read, and again whenever the set gains rows; rows are matched by starter key, so nothing is duplicated and
 * nothing a company renamed or switched off is touched.
 */
final class WorkItemTaxonomy
{
    public function ensureStarterSet(string $companyId): void
    {
        $have = DB::table('company_work_categories')->where('company_id', $companyId)->whereNotNull('starter_key')->count()
            + DB::table('company_work_subcategories')->where('company_id', $companyId)->whereNotNull('starter_key')->count();
        if ($have >= EgyptWorkItemStarterSet::rowCount()) {
            return;
        }
        $now = now();
        DB::transaction(function () use ($companyId, $now): void {
            $categories = EgyptWorkItemStarterSet::categories();
            DB::table('company_work_categories')->insertOrIgnore(array_map(static fn (array $category, int $index): array => [
                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'starter_key' => $category['key'],
                'csi_code' => $category['csiCode'], 'name_ar' => $category['nameAr'], 'name_en' => $category['nameEn'],
                'notes' => null, 'is_active' => true, 'sort_order' => ($index + 1) * 10, 'record_version' => 1,
                'created_by_account_id' => null, 'updated_by_account_id' => null, 'created_at' => $now, 'updated_at' => $now,
            ], $categories, array_keys($categories)));
            $ids = DB::table('company_work_categories')->where('company_id', $companyId)->whereNotNull('starter_key')
                ->pluck('id', 'starter_key');
            $rows = [];
            foreach ($categories as $category) {
                foreach ($category['subcategories'] as $index => $sub) {
                    $rows[] = [
                        'id' => (string) Str::uuid(), 'company_id' => $companyId, 'category_id' => (string) $ids[$category['key']],
                        'starter_key' => $sub['key'], 'csi_code' => $sub['csiCode'], 'name_ar' => $sub['nameAr'], 'name_en' => $sub['nameEn'],
                        'notes' => null, 'is_active' => true, 'sort_order' => ($index + 1) * 10, 'record_version' => 1,
                        'created_by_account_id' => null, 'updated_by_account_id' => null, 'created_at' => $now, 'updated_at' => $now,
                    ];
                }
            }
            DB::table('company_work_subcategories')->insertOrIgnore($rows);
        });
    }

    /**
     * The tree with item counts. Inactive rows are included and marked; pickers hide them, the library can show them.
     *
     * @return array{categories:list<array<string,mixed>>,notGroupedCount:int}
     */
    public function tree(string $companyId): array
    {
        $counts = DB::table('company_rate_items')->where('company_id', $companyId)
            ->selectRaw('subcategory_id, count(*) as n')->groupBy('subcategory_id')->pluck('n', 'subcategory_id');
        $subs = DB::table('company_work_subcategories')->where('company_id', $companyId)
            ->orderBy('sort_order')->orderBy('csi_code')->get()->groupBy('category_id');
        $categories = DB::table('company_work_categories')->where('company_id', $companyId)
            ->orderBy('sort_order')->orderBy('name_en')->get();

        return [
            'categories' => $categories->map(fn (object $category): array => $this->present($category) + [
                'subcategories' => ($subs[$category->id] ?? collect())->map(fn (object $sub): array => $this->present($sub) + [
                    'categoryId' => (string) $sub->category_id, 'itemCount' => (int) ($counts[$sub->id] ?? 0),
                ])->values()->all(),
            ])->values()->all(),
            'notGroupedCount' => (int) ($counts[''] ?? 0),
        ];
    }

    /** Whether this id is one of the company's subcategories that is switched on, under a category that is switched on. */
    public function isActiveSubcategory(string $companyId, string $subcategoryId): bool
    {
        return DB::table('company_work_subcategories as subs')
            ->join('company_work_categories as cats', 'cats.id', '=', 'subs.category_id')
            ->where('subs.id', $subcategoryId)->where('subs.company_id', $companyId)->where('cats.company_id', $companyId)
            ->where('subs.is_active', true)->where('cats.is_active', true)->exists();
    }

    /**
     * Add (id null) or change a category. Input keys: csiCode, nameAr, nameEn, notes, and active when changing.
     *
     * @return 'saved'|'invalid'|'conflict'|'duplicateName'|'inUse'|'missing'
     */
    public function saveCategory(string $companyId, string $accountId, ?string $id, mixed $input, int $expectedVersion): string
    {
        $values = self::groupValues($input, $id === null ? [] : ['active']);
        if ($values === null) {
            return 'invalid';
        }

        return DB::transaction(function () use ($companyId, $accountId, $id, $values, $expectedVersion): string {
            $row = $id === null ? null
                : DB::table('company_work_categories')->where('id', $id)->where('company_id', $companyId)->lockForUpdate()->first();
            if ($id !== null && $row === null) {
                return 'missing';
            }
            if ((int) ($row->record_version ?? 0) !== $expectedVersion) {
                return 'conflict';
            }
            if ($this->nameTaken(DB::table('company_work_categories')->where('company_id', $companyId), $id, $values)) {
                return 'duplicateName';
            }
            $active = $values['active'] ?? true;
            if ($row !== null && ! $active && (bool) $row->is_active && $this->activeItemsUnder('category', $id)) {
                return 'inUse';
            }

            return $this->write('company_work_categories', $companyId, $accountId, $row, $values + [
                'sort_order' => $row->sort_order ?? (int) DB::table('company_work_categories')->where('company_id', $companyId)->max('sort_order') + 10,
            ]);
        });
    }

    /**
     * Add (id null, input also has categoryId) or change a subcategory (input also has active).
     *
     * @return 'saved'|'invalid'|'conflict'|'duplicateName'|'inUse'|'missing'
     */
    public function saveSubcategory(string $companyId, string $accountId, ?string $id, mixed $input, int $expectedVersion): string
    {
        $values = self::groupValues($input, $id === null ? ['categoryId'] : ['active']);
        if ($values === null) {
            return 'invalid';
        }

        return DB::transaction(function () use ($companyId, $accountId, $id, $values, $expectedVersion): string {
            $row = $id === null ? null
                : DB::table('company_work_subcategories')->where('id', $id)->where('company_id', $companyId)->lockForUpdate()->first();
            if ($id !== null && $row === null) {
                return 'missing';
            }
            $categoryId = $row->category_id ?? $values['categoryId'];
            unset($values['categoryId']);
            if ($row === null && ! DB::table('company_work_categories')->where('id', $categoryId)->where('company_id', $companyId)
                ->where('is_active', true)->exists()) {
                return 'invalid';
            }
            if ((int) ($row->record_version ?? 0) !== $expectedVersion) {
                return 'conflict';
            }
            if ($this->nameTaken(DB::table('company_work_subcategories')->where('category_id', $categoryId), $id, $values)) {
                return 'duplicateName';
            }
            $active = $values['active'] ?? true;
            if ($row !== null && ! $active && (bool) $row->is_active && $this->activeItemsUnder('subcategory', $id)) {
                return 'inUse';
            }

            return $this->write('company_work_subcategories', $companyId, $accountId, $row, $values + [
                'category_id' => $categoryId,
                'sort_order' => $row->sort_order ?? (int) DB::table('company_work_subcategories')->where('category_id', $categoryId)->max('sort_order') + 10,
            ]);
        });
    }

    /**
     * File items under one switched-on subcategory. Each moved item's version goes up by one.
     *
     * @param  list<string>  $itemIds
     * @return 'saved'|'invalid'
     */
    public function moveItems(string $companyId, string $accountId, array $itemIds, string $subcategoryId): string
    {
        if (! $this->isActiveSubcategory($companyId, $subcategoryId)) {
            return 'invalid';
        }

        return DB::transaction(function () use ($companyId, $accountId, $itemIds, $subcategoryId): string {
            $found = DB::table('company_rate_items')->where('company_id', $companyId)->whereIn('id', $itemIds)->lockForUpdate()->count();
            if ($found !== count($itemIds)) {
                return 'invalid';
            }
            DB::table('company_rate_items')->where('company_id', $companyId)->whereIn('id', $itemIds)->update([
                'subcategory_id' => $subcategoryId, 'record_version' => DB::raw('record_version + 1'),
                'updated_by_account_id' => $accountId, 'updated_at' => now(),
            ]);

            return 'saved';
        });
    }

    /**
     * @param  list<string>  $extra  keys besides csiCode, nameAr, nameEn and notes
     * @return array<string,mixed>|null
     */
    private static function groupValues(mixed $input, array $extra): ?array
    {
        $keys = [...['csiCode', 'nameAr', 'nameEn', 'notes'], ...$extra];
        if (! is_array($input) || array_is_list($input)) {
            return null;
        }
        $given = array_keys($input);
        sort($given);
        sort($keys);
        if ($given !== $keys) {
            return null;
        }
        $text = static function (mixed $value, int $max): string|null|false {
            if ($value === null) {
                return null;
            }
            if (! is_string($value) || mb_strlen($value) > $max || preg_match('/[\x00-\x1F]/u', $value) === 1) {
                return false;
            }
            $value = trim($value);

            return $value === '' ? null : $value;
        };
        $nameAr = $text($input['nameAr'], 200);
        $nameEn = $text($input['nameEn'], 200);
        $csi = $text($input['csiCode'], 20);
        $notes = is_string($input['notes']) && mb_strlen($input['notes']) <= 2000 ? (trim($input['notes']) ?: null) : ($input['notes'] === null ? null : false);
        if (in_array(false, [$nameAr, $nameEn, $csi, $notes], true) || ($nameAr === null && $nameEn === null)
            || ($csi !== null && preg_match('/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/', $csi) !== 1)) {
            return null;
        }
        $values = ['csi_code' => $csi, 'name_ar' => $nameAr, 'name_en' => $nameEn, 'notes' => $notes];
        if (in_array('active', $extra, true)) {
            if (! is_bool($input['active'])) {
                return null;
            }
            $values['active'] = $input['active'];
        }
        if (in_array('categoryId', $extra, true)) {
            if (! is_string($input['categoryId']) || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $input['categoryId']) !== 1) {
                return null;
            }
            $values['categoryId'] = $input['categoryId'];
        }

        return $values;
    }

    /** Whether another row in the same list already uses either name (case and outer spaces ignored). */
    private function nameTaken(Builder $query, ?string $id, array $values): bool
    {
        $names = array_filter(['name_ar' => $values['name_ar'], 'name_en' => $values['name_en']], static fn (?string $name): bool => $name !== null);

        return $query->when($id !== null, fn ($q) => $q->where('id', '!=', $id))
            ->where(function ($q) use ($names): void {
                foreach ($names as $column => $name) {
                    $q->orWhereRaw("LOWER({$column}) = ?", [mb_strtolower($name)]);
                }
            })->exists();
    }

    private function activeItemsUnder(string $level, string $id): bool
    {
        $subs = $level === 'subcategory' ? [$id]
            : DB::table('company_work_subcategories')->where('category_id', $id)->pluck('id')->all();

        return $subs !== [] && DB::table('company_rate_items')->whereIn('subcategory_id', $subs)->where('is_active', true)->exists();
    }

    /** @param  array<string,mixed>  $values */
    private function write(string $table, string $companyId, string $accountId, ?object $row, array $values): string
    {
        $now = now();
        $active = $values['active'] ?? ($row === null ? true : (bool) $row->is_active);
        unset($values['active']);
        $values += ['is_active' => $active, 'updated_by_account_id' => $accountId, 'updated_at' => $now];
        if ($row === null) {
            DB::table($table)->insert($values + [
                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'starter_key' => null, 'record_version' => 1,
                'created_by_account_id' => $accountId, 'created_at' => $now,
            ]);
        } else {
            DB::table($table)->where('id', $row->id)->update($values + ['record_version' => (int) $row->record_version + 1]);
        }

        return 'saved';
    }

    /** @return array<string,mixed> */
    private function present(object $row): array
    {
        return [
            'id' => (string) $row->id, 'starter' => $row->starter_key !== null, 'csiCode' => $row->csi_code,
            'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'notes' => $row->notes, 'active' => (bool) $row->is_active,
            'recordVersion' => (int) $row->record_version,
        ];
    }
}
