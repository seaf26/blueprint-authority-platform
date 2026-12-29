<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\Site\Services\SiteVoiceNotes;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Machines that have stopped (spec 376, owner request 2026-12-29): anyone from the contractor on the site reports it,
 * whoever looks after the list decides what happens and marks it fixed. Private to the company; nothing is written to the
 * project activity log.
 *
 * @phpstan-type Outcome array{status:string,result?:array<string,mixed>}
 */
final readonly class EquipmentBreakdowns
{
    /** Finished breakdowns stay on the page this long; the records and the rented days are kept. */
    private const SHOW_CLOSED_DAYS = 60;

    public function __construct(
        private EquipmentAccess $access,
        private EquipmentStops $stops,
        private EquipmentBookings $bookings,
        private EquipmentCareFiles $files,
    ) {}

    /** @return Outcome */
    public function overview(User $user, mixed $month): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $today = EquipmentValues::today();
        $month ??= substr($today, 0, 7);
        if (! is_string($month) || ! EquipmentValues::isDay($month.'-01')) {
            return ['status' => 'invalid'];
        }

        return ['status' => 'ready', 'result' => [
            'today' => $today,
            'canEdit' => $member['canEdit'],
            'seesHours' => $this->access->seesHours($member['account']),
            'breakdowns' => $this->breakdowns($member, fn (Builder $query) => $query
                ->where(fn (Builder $shown) => $shown->where('breakdowns.state', 'open')->orWhere('breakdowns.closed_at', '>=', now()->subDays(self::SHOW_CLOSED_DAYS)))),
            'month' => $month,
            'rented' => $this->rentedDays($member['companyId'], $month),
            // Machines the manager may give the work at risk to.
            'machines' => $member['canEdit'] ? $this->machinesToPick($member['companyId']) : [],
        ]];
    }

    /**
     * The machines on a site now, and what has stopped there: for the report button on the phone.
     *
     * @return Outcome
     */
    public function site(User $user, string $contractId): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $this->mayReportOn($member, $contractId)) {
            return ['status' => 'inaccessible'];
        }
        $machines = DB::table('equipment_machines')->where('company_id', $member['companyId'])->where('contract_id', $contractId)->where('on_list', true)
            ->orderBy('name')->orderBy('code')->get(['id', 'code', 'name', 'status']);

        return ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(),
            'machines' => $machines->map(static fn (stdClass $row): array => [
                'id' => (string) $row->id, 'code' => (string) $row->code, 'name' => (string) $row->name, 'stopped' => $row->status === 'stopped',
            ])->all(),
            'breakdowns' => $this->breakdowns($member, static fn (Builder $query) => $query->where('breakdowns.state', 'open')->where('machines.contract_id', $contractId)),
        ]];
    }

    /**
     * A machine has stopped. The report's id comes from the phone, so sending it again changes nothing. A machine that is
     * already stopped keeps its breakdown and count; the report is added to it.
     *
     * @param  array<string,mixed>  $fields
     * @return Outcome
     */
    public function report(User $user, array $fields, ?UploadedFile $photo, ?UploadedFile $voice): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $values = EquipmentValues::breakdownReport($fields);
        if ($values === null || ($values['note'] === null && $photo === null && $voice === null)
            || ($photo !== null && ! in_array($photo->getMimeType(), EquipmentValues::PHOTO_TYPES, true))
            || ($voice !== null && ! in_array($voice->getMimeType(), SiteVoiceNotes::MEDIA_TYPES, true))) {
            return ['status' => 'invalid'];
        }
        $contractId = $values['contract_id'];
        if ($contractId === null ? ! $member['canEdit'] : ! $this->mayReportOn($member, $contractId)) {
            return ['status' => 'denied'];
        }

        return $this->files->keeping(function (callable $keep) use ($member, $values, $contractId, $photo, $voice): array {
            return DB::transaction(function () use ($member, $values, $contractId, $photo, $voice, $keep): array {
                $machine = DB::table('equipment_machines')->where('id', $values['machine_id'])->where('company_id', $member['companyId'])->lockForUpdate()->first();
                if ($machine === null) {
                    return ['status' => 'inaccessible'];
                }
                $sent = DB::table('equipment_breakdown_steps as steps')->join('equipment_breakdowns as breakdowns', 'breakdowns.id', '=', 'steps.breakdown_id')
                    ->where('steps.id', $values['id'])->first(['steps.breakdown_id', 'steps.by_account_id', 'breakdowns.machine_id']);
                if ($sent !== null) {
                    return $sent->by_account_id === $member['accountId'] && $sent->machine_id === $machine->id
                        ? ['status' => 'saved', 'result' => $this->breakdown($member, (string) $sent->breakdown_id)]
                        : ['status' => 'conflict'];
                }
                // Kept on a phone with no signal until after the machine was fixed: it belongs to that breakdown.
                $late = $values['saved_at'] === null ? null : DB::table('equipment_breakdowns')->where('machine_id', $machine->id)->where('state', '!=', 'open')
                    ->when($contractId !== null, fn (Builder $query) => $query->where('contract_id', $contractId))
                    ->where('closed_at', '>', $values['saved_at']->utc()->toDateTimeString())->orderBy('closed_at')->first();
                if ($late === null && ! $machine->on_list) {
                    return ['status' => 'machine-off-list'];
                }
                if ($late === null && $contractId !== null && $machine->contract_id !== $contractId) {
                    return ['status' => 'machine-not-here'];
                }
                $breakdown = $late ?? $this->stops->openOf((string) $machine->id);
                if ($breakdown !== null) {
                    $breakdownId = (string) $breakdown->id;
                    $this->stops->step($breakdownId, $member['companyId'], 'also-reported', $member['accountId'], $values['note'], null, $values['id'], $values['saved_at']);
                } else {
                    $breakdownId = $this->stops->open($machine, $member['accountId'], 'reported', $values['id'], $values['note'], $values['saved_at']);
                    $this->setStatus($machine, 'stopped', $member['accountId']);
                }
                foreach (['photo' => $photo, 'voice' => $voice] as $kind => $file) {
                    if ($file !== null) {
                        $keep($file, $kind, $member, ['breakdown_step_id' => $values['id']]);
                    }
                }

                return ['status' => 'saved', 'result' => $this->breakdown($member, $breakdownId)];
            });
        });
    }

    /**
     * What happens next: repair, swap or call the rental company, with a note, the part it waits for, and when it stopped.
     *
     * @return Outcome
     */
    public function plan(User $user, string $breakdownId, mixed $input, int $version): array
    {
        $values = EquipmentValues::breakdownPlan($input);

        return $this->change($user, $breakdownId, $version, function (stdClass $breakdown, stdClass $machine, array $member) use ($values): array|string {
            if ($values === null || ($values['choice'] === 'rental-company' && ! $breakdown->rented)) {
                return 'invalid';
            }
            // The form shows minutes, so only a real change of the minute counts.
            $before = CarbonImmutable::parse((string) $breakdown->stopped_at);
            $moved = $values['stopped_at'] !== null && ! $values['stopped_at']->equalTo($before->startOfMinute());
            if ($moved) {
                $previous = DB::table('equipment_breakdowns')->where('machine_id', $machine->id)->where('id', '!=', $breakdown->id)->max('closed_at');
                if ($values['stopped_at']->isFuture() || ($previous !== null && $values['stopped_at']->lessThan(CarbonImmutable::parse((string) $previous)))) {
                    return 'wrong-time';
                }
            }
            if ($values['choice'] !== $breakdown->choice || $values['note'] !== null || $values['part_note'] !== $breakdown->part_note) {
                $this->stops->step((string) $breakdown->id, $member['companyId'], $values['choice'], $member['accountId'], $values['note'], $values['part_note']);
            }
            $columns = ['choice' => $values['choice'], 'part_note' => $values['part_note']];
            if ($moved) {
                $columns['stopped_at'] = $values['stopped_at']->utc();
                $this->stops->step((string) $breakdown->id, $member['companyId'], 'time', $member['accountId'], null, $before->toIso8601ZuluString());
            }

            return $columns;
        });
    }

    /**
     * Gives one booking at risk to another machine.
     *
     * @return Outcome
     */
    public function replace(User $user, string $breakdownId, mixed $input, int $version): array
    {
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        if ($keys !== ['bookingId', 'machineId'] || ! EquipmentValues::isUuid($input['bookingId']) || ! EquipmentValues::isUuid($input['machineId'])) {
            return ['status' => 'invalid'];
        }

        return $this->change($user, $breakdownId, $version, function (stdClass $breakdown, stdClass $machine, array $member) use ($input): array|string {
            $other = $this->bookings->giveTo($member, (string) $machine->id, $input['bookingId'], $input['machineId']);
            if (is_string($other)) {
                return $other;
            }
            $this->stops->step((string) $breakdown->id, $member['companyId'], 'replaced', $member['accountId'], null, $other['label']);

            return ['choice' => 'swap'];
        }, $input['machineId']);
    }

    /** @return Outcome */
    public function fix(User $user, string $breakdownId, mixed $input, int $version): array
    {
        $values = EquipmentValues::breakdownFix($input);

        return $this->change($user, $breakdownId, $version, function (stdClass $breakdown, stdClass $machine, array $member) use ($values): ?string {
            if ($values === null) {
                return 'invalid';
            }
            $at = $values['fixed_at'];
            if ($at !== null && ($at->isFuture() || $at->lessThan(CarbonImmutable::parse((string) $breakdown->stopped_at)))) {
                return 'wrong-time';
            }
            $this->stops->close($breakdown, 'fixed', $member['accountId'], $values['note'], $at?->utc());
            $this->setStatus($machine, $machine->contract_id === null ? 'free' : 'working', $member['accountId']);

            return null;
        });
    }

    /**
     * One step of the manager. Machines are locked first, in a fixed order, then the breakdown and its bookings.
     *
     * @param  callable(stdClass,stdClass,array<string,mixed>):(array<string,mixed>|string|null)  $change  the columns to write, a refusal, or null when already written
     * @return Outcome
     */
    private function change(User $user, string $breakdownId, int $version, callable $change, ?string $otherMachineId = null): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($member, $breakdownId, $version, $change, $otherMachineId): array {
            $machineId = DB::table('equipment_breakdowns')->where('id', $breakdownId)->where('company_id', $member['companyId'])->value('machine_id');
            if ($machineId === null) {
                return ['status' => 'inaccessible'];
            }
            $machines = DB::table('equipment_machines')->where('company_id', $member['companyId'])->whereIn('id', array_filter([$machineId, $otherMachineId]))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $breakdown = DB::table('equipment_breakdowns')->where('id', $breakdownId)->lockForUpdate()->first();
            if (! $member['canEdit']) {
                return ['status' => 'denied'];
            }
            if ($breakdown === null || $breakdown->state !== 'open' || (int) $breakdown->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $columns = $change($breakdown, $machines[$machineId], $member);
            if (is_string($columns)) {
                return ['status' => $columns];
            }
            if ($columns !== null) {
                DB::table('equipment_breakdowns')->where('id', $breakdownId)->update($columns + ['record_version' => $version + 1, 'updated_at' => now()]);
            }

            return ['status' => 'saved', 'result' => $this->breakdown($member, $breakdownId)];
        });
    }

    private function setStatus(stdClass $machine, string $status, string $accountId): void
    {
        DB::table('equipment_machines')->where('id', $machine->id)->update([
            'status' => $status, 'record_version' => (int) $machine->record_version + 1, 'updated_by_account_id' => $accountId, 'updated_at' => now(),
        ]);
    }

    /** @param array<string,mixed> $member */
    private function mayReportOn(array $member, string $contractId): bool
    {
        return in_array($contractId, $this->access->contractsOf($member['account']), true)
            && DB::table('contracts')->where('id', $contractId)->where('awarded_company_id', $member['companyId'])->where('state', 'Active')->exists();
    }

    /** @return list<array<string,mixed>> */
    private function machinesToPick(string $companyId): array
    {
        return DB::table('equipment_machines')->where('company_id', $companyId)->where('on_list', true)->where('status', '!=', 'stopped')
            ->orderBy('name')->orderBy('code')->get(['id', 'code', 'name'])
            ->map(static fn (stdClass $row): array => ['id' => (string) $row->id, 'code' => (string) $row->code, 'name' => (string) $row->name])->all();
    }

    /**
     * @param  array<string,mixed>  $member
     * @return array<string,mixed>
     */
    private function breakdown(array $member, string $id): array
    {
        return $this->breakdowns($member, static fn (Builder $query) => $query->where('breakdowns.id', $id))[0];
    }

    /**
     * @param  array<string,mixed>  $member
     * @param  callable(Builder):mixed  $which
     * @return list<array<string,mixed>>
     */
    private function breakdowns(array $member, callable $which): array
    {
        $query = DB::table('equipment_breakdowns as breakdowns')->join('equipment_machines as machines', 'machines.id', '=', 'breakdowns.machine_id')
            ->leftJoin('contracts', 'contracts.id', '=', 'breakdowns.contract_id')->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')
            ->join('customer_accounts as reporters', 'reporters.id', '=', 'breakdowns.reported_by_account_id')
            ->where('breakdowns.company_id', $member['companyId']);
        $which($query);
        $rows = $query->orderByRaw("case when breakdowns.state = 'open' then 0 else 1 end")->orderByDesc('breakdowns.stopped_at')->orderBy('breakdowns.id')
            ->get(['breakdowns.*', 'machines.name', 'machines.code', 'contracts.project_id', 'projects.label as project', 'reporters.label as reported_by']);
        $steps = DB::table('equipment_breakdown_steps as steps')->join('customer_accounts as people', 'people.id', '=', 'steps.by_account_id')
            ->whereIn('steps.breakdown_id', $rows->pluck('id'))->orderBy('steps.position')->get(['steps.*', 'people.label as by']);
        $files = $this->files->of('breakdown_step_id', $steps->pluck('id'));
        $steps = $steps->groupBy('breakdown_id');
        $atRisk = $this->bookings->atRisk($member['companyId'], $rows->where('state', 'open')->pluck('machine_id')->all());

        return $rows->map(static function (stdClass $row) use ($member, $steps, $files, $atRisk): array {
            $open = $row->state === 'open';
            $from = CarbonImmutable::parse((string) $row->stopped_at);
            $to = $open ? CarbonImmutable::now() : CarbonImmutable::parse((string) $row->closed_at);
            /** @var Collection<int,stdClass> $own */
            $own = $steps[$row->id] ?? collect();

            return [
                'id' => (string) $row->id, 'machineId' => (string) $row->machine_id, 'machineName' => (string) $row->name, 'machineCode' => (string) $row->code,
                'contractId' => $row->contract_id === null ? null : (string) $row->contract_id, 'projectId' => $row->project_id === null ? null : (string) $row->project_id,
                'project' => $row->project, 'rented' => (bool) $row->rented, 'rentedFrom' => $row->rented_from,
                'state' => (string) $row->state, 'choice' => $row->choice, 'partNote' => $row->part_note, 'reportedBy' => (string) $row->reported_by,
                'stoppedAt' => $from->toIso8601ZuluString(), 'closedAt' => $open ? null : $to->toIso8601ZuluString(),
                'minutesLost' => max(0, (int) $from->diffInMinutes($to)),
                'steps' => $own->map(static fn (stdClass $step): array => [
                    'kind' => (string) $step->kind, 'note' => $step->note, 'detail' => $step->detail, 'by' => (string) $step->by,
                    'at' => CarbonImmutable::parse((string) $step->at)->toIso8601ZuluString(),
                    'savedOnPhoneAt' => $step->saved_on_phone_at === null ? null : CarbonImmutable::parse((string) $step->saved_on_phone_at)->toIso8601ZuluString(),
                    'files' => $files[$step->id] ?? [],
                ])->values()->all(),
                'atRisk' => $open ? ($atRisk[$row->machine_id] ?? []) : [],
                'canEdit' => $open && $member['canEdit'], 'recordVersion' => (int) $row->record_version,
            ];
        })->values()->all();
    }

    /**
     * Every day of the month a rented machine was stopped, and for how long, to check against the rental bill.
     *
     * @return list<array<string,mixed>>
     */
    private function rentedDays(string $companyId, string $month): array
    {
        $first = CarbonImmutable::parse($month.'-01', EquipmentValues::TIME_ZONE);
        $end = $first->addMonthNoOverflow();
        $now = CarbonImmutable::now();
        $rows = DB::table('equipment_breakdowns as breakdowns')->join('equipment_machines as machines', 'machines.id', '=', 'breakdowns.machine_id')
            ->where('breakdowns.company_id', $companyId)->where('breakdowns.rented', true)->where('breakdowns.stopped_at', '<', $end->utc()->toDateTimeString())
            ->where(fn (Builder $query) => $query->whereNull('breakdowns.closed_at')->orWhere('breakdowns.closed_at', '>', $first->utc()->toDateTimeString()))
            ->orderBy('machines.code')->get(['breakdowns.*', 'machines.name', 'machines.code', 'machines.rented_from as rented_from_now']);
        $machines = [];
        foreach ($rows as $row) {
            $id = (string) $row->machine_id;
            $machines[$id] ??= ['machineId' => $id, 'name' => (string) $row->name, 'code' => (string) $row->code, 'rentedFrom' => $row->rented_from ?? $row->rented_from_now, 'days' => []];
            $from = CarbonImmutable::parse((string) $row->stopped_at);
            $to = $row->closed_at === null ? $now : CarbonImmutable::parse((string) $row->closed_at);
            foreach (EquipmentValues::minutesByDay($from->max($first), $to->min($end)) as $day => $minutes) {
                $machines[$id]['days'][$day] = ($machines[$id]['days'][$day] ?? 0) + $minutes;
            }
        }

        return array_values(array_map(static function (array $machine): array {
            ksort($machine['days']);
            $days = [];
            foreach ($machine['days'] as $day => $minutes) {
                $days[] = ['on' => $day, 'hours' => round(min($minutes, 1440) / 60, 1)];
            }

            return ['days' => $days] + $machine;
        }, $machines));
    }
}
