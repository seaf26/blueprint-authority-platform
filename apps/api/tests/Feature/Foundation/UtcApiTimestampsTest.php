<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Http\Middleware\UtcApiTimestamps;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class UtcApiTimestampsTest extends TestCase
{
    public function test_raw_database_times_in_api_answers_are_marked_as_utc(): void
    {
        Route::middleware('api')->get('/api/test-only/utc-times', static fn () => response()->json([
            'data' => [
                'submittedAt' => '2026-12-04 09:52:57',
                'verifiedAt' => '2026-12-04 06:34:10.123456',
                'alreadyIso' => '2026-12-04T09:52:57.000000Z',
                'calendarDate' => '2026-12-04',
                'notATime' => '2026-13-45 99:00:00',
                'remark' => 'meet at 2026-12-04 09:52:57',
                'items' => [['dueAt' => '2026-12-05 23:22:00'], ['dueAt' => null]],
                'empty' => (object) [],
                'amount' => 14250000,
            ],
        ]));

        $response = $this->getJson('/api/test-only/utc-times')->assertOk();

        $response->assertJsonPath('data.submittedAt', '2026-12-04T09:52:57.000000Z')
            ->assertJsonPath('data.verifiedAt', '2026-12-04T06:34:10.123456Z')
            ->assertJsonPath('data.alreadyIso', '2026-12-04T09:52:57.000000Z')
            ->assertJsonPath('data.calendarDate', '2026-12-04')
            ->assertJsonPath('data.notATime', '2026-13-45 99:00:00')
            ->assertJsonPath('data.remark', 'meet at 2026-12-04 09:52:57')
            ->assertJsonPath('data.items.0.dueAt', '2026-12-05T23:22:00.000000Z')
            ->assertJsonPath('data.items.1.dueAt', null)
            ->assertJsonPath('data.amount', 14250000);
        $this->assertStringContainsString('"empty":{}', $response->getContent());
    }

    /** The live notice streams are not JSON responses, so they mark their own times (owner report 11 Dec 2026). */
    public function test_stream_payloads_mark_raw_times_as_utc_the_same_way(): void
    {
        $marked = UtcApiTimestamps::mark([
            'items' => [['occurredAt' => '2026-12-11 14:59:58', 'readAt' => null, 'title' => 'IR 7']],
            'unreadCount' => 1,
        ]);

        $this->assertSame('2026-12-11T14:59:58.000000Z', $marked['items'][0]['occurredAt']);
        $this->assertNull($marked['items'][0]['readAt']);
        $this->assertSame('IR 7', $marked['items'][0]['title']);
        $this->assertSame(1, $marked['unreadCount']);
    }

    public function test_the_database_session_reads_and_writes_times_in_utc(): void
    {
        if (! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            $this->markTestSkipped('Session time zones apply to MySQL and MariaDB only.');
        }

        $this->assertSame('+00:00', DB::selectOne('select @@session.time_zone as tz')->tz);
        // A time sent with an offset, such as a payment transfer time, must be stored as the same UTC instant.
        $this->assertSame('2026-12-04 08:21:37', DB::selectOne("select cast('2026-12-04 10:21:37+02:00' as datetime) as at")->at);
    }

    public function test_answers_without_raw_times_are_left_byte_for_byte(): void
    {
        Route::middleware('api')->get('/api/test-only/no-times', static fn () => response()->json(['data' => ['ratio' => 1.5, 'name' => 'Nile Tower', 'list' => []]]));

        $this->getJson('/api/test-only/no-times')->assertOk()
            ->assertContent('{"data":{"ratio":1.5,"name":"Nile Tower","list":[]}}');
    }
}
