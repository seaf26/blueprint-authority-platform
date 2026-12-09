<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Itp\SiteItpLines;
use App\Modules\Site\Itp\SiteItpRequirement;
use PHPUnit\Framework\TestCase;

/** Inspection and Test Plan lines and how many checks each needs (spec 341). */
final class SiteItpTest extends TestCase
{
    /** @return array<string,mixed> */
    private function line(array $overrides = []): array
    {
        return $overrides + [
            'key' => 'rebar-1', 'discipline' => 'Structural', 'scope' => 'prefix', 'codePrefix' => 'C-',
            'activity' => '  Rebar inspection before pour ', 'check' => 'inspection', 'frequency' => 'eachPour',
            'point' => 'hold', 'responsible' => 'consultant', 'specRef' => 'Spec 03 20 00', 'criteria' => 'Cover 50 mm',
        ];
    }

    public function test_lines_are_checked_and_cleaned(): void
    {
        $clean = SiteItpLines::normalize([$this->line()]);
        $this->assertNotNull($clean);
        $this->assertSame('Rebar inspection before pour', $clean[0]['activity']);
        $this->assertNull($clean[0]['workItemId']);
        $this->assertNull($clean[0]['workItemCode']);
        $this->assertNull($clean[0]['every']);
        $this->assertNull($clean[0]['dueWithinDays']);

        $id = 'A1B2C3D4-0000-4000-8000-000000000001';
        $byLine = SiteItpLines::normalize([$this->line(['scope' => 'line', 'workItemId' => $id, 'codePrefix' => null])]);
        $this->assertSame(strtolower($id), $byLine[0]['workItemId']);
        $this->assertSame([strtolower($id)], SiteItpLines::workItemIds($byLine));

        $volume = SiteItpLines::normalize([$this->line(['check' => 'cube-test-report', 'frequency' => 'perVolume', 'every' => 50, 'dueWithinDays' => 2])]);
        $this->assertSame(50.0, $volume[0]['every']);
        $this->assertSame(2, $volume[0]['dueWithinDays']);
    }

    public function test_bad_lines_are_refused(): void
    {
        $this->assertNull(SiteItpLines::normalize('x'));
        $this->assertNull(SiteItpLines::normalize([$this->line(), $this->line()]), 'duplicate keys');
        $this->assertNull(SiteItpLines::normalize([$this->line(['discipline' => 'civil'])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['check' => 'no-such-form'])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['scope' => 'line'])]), 'line scope needs a BOQ line');
        $this->assertNull(SiteItpLines::normalize([$this->line(['codePrefix' => ''])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['frequency' => 'perVolume'])]), 'volume needs every');
        $this->assertNull(SiteItpLines::normalize([$this->line(['frequency' => 'everyDays', 'every' => 1.5])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['every' => 3])]), 'every only with volume or days');
        $this->assertNull(SiteItpLines::normalize([$this->line(['dueWithinDays' => -1])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['activity' => ' '])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['extra' => 1])]));
        $this->assertNull(SiteItpLines::normalize([$this->line(['key' => 'Bad Key'])]));
        $this->assertSame([], SiteItpLines::normalize([]));
    }

    public function test_each_pour_and_overdue(): void
    {
        $line = SiteItpLines::normalize([$this->line(['dueWithinDays' => 1])])[0];
        $pours = [['date' => '2026-12-05', 'volume' => 30.0], ['date' => '2026-12-01', 'volume' => 20.0]];

        $result = SiteItpRequirement::evaluate($line, 1, 0, $pours, '2026-12-01', '2026-12-09');
        $this->assertSame(2, $result['required']);
        $this->assertSame('missing', $result['status']);
        $this->assertSame('2026-12-06', $result['dueDate'], 'second pour 5 Dec + 1 day');
        $this->assertTrue($result['overdue']);
        $this->assertSame(50.0, $result['poured']);
        $this->assertSame(2, $result['pours']);

        $done = SiteItpRequirement::evaluate($line, 2, 0, $pours, '2026-12-01', '2026-12-09');
        $this->assertSame('done', $done['status']);
        $this->assertFalse($done['overdue']);

        $noGrace = SiteItpRequirement::evaluate(SiteItpLines::normalize([$this->line()])[0], 0, 1, $pours, '2026-12-01', '2026-12-09');
        $this->assertSame('missing', $noGrace['status']);
        $this->assertFalse($noGrace['overdue'], 'without dueWithinDays a missing check is never overdue');
        $this->assertNull($noGrace['dueDate']);
        $this->assertSame(1, $noGrace['pending']);
    }

    public function test_per_volume_counts_each_block_or_part(): void
    {
        $line = SiteItpLines::normalize([$this->line(['check' => 'cube-test-report', 'frequency' => 'perVolume', 'every' => 50])])[0];
        $pours = [['date' => '2026-12-01', 'volume' => 30.0], ['date' => '2026-12-03', 'volume' => 30.0], ['date' => '2026-12-04', 'volume' => 40.0]];
        $this->assertSame(2, SiteItpRequirement::evaluate($line, 0, 0, $pours, '2026-12-01', '2026-12-09')['required'], '100 m³ = 2 sets');
        $pours[] = ['date' => '2026-12-05', 'volume' => 0.5];
        $this->assertSame(3, SiteItpRequirement::evaluate($line, 0, 0, $pours, '2026-12-01', '2026-12-09')['required'], '100.5 m³ = 3 sets');
        $this->assertSame('notStarted', SiteItpRequirement::evaluate($line, 0, 0, [], null, '2026-12-09')['status']);
    }

    public function test_once_and_every_days(): void
    {
        $once = SiteItpLines::normalize([$this->line(['frequency' => 'once', 'dueWithinDays' => 3])])[0];
        $this->assertSame('notStarted', SiteItpRequirement::evaluate($once, 0, 0, [], null, '2026-12-09')['status']);
        $started = SiteItpRequirement::evaluate($once, 0, 0, [], '2026-12-08', '2026-12-09');
        $this->assertSame(1, $started['required']);
        $this->assertSame('2026-12-11', $started['dueDate']);
        $this->assertFalse($started['overdue']);

        $weekly = SiteItpLines::normalize([$this->line(['frequency' => 'everyDays', 'every' => 7, 'dueWithinDays' => 0])])[0];
        $result = SiteItpRequirement::evaluate($weekly, 1, 0, [], '2026-11-20', '2026-12-09');
        $this->assertSame(3, $result['required'], '20 Nov, 27 Nov, 4 Dec');
        $this->assertSame('2026-11-27', $result['dueDate']);
        $this->assertTrue($result['overdue']);
    }
}
