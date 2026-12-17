<?php

declare(strict_types=1);

namespace App\Modules\CompanyRates\WorkItems;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 359 part 3: what an Excel import finds and would create. Holds the company's items and groups, matches a row's
 * category and subcategory by name (either language, case ignored) or by CSI code, and plans any new ones.
 */
final class WorkItemImportPlan
{
    /** @var array<string,array{id:string,nameAr:?string,nameEn:?string}> */
    public array $newCategories = [];

    /** @var array<string,array{id:string,categoryId:string,nameAr:?string,nameEn:?string,csiCode:?string}> */
    public array $newSubcategories = [];

    /** @var array<string,object> */
    private array $itemsById = [];

    /** @var array<string,object> */
    private array $itemsByCode = [];

    /** @var list<array{id:string,nameAr:?string,nameEn:?string,active:bool}> */
    private array $categories = [];

    /** @var list<array{id:string,categoryId:string,nameAr:?string,nameEn:?string,csiCode:?string,active:bool}> */
    private array $subcategories = [];

    public function __construct(string $companyId)
    {
        foreach (DB::table('company_rate_items')->where('company_id', $companyId)
            ->get(['id', 'code', 'subcategory_id', 'description_ar', 'description_en', 'unit', 'record_version']) as $item) {
            $this->itemsById[(string) $item->id] = $item;
            $this->itemsByCode[mb_strtolower((string) $item->code)] = $item;
        }
        $activeCategory = [];
        foreach (DB::table('company_work_categories')->where('company_id', $companyId)->orderBy('sort_order')->get() as $row) {
            $activeCategory[(string) $row->id] = (bool) $row->is_active;
            $this->categories[] = ['id' => (string) $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'active' => (bool) $row->is_active];
        }
        foreach (DB::table('company_work_subcategories')->where('company_id', $companyId)->orderBy('sort_order')->get() as $row) {
            $this->subcategories[] = [
                'id' => (string) $row->id, 'categoryId' => (string) $row->category_id, 'nameAr' => $row->name_ar,
                'nameEn' => $row->name_en, 'csiCode' => $row->csi_code,
                // A subcategory under a switched-off category counts as switched off.
                'active' => (bool) $row->is_active && ($activeCategory[(string) $row->category_id] ?? false),
            ];
        }
    }

    public function itemById(string $id): ?object
    {
        return $this->itemsById[$id] ?? null;
    }

    public function itemByCode(string $lowerCode): ?object
    {
        return $this->itemsByCode[$lowerCode] ?? null;
    }

    /**
     * The row's subcategory id (planning new groups when needed), or a problem word.
     * `given` is false when the row names no group at all.
     *
     * @return array{subcategoryId:?string,given:bool}|string
     */
    public function resolve(?string $categoryAr, ?string $categoryEn, ?string $subAr, ?string $subEn, ?string $csi, ?string $currentSubId): array|string
    {
        $hasCategory = $categoryAr !== null || $categoryEn !== null;
        $hasSubName = $subAr !== null || $subEn !== null;
        if (! $hasCategory && ! $hasSubName && $csi === null) {
            return ['subcategoryId' => null, 'given' => false];
        }
        if ($hasCategory && ! $hasSubName && $csi === null) {
            return 'subcategoryMissing';
        }

        $category = null;
        if ($hasCategory) {
            $category = $this->find([...$this->categories, ...array_values(array_map(
                static fn (array $planned): array => $planned + ['active' => true], $this->newCategories))], $categoryAr, $categoryEn);
            if ($category !== null && ! $category['active']) {
                // Only a group the item is not already in has to be switched on.
                $inside = array_filter($this->subcategories, static fn (array $sub): bool => $sub['categoryId'] === $category['id'] && $sub['id'] === $currentSubId);
                if ($inside === []) {
                    return 'groupOff';
                }
            }
        }

        $pool = [...$this->subcategories, ...array_values(array_map(
            static fn (array $planned): array => $planned + ['active' => true], $this->newSubcategories))];
        if ($category !== null) {
            $pool = array_values(array_filter($pool, static fn (array $sub): bool => $sub['categoryId'] === $category['id']));
        } elseif ($hasCategory) {
            $pool = [];
        }
        $matches = $hasSubName
            ? array_values(array_filter($pool, fn (array $sub): bool => $this->sameName($sub, $subAr, $subEn)))
            : array_values(array_filter($pool, fn (array $sub): bool => $this->csi($sub['csiCode']) === $this->csi($csi)));
        if (count($matches) > 1) {
            return 'subcategoryUnclear';
        }
        if (count($matches) === 1) {
            $found = $matches[0];
            if (! $found['active'] && $found['id'] !== $currentSubId) {
                return 'groupOff';
            }

            return ['subcategoryId' => $found['id'], 'given' => true];
        }
        if (! $hasCategory) {
            return 'categoryMissing';
        }
        if (! $hasSubName) {
            return 'subcategoryNameMissing';
        }
        if ($category !== null && ! $category['active']) {
            return 'groupOff';
        }

        // New groups: plan the category (if it is new too), then the subcategory under it.
        if ($category === null) {
            $category = ['id' => (string) Str::uuid(), 'nameAr' => $categoryAr, 'nameEn' => $categoryEn];
            $this->newCategories[$category['id']] = $category;
        }
        $id = (string) Str::uuid();
        $this->newSubcategories[$id] = ['id' => $id, 'categoryId' => $category['id'], 'nameAr' => $subAr, 'nameEn' => $subEn, 'csiCode' => $csi];

        return ['subcategoryId' => $id, 'given' => true];
    }

    /**
     * @param  list<array<string,mixed>>  $groups
     * @return array<string,mixed>|null
     */
    private function find(array $groups, ?string $arabic, ?string $english): ?array
    {
        foreach ($groups as $group) {
            if ($this->sameName($group, $arabic, $english)) {
                return $group;
            }
        }

        return null;
    }

    /** @param  array<string,mixed>  $group */
    private function sameName(array $group, ?string $arabic, ?string $english): bool
    {
        $given = array_filter([$arabic, $english], static fn (?string $name): bool => $name !== null);
        $stored = array_filter([$group['nameAr'] ?? null, $group['nameEn'] ?? null], static fn (?string $name): bool => $name !== null);
        foreach ($given as $name) {
            foreach ($stored as $have) {
                if (mb_strtolower(trim($name)) === mb_strtolower(trim((string) $have))) {
                    return true;
                }
            }
        }

        return false;
    }

    private function csi(?string $code): string
    {
        return (string) preg_replace('/[\s.\-]+/', '', mb_strtolower((string) $code));
    }
}
