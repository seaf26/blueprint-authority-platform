<?php

namespace Tests\Feature\Equipment;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Spec 376 part 6: the service plan, its day in the calendar, the record of the work, and the reminders. */
final class EquipmentServiceTest extends EquipmentTestCase
{
    public function test_a_service_is_planned_done_and_restarts_the_count(): void
    {
        $id = $this->addMachine(['contractId' => self::CONTRACT, 'status' => 'working'])['id'];
        $this->assertNull($this->listed($id)['count']);
        $planned = $this->plan($id, 0, ['everyHours' => 250, 'lastServiceOn' => '2026-12-01', 'lastServiceMeter' => '4590'])->assertOk()->json('data');
        $this->assertSame(['ok', 250], [$planned['count']['state'], $planned['count']['hoursLeft']]);
        $read = $this->meter($id, '4819')->assertOk()->json('data');
        $this->assertSame([229, 'meter', 21, 'soon', 4819], [$read['count']['hours'], $read['count']['source'], $read['count']['hoursLeft'], $read['count']['state'], $read['meterNow']]);
        // Nothing worked lately, so any Friday of the next 30 days will do: the last free one.
        $this->assertSame('2027-01-22', $read['suggestedOn']);

        $day = $this->day($id, '2026-12-25')->assertOk()->json('data');
        $this->assertSame([['2026-12-25', '2026-12-25', false]], array_map(static fn (array $one): array => [$one['fromOn'], $one['untilOn'], $one['missed']], $day['planned']));
        $this->assertNull($day['suggestedOn']);
        Carbon::setTestNow('2026-12-25T15:00:00Z');
        $service = $day['planned'][0];
        $done = $this->record($id, ['service_id' => $service['id'], 'record_version' => '1', 'done_on' => '2026-12-25', 'hour_meter' => '4835', 'parts_note' => 'Oil filter', 'done_by' => 'Hassan'], 2)->assertOk()->json('data');
        $this->assertSame([0, 250, 'ok', []], [$done['count']['hours'], $done['count']['hoursLeft'], $done['count']['state'], $done['planned']]);
        $this->assertSame(['Changed oil and filters', 'Oil filter', 'Hassan', 4835, 2, false], [$done['done'][0]['work'], $done['done'][0]['partsNote'], $done['done'][0]['doneBy'], $done['done'][0]['hourMeter'], count($done['done'][0]['files']), $done['done'][0]['byRentalCompany']]);
        $this->as('siteEngineer');
        $this->get('/api/v1/company/equipment-files/'.$done['done'][0]['files'][0]['id'].'/content')->assertOk();

        // A correction of the record moves the count with it.
        $fixed = $this->record($id, ['service_id' => $service['id'], 'record_version' => '2', 'done_on' => '2026-12-25', 'hour_meter' => '4833'])->assertOk()->json('data');
        $this->assertSame(['Synthetic manager', '2026-12-25', 4833, 2], [$fixed['done'][0]['correctedBy'], $fixed['done'][0]['correctedOn'], $fixed['last']['meter'], count($fixed['done'][0]['files'])]);
        $this->record($id, ['service_id' => $service['id'], 'record_version' => '2', 'done_on' => '2026-12-25'])->assertStatus(409);
        // Work done without a planned day counts too.
        $extra = $this->record($id, ['done_on' => '2026-12-24', 'work' => 'Changed a hose'])->assertOk()->json('data');
        $this->assertSame([2, '2026-12-25'], [count($extra['done']), $extra['last']['on']]);
    }

