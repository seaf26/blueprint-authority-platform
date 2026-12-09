<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\ConcreteQuantityTracker;
use PHPUnit\Framework\TestCase;

/** Which BOQ units count as cubic metres in the concrete view (spec 343). */
final class ConcreteQuantityTrackerTest extends TestCase
{
    public function test_cubic_units(): void
    {
        foreach (['m3', 'M3', ' m³ ', 'cu.m', 'CUM', 'م٣', 'م3'] as $unit) {
            $this->assertTrue(ConcreteQuantityTracker::isCubic($unit), $unit);
        }
        foreach (['m2', 't', 'LS', 'No.', '', null] as $unit) {
            $this->assertFalse(ConcreteQuantityTracker::isCubic($unit), (string) $unit);
        }
    }
}
