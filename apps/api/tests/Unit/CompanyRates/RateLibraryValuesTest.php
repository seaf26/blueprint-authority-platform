<?php

namespace Tests\Unit\CompanyRates;

use App\Modules\CompanyRates\RateLibraryValues;
use App\Modules\Site\Services\DailyReportSheets;
use PHPUnit\Framework\TestCase;

/** The private rate library, price build-ups and the daily report output columns (spec 346). */
final class RateLibraryValuesTest extends TestCase
{
    /** @return array<string,mixed> */
    private function raftConcrete(): array
    {
        return [
            'code' => 'CON-RAFT', 'description' => ' Raft concrete C30, pumped ', 'unit' => 'm3', 'discipline' => 'structural',
            'crew' => '1 foreman + 6 labourers + pump', 'outputPerDay' => 120, 'notes' => null,
            'parts' => [
                ['kind' => 'material', 'name' => 'Ready-mix C30', 'unit' => 'm3', 'quantity' => 1, 'wastePct' => 2.5, 'unitCost' => 2100],
                ['kind' => 'labour', 'name' => 'Concrete gang', 'unit' => 'day', 'quantity' => 0.00833, 'wastePct' => 0, 'unitCost' => 4200],
                ['kind' => 'equipment', 'name' => 'Pump 36 m', 'unit' => 'day', 'quantity' => 0.00833, 'wastePct' => 0, 'unitCost' => 9000],
            ],
        ];
    }

    public function test_item_is_tidied_and_costed(): void
    {
        $item = RateLibraryValues::normalizeItem($this->raftConcrete());
        $this->assertNotNull($item);
        $this->assertSame('Raft concrete C30, pumped', $item['description']);
        $this->assertSame(120.0, $item['outputPerDay']);
        $cost = RateLibraryValues::cost($item['parts']);
        $this->assertSame(2152.5, $cost['material']);
        $this->assertSame(34.99, $cost['labour']);
        $this->assertSame(74.97, $cost['equipment']);
        $this->assertSame(2262.46, $cost['total']);
    }

    public function test_item_rejects_bad_values(): void
    {
        $bad = [
            ['code' => 'has space'], ['code' => ''], ['description' => '  '], ['unit' => null], ['discipline' => 'magic'],
            ['outputPerDay' => 0], ['outputPerDay' => '120'], ['parts' => [['kind' => 'tool', 'name' => 'x', 'unit' => 'u', 'quantity' => 1, 'wastePct' => 0, 'unitCost' => 1]]],
            ['parts' => [['kind' => 'material', 'name' => 'x', 'unit' => 'u', 'quantity' => 0, 'wastePct' => 0, 'unitCost' => 1]]],
            ['parts' => [['kind' => 'material', 'name' => 'x', 'unit' => 'u', 'quantity' => 1, 'wastePct' => 101, 'unitCost' => 1]]],
            ['extra' => 1],
        ];
        foreach ($bad as $change) {
            $this->assertNull(RateLibraryValues::normalizeItem(array_merge($this->raftConcrete(), $change)), json_encode($change) ?: '');
        }
        $missing = $this->raftConcrete();
        unset($missing['notes']);
        $this->assertNull(RateLibraryValues::normalizeItem($missing));
    }

    public function test_buildup_prices_lines_with_overhead_then_profit(): void
    {
        $buildup = RateLibraryValues::normalizeBuildup([
            'title' => 'External works bid', 'reference' => 'TND-20261209-002', 'currency' => 'EGP', 'overheadPct' => 10, 'profitPct' => 5,
            'lines' => [
                ['ref' => '03.01', 'description' => 'Raft concrete', 'unit' => 'm3', 'quantity' => 100, 'rateItemId' => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'manualRate' => null],
                ['ref' => '03.02', 'description' => 'Kerbs', 'unit' => 'm', 'quantity' => 10, 'rateItemId' => null, 'manualRate' => 200],
                ['ref' => '03.03', 'description' => 'Not priced yet', 'unit' => 'm2', 'quantity' => 5, 'rateItemId' => null, 'manualRate' => null],
                ['ref' => '03.04', 'description' => 'Deleted item', 'unit' => 'm2', 'quantity' => 5, 'rateItemId' => 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'manualRate' => null],
            ],
        ]);
        $this->assertNotNull($buildup);
        $priced = RateLibraryValues::price($buildup, ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' => ['code' => 'CON-RAFT', 'unit' => 'm3', 'cost' => ['total' => 2262.46]]]);
        $this->assertSame(2613.14, $priced['lines'][0]['unitRate']);
        $this->assertSame(261314.0, $priced['lines'][0]['amount']);
        $this->assertSame('CON-RAFT', $priced['lines'][0]['rateItemCode']);
        $this->assertSame(231.0, $priced['lines'][1]['unitRate']);
        $this->assertSame(2310.0, $priced['lines'][1]['amount']);
        $this->assertNull($priced['lines'][2]['amount']);
        $this->assertTrue($priced['lines'][3]['rateItemMissing']);
        $this->assertSame(2, $priced['unpriced']);
        $this->assertSame(263624.0, $priced['total']);
        $this->assertSame(228246.0, $priced['direct']);
        $this->assertNull(RateLibraryValues::normalizeBuildup(['title' => 'x', 'reference' => null, 'currency' => 'egp', 'overheadPct' => 0, 'profitPct' => 0, 'lines' => []]));
        $this->assertNull(RateLibraryValues::normalizeBuildup(['title' => 'x', 'reference' => null, 'currency' => 'EGP', 'overheadPct' => 0, 'profitPct' => 120, 'lines' => []]));
    }

    public function test_daily_report_activity_rows_accept_output_columns(): void
    {
        $sheet = ['weatherCondition' => null, 'temperature' => null, 'humidity' => null, 'notes' => null,
            'materials' => [], 'staff' => [], 'workers' => [], 'equipment' => [],
            'activities' => [
                ['activity' => 'Old row', 'location' => null, 'hours' => null],
                ['activity' => 'Raft pour zone 2', 'location' => 'Zone 2', 'hours' => '07-17', 'quantityDone' => 96.5, 'unit' => 'm3', 'crews' => 1,
                    'rateItemId' => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
            ]];
        $clean = DailyReportSheets::normalize($sheet);
        $this->assertNotNull($clean);
        $this->assertSame(['activity' => 'Old row', 'location' => null, 'hours' => null], $clean['activities'][0]);
        $this->assertSame(96.5, $clean['activities'][1]['quantityDone']);
        $this->assertSame($clean, DailyReportSheets::normalize($clean));
        foreach ([['rateItemId' => 'not-a-uuid'], ['quantityDone' => -1], ['quantityDone' => '5'], ['crews' => 1.5], ['other' => 1]] as $change) {
            $bad = $sheet;
            $bad['activities'][1] = array_merge($bad['activities'][1], $change);
            $this->assertNull(DailyReportSheets::normalize($bad), json_encode($change) ?: '');
        }
        $partial = $sheet;
        unset($partial['activities'][0]['hours']);
        $this->assertNull(DailyReportSheets::normalize($partial));
    }
}
