<?php

namespace Tests\Unit\Contracts;

use App\Modules\Contracts\Services\ContractProgrammeActivitySet;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class ContractProgrammeActivitySetTest extends TestCase
{
    public function test_preserves_dynamically_named_disciplines_milestones_resources_and_supplied_cash_flow(): void
    {
        $activities = ContractProgrammeActivitySet::normalize([
            $this->activity('A-1', [], 'façade', '2026-10-01', '2026-10-10', [
                ['period' => '2026-10-01', 'amount_minor' => 12345, 'currency' => 'EGP'],
            ]),
            $this->activity('A-2', ['A-1'], 'MEP / HVAC', '2026-10-11', '2026-10-20', []),
        ]);

        self::assertSame('façade', $activities[0]['discipline']);
        self::assertSame('milestone:A', $activities[0]['milestone_ref']);
        self::assertSame(['A-1'], $activities[1]['predecessors']);
        self::assertSame(12345, $activities[0]['cash_flow'][0]['amount_minor']);
    }

    public function test_unapproved_duration_and_calendar_terms_remain_unset_in_the_versioned_activity(): void
    {
        $activity = $this->activity('A-1', [], 'civil', '2026-10-01', '2026-10-10');
        $activity['duration_days'] = null;
        $activity['calendar_ref'] = null;

        $normalized = ContractProgrammeActivitySet::normalize([$activity]);

        self::assertNull($normalized[0]['duration_days']);
        self::assertNull($normalized[0]['calendar_ref']);
        self::assertTrue($normalized[0]['critical_path']);
        self::assertSame('milestone:A', $normalized[0]['milestone_ref']);
    }

    public function test_rejects_supplied_duration_above_the_supported_integer_bound(): void
    {
        $activity = $this->activity('A-1', [], 'civil', '2026-10-01', '2026-10-10');
        $activity['duration_days'] = 36501;

        $this->expectException(InvalidArgumentException::class);
        ContractProgrammeActivitySet::normalize([$activity]);
    }

    public function test_rejects_predecessors_outside_the_programme_version(): void
    {
        $this->expectException(InvalidArgumentException::class);
        ContractProgrammeActivitySet::normalize([$this->activity('A-1', ['foreign'], 'civil', '2026-10-01', '2026-10-10')]);
    }

    public function test_rejects_cyclic_activity_dependencies(): void
    {
        $this->expectException(InvalidArgumentException::class);
        ContractProgrammeActivitySet::normalize([
            $this->activity('A-1', ['A-2'], 'civil', '2026-10-01', '2026-10-10'),
            $this->activity('A-2', ['A-1'], 'civil', '2026-10-11', '2026-10-20'),
        ]);
    }

    public function test_rejects_invalid_or_reversed_schedule_dates(): void
    {
        $this->expectException(InvalidArgumentException::class);
        ContractProgrammeActivitySet::normalize([$this->activity('A-1', [], 'civil', '2026-02-30', '2026-02-01')]);
    }

    /** @param list<string> $predecessors
     *  @param list<array{period:string,amount_minor:int,currency:string}> $cashFlow
     *  @return array<string,mixed>
     */
    private function activity(string $id, array $predecessors, string $discipline, string $start, string $end, array $cashFlow = []): array
    {
        return [
            'activity_id' => $id,
            'discipline' => $discipline,
            'planned_start' => $start,
            'planned_end' => $end,
            'duration_days' => 10,
            'predecessors' => $predecessors,
            'resources' => ['crew-1'],
            'milestone_ref' => 'milestone:A',
            'critical_path' => true,
            'cash_flow' => $cashFlow,
        ];
    }
}
