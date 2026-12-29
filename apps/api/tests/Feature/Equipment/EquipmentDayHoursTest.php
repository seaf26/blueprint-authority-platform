<?php

namespace Tests\Feature\Equipment;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Spec 375 part 4: hours, fuel and operator of each machine, kept with the daily report. */
final class EquipmentDayHoursTest extends EquipmentTestCase
{
    private string $machineId;

    protected function setUp(): void
    {
        parent::setUp();
        DB::table('scoped_access_grants')->where('customer_account_id', $this->accounts['siteEngineer'])
            ->update(['permission_ids' => json_encode(['contract.read', 'site.daily-report.submit'], JSON_THROW_ON_ERROR)]);
        $this->machineId = $this->addMachine(['contractId' => self::CONTRACT, 'status' => 'working'])['id'];
    }

    public function test_the_author_saves_the_day_and_sending_the_report_locks_it(): void
    {
        $report = (string) Str::uuid();
        $saved = $this->save($report, 0, [$this->entry()])->assertOk()->json('data');
        $this->assertSame([1, 8.5, 1, 120.5, 'Mahmoud Ali'], [$saved['recordVersion'], $saved['machines'][0]['workedHours'], $saved['machines'][0]['idleHours'], $saved['machines'][0]['fuelLitres'], $saved['machines'][0]['operatorName']]);
        $this->save($report, 0, [$this->entry()])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->report($report, 'draft');
        $this->save($report, 1, [$this->entry(['workedHours' => 9])])->assertOk();
        // A draft counts nowhere yet.
        $this->assertSame([], $this->month('manager')->assertOk()->json('data.machines'));

        DB::table('site_daily_reports')->where('id', $report)->update(['state' => 'issued']);
        $this->save($report, 2, [$this->entry()])->assertStatus(409)->assertJsonPath('error.code', 'REPORT_ISSUED');
        $machine = $this->month('manager')->json('data.machines.0');
        $this->assertSame([9, 1, 120.5, 13.4], [$machine['worked'], $machine['idle'], $machine['fuel'], $machine['perHour']]);
        $this->assertSame('Synthetic siteEngineer', $machine['days'][0]['by']);
    }

    public function test_wrong_figures_are_refused(): void
    {
        $report = (string) Str::uuid();
        foreach ([['workedHours' => 20, 'idleHours' => 5], ['workedHours' => -1], ['workedHours' => '8'], ['fuelLitres' => null], ['machineId' => (string) Str::uuid()], ['price' => 5]] as $wrong) {
            $this->save($report, 0, [$this->entry($wrong)])->assertUnprocessable();
        }
        $this->save($report, 0, [$this->entry(), $this->entry()])->assertUnprocessable();
        $this->assertSame(0, DB::table('equipment_day_sheets')->count());
    }

    public function test_only_the_report_author_saves_and_other_companies_see_nothing(): void
    {
        $report = (string) Str::uuid();
        foreach (['siteManager' => 403, 'manager' => 403, 'residentEngineer' => 404, 'owner' => 404, 'rival' => 404] as $other => $status) {
            $this->save($report, 0, [$this->entry()], $other)->assertStatus($status);
        }
        $this->save($report, 0, [$this->entry()])->assertOk();
        $this->report($report);
        foreach (['residentEngineer', 'owner', 'rival'] as $outsider) {
            $this->as($outsider);
            $this->getJson($this->path($report))->assertNotFound();
            $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machines?date=2026-12-23')->assertNotFound();
        }
        foreach (['owner', 'residentEngineer'] as $outsider) {
            $this->month($outsider)->assertNotFound();
        }
        $this->assertSame([], $this->month('rival')->json('data.machines'));
        // The report the owner and the consultant read says nothing about it.
        $this->assertStringNotContainsString('Mahmoud', (string) DB::table('site_daily_reports')->where('id', $report)->value('content'));
        // The Site Manager and Site Engineer read their own site, the director every site.
        foreach (['siteManager' => false, 'siteEngineer' => false, 'director' => true] as $reader => $all) {
            $month = $this->month($reader)->assertOk()->json('data');
            $this->assertSame($all, $month['allSites'], $reader);
            $this->assertCount(1, $month['machines'], $reader);
        }
        $other = (string) Str::uuid();
        DB::table('equipment_day_sheets')->insert(['daily_report_id' => $other, 'company_id' => self::CONTRACTOR, 'contract_id' => self::OTHER_CONTRACT, 'author_account_id' => $this->accounts['siteEngineer'], 'record_version' => 1]);
        DB::table('equipment_day_entries')->insert(['id' => (string) Str::uuid(), 'daily_report_id' => $other, 'machine_id' => $this->machineId, 'worked_hours' => 3, 'idle_hours' => 0, 'fuel_litres' => 1]);
        $this->report($other, 'issued', ['contract_id' => self::OTHER_CONTRACT, 'report_date' => '2026-12-22']);
        $this->assertCount(1, $this->month('siteManager')->json('data.machines.0.days'));
        $this->assertCount(2, $this->month('director')->json('data.machines.0.days'));
    }

    public function test_a_correction_keeps_the_old_figures_and_the_reason(): void
    {
        [$first, $second, $third] = [(string) Str::uuid(), (string) Str::uuid(), (string) Str::uuid()];
        $this->save($first, 0, [$this->entry()])->assertOk();
        $this->report($first);
        $this->save($second, 0, [$this->entry(['workedHours' => 6, 'fuelLitres' => 80])])->assertOk();
        $this->report($second, 'issued', ['root_report_id' => $first, 'corrects_report_id' => $first, 'business_version' => 2, 'correction_reason' => 'Wrong hours']);
        // A later correction that carries no machines leaves these figures in force.
        $this->report($third, 'issued', ['root_report_id' => $first, 'corrects_report_id' => $second, 'business_version' => 3, 'correction_reason' => 'Weather']);
        $machine = $this->month('manager')->json('data.machines.0');
        $this->assertSame([6, 80], [$machine['worked'], $machine['fuel']]);
        $this->assertCount(1, $machine['days']);
        $this->assertSame('Wrong hours', $machine['days'][0]['old'][0]['reason']);
        $this->assertSame(8.5, $machine['days'][0]['old'][0]['entry']['worked']);
    }

