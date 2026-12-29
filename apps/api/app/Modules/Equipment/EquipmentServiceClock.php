<?php

namespace App\Modules\Equipment;

use Carbon\CarbonImmutable;

/**
 * Counts the hours since a machine's last service and says when the next one is due (spec 376). The hour meter wins over
 * the daily reports; only the days after the newest reading are added to it, so no hour is counted twice.
 *
 * @phpstan-type Reading array{on:string,meter:float}
 */
final class EquipmentServiceClock
{
    private const SOON_HOURS = 50;

    private const SOON_DAYS = 14;

    private const SUGGEST_WITHIN_DAYS = 60;

    /**
     * @param  Reading  $last  the last service; its meter may be null
     * @param  list<Reading>  $readings  oldest first
     * @param  array<string,float>  $worked  hours by day from the daily reports, oldest first
     *
     * @phpstan-param array{on:string,meter:?float} $last
     *
     * @return array{hours:float,source:string,otherHours:?float,meterLower:bool,meterNow:?float,meterOn:?string,hoursLeft:?float,dueOn:?string,daysLeft:?int,state:string,reachedOn:?string,expectedOn:?string}
     */
    public static function count(?int $everyHours, ?int $everyMonths, array $last, array $readings, array $worked, string $today): array
    {
        $worked = array_filter($worked, static fn (string $day): bool => $day > $last['on'] && $day <= $today, ARRAY_FILTER_USE_KEY);
        $newest = null;
        foreach ($readings as $reading) {
            // Read on the day of the service but lower: it was read before the service was done.
            if ($reading['on'] > $last['on'] || ($reading['on'] === $last['on'] && $last['meter'] !== null && $reading['meter'] >= $last['meter'])) {
                $newest = $reading;
            }
        }
        $lower = $newest !== null && $last['meter'] !== null && $newest['meter'] < $last['meter'];
        $byMeter = $last['meter'] !== null && ! $lower;
        $base = $newest !== null && $byMeter ? $newest : ['on' => $last['on'], 'meter' => (float) $last['meter']];
        $start = $byMeter ? $base['meter'] - (float) $last['meter'] : 0.0;
        $after = $byMeter ? array_filter($worked, static fn (string $day): bool => $day > $base['on'], ARRAY_FILTER_USE_KEY) : $worked;
        $hours = round($start + array_sum($after), 1);
        $reported = round(array_sum($worked), 1);

        // The day the count reached so many hours, so the bell can say since when.
        $reached = static function (float $limit) use ($start, $base, $after): ?string {
            $sum = $start;
            if ($sum >= $limit) {
                return $base['on'];
            }
            foreach ($after as $day => $one) {
                $sum += $one;
                if (round($sum, 1) >= $limit) {
                    return (string) $day;
                }
            }

            return null;
        };
        $dueOn = $everyMonths === null ? null : CarbonImmutable::parse($last['on'])->addMonthsNoOverflow($everyMonths)->toDateString();
        $soonOn = $dueOn === null ? null : max($last['on'], CarbonImmutable::parse($dueOn)->subDays(self::SOON_DAYS)->toDateString());
        $due = array_filter([$everyHours === null ? null : $reached($everyHours), $dueOn !== null && $dueOn <= $today ? $dueOn : null]);
        $soon = array_filter([
            $everyHours === null ? null : $reached($everyHours - min(self::SOON_HOURS, $everyHours / 5)),
            $soonOn !== null && $soonOn <= $today ? $soonOn : null,
        ]);
        $hoursLeft = $everyHours === null ? null : round($everyHours - $hours, 1);

        return [
            'hours' => $hours, 'source' => $byMeter ? 'meter' : 'reports',
            // The count that was not used, when the meter was: the daily reports since the service.
            'otherHours' => $byMeter && $worked !== [] ? $reported : null, 'meterLower' => $lower,
            'hoursLeft' => $hoursLeft, 'dueOn' => $dueOn, 'daysLeft' => $dueOn === null ? null : EquipmentValues::daysLeft($dueOn, $today),
            'state' => $due !== [] ? 'due' : ($soon !== [] ? 'soon' : 'ok'),
            'reachedOn' => $due !== [] ? min($due) : ($soon !== [] ? min($soon) : null),
            'expectedOn' => self::expectedOn($hoursLeft, $dueOn, $worked, $today),
        ] + self::meterNow($readings, $worked, $last);
    }

    /**
     * The newest reading, and what the meter should show now with the hours worked since.
     *
     * @param  list<Reading>  $readings
     * @param  array<string,float>  $worked
     * @param  array{on:string,meter:?float}|null  $last
     * @return array{meterNow:?float,meterOn:?string}
     */
    public static function meterNow(array $readings, array $worked, ?array $last = null): array
    {
        $newest = $readings === [] ? null : $readings[count($readings) - 1];
        if ($last !== null && $last['meter'] !== null && ($newest === null || $newest['on'] < $last['on'])) {
            $newest = $last;
        }
        if ($newest === null) {
            return ['meterNow' => null, 'meterOn' => null];
        }
        $after = array_filter($worked, static fn (string $day): bool => $day > $newest['on'], ARRAY_FILTER_USE_KEY);

        return ['meterNow' => round((float) $newest['meter'] + array_sum($after), 1), 'meterOn' => $newest['on']];
    }

    /**
     * A day for the service: the last free Friday before it falls due, or else the first free day.
     *
     * @param  list<array{from:string,until:string}>  $taken
     */
    public static function suggest(?string $expectedOn, array $taken, string $today): ?string
    {
        $limit = $expectedOn ?? CarbonImmutable::parse($today)->addDays(30)->toDateString();
        $first = $friday = null;
        for ($i = 1; $i <= self::SUGGEST_WITHIN_DAYS; $i++) {
            $day = CarbonImmutable::parse($today)->addDays($i);
            $date = $day->toDateString();
            foreach ($taken as $one) {
                if ($date >= $one['from'] && $date <= $one['until']) {
                    continue 2;
                }
            }
            $first ??= $date;
            if ($day->isFriday() && $date <= $limit) {
                $friday = $date;
            }
        }

        return $friday ?? $first;
    }

    /**
     * When it should fall due, at the hours a day this machine has worked over the last 30 days.
     *
     * @param  array<string,float>  $worked
     */
    private static function expectedOn(?float $hoursLeft, ?string $dueOn, array $worked, string $today): ?string
    {
        // Already over by hours: it is due now, whatever the months say.
        if ($hoursLeft !== null && $hoursLeft <= 0) {
            return $dueOn === null ? $today : min($dueOn, $today);
        }
        $since = CarbonImmutable::parse($today)->subDays(30)->toDateString();
        $recent = array_filter($worked, static fn (string $day): bool => $day > $since, ARRAY_FILTER_USE_KEY);
        $days = $recent === [] ? 0 : max(1, EquipmentValues::daysLeft($today, (string) min(array_keys($recent))) + 1);
        $perDay = $days === 0 ? 0.0 : array_sum($recent) / $days;
        $byHours = $hoursLeft === null || $perDay <= 0 ? null : CarbonImmutable::parse($today)->addDays((int) min(3650, max(0, floor($hoursLeft / $perDay))))->toDateString();
        $both = array_filter([$byHours, $dueOn]);

        return $both === [] ? null : max($today, min($both));
    }
}
