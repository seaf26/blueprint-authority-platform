<?php

namespace App\Modules\CompanyRates;

use Illuminate\Support\Facades\DB;

/**
 * What the company's own library says one unit of each material costs, to compare with suppliers' offers (spec 364,
 * part 5). Costs: for a contractor's Directors and Buyers only. Site people get PlannedMaterials instead.
 */
final readonly class PlannedMaterialCosts
{
    /**
     * @param  list<string>  $itemIds
     * @return array<string,list<array{name:string,unit:string,unitCost:string}>> library item id => its materials
     */
    public function forItems(string $companyId, array $itemIds): array
    {
        $found = [];
        $rows = $itemIds === [] ? [] : DB::table('company_rate_items')->where('company_id', $companyId)->whereIn('id', $itemIds)->pluck('parts', 'id');
        foreach ($rows as $id => $stored) {
            $parts = json_decode((string) $stored, true);
            $found[(string) $id] = [];
            foreach (is_array($parts) ? $parts : [] as $part) {
                if (($part['kind'] ?? null) === 'material' && is_numeric($part['unitCost'] ?? null)) {
                    $found[(string) $id][] = ['name' => (string) $part['name'], 'unit' => (string) $part['unit'], 'unitCost' => number_format((float) $part['unitCost'], 2, '.', '')];
                }
            }
        }

        return $found;
    }
}
