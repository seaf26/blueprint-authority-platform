<?php

namespace App\Modules\Purchasing\Services;

use App\Modules\CompanyRates\PlannedMaterials;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Support\Facades\DB;

/** How much of each material a signed BOQ line needs, and how much was asked for before (spec 364, part 2). */
final readonly class MaterialNeeds
{
    /** Requests that count as "asked before". Sent-back and cancelled ones do not. */
    private const COUNTED = ['waiting-manager', 'waiting-director', 'approved'];

    public function __construct(private PlannedMaterials $planned) {}

    /**
     * @return array<string,array{itemId:string,code:string,nameEn:?string,nameAr:?string,unit:string,materials:list<array{name:string,unit:string,perUnit:string}>}>
     *                                                                                                                                                                BOQ code => linked library item, only where the item still exists
     */
    public function links(SiteContractSnapshot $contract, ?string $itemCode = null): array
    {
        $links = DB::table('purchasing_boq_links')->where('contract_id', $contract->id)->where('company_id', $contract->awardedCompanyId)
            ->when($itemCode !== null, static fn ($query) => $query->where('item_code', $itemCode))->pluck('rate_item_id', 'item_code')->all();
        $items = $this->planned->forCompany($contract->awardedCompanyId, array_values(array_unique($links)));
        $found = [];
        foreach ($links as $code => $itemId) {
            if (isset($items[$itemId])) {
                $found[(string) $code] = ['itemId' => $items[$itemId]['id']] + $items[$itemId];
                unset($found[(string) $code]['id']);
            }
        }

        return $found;
    }

    /**
     * Need of each material on one line; null when the need is not known (no link, or no signed quantity).
     *
     * @param  array{materials:list<array{name:string,unit:string,perUnit:string}>}|null  $link
     * @return array<string,array{name:string,unit:string,need:string}>|null material key => need
     */
    public function needs(?array $link, ?string $signedQuantity): ?array
    {
        if ($link === null || $signedQuantity === null || $signedQuantity === '') {
            return null;
        }
        $needs = [];
        foreach ($link['materials'] as $material) {
            $key = self::key($material['name'], $material['unit']);
            $sum = BigDecimal::of($signedQuantity)->multipliedBy($material['perUnit'])->plus($needs[$key]['exact'] ?? 0);
            $needs[$key] = ['name' => $material['name'], 'unit' => $material['unit'], 'exact' => $sum];
        }

        return array_map(static fn (array $need): array => [
            'name' => $need['name'], 'unit' => $need['unit'], 'need' => (string) $need['exact']->toScale(3, RoundingMode::HalfUp),
        ], $needs);
    }

    /**
     * @param  int|null  $beforeSequence  count only requests sent before this one; null counts all
     * @return array<string,array<string,array{name:string,unit:string,quantity:string}>> BOQ code => material key => quantity
     */
    public function askedBefore(SiteContractSnapshot $contract, ?string $itemCode = null, ?int $beforeSequence = null): array
    {
        $lines = DB::table('purchasing_material_request_lines as line')->join('purchasing_material_requests as request', 'request.id', '=', 'line.request_id')
            ->where('request.contract_id', $contract->id)->where('request.company_id', $contract->awardedCompanyId)
            ->whereIn('request.status', self::COUNTED)
            ->when($itemCode !== null, static fn ($query) => $query->where('request.item_code', $itemCode))
            ->when($beforeSequence !== null, static fn ($query) => $query->where('request.submission_sequence', '<', $beforeSequence))
            ->orderBy('request.submission_sequence')->orderBy('line.position')
            ->get(['request.item_code', 'line.material', 'line.unit', 'line.quantity']);
        $asked = [];
        foreach ($lines as $line) {
            $key = self::key((string) $line->material, (string) $line->unit);
            $before = $asked[$line->item_code][$key]['quantity'] ?? '0.000';
            $asked[(string) $line->item_code][$key] = [
                'name' => (string) $line->material, 'unit' => (string) $line->unit, 'quantity' => (string) BigDecimal::of($before)->plus((string) $line->quantity)->toScale(3),
            ];
        }

        return $asked;
    }

    /**
     * Each line with its need and what was asked before, and whether the request goes above the need. Two lines of the
     * same material (for example 16 mm and 10 mm bars) are added together.
     *
     * @param  list<array{material:string,detail:?string,unit:string,quantity:string}>  $lines
     * @param  array<string,array{name:string,unit:string,need:string}>|null  $needs
     * @param  array<string,array{quantity:string}>  $asked
     * @return array{over:bool,lines:list<array{material:string,detail:?string,unit:string,quantity:string,need:?string,askedBefore:string,listed:?bool}>}
     */
    public function check(array $lines, ?array $needs, array $asked): array
    {
        $totals = [];
        foreach ($lines as $line) {
            $key = self::key($line['material'], $line['unit']);
            $totals[$key] = BigDecimal::of($line['quantity'])->plus($totals[$key] ?? 0);
        }
        $over = false;
        $checked = [];
        foreach ($lines as $line) {
            $key = self::key($line['material'], $line['unit']);
            $before = $asked[$key]['quantity'] ?? '0.000';
            // A material the linked item does not list is not needed by this line as far as the plan knows.
            $need = $needs === null ? null : ($needs[$key]['need'] ?? '0.000');
            $over = $over || ($need !== null && $totals[$key]->plus($before)->isGreaterThan($need));
            // The new numbers go first: a stored line already carries the old ones, and + keeps the left side.
            $checked[] = ['need' => $need, 'askedBefore' => $before, 'listed' => $needs === null ? null : isset($needs[$key])] + $line;
        }

        return ['over' => $over, 'lines' => $checked];
    }

    public static function key(string $material, string $unit): string
    {
        return PurchasingText::key($material).'|'.PurchasingText::key($unit);
    }
}
