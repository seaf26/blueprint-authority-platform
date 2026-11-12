<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\ProjectSiteQualityAlerts;
use PHPUnit\Framework\TestCase;

final class ProjectSiteQualityAlertsTest extends TestCase
{
    public function test_emits_grade_d_and_over_ten_percent_sla_alerts_with_source_refs(): void
    {
        $inspections = [
            $this->inspection('1', 'D', 'on-time'),
            $this->inspection('2', 'A', 'overdue'),
            $this->inspection('3', null, 'overdue'),
            $this->inspection('4', 'B', 'on-time'),
            $this->inspection('5', null, 'pending'),
            $this->inspection('6', 'C', 'unconfigured'),
            $this->inspection('7', null, 'on-time'),
            $this->inspection('8', null, 'on-time'),
            $this->inspection('9', null, 'on-time'),
            $this->inspection('10', null, 'on-time'),
        ];

        $alerts = ProjectSiteQualityAlerts::fromInspections($inspections);

        self::assertSame(['grade-d', 'consultant-sla-overdue-ratio'], array_column($alerts, 'code'));
        self::assertSame(['1'], array_column($alerts[0]['sourceRefs'], 'recordId'));
        self::assertSame(2, $alerts[1]['overdueCount']);
        self::assertSame(10, $alerts[1]['inspectionCount']);
        self::assertSame(10, $alerts[1]['thresholdPercent']);
        self::assertSame(['2', '3'], array_column($alerts[1]['sourceRefs'], 'recordId'));
    }

    public function test_ten_percent_exactly_does_not_trigger_the_strict_overdue_alert(): void
    {
        $inspections = [
            $this->inspection('1', null, 'overdue'),
            $this->inspection('2', null, 'on-time'),
            $this->inspection('3', null, 'on-time'),
            $this->inspection('4', null, 'on-time'),
            $this->inspection('5', null, 'on-time'),
            $this->inspection('6', null, 'on-time'),
            $this->inspection('7', null, 'on-time'),
            $this->inspection('8', null, 'on-time'),
            $this->inspection('9', null, 'on-time'),
            $this->inspection('10', null, 'on-time'),
        ];

        self::assertSame([], ProjectSiteQualityAlerts::fromInspections($inspections));
    }

    /** @return array{ref:array{recordType:string,recordId:string,businessVersion:int},grade:?string,slaOutcome:string} */
    private function inspection(string $id, ?string $grade, string $slaOutcome): array
    {
        return [
            'ref' => ['recordType' => 'inspection-request', 'recordId' => $id, 'businessVersion' => 1],
            'grade' => $grade,
            'slaOutcome' => $slaOutcome,
        ];
    }
}
