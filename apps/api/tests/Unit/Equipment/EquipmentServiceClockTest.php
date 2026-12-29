<?php

namespace Tests\Unit\Equipment;

use App\Modules\Equipment\EquipmentServiceClock;
use App\Modules\Equipment\EquipmentValues;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

/** Spec 376 part 6: which count wins, and when the next service is due. */
final class EquipmentServiceClockTest extends TestCase
{
    private const TODAY = '2026-12-23';

    public function test_the_hour_meter_wins_and_no_hour_is_counted_twice(): void
    {
        $last = ['on' => '2026-12-01', 'meter' => 4590.0];
        $worked = ['2026-12-01' => 5.0, '2026-12-02' => 8.0, '2026-12-10' => 8.0, '2026-12-11' => 9.0, '2026-12-12' => 9.5];
        // 4,790 on the 10th: 200 hours. The 10th itself is already on the meter; the 11th and 12th are added.
        $count = $this->clock(250, null, $last, [['on' => '2026-12-10', 'meter' => 4790.0]], $worked);
        $this->assertSame([218.5, 'meter', 34.5, 31.5, 'soon', 4808.5, '2026-12-10'], [$count['hours'], $count['source'], $count['otherHours'], $count['hoursLeft'], $count['state'], $count['meterNow'], $count['meterOn']]);
        $this->assertSame('2026-12-10', $count['reachedOn']);
        // Two readings: only the newest counts, and only the days after it.
        $count = $this->clock(250, null, $last, [['on' => '2026-12-10', 'meter' => 4790.0], ['on' => '2026-12-12', 'meter' => 4841.0]], $worked);
        $this->assertSame([251.0, -1.0, 'due', '2026-12-12'], [$count['hours'], $count['hoursLeft'], $count['state'], $count['reachedOn']]);
    }

    public function test_without_a_meter_the_daily_reports_are_counted_from_the_day_after(): void
    {
        $worked = ['2026-12-01' => 5.0, '2026-12-02' => 40.0, '2026-12-03' => 6.0];
        $count = $this->clock(50, null, ['on' => '2026-12-01', 'meter' => null], [['on' => '2026-12-02', 'meter' => 900.0]], $worked);
        $this->assertSame([46.0, 'reports', null, 4.0, 'soon', '2026-12-02', false], [$count['hours'], $count['source'], $count['otherHours'], $count['hoursLeft'], $count['state'], $count['reachedOn'], $count['meterLower']]);
        // The meter is still shown, with the hours since.
        $this->assertSame([906.0, '2026-12-02'], [$count['meterNow'], $count['meterOn']]);
    }

    public function test_a_meter_lower_than_at_the_service_is_not_used(): void
    {
        $count = $this->clock(250, null, ['on' => '2026-12-01', 'meter' => 4590.0], [['on' => '2026-12-05', 'meter' => 12.0]], ['2026-12-02' => 8.0, '2026-12-06' => 7.0]);
        $this->assertSame([15.0, 'reports', true], [$count['hours'], $count['source'], $count['meterLower']]);
        // Read on the day of the service, before it: ignored, not "lower".
        $count = $this->clock(250, null, ['on' => '2026-12-01', 'meter' => 4590.0], [['on' => '2026-12-01', 'meter' => 4588.0]], ['2026-12-02' => 8.0]);
        $this->assertSame([8.0, 'meter', false], [$count['hours'], $count['source'], $count['meterLower']]);
    }

    public function test_by_months_and_whichever_comes_first(): void
    {
        $last = ['on' => '2026-06-30', 'meter' => null];
        $count = $this->clock(null, 6, $last, [], []);
        $this->assertSame(['2026-12-30', 7, 'soon', '2026-12-16', null], [$count['dueOn'], $count['daysLeft'], $count['state'], $count['reachedOn'], $count['hoursLeft']]);
        $this->assertSame(['due', '2026-12-10'], array_values(array_intersect_key($this->clock(250, 6, $last, [], ['2026-12-10' => 251.0]), ['state' => 1, 'reachedOn' => 1])));
        $this->assertSame('due', $this->clock(250, 5, $last, [], [])['state']);
        $this->assertSame('ok', $this->clock(250, 12, $last, [], ['2026-12-10' => 100.0])['state']);
        // 31 August + 6 months is the last day of February.
        $this->assertSame('2027-02-28', $this->clock(null, 6, ['on' => '2026-08-31', 'meter' => null], [], [])['dueOn']);
    }

    public function test_the_suggested_day_is_the_last_free_friday_before_it_is_due(): void
    {
        // 25 December 2026 and 1 January 2027 are Fridays.
        $this->assertSame('2027-01-01', EquipmentServiceClock::suggest('2027-01-05', [], self::TODAY));
        $this->assertSame('2026-12-25', EquipmentServiceClock::suggest('2027-01-05', [['from' => '2026-12-30', 'until' => '2027-01-02']], self::TODAY));
        $this->assertSame('2026-12-29', EquipmentServiceClock::suggest('2026-12-24', [['from' => '2026-12-20', 'until' => '2026-12-28']], self::TODAY));
        $this->assertNull(EquipmentServiceClock::suggest(null, [['from' => '2026-12-01', 'until' => '2027-12-31']], self::TODAY));
    }

    public function test_when_it_is_expected_to_fall_due_follows_the_recent_hours(): void
    {
        $worked = [];
        for ($day = 14; $day <= 23; $day++) {
            $worked["2026-12-{$day}"] = 8.0;
        }
        $count = $this->clock(120, null, ['on' => '2026-12-13', 'meter' => null], [], $worked);
        $this->assertSame([40.0, '2026-12-28'], [$count['hoursLeft'], $count['expectedOn']]);
        // Over its hours with months still to go, and no recent hours to go by: due now, so the first free day is offered.
        $over = $this->clock(250, 6, ['on' => '2026-10-01', 'meter' => 1000.0], [['on' => self::TODAY, 'meter' => 1255.5]], []);
        $this->assertSame(['due', self::TODAY], [$over['state'], $over['expectedOn']]);
    }

    public function test_minutes_are_split_by_the_day_in_egypt(): void
    {
        $this->assertSame(['2026-12-23' => 60, '2026-12-24' => 1440, '2026-12-25' => 90], EquipmentValues::minutesByDay(
            CarbonImmutable::parse('2026-12-23T21:00:00Z'), CarbonImmutable::parse('2026-12-24T23:30:00Z'),
        ));
        $this->assertSame([], EquipmentValues::minutesByDay(CarbonImmutable::parse('2026-12-23T21:00:00Z'), CarbonImmutable::parse('2026-12-23T21:00:00Z')));
    }

    /**
     * @param  array{on:string,meter:?float}  $last
     * @param  list<array{on:string,meter:float}>  $readings
     * @param  array<string,float>  $worked
     * @return array<string,mixed>
     */
    private function clock(?int $hours, ?int $months, array $last, array $readings, array $worked): array
    {
        return EquipmentServiceClock::count($hours, $months, $last, $readings, $worked, self::TODAY);
    }
}