    public function test_the_form_knows_the_usual_fuel_and_what_is_already_recorded(): void
    {
        foreach ([18, 19, 20, 21] as $day) {
            $this->day("2026-12-{$day}", 10, 140);
        }
        $this->assertNull($this->siteDay()->json('data.machines.0.usualPerHour')); // four days are not enough
        $this->day('2026-12-22', 10, 140);
        $this->day('2026-12-23', 5, 100);
        $site = $this->siteDay()->assertOk()->json('data');
        $this->assertSame(14, $site['machines'][0]['usualPerHour']);
        $this->assertSame([['by' => 'Synthetic siteEngineer', 'worked' => 5, 'idle' => 0]], $site['machines'][0]['already']);
        $this->assertFalse($site['canAsk']);
        $this->assertTrue($site['canRecord']);
        // The Site Manager asks for machines; the Site Engineer writes the daily report and its hours.
        $this->as('siteManager');
        $managers = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machines?date=2026-12-23')->assertOk()->json('data');
        $this->assertTrue($managers['canAsk']);
        $this->assertFalse($managers['canRecord']);
        $this->day('2026-12-23', 20, 280);
        $days = $this->month('manager')->json('data.machines.0.days');
        $this->assertTrue($days[0]['overOneDay']);
        $this->assertFalse($days[2]['overOneDay']);
        $this->assertNull($days[2]['usualPerHour']);
        $this->day('2026-12-24', 5, 100);
        // 1,080 litres over 75 hours before that day.
        $this->assertSame(14.4, $this->month('manager')->json('data.machines.0.days.0.usualPerHour'));
    }

    public function test_operators_come_from_licences_and_from_hr_when_it_is_on(): void
    {
        $this->addPaper($this->machineId, ['paper_type' => 'operator-licence', 'holder_name' => 'Mahmoud Ali'])->assertOk();
        $this->staffMember('Sayed Omar');
        $this->assertSame(['Mahmoud Ali'], array_column($this->siteDay()->json('data.operators'), 'name'));
        DB::table('company_hr_settings')->insert(['company_id' => self::CONTRACTOR, 'enabled' => true, 'record_version' => 1, 'changed_by_account_id' => $this->accounts['director'], 'created_at' => now(), 'updated_at' => now()]);
        $people = $this->siteDay()->json('data.operators');
        $this->assertSame(['Sayed Omar', 'Mahmoud Ali'], array_column($people, 'name'));
        $report = (string) Str::uuid();
        $saved = $this->save($report, 0, [$this->entry(['operatorName' => 'Sayed Omar', 'operatorPersonId' => $people[0]['personId']])])->assertOk();
        $this->assertSame($people[0]['personId'], $saved->json('data.machines.0.operatorPersonId'));
        // Someone who is not in this company is kept as a name only.
        $saved = $this->save($report, 1, [$this->entry(['operatorPersonId' => (string) Str::uuid()])])->assertOk();
        $this->assertNull($saved->json('data.machines.0.operatorPersonId'));
    }

    private function day(string $date, float $worked, float $fuel): void
    {
        $id = (string) Str::uuid();
        $this->save($id, 0, [$this->entry(['workedHours' => $worked, 'idleHours' => 0, 'fuelLitres' => $fuel])])->assertOk();
        $this->report($id, 'issued', ['report_date' => $date]);
    }

    private function siteDay(): TestResponse
    {
        $this->as('siteEngineer');

        return $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site/machines?date=2026-12-23');
    }

    private function month(string $key): TestResponse
    {
        $this->as($key);

        return $this->getJson('/api/v1/company/equipment-hours?month=2026-12');
    }

    private function path(string $reportId): string
    {
        return '/api/v1/contracts/'.self::CONTRACT."/site/daily-reports/{$reportId}/machine-hours";
    }

    /** @param list<array<string,mixed>> $machines */
    private function save(string $reportId, int $version, array $machines, string $key = 'siteEngineer'): TestResponse
    {
        $this->as($key);

        return $this->putJson($this->path($reportId), ['recordVersion' => $version, 'machines' => $machines]);
    }

    /** @param array<string,mixed> $changes @return array<string,mixed> */
    private function entry(array $changes = []): array
    {
        return array_replace(['machineId' => $this->machineId, 'workedHours' => 8.5, 'idleHours' => 1, 'fuelLitres' => 120.5, 'operatorName' => 'Mahmoud Ali', 'operatorPersonId' => null, 'note' => null], $changes);
    }

    /** @param array<string,mixed> $changes */
    private function report(string $id, string $state = 'issued', array $changes = []): void
    {
        DB::table('site_daily_reports')->insert(array_replace([
            'id' => $id, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
            'author_customer_account_id' => $this->accounts['siteEngineer'], 'author_company_id' => self::CONTRACTOR, 'report_date' => '2026-12-23',
            'content' => '{}', 'state' => $state, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ], $changes));
    }

    private function staffMember(string $name): void
    {
        DB::table('company_people')->insert(['id' => (string) Str::uuid(), 'company_id' => self::CONTRACTOR, 'name_en' => $name, 'record_version' => 1, 'created_by_account_id' => $this->accounts['director'], 'created_at' => now(), 'updated_at' => now()]);
    }
}