    public function test_only_whoever_looks_after_the_list_writes_and_the_company_reads(): void
    {
        $id = $this->addMachine()['id'];
        $service = $this->day($id, '2026-12-30')->assertOk()->json('data.planned.0');
        $command = ['service' => ['fromOn' => '2026-12-31', 'untilOn' => '2026-12-31', 'note' => null]];
        foreach (['director' => 403, 'siteManager' => 403, 'siteEngineer' => 403, 'owner' => 404, 'residentEngineer' => 404, 'rival' => 404] as $key => $status) {
            $this->plan($id, 0, [], $key)->assertStatus($status);
            $this->meter($id, '10', false, $key)->assertStatus($status);
            $this->day($id, '2027-01-08', null, $key)->assertStatus($status);
            $this->record($id, [], 0, $key)->assertStatus($status);
            $this->as($key);
            $this->postJson("/api/v1/company/equipment-services/{$service['id']}/commands:change-day", ['recordVersion' => 1] + $command)->assertStatus($status);
            $this->postJson("/api/v1/company/equipment-services/{$service['id']}/commands:cancel", ['recordVersion' => 1])->assertStatus($status);
            $read = $this->getJson('/api/v1/company/equipment-services');
            $status === 403 ? $this->assertSame([$id], array_column($read->assertOk()->json('data.machines'), 'id')) : $this->assertNotContains($id, array_column($read->json('data.machines') ?? [], 'id'));
        }
        foreach ([['everyHours' => null, 'everyMonths' => null], ['everyHours' => 0], ['everyMonths' => 500], ['lastServiceOn' => '2026-12-24'], ['lastServiceMeter' => 'x']] as $wrong) {
            $this->plan($id, 0, $wrong)->assertUnprocessable();
        }
        $this->day($id, '2026-12-22')->assertUnprocessable();
        $this->day($id, '2027-01-01', '2027-02-15')->assertUnprocessable();
        $this->record($id, ['done_on' => '2026-12-24'])->assertUnprocessable();
        $this->record($id, ['work' => ' '])->assertUnprocessable();
        $this->assertSame([0, 0, 1], [DB::table('equipment_service_plans')->count(), DB::table('equipment_meter_readings')->count(), DB::table('equipment_services')->count()]);
        // Nobody holds the role any more: the Director covers.
        DB::table('scoped_access_grants')->where('role_id', 'contractor-equipment-manager')->where('company_id', self::CONTRACTOR)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->plan($id, 0, [], 'director')->assertOk();
    }

    public function test_a_service_day_and_a_booking_never_share_a_day(): void
    {
        $id = $this->addMachine()['id'];
        $booking = $this->book($id, '2027-01-05', '2027-01-10')->assertOk()->json('data');
        $this->day($id, '2027-01-10')->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
        $service = $this->day($id, '2027-01-11', '2027-01-12')->assertOk()->json('data.planned.0');
        $this->day($id, '2027-01-12')->assertStatus(409)->assertJsonPath('error.code', 'SERVICE_DAY');
        $this->book($id, '2027-01-12', '2027-01-15')->assertStatus(409)->assertJsonPath('error.code', 'SERVICE_DAY');
        $move = fn (string $until): TestResponse => $this->postJson("/api/v1/company/equipment-bookings/{$booking['id']}/commands:change-dates", ['recordVersion' => 1, 'dates' => ['fromOn' => '2027-01-05', 'untilOn' => $until]]);
        $move('2027-01-11')->assertStatus(409)->assertJsonPath('error.code', 'SERVICE_DAY');
        $this->as('siteManager');
        $asked = $this->postJson('/api/v1/company/equipment-bookings', ['recordVersion' => 0, 'booking' => ['contractId' => self::CONTRACT, 'machineId' => null, 'wanted' => 'Excavator', 'purpose' => null, 'fromOn' => '2027-01-11', 'untilOn' => '2027-01-11']])->json('data');
        $this->as('manager');
        $this->postJson("/api/v1/company/equipment-bookings/{$asked['id']}/commands:approve", ['recordVersion' => 1, 'machineId' => $id])->assertStatus(409)->assertJsonPath('error.code', 'SERVICE_DAY');
        $calendar = $this->getJson('/api/v1/company/equipment-bookings')->json('data.services');
        $this->assertSame([['id' => $service['id'], 'machineId' => $id, 'fromOn' => '2027-01-11', 'untilOn' => '2027-01-12']], $calendar);

        // Moved, the old days are free; an old screen is refused; cancelled, all are.
        $change = fn (string $day, int $version): TestResponse => $this->postJson("/api/v1/company/equipment-services/{$service['id']}/commands:change-day", ['recordVersion' => $version, 'service' => ['fromOn' => $day, 'untilOn' => $day, 'note' => null]]);
        $change('2027-01-06', 1)->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
        $change('2027-01-12', 1)->assertOk();
        $change('2027-01-13', 1)->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $move('2027-01-11')->assertOk();
        $this->postJson("/api/v1/company/equipment-services/{$service['id']}/commands:cancel", ['recordVersion' => 2])->assertOk();
        $this->book($id, '2027-01-12', '2027-01-15')->assertOk();
        // Still out past its last day: it is not free today.
        DB::table('equipment_bookings')->where('id', $booking['id'])->update(['state' => 'arrived', 'from_on' => '2026-12-01', 'until_on' => '2026-12-20']);
        $this->day($id, '2026-12-23')->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
    }

