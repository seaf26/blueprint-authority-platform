<?php

namespace App\Modules\CompanyOvertime;

use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;

/** Checks what was typed about overtime, and counts minutes. A day starts at minute 0; the next one at 1440. */
final class OvertimeValues
{
    public const KINDS = ['before', 'after', 'rest', 'holiday'];

    public const DAY = 1440;

    private const RATES = ['dayRate' => 'day_rate', 'nightRate' => 'night_rate', 'restRate' => 'rest_rate', 'holidayRate' => 'holiday_rate'];

    /** The most minutes a limit can hold: the length of the day, a month of 31 days, and a leap year. */
    private const LIMITS = ['mostDay' => ['most_day', 1440], 'mostMonth' => ['most_month', 44640], 'mostYear' => ['most_year', 527040]];

    /** @return array<string,mixed>|null the columns of a rules entry */
    public static function rules(mixed $value, string $thisMonth): ?array
    {
        if (! PeopleValues::hasExactly($value, ['dayRate', 'extraFrom', 'fromMonth', 'holidayRate', 'mostDay', 'mostMonth', 'mostYear', 'nightFrom', 'nightRate', 'nightTo', 'restRate'])
            || ! self::isMonth($value['fromMonth']) || ! self::isNear($value['fromMonth'], $thisMonth)
            || ! is_int($value['extraFrom']) || $value['extraFrom'] < 1 || $value['extraFrom'] > 240) {
            return null;
        }
        ['nightFrom' => $from, 'nightTo' => $to] = $value;
        $hasNight = $from !== null || $to !== null;
        if ($hasNight ? ! self::isSpan($from, $to) : $value['nightRate'] !== null) {
            return null;
        }
        $row = ['from_month' => $value['fromMonth'], 'night_from' => $from, 'night_to' => $to, 'extra_from' => $value['extraFrom']];
        foreach (self::RATES as $key => $column) {
            // 100 is the pay of a normal hour: a smaller number is an increase typed as if it were the whole.
            if ($value[$key] !== null && (! is_int($value[$key]) || $value[$key] < 100 || $value[$key] > 1000)) {
                return null;
            }
            $row[$column] = $value[$key];
        }
        foreach (self::LIMITS as $key => [$column, $most]) {
            if ($value[$key] !== null && (! is_int($value[$key]) || $value[$key] < 1 || $value[$key] > $most)) {
                return null;
            }
            $row[$column] = $value[$key];
        }

        return $row['most_day'] === null && $row['most_month'] === null && $row['most_year'] === null ? null : $row;
    }

    public static function isMonth(mixed $value): bool
    {
        return is_string($value) && preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $value) === 1;
    }

    /** Two clock times that hold some time between them. */
    public static function isSpan(mixed $from, mixed $to): bool
    {
        return AttendanceValues::isTime($from) && AttendanceValues::isTime($to) && $from !== $to;
    }

    public static function minute(string $time): int
    {
        return (int) substr($time, 0, 2) * 60 + (int) substr($time, 3, 2);
    }

    /**
     * An end that is not after the start is on the next day.
     *
     * @return array{int,int}
     */
    public static function span(string $from, string $to): array
    {
        $start = self::minute($from);
        $end = self::minute($to);

        return [$start, $end > $start ? $end : $end + self::DAY];
    }

    public static function length(string $from, string $to): int
    {
        [$start, $end] = self::span($from, $to);

        return $end - $start;
    }

    /**
     * @param  array{int,int}  $one
     * @param  array{int,int}  $other
     */
    public static function overlap(array $one, array $other): int
    {
        return max(0, min($one[1], $other[1]) - max($one[0], $other[0]));
    }

    /** Minutes of a span that are night, by the company's own hours. */
    public static function night(array $span, object $rules): int
    {
        if ($rules->night_from === null || $span[1] <= $span[0]) {
            return 0;
        }
        [$from, $to] = self::span($rules->night_from, $rules->night_to);
        $minutes = 0;
        for ($day = -1; $day <= 3; $day++) {
            $minutes += self::overlap($span, [$from + $day * self::DAY, $to + $day * self::DAY]);
        }

        return $minutes;
    }

    public static function starts(string $day, string $from): CarbonImmutable
    {
        return CarbonImmutable::parse($day.' '.$from, CompanyPeopleAccess::TIME_ZONE);
    }

    /** Rules start this month, up to a year back (work already done) or a year ahead. */
    private static function isNear(string $month, string $thisMonth): bool
    {
        $number = static fn (string $value): int => (int) substr($value, 0, 4) * 12 + (int) substr($value, 5, 2);

        return abs($number($month) - $number($thisMonth)) <= 12;
    }
}
