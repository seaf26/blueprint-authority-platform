<?php

namespace App\Modules\CompanyLeave;

use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;

/** Checks what was typed about leave, and counts days. Each reader answers null when the value cannot be accepted. */
final class LeaveValues
{
    /** @return array{name_ar:?string,name_en:?string,days_per_year:?int,uncounted_weekdays:list<int>,asks_paper:bool,is_offered:bool,from_year:int}|null */
    public static function type(mixed $value, int $thisYear): ?array
    {
        if (! PeopleValues::hasExactly($value, ['asksPaper', 'daysPerYear', 'fromYear', 'isOffered', 'nameAr', 'nameEn', 'uncountedWeekdays'])
            || ! is_bool($value['asksPaper']) || ! is_bool($value['isOffered'])
            || ! is_int($value['fromYear']) || abs($value['fromYear'] - $thisYear) > 1
            || ($value['daysPerYear'] !== null && (! is_int($value['daysPerYear']) || $value['daysPerYear'] < 1 || $value['daysPerYear'] > 366))) {
            return null;
        }
        $names = [self::name($value['nameAr']), self::name($value['nameEn'])];
        $weekdays = $value['uncountedWeekdays'];
        if ($names === [null, null] || in_array(false, $names, true) || ! is_array($weekdays) || ! array_is_list($weekdays)
            || count($weekdays) > 6 || count(array_unique($weekdays, SORT_REGULAR)) !== count($weekdays)
            || array_filter($weekdays, static fn (mixed $day): bool => ! is_int($day) || $day < 0 || $day > 6) !== []) {
            return null;
        }
        sort($weekdays);

        return [
            'name_ar' => $names[0], 'name_en' => $names[1], 'days_per_year' => $value['daysPerYear'], 'uncounted_weekdays' => $weekdays,
            'asks_paper' => $value['asksPaper'], 'is_offered' => $value['isOffered'], 'from_year' => $value['fromYear'],
        ];
    }

    /** Whole or half days, for the balance a person starts with and what HR adds or takes off. */
    public static function days(mixed $value, float $least, float $most): ?float
    {
        return (is_int($value) || is_float($value)) && $value >= $least && $value <= $most && fmod(abs($value) * 2, 1.0) === 0.0 ? (float) $value : null;
    }

    public static function isRange(mixed $first, mixed $last): bool
    {
        return AttendanceValues::isDay($first) && AttendanceValues::isDay($last) && $first <= $last;
    }

    /** @param list<int> $uncounted days of the week that are not counted */
    public static function count(string $first, string $last, array $uncounted): int
    {
        $count = 0;
        for ($day = CarbonImmutable::parse($first); $day->toDateString() <= $last; $day = $day->addDay()) {
            $count += in_array($day->dayOfWeek, $uncounted, true) ? 0 : 1;
        }

        return $count;
    }

    /** One line of text; null when it is empty, false when it cannot be accepted. */
    private static function name(mixed $value): string|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > 80 || preg_match('/[\x00-\x1F\x7F]/u', $value) !== 0) {
            return false;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }
}
