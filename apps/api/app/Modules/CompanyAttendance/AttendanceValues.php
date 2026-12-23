<?php

namespace App\Modules\CompanyAttendance;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;
use DateTimeImmutable;

/** Checks what was sent, and does the clock arithmetic of one day in Egypt. */
final class AttendanceValues
{
    public const STATUSES = ['present', 'absent', 'leave'];

    /** A phone or computer clock may be a little fast. */
    private const CLOCK_MINUTES = 10;

    /** The phone wipes unsent work after 7 days; an older "saved at" is a wrong clock and is not written down. */
    private const PHONE_DAYS = 8;

    public static function isDay(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/^20\d{2}-\d{2}-\d{2}$/', $value) !== 1) {
            return false;
        }
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        return $date !== false && $date->format('Y-m-d') === $value;
    }

    public static function isTime(mixed $value): bool
    {
        return is_string($value) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $value) === 1;
    }

    /**
     * Status and times that belong together, and none of them in the future.
     *
     * @return array{status:string,came_at:?string,left_at:?string}|null
     */
    public static function mark(string $day, mixed $status, mixed $cameAt, mixed $leftAt): ?array
    {
        if (! in_array($status, self::STATUSES, true)) {
            return null;
        }
        if ($status !== 'present') {
            return $cameAt === null && $leftAt === null ? ['status' => $status, 'came_at' => null, 'left_at' => null] : null;
        }
        if (! self::isTime($cameAt) || ($leftAt !== null && (! self::isTime($leftAt) || $leftAt === $cameAt))) {
            return null;
        }
        $latest = CarbonImmutable::now()->addMinutes(self::CLOCK_MINUTES);
        if (self::moment($day, $cameAt)->greaterThan($latest) || ($leftAt !== null && self::leaving($day, $cameAt, $leftAt)->greaterThan($latest))) {
            return null;
        }

        return ['status' => $status, 'came_at' => $cameAt, 'left_at' => $leftAt];
    }

    /**
     * A roll call: one entry per person, each with the version the sender last saw (0 for a new mark).
     *
     * @return list<array{personId:string,version:int,savedAt:?CarbonImmutable,mark:array{status:string,came_at:?string,left_at:?string}}>|null
     */
    public static function rollCall(string $day, mixed $marks): ?array
    {
        if (! is_array($marks) || ! array_is_list($marks) || $marks === [] || count($marks) > 500) {
            return null;
        }
        $entries = [];
        foreach ($marks as $value) {
            if (! PeopleValues::hasExactly($value, ['cameAt', 'leftAt', 'personId', 'recordVersion', 'savedOnPhoneAt', 'status'])
                || ! PeopleValues::isUuid($value['personId']) || ! is_int($value['recordVersion']) || $value['recordVersion'] < 0
                || ($value['savedOnPhoneAt'] !== null && ! is_string($value['savedOnPhoneAt']))) {
                return null;
            }
            $mark = self::mark($day, $value['status'], $value['cameAt'], $value['leftAt']);
            $personId = strtolower($value['personId']);
            if ($mark === null || isset($entries[$personId])) {
                return null;
            }
            $entries[$personId] = ['personId' => $personId, 'version' => $value['recordVersion'], 'savedAt' => self::phoneMoment($value['savedOnPhoneAt']), 'mark' => $mark];
        }

        return array_values($entries);
    }

    /** The phone's own time, for information only: an impossible one is left out, and the work is still accepted. */
    public static function phoneMoment(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/', $value) !== 1) {
            return null;
        }
        try {
            $moment = CarbonImmutable::parse($value)->utc();
        } catch (\Throwable) {
            return null;
        }

        return $moment->betweenIncluded(CarbonImmutable::now()->subDays(self::PHONE_DAYS), CarbonImmutable::now()->addMinutes(self::CLOCK_MINUTES)) ? $moment : null;
    }

    private static function moment(string $day, string $time): CarbonImmutable
    {
        return CarbonImmutable::parse($day.' '.$time, CompanyPeopleAccess::TIME_ZONE);
    }

    private static function leaving(string $day, string $cameAt, string $leftAt): CarbonImmutable
    {
        $leaving = self::moment($day, $leftAt);

        return $leftAt > $cameAt ? $leaving : $leaving->addDay();
    }
}
