<?php

namespace Tests\Feature\Equipment;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** Spec 375 part 3: asking, approving, sending, arrival and return of a machine. */
final class EquipmentBookingTest extends EquipmentTestCase
{
    public function test_a_machine_is_asked_for_approved_sent_received_and_returned(): void
    {
        $machine = $this->addMachine(['code' => 'LD-02', 'name' => 'Wheel loader']);
        $asked = $this->ask('siteManager')->assertOk()->json('data');
        $this->assertSame(['asked', null, 'Synthetic siteManager'], [$asked['state'], $asked['machineId'], $asked['askedBy']]);
        $this->assertSame(['cancel'], array_keys(array_filter($asked['can'])));

        $approved = $this->step('manager', $asked, 'approve', ['machineId' => $machine['id']])->assertOk()->json('data');
        $this->assertSame(['approved', 'LD-02'], [$approved['state'], $approved['machineCode']]);
        $sent = $this->step('manager', $approved, 'send')->assertOk()->json('data');
        $this->assertSame('sent', $sent['state']);
        $this->assertNull($this->listed($machine['id'])['contractId']);

        // The site cannot send or approve; the Equipment Manager cannot receive for the site.
        $this->move('manager', $sent, 'arrive', '120.5')->assertForbidden();
        $arrived = $this->move('siteEngineer', $sent, 'arrive', '120.5', 'Bucket scratched')->assertOk()->json('data');
        $this->assertSame([120.5, 'Bucket scratched', 'Synthetic siteEngineer', '2026-12-23'], [$arrived['arrival']['hourMeter'], $arrived['arrival']['note'], $arrived['arrival']['by'], $arrived['arrival']['on']]);
        $there = $this->listed($machine['id']);
        $this->assertSame([self::CONTRACT, 'working', false], [$there['contractId'], $there['status'], $there['placeByHand']]);
        $this->assertSame('arrived', $there['booking']['state']);

        // Its papers were shared here, and that ends when it leaves.
        $paper = $this->addPaper($machine['id'])->assertOk()->json('data.papers.0');
        $this->postJson("/api/v1/company/equipment-papers/{$paper['id']}/commands:share", ['recordVersion' => 1, 'shared' => true])->assertOk();
        $this->move('siteManager', $arrived, 'return', '100')->assertStatus(422)->assertJsonPath('error.code', 'METER_TOO_LOW');
        $returned = $this->move('siteManager', $arrived, 'return', '162')->assertOk()->json('data');
        $this->assertSame('returned', $returned['state']);
        $this->assertSame([], array_filter($returned['can']));
        $back = $this->listed($machine['id']);
        $this->assertSame([null, 'free', 'no'], [$back['contractId'], $back['status'], $back['papers'][0]['shared']]);

        $this->as('director');
        $photo = $this->get('/api/v1/company/equipment-moves/'.$returned['return']['id'].'/photo')->assertOk();
        $this->assertSame('image/png', $photo->headers->get('Content-Type'));
        // Nobody outside the company sees any of it.
        foreach (['owner', 'residentEngineer'] as $outsider) {
            $this->as($outsider);
            $this->getJson('/api/v1/company/equipment-bookings')->assertNotFound();
            $this->get('/api/v1/company/equipment-moves/'.$returned['return']['id'].'/photo')->assertNotFound();
        }
        $this->as('rival');
        $this->assertSame([], $this->getJson('/api/v1/company/equipment-bookings')->assertOk()->json('data.bookings'));
        $this->get('/api/v1/company/equipment-moves/'.$returned['return']['id'].'/photo')->assertNotFound();
        $this->step('rival', $asked, 'cancel')->assertNotFound();
        $this->assertSame(0, DB::table('project_notifications')->count());
    }

    public function test_only_the_site_manager_asks_and_only_for_an_own_site(): void
    {
        foreach (['siteEngineer', 'director', 'owner', 'rival'] as $other) {
            $this->assertContains($this->ask($other)->status(), [403, 404, 422], $other);
        }
        $this->ask('siteManager', ['contractId' => self::OTHER_CONTRACT])->assertForbidden();
        $this->ask('siteManager', ['machineId' => $this->addMachine()['id']])->assertForbidden();
        $this->ask('siteManager', ['wanted' => ' '])->assertUnprocessable();
        $this->ask('siteManager', ['fromOn' => '2027-01-20', 'untilOn' => '2027-01-10'])->assertUnprocessable();
        $this->ask('siteManager', ['fromOn' => '2026-12-01', 'untilOn' => '2026-12-22'])->assertUnprocessable();
        $this->assertSame(0, DB::table('equipment_bookings')->count());
    }

