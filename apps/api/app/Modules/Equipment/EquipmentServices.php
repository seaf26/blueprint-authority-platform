<?php

namespace App\Modules\Equipment;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Planned maintenance of a contractor's machines (spec 376, owner request 2026-12-29): a plan by hours, by months or
 * whichever comes first, a service day that takes its place among the bookings, and what was done. Whoever looks after the
 * list writes; everyone in the company reads. A rented machine is serviced by the rental company, so it gets no day here.
 *
 * @phpstan-type Outcome array{status:string,result?:array<string,mixed>}
 */
final readonly class EquipmentServices
{
    public const MAX_PHOTOS = 6;

    private const SHOW_DONE = 20;

    public function __construct(
        private EquipmentAccess $access,
        private EquipmentBookings $bookings,
        private EquipmentServiceCounts $counts,
        private EquipmentCareFiles $files,
    ) {}

    /** @return Outcome */
    public function overview(User $user): array
    {
        $member = $this->access->member($user);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(),
            'canEdit' => $member['canEdit'],
            'seesHours' => $this->access->seesHours($member['account']),
            'machines' => $this->machines($member['companyId']),
        ]];
    }

    /** @return Outcome */
    public function savePlan(User $user, string $machineId, mixed $input, int $version): array
    {
        $values = EquipmentValues::servicePlan($input, EquipmentValues::today());

        return $this->onMachine($user, $machineId, function (stdClass $machine, string $accountId) use ($values, $version): ?string {
            if ($values === null) {
                return 'invalid';
            }
            $current = DB::table('equipment_service_plans')->where('machine_id', $machine->id)->lockForUpdate()->first();
            if (($current === null ? 0 : (int) $current->record_version) !== $version) {
                return 'conflict';
            }
            $now = now();
            DB::table('equipment_service_plans')->updateOrInsert(['machine_id' => $machine->id], $values + [
                'company_id' => $machine->company_id, 'updated_by_account_id' => $accountId, 'record_version' => $version + 1, 'updated_at' => $now,
            ] + ($current === null ? ['created_at' => $now] : []));

            return null;
        });
    }

    /**
     * What the hour meter shows now. Lower than before needs a second yes: a new meter, or an earlier mistake.
     *
     * @return Outcome
     */
    public function readMeter(User $user, string $machineId, mixed $input): array
    {
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        $meter = $keys === ['confirmed', 'hourMeter'] && is_bool($input['confirmed']) ? EquipmentValues::meter($input['hourMeter']) : null;

        return $this->onMachine($user, $machineId, function (stdClass $machine, string $accountId) use ($meter, $input): ?string {
            if ($meter === null) {
                return 'invalid';
            }
            $newest = $this->counts->newestReading((string) $machine->company_id, (string) $machine->id);
            if ($newest !== null && $meter < $newest && ! $input['confirmed']) {
                return 'meter-lower';
            }
            DB::table('equipment_meter_readings')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $machine->company_id, 'machine_id' => $machine->id, 'hour_meter' => $meter,
                'recorded_by_account_id' => $accountId, 'recorded_at' => now(),
            ]);

            return null;
        });
    }

    /** @return Outcome */
    public function planDay(User $user, string $machineId, mixed $input): array
    {
        $values = EquipmentValues::serviceDays($input, EquipmentValues::today());

        return $this->onMachine($user, $machineId, function (stdClass $machine, string $accountId) use ($values): ?string {
            $refusal = $this->cannotService($machine, $values);
            if ($refusal !== null) {
                return $refusal;
            }
            $now = now();
            DB::table('equipment_services')->insert($values + [
                'id' => (string) Str::uuid(), 'company_id' => $machine->company_id, 'machine_id' => $machine->id, 'state' => 'planned',
                'planned_by_account_id' => $accountId, 'planned_at' => $now, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return null;
        });
    }

    /** @return Outcome */
    public function changeDay(User $user, string $serviceId, mixed $input, int $version): array
    {
        $values = EquipmentValues::serviceDays($input, EquipmentValues::today());

        return $this->onPlanned($user, $serviceId, $version, fn (stdClass $machine, string $accountId): array|string => $this->cannotService($machine, $values, $serviceId)
            ?? [...(array) $values, 'planned_by_account_id' => $accountId, 'planned_at' => now()]);
    }

    /** @return Outcome */
    public function cancel(User $user, string $serviceId, int $version): array
    {
        return $this->onPlanned($user, $serviceId, $version, static fn (): array => ['state' => 'cancelled']);
    }

    /**
     * What was done: on a planned day, without one, or a correction of what was recorded.
     *
     * @param  list<UploadedFile>  $photos
     * @return Outcome
     */
    public function record(User $user, string $machineId, mixed $input, array $photos): array
    {
        $values = EquipmentValues::serviceRecord($input, EquipmentValues::today());
        foreach ($photos as $photo) {
            if (! in_array($photo->getMimeType(), EquipmentValues::PHOTO_TYPES, true)) {
                $values = null;
            }
        }

        return $this->files->keeping(fn (callable $keep): array => $this->onMachine($user, $machineId, function (stdClass $machine, string $accountId) use ($values, $photos, $keep): ?string {
            if ($values === null || count($photos) > self::MAX_PHOTOS) {
                return 'invalid';
            }
            $now = now();
            $serviceId = $values['service_id'];
            if ($serviceId === null) {
                $serviceId = (string) Str::uuid();
                DB::table('equipment_services')->insert($values['columns'] + [
                    'id' => $serviceId, 'company_id' => $machine->company_id, 'machine_id' => $machine->id, 'state' => 'done',
                    'by_rental_company' => $machine->ownership === 'rented', 'recorded_by_account_id' => $accountId, 'recorded_at' => $now,
                    'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            } else {
                $service = DB::table('equipment_services')->where('id', $serviceId)->where('machine_id', $machine->id)->lockForUpdate()->first();
                if ($service === null) {
                    return 'inaccessible';
                }
                if ($service->state === 'cancelled' || (int) $service->record_version !== $values['record_version']) {
                    return 'conflict';
                }
                if (count($photos) + DB::table('equipment_care_files')->where('service_id', $serviceId)->count() > self::MAX_PHOTOS) {
                    return 'invalid';
                }
                DB::table('equipment_services')->where('id', $serviceId)->update($values['columns'] + ['record_version' => (int) $service->record_version + 1, 'updated_at' => $now]
                    + ($service->state === 'done'
                        ? ['corrected_by_account_id' => $accountId, 'corrected_at' => $now]
                        : ['state' => 'done', 'by_rental_company' => $machine->ownership === 'rented', 'recorded_by_account_id' => $accountId, 'recorded_at' => $now]));
            }
            foreach ($photos as $photo) {
                $keep($photo, 'photo', ['companyId' => (string) $machine->company_id, 'accountId' => $accountId], ['service_id' => $serviceId]);
            }

            return null;
        }));
    }

    /**
     * @param  array{from_on:string,until_on:string,note:?string}|null  $values
     */
    private function cannotService(stdClass $machine, ?array $values, ?string $exceptServiceId = null): ?string
    {
        return match (true) {
            $values === null => 'invalid',
            $machine->ownership === 'rented' => 'rented-service',
            $this->bookings->isTaken((string) $machine->id, $values['from_on'], $values['until_on'], null) => 'machine-busy',
            $this->bookings->hasService((string) $machine->id, $values['from_on'], $values['until_on'], $exceptServiceId) => 'service-day',
            default => null,
        };
    }

    /**
     * One step on a planned service.
     *
     * @param  callable(stdClass,string):(array<string,mixed>|string)  $change
     * @return Outcome
     */
    private function onPlanned(User $user, string $serviceId, int $version, callable $change): array
    {
        $machineId = DB::table('equipment_services')->where('id', $serviceId)->value('machine_id');
        if ($machineId === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->onMachine($user, (string) $machineId, function (stdClass $machine, string $accountId) use ($serviceId, $version, $change): ?string {
            $service = DB::table('equipment_services')->where('id', $serviceId)->lockForUpdate()->first();
            if ($service === null || $service->state !== 'planned' || (int) $service->record_version !== $version) {
                return 'conflict';
            }
            $columns = $change($machine, $accountId);
            if (is_string($columns)) {
                return $columns;
            }
            DB::table('equipment_services')->where('id', $serviceId)->update($columns + ['record_version' => $version + 1, 'updated_at' => now()]);

            return null;
        });
    }

    /**
     * The machine is locked first, as a booking does, so a day is never given to both.
     *
     * @param  callable(stdClass,string):?string  $write  null when saved, or a refusal
     * @return Outcome
     */
    private function onMachine(User $user, string $machineId, callable $write): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($member, $machineId, $write): array {
            $machine = DB::table('equipment_machines')->where('id', $machineId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($machine === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $member['canEdit']) {
                return ['status' => 'denied'];
            }
            if (! $machine->on_list) {
                return ['status' => 'machine-off-list'];
            }
            $refusal = $write($machine, $member['accountId']);

            return $refusal === null ? ['status' => 'saved', 'result' => $this->machines($member['companyId'], $machineId)[0]] : ['status' => $refusal];
        });
    }

    /** @return list<array<string,mixed>> */
    private function machines(string $companyId, ?string $onlyId = null): array
    {
        $today = EquipmentValues::today();
        $rows = DB::table('equipment_machines as machines')->leftJoin('contracts', 'contracts.id', '=', 'machines.contract_id')
            ->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')->where('machines.company_id', $companyId)->where('machines.on_list', true)
            ->when($onlyId !== null, fn ($query) => $query->where('machines.id', $onlyId))
            ->orderBy('machines.name')->orderBy('machines.code')->get(['machines.*', 'projects.label as project']);
        $counts = $this->counts->of($companyId, $onlyId);
        $services = DB::table('equipment_services as services')->leftJoin('customer_accounts as recorders', 'recorders.id', '=', 'services.recorded_by_account_id')
            ->leftJoin('customer_accounts as planners', 'planners.id', '=', 'services.planned_by_account_id')
            ->leftJoin('customer_accounts as correctors', 'correctors.id', '=', 'services.corrected_by_account_id')
            ->whereIn('services.machine_id', $rows->pluck('id'))->where('services.state', '!=', 'cancelled')
            ->orderByDesc('services.done_on')->orderByDesc('services.recorded_at')->orderBy('services.from_on')
            ->get(['services.*', 'recorders.label as recorded_by', 'planners.label as planned_by', 'correctors.label as corrected_by']);
        $files = $this->files->of('service_id', $services->pluck('id'));
        $services = $services->groupBy('machine_id');
        $taken = DB::table('equipment_bookings')->whereIn('machine_id', $rows->pluck('id'))->whereIn('state', EquipmentBookings::HOLDING)->get(['machine_id', 'from_on', 'until_on', 'state'])->groupBy('machine_id');

        return $rows->map(static function (stdClass $row) use ($counts, $services, $files, $taken, $today): array {
            $own = $services[$row->id] ?? collect();
            $planned = $own->where('state', 'planned')->sortBy('from_on')->values();
            ['plan' => $plan, 'last' => $last, 'count' => $count, 'meterNow' => $meterNow, 'meterOn' => $meterOn] = $counts[$row->id];
            $rented = $row->ownership === 'rented';
            $days = [
                ...($taken[$row->id] ?? collect())->map(static fn (stdClass $one): array => [
                    'from' => substr((string) $one->from_on, 0, 10),
                    // Still out past its last day: not back yet.
                    'until' => $one->state === 'approved' ? substr((string) $one->until_on, 0, 10) : max($today, substr((string) $one->until_on, 0, 10)),
                ])->all(),
                ...$planned->map(static fn (stdClass $one): array => ['from' => substr((string) $one->from_on, 0, 10), 'until' => substr((string) $one->until_on, 0, 10)])->all(),
            ];

            return [
                'id' => (string) $row->id, 'code' => (string) $row->code, 'name' => (string) $row->name, 'rented' => $rented, 'rentedFrom' => $row->rented_from,
                'project' => $row->project, 'status' => (string) $row->status, 'meterNow' => $meterNow, 'meterOn' => $meterOn,
                'plan' => $plan === null ? null : [
                    'everyHours' => $plan->every_hours === null ? null : (int) $plan->every_hours, 'everyMonths' => $plan->every_months === null ? null : (int) $plan->every_months,
                    'lastServiceOn' => substr((string) $plan->last_service_on, 0, 10), 'lastServiceMeter' => $plan->last_service_meter === null ? null : (float) $plan->last_service_meter,
                    'recordVersion' => (int) $plan->record_version,
                ],
                'last' => $last,
                'count' => $count === null ? null : array_diff_key($count, ['reachedOn' => true, 'meterNow' => true, 'meterOn' => true]),
                'suggestedOn' => $count === null || $rented || $planned->contains(static fn (stdClass $one): bool => substr((string) $one->until_on, 0, 10) >= $today) ? null
                    : EquipmentServiceClock::suggest($count['expectedOn'], array_values($days), $today),
                'planned' => $planned->map(static fn (stdClass $one): array => [
                    'id' => (string) $one->id, 'fromOn' => substr((string) $one->from_on, 0, 10), 'untilOn' => substr((string) $one->until_on, 0, 10), 'note' => $one->note,
                    'by' => $one->planned_by, 'missed' => substr((string) $one->until_on, 0, 10) < $today, 'recordVersion' => (int) $one->record_version,
                ])->all(),
                'done' => $own->where('state', 'done')->take(self::SHOW_DONE)->map(static fn (stdClass $one): array => [
                    'id' => (string) $one->id, 'on' => substr((string) $one->done_on, 0, 10), 'doneBy' => $one->done_by, 'byRentalCompany' => (bool) $one->by_rental_company,
                    'work' => (string) $one->work, 'partsNote' => $one->parts_note, 'hourMeter' => $one->hour_meter === null ? null : (float) $one->hour_meter,
                    'recordedBy' => $one->recorded_by, 'correctedBy' => $one->corrected_by,
                    'correctedOn' => $one->corrected_at === null ? null : EquipmentValues::today(CarbonImmutable::parse((string) $one->corrected_at)),
                    'files' => $files[$one->id] ?? [], 'recordVersion' => (int) $one->record_version,
                ])->values()->all(),
            ];
        })->values()->all();
    }
}
