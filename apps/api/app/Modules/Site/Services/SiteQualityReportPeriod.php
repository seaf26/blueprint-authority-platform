<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Carbon;

/** Strict inclusive calendar-date range interpreted in a Project timezone. */
final readonly class SiteQualityReportPeriod
{
    private function __construct(
        public Carbon $from,
        public Carbon $to,
        public string $timezone,
    ) {}

    public static function parse(string $fromDate, string $toDate, string $timezone): ?self
    {
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/D', $fromDate) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/D', $toDate)) {
            return null;
        }

        try {
            $from = Carbon::createFromFormat('!Y-m-d', $fromDate, $timezone);
            $to = Carbon::createFromFormat('!Y-m-d', $toDate, $timezone);
        } catch (\Throwable) {
            return null;
        }

        if ($from === false || $to === false
            || $from->format('Y-m-d') !== $fromDate
            || $to->format('Y-m-d') !== $toDate
            || $to->lessThan($from)
            || $from->diffInDays($to) > 366) {
            return null;
        }

        return new self($from, $to, $timezone);
    }

    public function untilUtc(): Carbon
    {
        return $this->to->copy()->addDay()->startOfDay()->utc();
    }

    public function fromUtc(): Carbon
    {
        return $this->from->copy()->startOfDay()->utc();
    }
}