    public function test_one_machine_is_never_given_twice_for_the_same_day(): void
    {
        $machine = $this->addMachine();
        $this->book($machine['id'], '2027-01-05', '2027-01-10')->assertOk();
        foreach ([['2027-01-10', '2027-01-12'], ['2027-01-01', '2027-01-05'], ['2027-01-06', '2027-01-07'], ['2026-12-25', '2027-02-01']] as [$from, $until]) {
            $this->book($machine['id'], $from, $until)->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
        }
        $next = $this->book($machine['id'], '2027-01-11', '2027-01-12')->assertOk()->json('data');
        $this->step('manager', $next, 'change-dates', ['dates' => ['fromOn' => '2027-01-09', 'untilOn' => '2027-01-12']])->assertStatus(409);
        $moved = $this->step('manager', $next, 'change-dates', ['dates' => ['fromOn' => '2027-01-13', 'untilOn' => '2027-01-14']])->assertOk()->json('data');
        $this->step('manager', $moved, 'cancel')->assertOk();
        $this->book($machine['id'], '2027-01-13', '2027-01-13')->assertOk();
    }

    public function test_a_machine_that_is_not_back_keeps_its_days(): void
    {
        $machine = $this->addMachine();
        $first = $this->book($machine['id'], '2026-12-23', '2026-12-25')->json('data');
        $arrived = $this->move('siteEngineer', $this->step('manager', $first, 'send')->json('data'), 'arrive', '')->assertOk()->json('data');
        $this->assertNull($arrived['arrival']['hourMeter']);
        $second = $this->book($machine['id'], '2026-12-28', '2027-01-02')->assertOk()->json('data');

        Carbon::setTestNow('2026-12-28T09:00:00Z');
        $this->step('manager', $second, 'send')->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
        $late = collect($this->bookings('manager'))->firstWhere('id', $first['id']);
        $this->assertTrue($late['overdue']);
        $this->assertSame('equipment-booking-overdue', $this->bell('manager', 'equipment-booking')[0]['code']);
        $this->move('manager', $late, 'return', '')->assertOk();
        $this->step('manager', $second, 'send')->assertOk();
    }

    public function test_an_expired_must_have_paper_or_a_stopped_machine_stops_booking_and_sending(): void
    {
        $machine = $this->addMachine();
        $this->addPaper($machine['id'], ['valid_until' => '2026-12-28'])->assertOk();
        $booking = $this->book($machine['id'], '2026-12-29', '2027-01-05')->assertOk()->json('data');
        // Valid today, so it can be booked, with a warning that it ends first.
        $this->assertSame('2026-12-28', $booking['paperEnds']['validUntil']);
        Carbon::setTestNow('2026-12-29T09:00:00Z');
        $this->step('manager', $booking, 'send')->assertStatus(409)->assertJsonPath('error.code', 'PAPER_EXPIRED');
        $asked = $this->ask('siteManager', ['fromOn' => '2027-02-01', 'untilOn' => '2027-02-02'])->json('data');
        $this->step('manager', $asked, 'approve', ['machineId' => $machine['id']])->assertStatus(409)->assertJsonPath('error.code', 'PAPER_EXPIRED');

        $stopped = $this->addMachine(['code' => 'EX-02', 'status' => 'stopped']);
        $this->step('manager', $asked, 'approve', ['machineId' => $stopped['id']])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_STOPPED');
        $gone = $this->addMachine(['code' => 'EX-03', 'onList' => false]);
        $this->step('manager', $asked, 'approve', ['machineId' => $gone['id']])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_OFF_LIST');
    }

