<?php

namespace Tests\Feature\Site;

use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class DailyProgressReportTest extends TestCase
{
    use DatabaseMigrations;

    public function test_daily_report_storage_is_available_for_the_site_module(): void
    {
        self::assertTrue(Schema::hasTable('site_daily_reports'));
        self::assertTrue(Schema::hasTable('site_daily_report_commands'));
    }
}
