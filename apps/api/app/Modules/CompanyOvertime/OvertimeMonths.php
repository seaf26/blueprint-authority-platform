<?php

namespace App\Modules\CompanyOvertime;

use App\Models\User;
use App\Modules\CompanyLeave\LeaveDays;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The monthly total HR checks (spec 378). The figures are kept as they were at the check; when the records change
 * afterwards the person is shown as changed, and HR opens the month again.
 */
final readonly class OvertimeMonths
{
    public function __construct(private OvertimeAccess $access, private OvertimeRules $rules, private OvertimeHours $hours, private OvertimeHistory $history, private CompanyPeopleAccess $people, private LeaveDays $names) {}

    /** @return array<string,mixed> */
    public function list(User $user, string $month): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector'])) {
            return ['status' => 'inaccessible'];
        }
        if (! OvertimeValues::isMonth($month)) {
            return ['status' => 'invalid'];
        }
        $rules = $this->rules->inForce($viewer['companyId'], $month);
        $checks = $this->access->monthsOf($viewer);

        return ['status' => 'ok', 'data' => [
            'month' => $month, 'thisMonth' => $this->people->today()->format('Y-m'), 'hasEnded' => $this->hasEnded($month), 'countsNight' => $rules?->night_from !== null, 'most' => $rules?->most_month,
            'people' => array_values(array_map(fn (array $group): array => $this->line($month, $group['person'], $group['rows'], $group['check'], $rules, $checks($group['person'])), $this->groups($viewer['companyId'], $month, $month)[$month] ?? [])),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $month, string $personId): array
    {
        $viewer = $this->access->viewer($user);
        $person = $viewer === null ? null : $this->names->person($viewer['companyId'], $personId);
        if ($person === null || (! $viewer['isHr'] && ! $viewer['isDirector'] && $viewer['personId'] !== $personId)) {
            return ['status' => 'inaccessible'];
        }
        if (! OvertimeValues::isMonth($month)) {
            return ['status' => 'invalid'];
        }
        $rules = $this->rules->inForce($viewer['companyId'], $month);
        $group = $this->groups($viewer['companyId'], $month, $month, $personId)[$month][$personId] ?? ['rows' => [], 'check' => null];

        return ['status' => 'ok', 'data' => [
            'month' => $month, 'thisMonth' => $this->people->today()->format('Y-m'), 'hasEnded' => $this->hasEnded($month), 'countsNight' => $rules?->night_from !== null, 'most' => $rules?->most_month,
            'isMe' => $viewer['personId'] === $personId, ...$this->line($month, $person, $group['rows'], $group['check'], $rules, $this->access->mayCheckMonth($viewer, $person)),
            'days' => array_map(static fn (object $row): array => [
                'id' => (string) $row->id, 'day' => (string) $row->day, 'kind' => $row->kind, 'from' => $row->from_time, 'to' => $row->to_time, 'state' => $row->state,
                'agreedBefore' => $row->agreed_at === null ? null : (bool) $row->agreed_before, 'overLimit' => (bool) $row->over_limit, 'hours' => $row->hours,
            ], $group['rows']),
            'history' => $this->history->ofMonth($personId, $month),
        ]];
    }

    /**
     * `total` is what HR saw, so a figure that changed meanwhile is not checked unseen.
     *
     * @return array<string,mixed>
     */
    public function check(User $user, string $month, string $personId, mixed $total, int $version): array
    {
        return $this->change($user, $month, $personId, $version, function (array $viewer, array $rows, ?object $check) use ($month, $personId, $total): string {
            if (! $this->hasEnded($month)) {
                return 'month-open';
            }
            if ($rows === [] || $check?->state === 'checked') {
                return 'conflict';
            }
            if (array_filter($rows, static fn (object $row): bool => ! OvertimeHours::isSettled($row)) !== []) {
                return 'unsettled';
            }
            $totals = OvertimeHours::totals($rows);
            if ($total !== $totals['total']) {
                return 'conflict';
            }
            $values = ['state' => 'checked', 'totals' => json_encode($totals, JSON_THROW_ON_ERROR), 'checked_by_account_id' => $viewer['accountId'], 'checked_at' => now(), 'updated_at' => now()];
            if ($check === null) {
                DB::table('company_overtime_months')->insert(['id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'person_id' => $personId, 'month' => $month, 'record_version' => 1, 'created_at' => now(), ...$values]);
            } else {
                DB::table('company_overtime_months')->where('id', $check->id)->update([...$values, 'record_version' => (int) $check->record_version + 1]);
            }
            $this->history->record($viewer, 'month-checked', ['personId' => $personId, 'month' => $month], $totals);

            return 'saved';
        });
    }

    /** @return array<string,mixed> */
    public function reopen(User $user, string $month, string $personId, mixed $reason, int $version): array
    {
        return $this->change($user, $month, $personId, $version, function (array $viewer, array $rows, ?object $check) use ($month, $personId, $reason): string {
            $why = PeopleValues::note($reason, 500);
            if ($check?->state !== 'checked') {
                return 'conflict';
            }
            if ($why === null) {
                return 'invalid';
            }
            DB::table('company_overtime_months')->where('id', $check->id)->update(['state' => 'open', 'record_version' => (int) $check->record_version + 1, 'updated_at' => now()]);
            $this->history->record($viewer, 'month-opened', ['personId' => $personId, 'month' => $month], null, $why);

            return 'saved';
        });
    }

    public function isChecked(string $personId, string $month): bool
    {
        return DB::table('company_overtime_months')->where('person_id', $personId)->where('month', $month)->where('state', 'checked')->exists();
    }

    /**
     * The months of the last half year with totals this reader still has to check, or that changed since.
     *
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}  $viewer
     * @return list<array{month:string,ready:int,waiting:int}>
     */
    public function toCheck(array $viewer): array
    {
        if (! $viewer['isHr'] && ! $viewer['isDirector']) {
            return [];
        }
        $months = [];
        $thisMonth = $this->people->today()->startOfMonth();
        $checks = $this->access->monthsOf($viewer);
        foreach ($this->groups($viewer['companyId'], $thisMonth->subMonths(6)->format('Y-m'), $thisMonth->subMonth()->format('Y-m')) as $month => $groups) {
            $line = ['month' => $month, 'ready' => 0, 'waiting' => 0];
            foreach ($groups as $group) {
                if ($checks($group['person']) && ($group['check']?->state !== 'checked' || $this->hasChanged($group['check'], $group['rows']))) {
                    $line[$this->unsettled($group['rows']) === 0 ? 'ready' : 'waiting']++;
                }
            }
            if ($line['ready'] + $line['waiting'] > 0) {
                $months[] = $line;
            }
        }

        return $months;
    }

    /**
     * @param  callable(array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool},list<object>,?object):string  $step
     * @return array<string,mixed>
     */
    private function change(User $user, string $month, string $personId, int $version, callable $step): array
    {
        $viewer = $this->access->viewer($user);
        $person = $viewer === null || ! OvertimeValues::isMonth($month) ? null : $this->names->person($viewer['companyId'], $personId);
        if ($person === null || (! $viewer['isHr'] && ! $viewer['isDirector'] && $viewer['personId'] !== $personId)) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayCheckMonth($viewer, $person)) {
            return ['status' => $viewer['personId'] === $personId ? 'own' : 'denied'];
        }
        $status = DB::transaction(function () use ($viewer, $month, $personId, $version, $step): string {
            $this->names->lock($personId);
            $group = $this->groups($viewer['companyId'], $month, $month, $personId)[$month][$personId] ?? ['rows' => [], 'check' => null];

            return (int) ($group['check']?->record_version ?? 0) !== $version ? 'conflict' : $step($viewer, $group['rows'], $group['check']);
        }, 3);

        return $status === 'saved' ? $this->show($user, $month, $personId) : ['status' => $status];
    }

    /**
     * Everyone with overtime in some months, or with a check that is still there.
     *
     * @return array<string,array<string,array{person:object,rows:list<object>,check:?object}>> month => person id => their month
     */
    private function groups(string $companyId, string $firstMonth, string $lastMonth, ?string $personId = null): array
    {
        $rows = $this->hours->read($companyId, $this->hours->rows($companyId)->whereIn('request.state', [...OvertimeHours::ACTIVE, 'refused'])
            ->whereBetween('request.day', [$firstMonth.'-01', CarbonImmutable::parse($lastMonth.'-01')->endOfMonth()->toDateString()])->when($personId !== null, static fn ($query) => $query->where('request.person_id', $personId))
            ->orderByRaw('SUBSTRING(request.day, 1, 7) DESC')->orderByRaw('COALESCE(person.name_en, person.name_ar)')->orderBy('request.person_id')->orderBy('request.day')->orderBy('request.from_time'));
        $checks = DB::table('company_overtime_months as month_check')->leftJoin('customer_accounts as checker', 'checker.id', '=', 'month_check.checked_by_account_id')
            ->where('month_check.company_id', $companyId)->whereBetween('month_check.month', [$firstMonth, $lastMonth])->get(['month_check.*', 'checker.label as checked_by'])
            ->keyBy(static fn (object $check): string => $check->month.$check->person_id);
        $groups = [];
        foreach ($rows as $row) {
            $id = (string) $row->person_id;
            $month = substr((string) $row->day, 0, 7);
            $groups[$month][$id] ??= ['person' => OvertimeHours::personOf($row), 'rows' => [], 'check' => $checks->get($month.$id)];
            $groups[$month][$id]['rows'][] = $row;
        }

        // A refused request alone is nothing to check.
        return array_map(static fn (array $people): array => array_filter($people, static fn (array $group): bool => $group['check'] !== null || $personId !== null
            || array_filter($group['rows'], static fn (object $row): bool => $row->state !== 'refused') !== []), $groups);
    }

    /**
     * @param  list<object>  $rows
     * @return array<string,mixed>
     */
    private function line(string $month, object $person, array $rows, ?object $check, ?object $rules, bool $checks): array
    {
        $totals = OvertimeHours::totals($rows);
        $isChecked = $check?->state === 'checked';

        return [
            'person' => LeaveDays::name($person), 'totals' => $totals, 'waiting' => $this->unsettled($rows), 'passesMost' => $rules?->most_month !== null && $totals['total'] > (int) $rules->most_month,
            'check' => $isChecked ? ['by' => $check->checked_by, 'at' => $check->checked_at, 'total' => (int) json_decode($check->totals, true, 4, JSON_THROW_ON_ERROR)['total'], 'hasChanged' => $this->hasChanged($check, $rows)] : null,
            'mayCheck' => $checks && ! $isChecked && $rows !== [] && $this->hasEnded($month) && $this->unsettled($rows) === 0,
            'mayReopen' => $isChecked && $checks, 'recordVersion' => (int) ($check?->record_version ?? 0),
        ];
    }

    /** @param list<object> $rows */
    private function unsettled(array $rows): int
    {
        return count(array_filter($rows, static fn (object $row): bool => ! OvertimeHours::isSettled($row)));
    }

    /** @param list<object> $rows */
    private function hasChanged(object $check, array $rows): bool
    {
        return $this->unsettled($rows) > 0 || json_decode($check->totals, true, 4, JSON_THROW_ON_ERROR) != OvertimeHours::totals($rows);
    }

    private function hasEnded(string $month): bool
    {
        return $month < $this->people->today()->format('Y-m');
    }
}
