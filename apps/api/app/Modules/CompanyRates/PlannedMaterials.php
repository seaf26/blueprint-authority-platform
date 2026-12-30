<?php

namespace App\Modules\CompanyRates;

use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

/**
 * What a library item needs of each material for one unit of work, waste included, for Purchasing (spec 364).
 * Never a cost: these answers reach site people, who see quantities only (owner decision 23 Dec 2026).
 */
final readonly class PlannedMaterials
{
    /**
     * @param  list<string>|null  $itemIds  null for the whole library
     * @return array<string,array{id:string,code:string,nameEn:?string,nameAr:?string,unit:string,materials:list<array{name:string,unit:string,perUnit:string}>}>
     */
    public function forCompany(string $companyId, ?array $itemIds = null): array
    {
        if ($itemIds === []) {
            return [];
        }
        $rows = DB::table('company_rate_items')->where('company_id', $companyId)
            ->when($itemIds !== null, static fn ($query) => $query->whereIn('id', $itemIds))
            ->when($itemIds === null, static fn ($query) => $query->where('is_active', true))
            ->orderBy('code')->get(['id', 'code', 'name_en', 'name_ar', 'description_en', 'description_ar', 'description', 'unit', 'parts']);
        $items = [];
        foreach ($rows as $row) {
            $parts = json_decode((string) $row->parts, true);
            $materials = [];
            foreach (is_array($parts) ? $parts : [] as $part) {
                if (($part['kind'] ?? null) !== 'material' || ! is_numeric($part['quantity'] ?? null)) {
                    continue;
                }
                $factor = BigDecimal::one()->plus(BigDecimal::of((string) ($part['wastePct'] ?? 0))->dividedByExact(100));
                $materials[] = [
                    'name' => (string) $part['name'], 'unit' => (string) $part['unit'],
                    'perUnit' => (string) BigDecimal::of((string) $part['quantity'])->multipliedBy($factor),
                ];
            }
            $items[(string) $row->id] = [
                'id' => (string) $row->id, 'code' => (string) $row->code,
                'nameEn' => $row->name_en ?? $row->description_en ?? $row->description, 'nameAr' => $row->name_ar ?? $row->description_ar ?? $row->description,
                'unit' => (string) $row->unit, 'materials' => $materials,
            ];
        }

        return $items;
    }
}