    public function test_the_place_follows_the_bookings_once_a_machine_was_sent(): void
    {
        $machine = $this->addMachine();
        $this->assertTrue($machine['placeByHand']);
        $sent = $this->step('manager', $this->book($machine['id'], '2026-12-23', '2026-12-30')->json('data'), 'send')->json('data');
        $change = fn (array $values): TestResponse => $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 1, 'machine' => $this->machine($values)]);
        $change(['contractId' => self::OTHER_CONTRACT])->assertStatus(409)->assertJsonPath('error.code', 'PLACE_FOLLOWS_BOOKING');
        $change(['onList' => false])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BOOKED');
        $change(['name' => 'Big excavator'])->assertOk();
        $this->step('siteManager', $sent, 'cancel')->assertForbidden();
        $this->step('manager', $sent, 'cancel')->assertOk();
    }

    public function test_a_refusal_needs_a_reason_and_old_screens_are_refused(): void
    {
        $asked = $this->ask('siteManager')->json('data');
        $this->step('manager', $asked, 'refuse', ['reason' => '  '])->assertUnprocessable();
        $this->step('siteManager', $asked, 'refuse', ['reason' => 'No'])->assertForbidden();
        $refused = $this->step('manager', $asked, 'refuse', ['reason' => 'Rent one near the site'])->assertOk()->json('data');
        $this->assertSame('Rent one near the site', $refused['reason']);
        $this->step('siteManager', $asked, 'cancel')->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->step('siteManager', $refused, 'cancel')->assertForbidden();
    }

    public function test_a_wrong_photo_leaves_nothing_behind(): void
    {
        $machine = $this->addMachine();
        $sent = $this->step('manager', $this->book($machine['id'], '2026-12-23', '2026-12-30')->json('data'), 'send')->json('data');
        $this->move('siteEngineer', $sent, 'arrive', '12', '', UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n%%EOF"))->assertUnprocessable();
        $this->move('siteEngineer', $sent, 'arrive', 'twelve')->assertUnprocessable();
        $this->assertSame(0, DB::table('equipment_moves')->count());
        $this->assertSame('free', $this->listed($machine['id'])['status']);
    }

    public function test_the_bell_tells_each_side_its_own_step(): void
    {
        $machine = $this->addMachine();
        $asked = $this->ask('siteManager')->json('data');
        $this->assertSame(['equipment-booking-asked'], array_column($this->bell('manager', 'equipment-booking'), 'code'));
        $this->assertSame([], $this->bell('siteManager', 'equipment-booking'));
        $approved = $this->step('manager', $asked, 'approve', ['machineId' => $machine['id']])->json('data');
        $this->assertSame([], $this->bell('manager', 'equipment-booking'));
        $this->assertSame(['equipment-booking-approved'], array_column($this->bell('siteManager', 'equipment-booking'), 'code'));
        $this->assertSame([], $this->bell('siteEngineer', 'equipment-booking'));
        $this->step('manager', $approved, 'send')->assertOk();
        foreach (['siteManager', 'siteEngineer'] as $site) {
            $item = $this->bell($site, 'equipment-booking')[0];
            $this->assertSame('equipment-booking-sent', $item['code']);
            $this->assertSame('/dashboard/site/machines?projectId='.self::PROJECT.'&contractId='.self::CONTRACT, $item['targetPath']);
        }
        foreach (['owner', 'residentEngineer', 'rival', 'director'] as $other) {
            $this->assertSame([], $this->bell($other, 'equipment-booking'), $other);
        }
    }

    /** @param array<string,mixed> $changes */
    private function ask(string $key, array $changes = []): TestResponse
    {
        $this->as($key);

        return $this->postJson('/api/v1/company/equipment-bookings', ['recordVersion' => 0, 'booking' => array_replace([
            'contractId' => self::CONTRACT, 'machineId' => null, 'wanted' => 'Wheel loader', 'purpose' => 'Backfilling', 'fromOn' => '2026-12-26', 'untilOn' => '2027-01-03',
        ], $changes)]);
    }

    private function book(string $machineId, string $from, string $until): TestResponse
    {
        return $this->ask('manager', ['machineId' => $machineId, 'fromOn' => $from, 'untilOn' => $until]);
    }

    /**
     * @param  array<string,mixed>  $booking
     * @param  array<string,mixed>  $fields
     */
    private function step(string $key, array $booking, string $step, array $fields = []): TestResponse
    {
        $this->as($key);

        return $this->postJson("/api/v1/company/equipment-bookings/{$booking['id']}/commands:{$step}", ['recordVersion' => $booking['recordVersion']] + $fields);
    }

    /** @param array<string,mixed> $booking */
    private function move(string $key, array $booking, string $step, string $meter, string $note = '', ?UploadedFile $photo = null): TestResponse
    {
        $this->as($key);

        return $this->post("/api/v1/company/equipment-bookings/{$booking['id']}/commands:{$step}", [
            'record_version' => (string) $booking['recordVersion'], 'hour_meter' => $meter, 'note' => $note,
            'photo' => $photo ?? UploadedFile::fake()->createWithContent('machine.png', (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', true)),
        ], ['Accept' => 'application/json']);
    }

    /** @return list<array<string,mixed>> */
    private function bookings(string $key): array
    {
        $this->as($key);

        return $this->getJson('/api/v1/company/equipment-bookings')->assertOk()->json('data.bookings');
    }

    /** @return array<string,mixed> */
    private function listed(string $machineId): array
    {
        return collect($this->overview('manager')->json('data.machines'))->firstWhere('id', $machineId);
    }
}
