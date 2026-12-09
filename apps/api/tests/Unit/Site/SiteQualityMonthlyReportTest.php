<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\SiteQualityMonthlyReport;
use PHPUnit\Framework\TestCase;

/** Figures of the monthly quality report that are worked out from form values (spec 342). */
final class SiteQualityMonthlyReportTest extends TestCase
{
    public function test_cube_strength_is_failing_load_over_area(): void
    {
        $this->assertSame(35.6, SiteQualityMonthlyReport::cubeStrength(['length' => 150, 'width' => 150, 'load' => 801]));
        $this->assertSame(30.0, SiteQualityMonthlyReport::cubeStrength(['length' => '100', 'width' => '100', 'load' => '300']));
        $this->assertNull(SiteQualityMonthlyReport::cubeStrength(['length' => 150, 'width' => 0, 'load' => 801]));
        $this->assertNull(SiteQualityMonthlyReport::cubeStrength(['length' => 150, 'width' => 150]));
        $this->assertNull(SiteQualityMonthlyReport::cubeStrength(['length' => 'x', 'width' => 150, 'load' => 801]));
    }

    public function test_class_strength_is_read_only_when_clear(): void
    {
        $this->assertSame(30.0, SiteQualityMonthlyReport::classStrength('C30 OPC'));
        $this->assertSame(37.0, SiteQualityMonthlyReport::classStrength('C30/37'));
        $this->assertSame(35.0, SiteQualityMonthlyReport::classStrength('fcu 35'));
        $this->assertSame(25.0, SiteQualityMonthlyReport::classStrength('K250 (25 N/mm²)'));
        $this->assertSame(40.0, SiteQualityMonthlyReport::classStrength('40 MPa SRC'));
        $this->assertNull(SiteQualityMonthlyReport::classStrength('reinforced, sulphate resisting'));
        $this->assertNull(SiteQualityMonthlyReport::classStrength(''));
    }
}
