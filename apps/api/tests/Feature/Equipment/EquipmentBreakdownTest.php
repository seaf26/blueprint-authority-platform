<?php

namespace Tests\Feature\Equipment;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;

/** Spec 376 part 5: a machine stops, someone decides, it is fixed. */
final class EquipmentBreakdownTest extends EquipmentTestCase
{
    public function test_a_stopped_machine_is_reported_decided_and_fixed(): void
    {
        $machine = $this->here(['code' => 'GN-04', 'name' => 'Generator']);
        $reported = $this->report('siteEngineer', $machine['id'], ['note' => 'It starts, then cuts out'], ['photo' => $this->photo(), 'voice' => $this->voice()])->assertOk()->json('data');
        $this->assertSame(['open', null, 0, 'Synthetic siteEngineer', '2026-12-23T09:00:00Z'], [$reported['state'], $reported['choice'], $reported['minutesLost'], $reported['reportedBy'], $reported['stoppedAt']]);
        $this->assertSame(['reported', 'It starts, then cuts out'], [$reported['steps'][0]['kind'], $reported['steps'][0]['note']]);
        $this->assertSame(['photo', 'voice'], collect($reported['steps'][0]['files'])->pluck('kind')->sort()->values()->all());
        $this->assertFalse($reported['canEdit']);
        $this->assertSame('stopped', $this->listed($machine['id'])['status']);

        Carbon::setTestNow('2026-12-24T10:30:00Z');
        $repair = $this->step('manager', $reported, 'plan', ['plan' => ['choice' => 'repair', 'note' => 'Mechanic sent', 'partNote' => 'Fuel pump', 'stoppedAt' => null]])->assertOk()->json('data');
        $this->assertSame(['repair', 'Fuel pump', 25 * 60 + 30], [$repair['choice'], $repair['partNote'], $repair['minutesLost']]);
        $this->assertSame(['repair', 'Mechanic sent', 'Fuel pump'], [$repair['steps'][1]['kind'], $repair['steps'][1]['note'], $repair['steps'][1]['detail']]);
        $fixed = $this->step('manager', $repair, 'fix', ['fix' => ['note' => 'New pump', 'fixedAt' => null]])->assertOk()->json('data');
        $this->assertSame(['fixed', '2026-12-24T10:30:00Z', false], [$fixed['state'], $fixed['closedAt'], $fixed['canEdit']]);
        // It is on a project, so it is working again; the count stands still.
        $this->assertSame('working', $this->listed($machine['id'])['status']);
        Carbon::setTestNow('2026-12-28T10:30:00Z');
        $this->assertSame(25 * 60 + 30, $this->breakdowns('siteManager')[0]['minutesLost']);

        $this->as('director');
        foreach ($reported['steps'][0]['files'] as $file) {
            $this->assertSame($file['kind'] === 'photo' ? 'image/png' : 'audio/wav', $this->get("/api/v1/company/equipment-files/{$file['id']}/content")->assertOk()->headers->get('Content-Type'));
        }
    }

