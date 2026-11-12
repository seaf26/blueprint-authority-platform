<?php

namespace Tests\Unit\Foundation;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class OutboxRelayScheduleTest extends TestCase
{
    public function test_overdue_site_notifications_are_scheduled_every_minute_without_overlap(): void
    {
        Artisan::call('schedule:list');
        $event = collect(app(Schedule::class)->events())
            ->first(static fn (object $event): bool => str_contains($event->command, 'site:notifications:scan-overdue'));

        self::assertNotNull($event);
        self::assertSame('* * * * *', $event->expression);
        self::assertTrue($event->withoutOverlapping);
    }

    public function test_outbox_relay_is_scheduled_once_per_minute_with_cluster_safe_locks(): void
    {
        Artisan::call('schedule:list');
        $event = collect(app(Schedule::class)->events())
            ->first(static fn (object $event): bool => str_contains($event->command, 'outbox:relay --limit=100'));

        self::assertNotNull($event);
        self::assertSame('* * * * *', $event->expression);
        self::assertTrue($event->withoutOverlapping);
        self::assertTrue($event->onOneServer);
    }
}
