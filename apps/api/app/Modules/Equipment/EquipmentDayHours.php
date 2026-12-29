<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Hours, fuel and operator of each machine, recorded with the daily report (spec 375, owner request 2026-12-23). The
 * report's author fills them in; issuing the report locks them, and a correction keeps the old figures. They stay inside
 * the contractor's company: the report itself, which the owner company and the consultant read, never carries them.
 *
 * @phpstan-type Entry array{machineId:string,worked:float,idle:float,fuel:float,operator:?string,note:?string}
 * @phpstan-type Day array{machineId:string,date:string,contractId:string,by:string,entry:?Entry,old:list<array{entry:?Entry,reason:?string}>}
 */
final readonly class EquipmentDayHours
{
    /** Fuel is compared with the machine's own usual use, once it has this many earlier days with work. */
    private const DAYS_NEEDED = 5;

    private const DAYS_COMPARED = 30;

    private const LOOK_BACK_DAYS = 180;

    /** Owner-approved design: point out fuel clearly above the usual use. */
    private const HIGH_FUEL = 1.25;

    private const MAX_OPERATORS = 300;

    public function __construct(
        private EquipmentAccess $access,
        private ScopedAccessPolicy $policy,
        private SiteContractSourceReader $contracts,
    ) {}

    /**
     * The machines on a site on one day, for the daily report form and the site's own Machines page.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function site(User $user, string $contractId, mixed $date): array
    {
        $member = $this->access->member($user);
        $projectId = $member === null || ! in_array($contractId, $this->access->siteTeamContracts($member['account']), true) ? null
            : DB::table('contracts')->where('id', $contractId)->where('awarded_company_id', $member['companyId'])->where('state', 'Active')->value('project_id');
        if ($member === null || $projectId === null) {
            return ['status' => 'inaccessible'];
        }
        if (! EquipmentValues::isDay($date)) {
            return ['status' => 'invalid'];
        }
        $machines = DB::table('equipment_machines as machines')->where('machines.company_id', $member['companyId'])->where(function (Builder $query) use ($contractId, $date): void {
            // Here now, unless it arrived after that day; or here then and gone since.
            $query->where(fn (Builder $now) => $now->where('machines.contract_id', $contractId)->where('machines.on_list', true)
                ->whereNotExists(fn (Builder $later) => $this->moves($later, $contractId, 'arrival', 'arrived')->where('moves.recorded_at', '>=', self::startOf($date, 1))))
                ->orWhere(fn (Builder $then) => $then
                    ->whereExists(fn (Builder $left) => $this->moves($left, $contractId, 'return', 'returned')->where('moves.recorded_at', '>=', self::startOf($date))
                        ->whereExists(fn (Builder $came) => $came->from('equipment_moves as came')->whereColumn('came.booking_id', 'moves.booking_id')
                            ->where('came.kind', 'arrival')->where('came.recorded_at', '<', self::startOf($date, 1)))));
        })->orderBy('machines.code')->get(['machines.id', 'machines.code', 'machines.name', 'machines.status']);

        $ids = $machines->pluck('id')->map(static fn (mixed $id): string => (string) $id)->all();
        $days = $this->days($member['companyId'], CarbonImmutable::parse($date)->subDays(self::LOOK_BACK_DAYS)->toDateString(), $date, $ids);

        return ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(), 'date' => $date,
            'canAsk' => in_array($contractId, $this->access->siteManagerContracts($member['account']), true),
            'canRecord' => $this->mayRecord($member['accountId'], (string) $projectId, $contractId),
            'machines' => $machines->map(function (stdClass $machine) use ($days, $date): array {
                $own = array_values(array_filter($days, static fn (array $day): bool => $day['machineId'] === $machine->id && $day['entry'] !== null));

                return [
                    'id' => (string) $machine->id, 'code' => (string) $machine->code, 'name' => (string) $machine->name, 'status' => (string) $machine->status,
                    'usualPerHour' => $this->usual($own, $date),
                    // Another report of the same day already has this machine.
                    'already' => array_values(array_map(
                        static fn (array $day): array => ['by' => $day['by'], 'worked' => $day['entry']['worked'], 'idle' => $day['entry']['idle']],
                        array_filter($own, static fn (array $day): bool => $day['date'] === $date),
                    )),
                ];
            })->values()->all(),
            'operators' => $this->operators($member['companyId'], $date),
        ]];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function read(User $user, string $contractId, string $reportId): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! ($this->access->readsAllHours($member['account']) || in_array($contractId, $this->access->siteTeamContracts($member['account']), true))
            || ! DB::table('contracts')->where('id', $contractId)->where('awarded_company_id', $member['companyId'])->exists()) {
            return ['status' => 'inaccessible'];
        }
        $sheet = DB::table('equipment_day_sheets')->where('daily_report_id', $reportId)
            ->where('contract_id', $contractId)->where('company_id', $member['companyId'])->first();

        return ['status' => 'ready', 'result' => $this->sheet($reportId, $sheet === null ? 0 : (int) $sheet->record_version)];
    }

    /**
     * Saves the whole sheet, by the same rules as the daily report's own paper-form details: only the report's author,
     * while the report is not saved yet or is a draft.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function save(User $user, string $contractId, string $reportId, mixed $input, int $expectedVersion): array
    {
        $entries = EquipmentValues::dayEntries($input);
        if ($entries === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($user, $contractId, $reportId, $entries, $expectedVersion): array {
            $member = $this->access->member($user);
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if ($member === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $contract->awardedCompanyId !== $member['companyId']) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->mayRecord($member['accountId'], $contract->projectId, $contract->id)) {
                return ['status' => 'denied'];
            }
            $report = DB::table('site_daily_reports')->where('id', $reportId)->lockForUpdate()->first();
            $sheet = DB::table('equipment_day_sheets')->where('daily_report_id', $reportId)->lockForUpdate()->first();
            if (($report !== null && ($report->contract_id !== $contractId || $report->author_customer_account_id !== $member['accountId']))
                || ($sheet !== null && ($sheet->contract_id !== $contractId || $sheet->author_account_id !== $member['accountId']))) {
                return ['status' => 'inaccessible'];
            }
            if ($report !== null && $report->state !== 'draft') {
                return ['status' => 'locked'];
            }
            $current = $sheet === null ? 0 : (int) $sheet->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            // Any machine of the company counts: a phone may send this after the machine has already left the site.
            $machineIds = array_column($entries, 'machine_id');
            if (DB::table('equipment_machines')->where('company_id', $member['companyId'])->whereIn('id', $machineIds)->count() !== count($machineIds)) {
                return ['status' => 'invalid'];
            }
            $people = DB::table('company_people')->where('company_id', $member['companyId'])
                ->whereIn('id', array_filter(array_column($entries, 'operator_person_id')))->pluck('id')->all();
            $now = now();
            DB::table('equipment_day_sheets')->updateOrInsert(['daily_report_id' => $reportId], [
                'company_id' => $member['companyId'], 'contract_id' => $contractId, 'author_account_id' => $member['accountId'],
                'record_version' => $current + 1, 'updated_at' => $now,
            ] + ($sheet === null ? ['created_at' => $now] : []));
            DB::table('equipment_day_entries')->where('daily_report_id', $reportId)->delete();
            foreach ($entries as $entry) {
                $personId = in_array($entry['operator_person_id'], $people, true) ? $entry['operator_person_id'] : null;
                DB::table('equipment_day_entries')->insert(['id' => (string) Str::uuid(), 'daily_report_id' => $reportId, 'operator_person_id' => $personId] + $entry);
            }

            return ['status' => 'saved', 'result' => $this->sheet($reportId, $current + 1)];
        });
    }

    /** Hours go with the daily report, so they are for whoever writes that report. */
    private function mayRecord(string $accountId, string $projectId, string $contractId): bool
    {
        return $this->policy->allows(new ScopedAccessRequest(
            $accountId, 'site.daily-report.submit', ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::None, now(), ['contractor-site-engineer'], phase: 'Execution', recordState: 'draft',
        ));
    }

    /**
     * One month of every machine this person may read, day by day, corrections included.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function month(User $user, mixed $month): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $all = $this->access->readsAllHours($member['account']);
        $sites = $all ? null : $this->access->siteTeamContracts($member['account']);
        if ($sites === []) {
            return ['status' => 'denied'];
        }
        if (! is_string($month) || ! EquipmentValues::isDay($month.'-01')) {
            return ['status' => 'invalid'];
        }
        $first = CarbonImmutable::parse($month.'-01');
        $from = $first->toDateString();
        $days = $this->days($member['companyId'], $first->subDays(self::LOOK_BACK_DAYS)->toDateString(), $first->endOfMonth()->toDateString());
        $shown = array_filter($days, static fn (array $day): bool => $day['date'] >= $from && ($sites === null || in_array($day['contractId'], $sites, true)));
        $projects = DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->whereIn('contracts.id', array_unique(array_column($shown, 'contractId')))->pluck('projects.label', 'contracts.id');
        $machines = DB::table('equipment_machines')->where('company_id', $member['companyId'])
            ->whereIn('id', array_unique(array_column($shown, 'machineId')))->orderBy('code')->get(['id', 'code', 'name']);

        return ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(), 'month' => $month, 'allSites' => $all,
            'machines' => $machines->map(function (stdClass $machine) use ($days, $shown, $projects): array {
                // Compared with every day of the machine, wherever it worked; only the shown days are listed.
                $every = array_values(array_filter($days, static fn (array $day): bool => $day['machineId'] === $machine->id && $day['entry'] !== null));
                $own = array_values(array_filter($shown, static fn (array $day): bool => $day['machineId'] === $machine->id));
                $entries = array_values(array_filter(array_column($own, 'entry')));
                $worked = self::sum($entries, 'worked');
                $fuel = self::sum($entries, 'fuel');

                return [
                    'id' => (string) $machine->id, 'code' => (string) $machine->code, 'name' => (string) $machine->name,
                    'worked' => $worked, 'idle' => self::sum($entries, 'idle'), 'fuel' => $fuel, 'perHour' => self::perHour($fuel, $worked),
                    'days' => array_map(function (array $day) use ($every, $projects): array {
                        $sameDay = array_values(array_filter(array_map(static fn (array $one): ?array => $one['date'] === $day['date'] ? $one['entry'] : null, $every)));
                        $hours = self::sum($sameDay, 'worked');
                        $rate = self::perHour(self::sum($sameDay, 'fuel'), $hours);
                        $usual = $this->usual($every, $day['date']);

                        return [
                            'date' => $day['date'], 'project' => (string) ($projects[$day['contractId']] ?? ''), 'by' => $day['by'],
                            'entry' => self::shown($day['entry']),
                            'perHour' => $day['entry'] === null ? null : self::perHour($day['entry']['fuel'], $day['entry']['worked']),
                            // Only when the fuel is clearly above the machine's usual use.
                            'usualPerHour' => $day['entry'] !== null && $usual !== null && $rate !== null && $rate >= $usual * self::HIGH_FUEL ? $usual : null,
                            'overOneDay' => $day['entry'] !== null && $hours + self::sum($sameDay, 'idle') > 24,
                            'old' => array_map(static fn (array $old): array => ['entry' => self::shown($old['entry']), 'reason' => $old['reason']], $day['old']),
                        ];
                    }, $own),
                ];
            })->values()->all(),
        ]];
    }

    /**
     * Hours worked by each machine on each day, from issued reports at their newest correction, each report once. For the
     * service count (spec 376).
     *
     * @param  list<string>  $machineIds
     * @return array<string,array<string,float>> machine id => date => hours, oldest first
     */
    public function workedByDay(string $companyId, string $from, string $to, array $machineIds): array
    {
        $worked = [];
        foreach (array_reverse($machineIds === [] ? [] : $this->days($companyId, $from, $to, $machineIds)) as $day) {
            if ($day['entry'] !== null) {
                $worked[$day['machineId']][$day['date']] = ($worked[$day['machineId']][$day['date']] ?? 0.0) + $day['entry']['worked'];
            }
        }

        return $worked;
    }

    /**
     * Every machine day of issued reports, by the date of the newest version of each report. A correction that carries no
     * machine sheet leaves the figures before it in force.
     *
     * @param  list<string>|null  $machineIds
     * @return list<Day>
     */
    private function days(string $companyId, string $from, string $to, ?array $machineIds = null): array
    {
        $inRange = DB::table('site_daily_reports as reports')->join('equipment_day_sheets as sheets', 'sheets.contract_id', '=', 'reports.contract_id')
            ->where('sheets.company_id', $companyId)->where('reports.state', 'issued')->whereBetween('reports.report_date', [$from, $to])
            ->distinct()->selectRaw('coalesce(reports.root_report_id, reports.id) as root_id')->pluck('root_id');
        $versions = DB::table('site_daily_reports as reports')->join('customer_accounts as people', 'people.id', '=', 'reports.author_customer_account_id')
            ->leftJoin('equipment_day_sheets as sheets', 'sheets.daily_report_id', '=', 'reports.id')
            ->where('reports.state', 'issued')->where('reports.author_company_id', $companyId)
            ->where(fn (Builder $query) => $query->whereIn('reports.id', $inRange)->orWhereIn('reports.root_report_id', $inRange))
            ->orderBy('reports.business_version')
            ->get(['reports.id', 'reports.root_report_id', 'reports.contract_id', 'reports.report_date', 'reports.correction_reason', 'people.label as author', 'sheets.daily_report_id as sheet_id']);
        $entries = DB::table('equipment_day_entries')->whereIn('daily_report_id', $versions->pluck('sheet_id')->filter())
            ->when($machineIds !== null, fn (Builder $query) => $query->whereIn('machine_id', $machineIds))->get()->groupBy('daily_report_id');
        $days = [];
        foreach ($versions->groupBy(static fn (stdClass $row): string => (string) ($row->root_report_id ?? $row->id)) as $chain) {
            $date = substr((string) $chain->last()->report_date, 0, 10);
            $sheets = $chain->whereNotNull('sheet_id')->values();
            if ($sheets->isEmpty() || $date < $from || $date > $to) {
                continue;
            }
            $byVersion = $sheets->map(static fn (stdClass $row): array => ($entries[$row->sheet_id] ?? collect())
                ->mapWithKeys(static fn (stdClass $entry): array => [(string) $entry->machine_id => self::entry($entry)])->all());
            foreach ($byVersion->flatMap(static fn (array $one): array => array_keys($one))->unique() as $machineId) {
                $old = [];
                foreach ($sheets as $index => $sheet) {
                    $before = $index === 0 ? null : ($byVersion[$index - 1][$machineId] ?? null);
                    if ($index > 0 && $before !== ($byVersion[$index][$machineId] ?? null)) {
                        $old[] = ['entry' => $before, 'reason' => $sheet->correction_reason];
                    }
                }
                $days[] = [
                    'machineId' => (string) $machineId, 'date' => $date, 'contractId' => (string) $chain->last()->contract_id,
                    'by' => (string) $sheets->last()->author, 'entry' => $byVersion->last()[$machineId] ?? null, 'old' => array_reverse($old),
                ];
            }
        }
        usort($days, static fn (array $a, array $b): int => [$b['date'], $a['by']] <=> [$a['date'], $b['by']]);

        return $days;
    }

    /**
     * Litres per hour worked over the machine's last recorded days before this one; null until there are enough.
     *
     * @param  list<Day>  $days  one machine, newest first, each with an entry
     */
    private function usual(array $days, string $before): ?float
    {
        $byDate = [];
        foreach ($days as $day) {
            if ($day['date'] < $before && $day['entry'] !== null) {
                $byDate[$day['date']][] = $day['entry'];
            }
        }
        $worked = $fuel = 0.0;
        $count = 0;
        foreach ($byDate as $entries) {
            $hours = self::sum($entries, 'worked');
            if ($hours > 0 && $count < self::DAYS_COMPARED) {
                $worked += $hours;
                $fuel += self::sum($entries, 'fuel');
                $count++;
            }
        }

        return $count < self::DAYS_NEEDED || $fuel <= 0 ? null : self::perHour($fuel, $worked);
    }

    /**
     * Names to pick from: people on the machines' operator licences, and the company's own people when HR is on.
     *
     * @return list<array{name:string,nameAr:?string,personId:?string}>
     */
    private function operators(string $companyId, string $date): array
    {
        $names = DB::table('equipment_papers')->where('company_id', $companyId)->where('state', 'current')->where('paper_type', 'operator-licence')
            ->whereNotNull('holder_name')->distinct()->orderBy('holder_name')->limit(self::MAX_OPERATORS)->pluck('holder_name')
            ->map(static fn (mixed $name): array => ['name' => (string) $name, 'nameAr' => null, 'personId' => null])->all();
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()) {
            return array_values($names);
        }
        $people = DB::table('company_people')->where('company_id', $companyId)
            ->where(fn (Builder $query) => $query->whereNull('left_on')->orWhere('left_on', '>=', $date))
            ->orderBy('name_en')->orderBy('name_ar')->limit(self::MAX_OPERATORS)->get(['id', 'name_en', 'name_ar'])
            ->map(static fn (stdClass $person): array => [
                'name' => (string) ($person->name_en ?? $person->name_ar), 'nameAr' => $person->name_ar === null ? null : (string) $person->name_ar, 'personId' => (string) $person->id,
            ])->filter(static fn (array $person): bool => $person['name'] !== '')->all();
        $known = [...array_column($people, 'name'), ...array_filter(array_column($people, 'nameAr'))];

        return array_values([...$people, ...array_filter($names, static fn (array $one): bool => ! in_array($one['name'], $known, true))]);
    }

    /** Bookings of the outer machine at this contract with this step recorded; "moves" is the step. */
    private function moves(Builder $query, string $contractId, string $kind, string $state): Builder
    {
        return $query->from('equipment_moves as moves')->join('equipment_bookings as bookings', 'bookings.id', '=', 'moves.booking_id')
            ->whereColumn('moves.machine_id', 'machines.id')->where('moves.kind', $kind)
            ->where('bookings.contract_id', $contractId)->where('bookings.state', $state);
    }

    /** The first moment of a day in Egypt, as the database keeps it. */
    private static function startOf(string $date, int $daysLater = 0): string
    {
        return CarbonImmutable::parse($date, EquipmentValues::TIME_ZONE)->addDays($daysLater)->utc()->toDateTimeString();
    }

    /** @return array<string,mixed> */
    private function sheet(string $reportId, int $version): array
    {
        return [
            'recordVersion' => $version,
            'machines' => DB::table('equipment_day_entries as entries')->join('equipment_machines as machines', 'machines.id', '=', 'entries.machine_id')
                ->where('entries.daily_report_id', $reportId)->orderBy('machines.code')->get(['entries.*', 'machines.code', 'machines.name'])
                ->map(static fn (stdClass $row): array => [
                    'machineId' => (string) $row->machine_id, 'code' => (string) $row->code, 'name' => (string) $row->name,
                    'workedHours' => (float) $row->worked_hours, 'idleHours' => (float) $row->idle_hours, 'fuelLitres' => (float) $row->fuel_litres,
                    'operatorName' => $row->operator_name, 'operatorPersonId' => $row->operator_person_id, 'note' => $row->note,
                ])->all(),
        ];
    }

    /** @return Entry */
    private static function entry(stdClass $row): array
    {
        return [
            'machineId' => (string) $row->machine_id, 'worked' => (float) $row->worked_hours, 'idle' => (float) $row->idle_hours, 'fuel' => (float) $row->fuel_litres,
            'operator' => $row->operator_name === null ? null : (string) $row->operator_name, 'note' => $row->note === null ? null : (string) $row->note,
        ];
    }

    /**
     * @param  Entry|null  $entry
     * @return array<string,mixed>|null
     */
    private static function shown(?array $entry): ?array
    {
        return $entry === null ? null : array_diff_key($entry, ['machineId' => true]);
    }

    /** @param  list<Entry>  $entries */
    private static function sum(array $entries, string $key): float
    {
        return round(array_sum(array_column($entries, $key)), 2);
    }

    private static function perHour(float $fuel, float $worked): ?float
    {
        return $worked > 0 ? round($fuel / $worked, 1) : null;
    }
}
