<?php

namespace App\Modules\Equipment;

use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Reads what the service count needs for a company's machines: plans, last services, meter readings and hours (spec 376). */
final readonly class EquipmentServiceCounts
{
    public function __construct(private EquipmentDayHours $hours) {}

    /**
     * @return array<string,array{plan:?stdClass,last:array{on:string,meter:?float}|null,count:?array<string,mixed>,meterNow:?float,meterOn:?string}> by machine id
     */
    public function of(string $companyId, ?string $onlyMachineId = null, bool $onlyPlanned = false): array
    {
        $today = EquipmentValues::today();
        $plans = DB::table('equipment_service_plans')->where('company_id', $companyId)
            ->when($onlyMachineId !== null, fn ($query) => $query->where('machine_id', $onlyMachineId))->get()->keyBy('machine_id');
        if ($onlyPlanned && $plans->isEmpty()) {
            return [];
        }
        $ids = DB::table('equipment_machines')->where('company_id', $companyId)->where('on_list', true)
            ->when($onlyMachineId !== null, fn ($query) => $query->where('id', $onlyMachineId))
            ->when($onlyPlanned, fn ($query) => $query->whereIn('id', $plans->keys()))
            ->pluck('id')->map(static fn (mixed $id): string => (string) $id)->all();
        $readings = $this->readings($companyId, $ids);
        /** @var Collection<string,stdClass> $services the newest recorded service of each machine */
        $services = DB::table('equipment_services')->where('company_id', $companyId)->where('state', 'done')->whereIn('machine_id', $ids)
            ->orderBy('done_on')->orderBy('recorded_at')->get(['machine_id', 'done_on', 'hour_meter'])->keyBy('machine_id');
        $lasts = [];
        $from = $today;
        foreach ($ids as $id) {
            $service = $services[$id] ?? null;
            $plan = $plans[$id] ?? null;
            $typed = $plan === null ? null : ['on' => substr((string) $plan->last_service_on, 0, 10), 'meter' => $plan->last_service_meter === null ? null : (float) $plan->last_service_meter];
            $done = $service === null ? null : ['on' => substr((string) $service->done_on, 0, 10), 'meter' => $service->hour_meter === null ? null : (float) $service->hour_meter];
            $lasts[$id] = $done !== null && ($typed === null || $done['on'] >= $typed['on']) ? $done : $typed;
            $from = min($from, $lasts[$id]['on'] ?? $today, ($readings[$id] ?? []) === [] ? $today : $readings[$id][count($readings[$id]) - 1]['on']);
        }
        $worked = $this->hours->workedByDay($companyId, $from, $today, $ids);
        $counts = [];
        foreach ($ids as $id) {
            $plan = $plans[$id] ?? null;
            $last = $lasts[$id];
            $own = $readings[$id] ?? [];
            $count = $plan === null || $last === null ? null : EquipmentServiceClock::count(
                $plan->every_hours === null ? null : (int) $plan->every_hours, $plan->every_months === null ? null : (int) $plan->every_months,
                $last, $own, $worked[$id] ?? [], $today,
            );
            $counts[$id] = ['plan' => $plan, 'last' => $last, 'count' => $count] + EquipmentServiceClock::meterNow($own, $worked[$id] ?? [], $last);
        }

        return $counts;
    }

    public function newestReading(string $companyId, string $machineId): ?float
    {
        $own = $this->readings($companyId, [$machineId])[$machineId] ?? [];

        return $own === [] ? null : $own[count($own) - 1]['meter'];
    }

    /**
     * Every hour meter reading, oldest first: arrivals, returns, services and readings the manager typed.
     *
     * @param  list<string>  $ids
     * @return array<string,list<array{on:string,meter:float}>> by machine id
     */
    private function readings(string $companyId, array $ids): array
    {
        $rows = [];
        foreach (['equipment_moves', 'equipment_meter_readings'] as $table) {
            foreach (DB::table($table)->where('company_id', $companyId)->whereIn('machine_id', $ids)->whereNotNull('hour_meter')->get(['machine_id', 'hour_meter', 'recorded_at']) as $row) {
                $rows[] = [(string) $row->machine_id, EquipmentValues::today(CarbonImmutable::parse((string) $row->recorded_at)), (string) $row->recorded_at, (float) $row->hour_meter];
            }
        }
        foreach (DB::table('equipment_services')->where('company_id', $companyId)->where('state', 'done')->whereIn('machine_id', $ids)->whereNotNull('hour_meter')
            ->get(['machine_id', 'hour_meter', 'done_on', 'recorded_at']) as $row) {
            $rows[] = [(string) $row->machine_id, substr((string) $row->done_on, 0, 10), (string) $row->recorded_at, (float) $row->hour_meter];
        }
        usort($rows, static fn (array $a, array $b): int => [$a[1], $a[2], $a[3]] <=> [$b[1], $b[2], $b[3]]);
        $readings = [];
        foreach ($rows as [$id, $on, , $meter]) {
            $readings[$id][] = ['on' => $on, 'meter' => $meter];
        }

        return $readings;
    }
}
