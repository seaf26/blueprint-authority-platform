<?php

namespace App\Modules\Stock;

use App\Modules\CompanyRates\Assistant\SuggestBoqRateItems;
use Illuminate\Support\Facades\DB;

/** Spec 381: what linked BOQ items need, and how much of them was built and accepted. Quantities only. */
final class StockItemPlans
{
    /** @return array<string,object> item code => link, its materials decoded */
    public static function links(string $contractId): array
    {
        return DB::table('stock_item_links')->where('contract_id', $contractId)->get()->map(function (object $link): object {
            $link->materials = json_decode((string) $link->materials, true, 512, JSON_THROW_ON_ERROR);

            return $link;
        })->keyBy('item_code')->all();
    }

    /**
     * What $quantity (thousandths) of the work needs, with its waste, in thousandths of each material's own unit.
     *
     * @return array<string,int>
     */
    public static function needs(object $link, int $quantity): array
    {
        $needs = [];
        foreach ($link->materials as $part) {
            if ($part['materialId'] !== null) {
                $needs[$part['materialId']] = ($needs[$part['materialId']] ?? 0) + $quantity * $part['perUnit'] * (1 + $part['wastePct'] / 100);
            }
        }

        return array_map(fn (float|int $need): int => (int) round($need), $needs);
    }

    /**
     * The most a BOQ item should be given in all: the linked figures for its whole BOQ quantity or, for an item that
     * is not linked or a material the link does not name, the plan typed by hand (spec 366). Null: no plan.
     */
    public static function limit(string $contractId, string $itemCode, string $materialId): ?int
    {
        $link = self::links($contractId)[$itemCode] ?? null;
        $quantity = $link === null ? null : self::contracted($contractId)[$itemCode] ?? null;
        $needs = $quantity === null ? [] : self::needs($link, $quantity);
        if (isset($needs[$materialId])) {
            return $needs[$materialId];
        }
        $typed = DB::table('stock_plans')->where('contract_id', $contractId)->where('item_code', $itemCode)->where('material_id', $materialId)->value('quantity');

        return $typed === null ? null : StockQuantity::stored($typed);
    }

    /** @return array<string,int> item code => BOQ quantity of the contract in force, items without one left out */
    private static function contracted(string $contractId): array
    {
        $version = DB::table('contracts')->where('id', $contractId)->value('business_version');

        return DB::table('contract_work_items')->where('contract_id', $contractId)->where('contract_business_version', $version)->whereNotNull('contracted_quantity')
            ->pluck('contracted_quantity', 'item_code')->map(fn (mixed $quantity): int => StockQuantity::stored($quantity))->all();
    }

    /**
     * Quantity done in the company's issued daily reports, on lines that name the BOQ item. Of a corrected report only
     * the newest version with a work table counts. A line in another unit is not added up, only counted.
     *
     * @param  array<string,?string>  $units  item code => unit
     * @return array{built:array<string,int>,otherUnit:array<string,int>}
     */
    public static function built(string $contractId, string $companyId, array $units): array
    {
        $sheets = DB::table('site_daily_report_sheets as s')->join('site_daily_reports as r', 'r.id', '=', 's.daily_report_id')
            ->where('r.contract_id', $contractId)->where('r.author_company_id', $companyId)->where('r.state', 'issued')
            ->orderBy('r.business_version')->get(['r.id', 'r.root_report_id', 's.content'])
            ->keyBy(fn (object $row): string => (string) ($row->root_report_id ?? $row->id));
        $built = $otherUnit = [];
        foreach ($sheets as $sheet) {
            $content = json_decode((string) $sheet->content, true);
            foreach (is_array($content) ? ($content['activities'] ?? []) : [] as $line) {
                $code = $line['itemCode'] ?? null;
                $done = $line['quantityDone'] ?? null;
                if (! is_string($code) || ! array_key_exists($code, $units) || ! is_numeric($done)) {
                    continue;
                }
                if (($line['unit'] ?? null) !== null && ! self::sameUnit($line['unit'], $units[$code])) {
                    $otherUnit[$code] = ($otherUnit[$code] ?? 0) + 1;
                } else {
                    $built[$code] = ($built[$code] ?? 0) + StockQuantity::stored($done);
                }
            }
        }

        return ['built' => $built, 'otherUnit' => $otherUnit];
    }

    /** @return array<string,int> item code => quantity the consultant accepted on inspection */
    public static function accepted(string $contractId): array
    {
        return DB::table('site_accepted_quantities as q')->join('contract_work_items as w', 'w.id', '=', 'q.contract_work_item_id')
            ->where('q.contract_id', $contractId)->groupBy('w.item_code')->selectRaw('w.item_code, SUM(q.verified_quantity) as quantity')
            ->pluck('quantity', 'item_code')->map(fn (mixed $quantity): int => StockQuantity::stored($quantity))->all();
    }

    /** "m²", "m2" and "م٢" are one unit; the pages compare by this key too, so both sides always agree. */
    public static function unitKey(?string $unit): ?string
    {
        return SuggestBoqRateItems::unitKey($unit);
    }

    public static function sameUnit(?string $one, ?string $other): bool
    {
        $key = self::unitKey($one);

        return $key !== null && $key === self::unitKey($other);
    }
}
