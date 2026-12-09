<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\DailyReportSheets;
use PHPUnit\Framework\TestCase;

/** Owner request 2026-12-08: the daily report's paper-form details accept only known, bounded values. */
final class DailyReportSheetsNormalizeTest extends TestCase
{
    /** @return array<string,mixed> */
    private function sheet(): array
    {
        return [
            'weatherCondition' => 'good', 'temperature' => ' 31 °C ', 'humidity' => '40 %', 'notes' => null,
            'activities' => [['activity' => 'Raft pour', 'location' => 'Axis A-C', 'hours' => '10'], ['activity' => ' ', 'location' => null, 'hours' => '']],
            'materials' => [], 'staff' => [['role' => 'Site engineer', 'count' => 2]],
            'workers' => [['trade' => 'Carpenter', 'count' => 14, 'notes' => null]],
            'equipment' => [['name' => 'Concrete pump', 'count' => 1, 'location' => null, 'notes' => null]],
        ];
    }

    public function test_it_trims_text_and_drops_blank_rows(): void
    {
        $sheet = DailyReportSheets::normalize($this->sheet());

        $this->assertNotNull($sheet);
        $this->assertSame('31 °C', $sheet['temperature']);
        $this->assertCount(1, $sheet['activities']);
        $this->assertSame(14, $sheet['workers'][0]['count']);
    }

    public function test_it_refuses_unknown_or_missing_fields_and_bad_values(): void
    {
        $extra = $this->sheet() + ['secret' => 'x'];
        $missing = $this->sheet();
        unset($missing['equipment']);
        $weather = ['weatherCondition' => 'stormy'] + $this->sheet();
        $negative = $this->sheet();
        $negative['staff'][0]['count'] = -1;
        $long = $this->sheet();
        $long['notes'] = str_repeat('a', 2001);
        $tooMany = $this->sheet();
        $tooMany['materials'] = array_fill(0, 41, ['material' => 'x', 'quantity' => null, 'notes' => null]);
        $badRow = $this->sheet();
        $badRow['activities'][0]['extra'] = 'x';

        foreach ([$extra, $missing, $weather, $negative, $long, $tooMany, $badRow, 'text', null] as $input) {
            $this->assertNull(DailyReportSheets::normalize($input));
        }
    }
}
