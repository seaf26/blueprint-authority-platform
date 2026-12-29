<?php

namespace Tests\Unit\Equipment;

use App\Modules\Equipment\EquipmentValues;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

/** Spec 367: what may be typed about a machine or a paper, and how days are counted. */
final class EquipmentValuesTest extends TestCase
{
    public function test_days_left_is_zero_on_the_last_day_and_negative_after_it(): void
    {
        $this->assertSame(30, EquipmentValues::daysLeft('2027-01-22', '2026-12-23'));
        $this->assertSame(0, EquipmentValues::daysLeft('2026-12-23', '2026-12-23'));
        $this->assertSame(-1, EquipmentValues::daysLeft('2026-12-22 00:00:00', '2026-12-23'));
        // Egypt moves its clocks on the last Friday of April and the last Thursday of October.
        $this->assertSame(30, EquipmentValues::daysLeft('2027-05-15', '2027-04-15'));
    }

    public function test_the_day_changes_at_midnight_in_egypt(): void
    {
        $this->assertSame('2026-12-23', EquipmentValues::today(CarbonImmutable::parse('2026-12-23T21:59:00Z')));
        $this->assertSame('2026-12-24', EquipmentValues::today(CarbonImmutable::parse('2026-12-23T22:00:00Z')));
    }

    public function test_an_owned_machine_keeps_no_rental_details(): void
    {
        $machine = EquipmentValues::machine(self::machine(['rentedFrom' => 'Delta Rentals', 'rentEndsOn' => '2027-01-14']));
        $this->assertNull($machine['rented_from']);
        $this->assertNull($machine['rent_ends_on']);
        $rented = EquipmentValues::machine(self::machine(['ownership' => 'rented', 'rentedFrom' => ' Delta  Rentals ', 'rentEndsOn' => '2027-01-14']));
        $this->assertSame('Delta Rentals', $rented['rented_from']);
        $this->assertSame('2027-01-14', $rented['rent_ends_on']);
    }

    public function test_what_is_not_allowed_is_refused(): void
    {
        $this->assertNotNull(EquipmentValues::machine(self::machine()));
        foreach ([['code' => ' '], ['name' => null], ['name' => str_repeat('x', 121)], ['ownership' => 'leased'], ['status' => 'broken'],
            ['contractId' => 'x'], ['onList' => 1], ['rentEndsOn' => '2027-02-30'], ['price' => 5]] as $bad) {
            $this->assertNull(EquipmentValues::machine(self::machine($bad)), json_encode($bad, JSON_THROW_ON_ERROR));
        }
        $this->assertNotNull(EquipmentValues::paper(self::paper()));
        foreach ([['type' => 'visa'], ['validUntil' => null], ['validUntil' => '2027-13-01'], ['mustHave' => '1'],
            ['type' => 'other'], ['type' => 'operator-licence']] as $bad) {
            $this->assertNull(EquipmentValues::paper(self::paper($bad)), json_encode($bad, JSON_THROW_ON_ERROR));
        }
        $this->assertSame('Sayed Ali', EquipmentValues::paper(self::paper(['type' => 'operator-licence', 'holderName' => 'Sayed Ali']))['holder_name']);
    }

    public function test_a_booking_needs_real_days_that_are_not_over(): void
    {
        $today = '2026-12-23';
        $booking = ['contractId' => '11111111-1111-4111-8111-111111111111', 'machineId' => null, 'wanted' => ' Wheel  loader ', 'purpose' => '',
            'fromOn' => '2026-12-20', 'untilOn' => $today];
        $read = EquipmentValues::booking($booking, $today);
        $this->assertSame('Wheel loader', $read['wanted']);
        $this->assertNull($read['purpose']);
        foreach ([['untilOn' => '2026-12-22'], ['fromOn' => '2026-12-24'], ['wanted' => ' '], ['contractId' => 'x'], ['machineId' => 'x'],
            ['untilOn' => '2036-12-23'], ['rate' => 1]] as $bad) {
            $this->assertNull(EquipmentValues::booking(array_replace($booking, $bad), $today), json_encode($bad, JSON_THROW_ON_ERROR));
        }
    }

    public function test_the_hour_meter_may_be_empty_but_not_nonsense(): void
    {
        $this->assertSame(['hour_meter' => null, 'note' => null], EquipmentValues::move('', ''));
        $this->assertSame(1250.5, EquipmentValues::move('1250.5', 'Small scratch')['hour_meter']);
        foreach (['-1', '12,5', '1e3', '12.55', ' 5'] as $bad) {
            $this->assertNull(EquipmentValues::move($bad, null), $bad);
        }
    }

    public function test_a_day_holds_each_machine_once_and_at_most_24_hours(): void
    {
        $row = ['machineId' => '11111111-1111-4111-8111-111111111111', 'workedHours' => 8, 'idleHours' => 1.5, 'fuelLitres' => 120,
            'operatorName' => null, 'operatorPersonId' => '22222222-2222-4222-8222-222222222222', 'note' => null];
        // A person without a written name is not an operator.
        $this->assertNull(EquipmentValues::dayEntries([$row])[0]['operator_person_id']);
        $this->assertSame([], EquipmentValues::dayEntries([]));
        $this->assertNull(EquipmentValues::dayEntries([$row, $row]));
        foreach ([['workedHours' => 23], ['workedHours' => '8'], ['idleHours' => -1], ['fuelLitres' => 20001], ['cost' => 5]] as $bad) {
            $this->assertNull(EquipmentValues::dayEntries([array_replace($row, $bad)]), json_encode($bad, JSON_THROW_ON_ERROR));
        }
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    private static function machine(array $changes = []): array
    {
        return array_replace(['code' => 'EX-01', 'name' => 'Excavator', 'ownership' => 'owned', 'rentedFrom' => null, 'rentEndsOn' => null,
            'contractId' => null, 'placeNote' => null, 'status' => 'free', 'onList' => true], $changes);
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    private static function paper(array $changes = []): array
    {
        return array_replace(['type' => 'inspection', 'title' => null, 'holderName' => null, 'validUntil' => '2027-01-04', 'mustHave' => true], $changes);
    }
}
