<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\SiteQualityReportPeriod;
use PHPUnit\Framework\TestCase;

final class SiteQualityReportPeriodTest extends TestCase
{
    public function test_rejects_calendar_dates_that_would_be_normalized(): void
    {
        self::assertNull(SiteQualityReportPeriod::parse('2026-02-30', '2026-03-01', 'Africa/Cairo'));
        self::assertNull(SiteQualityReportPeriod::parse('2026-01-01', '2025-12-31', 'Africa/Cairo'));
        self::assertNull(SiteQualityReportPeriod::parse('2026-01-01', '2027-01-03', 'Africa/Cairo'));
    }

    public function test_accepts_367_inclusive_dates_and_converts_project_days_to_utc(): void
    {
        $period = SiteQualityReportPeriod::parse('2026-01-01', '2027-01-02', 'Africa/Cairo');

        self::assertNotNull($period);
        self::assertSame('Africa/Cairo', $period->timezone);
        self::assertSame('2025-12-31T22:00:00+00:00', $period->fromUtc()->format('Y-m-d\\TH:i:sP'));
        self::assertSame('2027-01-02T22:00:00+00:00', $period->untilUtc()->format('Y-m-d\\TH:i:sP'));
    }
}