    public function test_hours_come_from_issued_reports_once_also_after_a_correction(): void
    {
        $id = $this->addMachine(['contractId' => self::CONTRACT, 'status' => 'working'])['id'];
        $this->plan($id, 0, ['everyHours' => 100, 'lastServiceOn' => '2026-12-10', 'lastServiceMeter' => '1000'])->assertOk();
        $first = $this->dailyReport($id, '2026-12-11', 40);
        $this->dailyReport($id, '2026-12-12', 30);
        $this->dailyReport($id, '2026-12-13', 50, ['state' => 'draft']);
        $before = $this->listed($id)['count'];
        $this->assertSame([70, 30], [$before['hours'], $before['hoursLeft']]);
        $this->dailyReport($id, '2026-12-11', 8, ['root_report_id' => $first, 'corrects_report_id' => $first, 'business_version' => 2, 'correction_reason' => 'Typed 40 for 8']);
        $corrected = $this->listed($id)['count'];
        $this->assertSame([38, 'meter', 38, 'ok'], [$corrected['hours'], $corrected['source'], $corrected['otherHours'], $corrected['state']]);
        // The meter wins over the reports, and the day it was read is not added again.
        DB::table('equipment_meter_readings')->insert(['id' => (string) Str::uuid(), 'company_id' => self::CONTRACTOR, 'machine_id' => $id, 'hour_meter' => 1045, 'recorded_by_account_id' => $this->accounts['manager'], 'recorded_at' => '2026-12-12 09:00:00']);
        $this->assertSame([45, 38], [$this->listed($id)['count']['hours'], $this->listed($id)['count']['otherHours']]);
        $this->dailyReport($id, '2026-12-14', 9);
        $this->assertSame(54, $this->listed($id)['count']['hours']);
        // A lower reading needs a second yes, and then the reports are counted instead.
        $this->meter($id, '20')->assertStatus(409)->assertJsonPath('error.code', 'METER_LOWER');
        $lower = $this->meter($id, '20', true)->assertOk()->json('data.count');
        $this->assertSame([47, 'reports', true], [$lower['hours'], $lower['source'], $lower['meterLower']]);
    }

    public function test_a_rented_machine_is_only_reminded_of(): void
    {
        $id = $this->addMachine(['ownership' => 'rented', 'rentedFrom' => 'Delta Rentals'])['id'];
        $plan = $this->plan($id, 0, ['everyHours' => null, 'everyMonths' => 3, 'lastServiceOn' => '2026-09-20'])->assertOk()->json('data');
        $this->assertSame(['due', null], [$plan['count']['state'], $plan['suggestedOn']]);
        $this->day($id, '2026-12-25')->assertStatus(409)->assertJsonPath('error.code', 'RENTED_SERVICE');
        $this->assertSame(['equipment-service-rented-due'], $this->codes('manager'));
        $done = $this->record($id, ['done_on' => '2026-12-22', 'done_by' => 'Delta Rentals'])->assertOk()->json('data');
        $this->assertSame([true, 'ok'], [$done['done'][0]['byRentalCompany'], $done['count']['state']]);
        $this->assertSame([], $this->codes('manager'));
    }

    public function test_the_bell_reminds_once_for_each_step(): void
    {
        $id = $this->addMachine(['contractId' => self::CONTRACT, 'status' => 'working'])['id'];
        $this->plan($id, 0, ['everyHours' => 100, 'everyMonths' => null, 'lastServiceOn' => '2026-12-10', 'lastServiceMeter' => '1000'])->assertOk();
        $this->assertSame([], $this->codes('manager'));
        $this->meter($id, '1085')->assertOk();
        $soon = $this->bell('manager', 'equipment-service');
        $this->assertSame(['equipment-service-soon'], array_column($soon, 'code'));
        $this->postJson("/api/v1/me/notifications/{$soon[0]['id']}/commands:read")->assertOk();
        // The figure moves; the same reminder stays read.
        $this->meter($id, '1090')->assertOk();
        $this->assertNotNull($this->bell('manager', 'equipment-service')[0]['readAt']);
        $service = $this->day($id, '2026-12-24')->json('data.planned.0');
        $this->assertSame([[], ['equipment-service-planned'], [], [], [], [], []], array_map($this->codes(...), ['manager', 'siteManager', 'siteEngineer', 'director', 'owner', 'residentEngineer', 'rival']));
        $this->meter($id, '1101')->assertOk();
        $due = $this->bell('manager', 'equipment-service');
        $this->assertSame([['equipment-service-due', null]], array_map(static fn (array $item): array => [$item['code'], $item['readAt']], $due));
        Carbon::setTestNow('2026-12-26T09:00:00Z');
        $this->assertEqualsCanonicalizing(['equipment-service-due', 'equipment-service-missed'], $this->codes('manager'));
        $this->assertSame([], $this->codes('siteManager'));
        $this->record($id, ['service_id' => $service['id'], 'record_version' => '1', 'done_on' => '2026-12-24', 'hour_meter' => '1100'])->assertOk();
        $this->assertSame([], $this->codes('manager'));
    }

