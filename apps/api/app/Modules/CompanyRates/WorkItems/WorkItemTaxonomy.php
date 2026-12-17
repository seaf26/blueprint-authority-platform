<?php

namespace App\Modules\CompanyRates\WorkItems;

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
