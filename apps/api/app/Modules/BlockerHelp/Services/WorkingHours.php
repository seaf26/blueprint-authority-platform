<?php

namespace App\Modules\BlockerHelp\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Owner request 2026-12-17: reminders reach people in working hours only. Working hours are Sunday to Thursday,
 * 08:00 to 17:00 in the project's own time zone (Egypt's working week); outside them a reminder waits for the next
 * working morning. Urgent alerts do not wait.
 */
final class WorkingHours
{
    public const DEFAULT_ZONE = 'Africa/Cairo';

    private const START_HOUR = 8;

    private const END_HOUR = 17;

    /** Carbon day numbers: 0 Sunday … 6 Saturday. Friday and Saturday are off. */
    private const WORK_DAYS = [0, 1, 2, 3, 4];

    public function timezone(string $projectId): string
    {
        $zone = (string) (DB::table('projects')->where('id', $projectId)->value('timezone') ?? 'Africa/Cairo');
        try {
            new \DateTimeZone($zone);

            return $zone;
        } catch (Throwable) {
            return 'Africa/Cairo';
        }
    }

    /** When a reminder made now may be delivered (now, when inside working hours). */
    public function nextDelivery(string $projectId, ?CarbonImmutable $now = null): CarbonImmutable
    {
        $now ??= CarbonImmutable::now('UTC');
        $local = $now->setTimezone($this->timezone($projectId));
        if ($this->isWorking($local)) {
            return $now;
        }
        $day = $local->hour < self::START_HOUR ? $local->startOfDay() : $local->startOfDay()->addDay();
        while (! in_array($day->dayOfWeek, self::WORK_DAYS, true)) {
            $day = $day->addDay();
        }

        return $day->setTime(self::START_HOUR, 0)->setTimezone('UTC');
    }

    /**
     * The working day that is on now, or the last one that began: when it opened, when it closed or closes, and its
     * date. Without a project it is Cairo's.
     *
     * @return array{0:CarbonImmutable,1:CarbonImmutable,2:string}
     */
    public function lastWorkingDay(?string $projectId): array
    {
        $local = CarbonImmutable::now($projectId === null ? self::DEFAULT_ZONE : $this->timezone($projectId));
        $day = $local->hour < self::START_HOUR ? $local->startOfDay()->subDay() : $local->startOfDay();
        while (! in_array($day->dayOfWeek, self::WORK_DAYS, true)) {
            $day = $day->subDay();
        }

        return [$day->setTime(self::START_HOUR, 0)->utc(), $day->setTime(self::END_HOUR, 0)->utc(), $day->toDateString()];
    }

    private function isWorking(CarbonImmutable $local): bool
    {
        return in_array($local->dayOfWeek, self::WORK_DAYS, true)
            && $local->hour >= self::START_HOUR && $local->hour < self::END_HOUR;
    }
}