    public function test_anyone_from_the_contractor_on_that_site_may_report_and_nobody_else(): void
    {
        $machine = $this->here();
        $this->person('safety', self::CONTRACTOR);
        $this->grant('safety', self::CONTRACTOR, 'contractor-hse-manager', 'contract');
        $this->person('office', self::CONTRACTOR);
        foreach (['office' => 403, 'owner' => 404, 'residentEngineer' => 404, 'inspector' => 404, 'rival' => 403] as $key => $status) {
            $this->report($key, $machine['id'], ['note' => 'Stopped'])->assertStatus($status);
            $this->as($key);
            $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machine-breakdowns')->assertNotFound();
        }
        $this->report('safety', $machine['id'], ['contract_id' => self::OTHER_CONTRACT, 'note' => 'Stopped'])->assertForbidden();
        $this->report('safety', $machine['id'], ['contract_id' => '', 'note' => 'Stopped'])->assertForbidden();
        $this->report('safety', $machine['id'])->assertUnprocessable(); // no photo, no voice, no words
        $this->report('safety', $machine['id'], [], ['photo' => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n%%EOF")])->assertUnprocessable();
        $this->assertSame(0, DB::table('equipment_breakdowns')->count());

        $this->as('safety');
        $this->assertSame([false], array_column($this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machine-breakdowns')->assertOk()->json('data.machines'), 'stopped'));
        $open = $this->report('safety', $machine['id'], ['note' => 'Stopped'])->assertOk()->json('data');
        $this->as('safety');
        $site = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machine-breakdowns')->assertOk()->json('data');
        $this->assertSame([true, $open['id']], [$site['machines'][0]['stopped'], $site['breakdowns'][0]['id']]);

        // Only the Equipment Manager decides; the Director covers once nobody holds that role.
        $plan = ['plan' => ['choice' => 'repair', 'note' => null, 'partNote' => null, 'stoppedAt' => null]];
        foreach (['siteManager' => 403, 'siteEngineer' => 403, 'director' => 403, 'owner' => 404, 'residentEngineer' => 404, 'rival' => 404] as $key => $status) {
            $this->step($key, $open, 'plan', $plan)->assertStatus($status);
            $this->step($key, $open, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertStatus($status);
        }
        DB::table('scoped_access_grants')->where('role_id', 'contractor-equipment-manager')->where('company_id', self::CONTRACTOR)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->step('director', $open, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertOk();
    }

    public function test_other_companies_see_nothing_anywhere(): void
    {
        $machine = $this->here(['ownership' => 'rented', 'rentedFrom' => 'Delta Rentals']);
        $open = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'], ['photo' => $this->photo()])->json('data');
        $file = $open['steps'][0]['files'][0]['id'];
        foreach (['owner', 'residentEngineer', 'inspector'] as $outsider) {
            $this->as($outsider);
            $this->getJson('/api/v1/company/equipment-breakdowns')->assertNotFound();
            $this->getJson('/api/v1/company/equipment-services')->assertNotFound();
            $this->get("/api/v1/company/equipment-files/{$file}/content")->assertNotFound();
            $this->assertSame([], $this->bell($outsider, 'equipment-breakdown'));
        }
        $this->as('rival');
        $this->assertSame([[], [], []], array_values(array_intersect_key($this->getJson('/api/v1/company/equipment-breakdowns')->assertOk()->json('data'), ['breakdowns' => 1, 'rented' => 1, 'machines' => 1])));
        $this->get("/api/v1/company/equipment-files/{$file}/content")->assertNotFound();
        // Nothing is written where the owner company reads.
        $this->assertSame(0, DB::table('project_notifications')->count());
        foreach (['audit_events', 'project_activity_events', 'contract_chat_messages', 'team_chat_messages'] as $table) {
            if (DB::getSchemaBuilder()->hasTable($table)) {
                $this->assertSame(0, DB::table($table)->count(), $table);
            }
        }
    }

    public function test_a_second_report_joins_the_first_and_a_resend_changes_nothing(): void
    {
        $machine = $this->here();
        $id = (string) Str::uuid();
        $first = $this->report('siteEngineer', $machine['id'], ['id' => $id, 'note' => 'Stopped'], ['photo' => $this->photo()])->assertOk()->json('data');
        $this->report('siteEngineer', $machine['id'], ['id' => $id, 'note' => 'Stopped'], ['photo' => $this->photo()])->assertOk();
        $this->report('siteManager', $machine['id'], ['id' => $id, 'note' => 'Stopped'])->assertStatus(409);
        Carbon::setTestNow('2026-12-23T11:00:00Z');
        $second = $this->report('siteManager', $machine['id'], ['note' => 'Oil on the ground'])->assertOk()->json('data');
        $this->assertSame([$first['id'], $first['stoppedAt'], $first['recordVersion']], [$second['id'], $second['stoppedAt'], $second['recordVersion']]);
        $this->assertSame(['reported', 'also-reported'], array_column($second['steps'], 'kind'));
        $this->assertSame([1, 1], [DB::table('equipment_breakdowns')->count(), DB::table('equipment_care_files')->count()]);
        $this->assertCount(1, $this->bell('manager', 'equipment-breakdown'));
    }

    public function test_a_late_report_from_a_phone_never_stops_a_fixed_machine(): void
    {
        $machine = $this->here();
        $open = $this->report('siteManager', $machine['id'], ['note' => 'Stopped'])->json('data');
        Carbon::setTestNow('2026-12-23T12:00:00Z');
        $this->step('manager', $open, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertOk();
        Carbon::setTestNow('2026-12-23T15:00:00Z');
        $late = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped', 'saved_at' => '2026-12-23T09:05:00.000Z'])->assertOk()->json('data');
        $this->assertSame([$open['id'], 'fixed', '2026-12-23T09:05:00Z'], [$late['id'], $late['state'], $late['steps'][2]['savedOnPhoneAt']]);
        $this->assertSame('working', $this->listed($machine['id'])['status']);
        // Saved after it was fixed: it has stopped again.
        $again = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped again', 'saved_at' => '2026-12-23T14:00:00.000Z'])->assertOk()->json('data');
        $this->assertNotSame($open['id'], $again['id']);
        $this->assertSame(['2026-12-23T15:00:00Z', '2026-12-23T14:00:00Z'], [$again['stoppedAt'], $again['steps'][0]['savedOnPhoneAt']]);
        // The manager may correct when it stopped, but not to before the last repair or into the future.
        $when = fn (string $at): TestResponse => $this->step('manager', $again, 'plan', ['plan' => ['choice' => 'repair', 'note' => null, 'partNote' => null, 'stoppedAt' => $at]]);
        $when('2026-12-23T13:00')->assertStatus(422)->assertJsonPath('error.code', 'WRONG_TIME');
        $when('2026-12-23T23:00')->assertStatus(422);
        $this->assertSame(1, count($this->breakdowns('manager')[0]['steps']));
        $corrected = $when('2026-12-23T16:00')->assertOk()->json('data');
        $this->assertSame(['2026-12-23T14:00:00Z', 60], [$corrected['stoppedAt'], $corrected['minutesLost']]);
        $this->assertSame(['time', '2026-12-23T15:00:00Z'], [$corrected['steps'][2]['kind'], $corrected['steps'][2]['detail']]);
    }

    public function test_a_machine_that_left_the_site_is_not_stopped_from_there(): void
    {
        $machine = $this->addMachine(['contractId' => self::OTHER_CONTRACT]);
        $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_NOT_HERE');
        // The Equipment Manager reports any machine, also in the yard.
        $yard = $this->addMachine(['code' => 'EX-02']);
        $open = $this->report('manager', $yard['id'], ['contract_id' => '', 'note' => 'Flat battery'])->assertOk()->json('data');
        $this->assertNull($open['contractId']);
        $this->step('manager', $open, 'plan', ['plan' => ['choice' => 'rental-company', 'note' => null, 'partNote' => null, 'stoppedAt' => null]])->assertUnprocessable();
        $this->step('manager', $open, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertOk();
        $this->assertSame('free', $this->listed($yard['id'])['status']);
    }

    public function test_stopped_by_hand_and_stopped_by_a_breakdown_are_the_same_thing(): void
    {
        $machine = $this->addMachine();
        $stopped = $this->saveByHand($machine, ['status' => 'stopped'])->assertOk()->json('data');
        $open = $this->breakdowns('manager')[0];
        $this->assertSame(['open', 'by-hand'], [$open['state'], $open['steps'][0]['kind']]);
        $this->saveByHand($stopped, ['status' => 'stopped', 'contractId' => self::CONTRACT])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_STOPPED');
        $renamed = $this->saveByHand($stopped, ['status' => 'stopped', 'name' => 'Big excavator'])->assertOk()->json('data');
        $this->assertCount(1, $this->breakdowns('manager'));
        $free = $this->saveByHand($renamed, ['status' => 'free'])->assertOk()->json('data');
        $this->assertSame('fixed', $this->breakdowns('manager')[0]['state']);
        // Off the list ends the count; back on the list as stopped starts another.
        $again = $this->saveByHand($free, ['status' => 'stopped'])->json('data');
        $gone = $this->saveByHand($again, ['status' => 'stopped', 'onList' => false])->assertOk()->json('data');
        $this->assertSame(0, DB::table('equipment_breakdowns')->whereNotNull('open_machine_id')->count());
        $this->saveByHand($gone, ['status' => 'stopped'])->assertOk();
        $this->assertSame(1, DB::table('equipment_breakdowns')->where('state', 'open')->count());
        $this->assertSame(1, DB::table('equipment_breakdowns')->where('state', 'off-list')->count());
    }

    /** @return array<string,array{0:bool}> */
    public static function outOrNot(): array
    {
        return ['booked, not sent' => [false], 'already on the site' => [true]];
    }

    #[DataProvider('outOrNot')]
    public function test_booked_work_at_risk_goes_to_another_machine(bool $out): void
    {
        $broken = $this->addMachine(['code' => 'CR-01', 'name' => 'Crane']);
        $other = $this->addMachine(['code' => 'CR-02', 'name' => 'Crane']);
        $busy = $this->addMachine(['code' => 'CR-03', 'name' => 'Crane']);
        $this->book($busy['id'], '2026-12-24', '2026-12-24')->assertOk();
        $booking = $this->book($broken['id'], '2026-12-23', '2026-12-26')->assertOk()->json('data');
        if ($out) {
            $booking = $this->move($this->booking($booking, 'send')->json('data'), 'arrive')->assertOk()->json('data');
        }
        $open = $this->report('manager', $broken['id'], ['contract_id' => '', 'note' => 'Hydraulic leak'])->assertOk()->json('data');
        $this->assertSame([[$booking['id'], 'Night concrete pour', '2026-12-26']], array_map(static fn (array $one): array => [$one['bookingId'], $one['purpose'], $one['untilOn']], $open['atRisk']));
        $this->assertTrue($this->bookings()[$booking['id']]['machineStopped']);
        // It cannot be booked or sent again.
        $this->book($broken['id'], '2027-02-01', '2027-02-02')->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_STOPPED');
        if (! $out) {
            $this->booking($booking, 'send')->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_STOPPED');
        }

        $give = fn (string $machineId, ?array $breakdown = null): TestResponse => $this->step('manager', $breakdown ?? $open, 'replace', ['replacement' => ['bookingId' => $booking['id'], 'machineId' => $machineId]]);
        $give($busy['id'])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_BUSY');
        $give($broken['id'])->assertStatus(409)->assertJsonPath('error.code', 'MACHINE_STOPPED');
        $this->step('siteManager', $open, 'replace', ['replacement' => ['bookingId' => $booking['id'], 'machineId' => $other['id']]])->assertForbidden();
        $swapped = $give($other['id'])->assertOk()->json('data');
        $this->assertSame(['swap', []], [$swapped['choice'], $swapped['atRisk']]);
        $this->assertSame('Crane CR-02 - Synthetic Tower', $swapped['steps'][1]['detail']);
        $give($other['id'], $swapped)->assertStatus(409);
        $bookings = $this->bookings();
        $new = collect($bookings)->firstWhere('machineId', $other['id']);
        $this->assertSame(['approved', '2026-12-23', '2026-12-26', self::CONTRACT], [$new['state'], $new['fromOn'], $new['untilOn'], $new['contractId']]);
        $this->assertSame($out ? 'arrived' : null, collect($bookings)->firstWhere('machineId', $broken['id'])['state'] ?? null);
        if ($out) {
            // The site returns the broken one as usual; it stays stopped until it is fixed.
            $this->move($bookings[$booking['id']], 'return')->assertOk();
            $this->assertSame([null, 'stopped'], [$this->listed($broken['id'])['contractId'], $this->listed($broken['id'])['status']]);
            // Without the other machine the work would be at risk again, were it still open.
            $this->assertSame([], $this->breakdowns('manager')[0]['atRisk']);
        }
    }

    public function test_a_rented_machines_stopped_days_are_listed_for_its_bill(): void
    {
        Carbon::setTestNow('2026-11-29T07:00:00Z');
        $machine = $this->here(['ownership' => 'rented', 'rentedFrom' => 'Delta Rentals']);
        $first = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'])->json('data');
        Carbon::setTestNow('2026-12-02T10:00:00Z');
        $this->step('manager', $first, 'plan', ['plan' => ['choice' => 'rental-company', 'note' => 'Called Delta', 'partNote' => null, 'stoppedAt' => null]])->assertOk();
        $this->step('manager', ['recordVersion' => 2] + $first, 'fix', ['fix' => ['note' => null, 'fixedAt' => '2026-12-02T06:00']])->assertOk();
        // It stops again the same day.
        Carbon::setTestNow('2026-12-02T20:00:00Z');
        $second = $this->report('siteEngineer', $machine['id'], ['note' => 'Again'])->json('data');
        Carbon::setTestNow('2026-12-03T10:00:00Z');
        $this->step('manager', $second, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertOk();
        // An own machine is not listed, and a later change of the card does not rewrite the past.
        $this->report('manager', $this->addMachine(['code' => 'EX-02'])['id'], ['contract_id' => '', 'note' => 'Stopped'])->assertOk();
        $this->saveByHand($this->listed($machine['id']), ['ownership' => 'owned', 'contractId' => self::CONTRACT, 'status' => 'working'])->assertOk();

        $december = $this->month('2026-12');
        $this->assertSame(['Delta Rentals'], array_column($december, 'rentedFrom'));
        $this->assertSame([['on' => '2026-12-01', 'hours' => 24], ['on' => '2026-12-02', 'hours' => 8], ['on' => '2026-12-03', 'hours' => 12]], $december[0]['days']);
        $this->assertSame([['on' => '2026-11-29', 'hours' => 15], ['on' => '2026-11-30', 'hours' => 24]], $this->month('2026-11')[0]['days']);
        $this->assertSame([], $this->month('2026-10'));
        $this->getJson('/api/v1/company/equipment-breakdowns?month=2026-13')->assertUnprocessable();
    }

    public function test_the_second_of_two_people_is_refused(): void
    {
        $machine = $this->here();
        $open = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'])->json('data');
        $this->step('manager', $open, 'plan', ['plan' => ['choice' => 'repair', 'note' => null, 'partNote' => null, 'stoppedAt' => null]])->assertOk();
        $this->step('manager', $open, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        // A machine form opened before the breakdown cannot quietly mark it working.
        $this->saveByHand($machine, ['contractId' => self::CONTRACT, 'status' => 'working'])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertSame('stopped', $this->listed($machine['id'])['status']);
        // The database itself holds one open breakdown a machine.
        $this->expectException(UniqueConstraintViolationException::class);
        $row = (array) DB::table('equipment_breakdowns')->first();
        DB::table('equipment_breakdowns')->insert(['id' => (string) Str::uuid()] + $row);
    }

    public function test_a_failed_save_leaves_no_file_behind(): void
    {
        $machine = $this->addMachine(['contractId' => self::OTHER_CONTRACT]);
        $before = count(Storage::disk('local')->allFiles('controlled-evidence'));
        $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'], ['photo' => $this->photo()])->assertStatus(409);
        $this->assertSame([0, $before], [DB::table('equipment_care_files')->count(), count(Storage::disk('local')->allFiles('controlled-evidence'))]);
    }

    public function test_the_bell_tells_each_person_once(): void
    {
        $machine = $this->here();
        $this->book($machine['id'], '2027-01-05', '2027-01-10')->assertOk();
        DB::table('equipment_bookings')->update(['contract_id' => self::OTHER_CONTRACT]);
        $this->person('otherManager', self::CONTRACTOR);
        $this->grant('otherManager', self::CONTRACTOR, 'contractor-site-manager', 'contract');
        DB::table('scoped_access_grants')->where('customer_account_id', $this->accounts['otherManager'])->update(['scope_contract_id' => self::OTHER_CONTRACT]);
        $open = $this->report('siteEngineer', $machine['id'], ['note' => 'Stopped'])->json('data');
        $codes = fn (string $key): array => array_column($this->bell($key, 'equipment-breakdown'), 'code');
        $this->assertSame(['equipment-breakdown-reported'], $codes('manager'));
        $this->assertSame(['equipment-breakdown-at-risk'], $codes('otherManager'));
        $this->assertSame([[], [], []], [$codes('siteEngineer'), $codes('siteManager'), $codes('director')]);

        // Read once, it stays read through later notes.
        $this->postJson('/api/v1/me/notifications/commands:read-all')->status();
        $this->as('manager');
        $plan = fn (array $on, string $choice, ?string $note): array => $this->step('manager', $on, 'plan', ['plan' => ['choice' => $choice, 'note' => $note, 'partNote' => null, 'stoppedAt' => null]])->assertOk()->json('data');
        $repair = $plan($open, 'repair', 'Mechanic sent');
        $told = $this->bell('siteEngineer', 'equipment-breakdown');
        $this->assertSame(['equipment-breakdown-repair'], array_column($told, 'code'));
        $this->assertSame('/dashboard/site/machines?projectId='.self::PROJECT.'&contractId='.self::CONTRACT, $told[0]['targetPath']);
        Carbon::setTestNow('2026-12-23T10:00:00Z');
        $more = $plan($repair, 'repair', 'Waiting for the part');
        $this->assertSame([$told[0]['id'], $told[0]['occurredAt']], [$this->bell('siteEngineer', 'equipment-breakdown')[0]['id'], $this->bell('siteEngineer', 'equipment-breakdown')[0]['occurredAt']]);
        $this->step('manager', $more, 'fix', ['fix' => ['note' => null, 'fixedAt' => null]])->assertOk();
        $this->assertSame([['equipment-breakdown-fixed'], ['equipment-breakdown-fixed'], [], []], [$codes('siteEngineer'), $codes('siteManager'), $codes('manager'), $codes('otherManager')]);
        Carbon::setTestNow('2027-01-10T10:00:00Z');
        $this->assertSame([], $codes('siteEngineer'));
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    private function here(array $changes = []): array
    {
        return $this->addMachine(['contractId' => self::CONTRACT, 'status' => 'working'] + $changes);
    }

    /**
     * @param  array<string,string>  $fields
     * @param  array<string,UploadedFile>  $files
     */
    private function report(string $key, string $machineId, array $fields = [], array $files = []): TestResponse
    {
        $this->as($key);

        return $this->post('/api/v1/company/equipment-breakdowns', array_replace([
            'id' => (string) Str::uuid(), 'machine_id' => $machineId, 'contract_id' => self::CONTRACT, 'note' => '', 'saved_at' => '',
        ], $fields) + $files, ['Accept' => 'application/json']);
    }

    /**
     * @param  array<string,mixed>  $breakdown
     * @param  array<string,mixed>  $fields
     */
    private function step(string $key, array $breakdown, string $step, array $fields): TestResponse
    {
        $this->as($key);

        return $this->postJson("/api/v1/company/equipment-breakdowns/{$breakdown['id']}/commands:{$step}", ['recordVersion' => $breakdown['recordVersion']] + $fields);
    }

    /** @return list<array<string,mixed>> */
    private function breakdowns(string $key): array
    {
        $this->as($key);

        return $this->getJson('/api/v1/company/equipment-breakdowns')->assertOk()->json('data.breakdowns');
    }

    /** @return list<array<string,mixed>> */
    private function month(string $month): array
    {
        $this->as('manager');

        return $this->getJson('/api/v1/company/equipment-breakdowns?month='.$month)->assertOk()->json('data.rented');
    }

    /**
     * @param  array<string,mixed>  $machine
     * @param  array<string,mixed>  $changes
     */
    private function saveByHand(array $machine, array $changes): TestResponse
    {
        $this->as('manager');

        return $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => $machine['recordVersion'], 'machine' => $this->machine($changes)]);
    }

    private function book(string $machineId, string $from, string $until): TestResponse
    {
        $this->as('manager');

        return $this->postJson('/api/v1/company/equipment-bookings', ['recordVersion' => 0, 'booking' => [
            'contractId' => self::CONTRACT, 'machineId' => $machineId, 'wanted' => 'Crane', 'purpose' => 'Night concrete pour', 'fromOn' => $from, 'untilOn' => $until,
        ]]);
    }

    /** @param array<string,mixed> $booking */
    private function booking(array $booking, string $step): TestResponse
    {
        $this->as('manager');

        return $this->postJson("/api/v1/company/equipment-bookings/{$booking['id']}/commands:{$step}", ['recordVersion' => $booking['recordVersion']]);
    }

    /** @param array<string,mixed> $booking */
    private function move(array $booking, string $step): TestResponse
    {
        $this->as('siteEngineer');

        return $this->post("/api/v1/company/equipment-bookings/{$booking['id']}/commands:{$step}", [
            'record_version' => (string) $booking['recordVersion'], 'hour_meter' => '', 'note' => '', 'photo' => $this->photo(),
        ], ['Accept' => 'application/json']);
    }

    /** @return array<string,array<string,mixed>> */
    private function bookings(): array
    {
        $this->as('manager');

        return collect($this->getJson('/api/v1/company/equipment-bookings')->assertOk()->json('data.bookings'))->keyBy('id')->all();
    }

    /** @return array<string,mixed> */
    private function listed(string $machineId): array
    {
        return collect($this->overview('manager')->json('data.machines'))->firstWhere('id', $machineId);
    }

    private function photo(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('machine.png', (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', true));
    }

    /** A tenth of a second of silence. */
    private function voice(): UploadedFile
    {
        $data = str_repeat("\x80", 800);

        return UploadedFile::fake()->createWithContent('voice-note.wav', 'RIFF'.pack('V', 36 + strlen($data)).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, 8000, 8000, 1, 8).'data'.pack('V', strlen($data)).$data);
    }
}