    /** @param array<string,mixed> $changes */
    private function plan(string $machineId, int $version, array $changes = [], string $key = 'manager'): TestResponse
    {
        $this->as($key);

        return $this->putJson("/api/v1/company/equipment/{$machineId}/service-plan", ['recordVersion' => $version, 'plan' => array_replace(['everyHours' => 250, 'everyMonths' => null, 'lastServiceOn' => '2026-12-01', 'lastServiceMeter' => null], $changes)]);
    }

    private function meter(string $machineId, string $value, bool $confirmed = false, string $key = 'manager'): TestResponse
    {
        $this->as($key);

        return $this->postJson("/api/v1/company/equipment/{$machineId}/meter-readings", ['recordVersion' => 0, 'reading' => ['hourMeter' => $value, 'confirmed' => $confirmed]]);
    }

    private function day(string $machineId, string $from, ?string $until = null, string $key = 'manager'): TestResponse
    {
        $this->as($key);

        return $this->postJson("/api/v1/company/equipment/{$machineId}/services", ['recordVersion' => 0, 'service' => ['fromOn' => $from, 'untilOn' => $until ?? $from, 'note' => null]]);
    }

    /** @param array<string,string> $fields */
    private function record(string $machineId, array $fields = [], int $photos = 0, string $key = 'manager'): TestResponse
    {
        $this->as($key);
        $photo = fn (): UploadedFile => UploadedFile::fake()->createWithContent('work.png', (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', true));

        return $this->post("/api/v1/company/equipment/{$machineId}/service-records", array_replace([
            'service_id' => '', 'record_version' => '0', 'done_on' => '2026-12-23', 'done_by' => '', 'work' => 'Changed oil and filters', 'parts_note' => '', 'hour_meter' => '',
        ], $fields) + ($photos === 0 ? [] : ['photos' => array_map($photo, range(1, $photos))]), ['Accept' => 'application/json']);
    }

    private function book(string $machineId, string $from, string $until): TestResponse
    {
        $this->as('manager');

        return $this->postJson('/api/v1/company/equipment-bookings', ['recordVersion' => 0, 'booking' => [
            'contractId' => self::CONTRACT, 'machineId' => $machineId, 'wanted' => 'Excavator', 'purpose' => null, 'fromOn' => $from, 'untilOn' => $until,
        ]]);
    }

    /** @return array<string,mixed> */
    private function listed(string $machineId): array
    {
        $this->as('manager');

        return collect($this->getJson('/api/v1/company/equipment-services')->assertOk()->json('data.machines'))->firstWhere('id', $machineId);
    }

    /** @return list<string> */
    private function codes(string $key): array
    {
        return array_column($this->bell($key, 'equipment-service'), 'code');
    }

    /** @param array<string,mixed> $changes */
    private function dailyReport(string $machineId, string $date, float $hours, array $changes = []): string
    {
        $id = (string) Str::uuid();
        DB::table('site_daily_reports')->insert(array_replace([
            'id' => $id, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
            'author_customer_account_id' => $this->accounts['siteEngineer'], 'author_company_id' => self::CONTRACTOR, 'report_date' => $date,
            'content' => '{}', 'state' => 'issued', 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ], $changes));
        DB::table('equipment_day_sheets')->insert(['daily_report_id' => $id, 'company_id' => self::CONTRACTOR, 'contract_id' => self::CONTRACT, 'author_account_id' => $this->accounts['siteEngineer'], 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('equipment_day_entries')->insert(['id' => (string) Str::uuid(), 'daily_report_id' => $id, 'machine_id' => $machineId, 'worked_hours' => $hours, 'idle_hours' => 0, 'fuel_litres' => 0]);

        return $id;
    }
}
