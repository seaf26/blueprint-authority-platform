<?php

namespace App\Modules\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * How many days a person has, and what HR does about it (spec 377). The app gives the confirmed days of a type only to
 * someone who certainly started before the year. For everyone else HR enters them. Nothing is carried over or dropped.
 */
final readonly class LeaveDays
{
    private const PEOPLE_LIMIT = 2000;

    public function __construct(private LeaveAccess $access, private LeaveTypes $types, private LeaveHistory $history, private CompanyPeopleAccess $people) {}

    /** @return array<string,mixed> */
    public function people(User $user, int $year): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->handlesDays($viewer)) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->isYear($year)) {
            return ['status' => 'invalid'];
        }
        $today = $this->people->today()->toDateString();
        $rows = DB::table('company_people')->where('company_id', $viewer['companyId'])
            ->where(fn (Builder $query) => $query->whereNull('left_on')->orWhere('left_on', '>=', $today))
            // A director looks after the only HR Officer's days, and nobody else's.
            ->when(! $viewer['isHr'], fn (Builder $query) => $query->whereIn('customer_account_id', $this->access->hrOfficers($viewer['companyId'])))
            ->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->limit(self::PEOPLE_LIMIT)->get();
        $balances = $this->balances($viewer['companyId'], $rows, $year);

        return ['status' => 'ok', 'data' => [
            'year' => $year, 'thisYear' => $this->people->today()->year, 'isHr' => $viewer['isHr'],
            'people' => $rows->map(static fn (object $person): array => [...self::name($person), 'types' => $balances[$person->id]])->values()->all(),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $personId, int $year): array
    {
        $viewer = $this->access->viewer($user);
        $person = $viewer === null ? null : $this->person($viewer['companyId'], $personId);
        if ($person === null || (! $viewer['isHr'] && ! $this->access->mayHandle($viewer, $person))) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->isYear($year)) {
            return ['status' => 'invalid'];
        }
        $lines = DB::table('company_leave_day_entries as entry')->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'entry.entered_by_account_id')
            ->where('entry.person_id', $personId)->where('entry.year', $year)->orderByDesc('entry.id')->get(['entry.*', 'enterer.label as entered_by'])->groupBy('type_id');
        $chosen = DB::table('company_leave_managers')->where('person_id', $personId)->value('manager_person_id');

        return ['status' => 'ok', 'data' => [
            'year' => $year, 'thisYear' => $this->people->today()->year, 'person' => [...self::name($person), 'startedOn' => $person->started_on, 'leftOn' => $person->left_on],
            'mayChange' => $this->access->mayHandle($viewer, $person), 'mayChooseManager' => $viewer['isHr'],
            'managerId' => $chosen === null ? null : (string) $chosen, 'managers' => $this->labels($this->access->managers($person)),
            'choices' => $viewer['isHr'] ? $this->colleagues($viewer['companyId'], $personId, true) : [],
            'types' => array_map(static fn (array $balance): array => [
                ...$balance,
                'lines' => $lines->get($balance['typeId'], collect())->map(static fn (object $line): array => [
                    'id' => (string) $line->id, 'kind' => $line->kind, 'days' => (float) $line->days, 'reason' => Crypt::decryptString($line->reason_encrypted),
                    'by' => $line->entered_by, 'at' => $line->entered_at,
                ])->values()->all(),
            ], $this->balances($viewer['companyId'], collect([$person]), $year)[$person->id]),
        ]];
    }

    /**
     * Sets a person's days for the year, or adds and takes off days. `lines` is how many lines the sender saw, so the
     * same press twice counts once.
     *
     * @return array<string,mixed>
     */
    public function change(User $user, string $personId, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        $person = $viewer === null ? null : $this->person($viewer['companyId'], $personId);
        if ($person === null || (! $viewer['isHr'] && ! $this->access->mayHandle($viewer, $person))) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->mayHandle($viewer, $person)) {
            return ['status' => 'own'];
        }
        if (! PeopleValues::hasExactly($value, ['days', 'kind', 'lines', 'reason', 'typeId', 'year']) || ! in_array($value['kind'], ['set', 'add'], true)
            || ! is_int($value['year']) || ! $this->isYear($value['year']) || ! is_int($value['lines'])) {
            return ['status' => 'invalid'];
        }
        $days = LeaveValues::days($value['days'], $value['kind'] === 'set' ? 0 : -366, 366);
        $reason = PeopleValues::note($value['reason'], 500);
        $type = is_string($value['typeId']) ? $this->types->inForce($viewer['companyId'], $value['year'])->get($value['typeId']) : null;
        // A type without a yearly amount has no days to run out of.
        if ($days === null || ($value['kind'] === 'add' && $days === 0.0) || $reason === null || $type === null || $type->days_per_year === null) {
            return ['status' => 'invalid'];
        }
        $saved = DB::transaction(function () use ($viewer, $personId, $value, $days, $reason): bool {
            $this->lock($personId);
            $about = ['person_id' => $personId, 'type_id' => $value['typeId'], 'year' => $value['year']];
            if (DB::table('company_leave_day_entries')->where($about)->count() !== $value['lines']) {
                return false;
            }
            DB::table('company_leave_day_entries')->insert([
                ...$about, 'company_id' => $viewer['companyId'], 'kind' => $value['kind'], 'days' => $days, 'reason_encrypted' => Crypt::encryptString($reason),
                'entered_by_account_id' => $viewer['accountId'], 'entered_at' => now(),
            ]);
            $this->history->record($viewer, $value['kind'] === 'set' ? 'days-set' : 'days-added', ['personId' => $personId, 'typeId' => $value['typeId']], ['year' => $value['year'], 'days' => $days]);

            return true;
        }, 3);

        return $saved ? $this->show($user, $personId, $value['year']) : ['status' => 'conflict'];
    }

    /**
     * HR says who answers this person's requests; null goes back to the Site Manager or a director.
     *
     * @return array<string,mixed>
     */
    public function chooseManager(User $user, string $personId, mixed $managerId): array
    {
        $viewer = $this->access->viewer($user);
        $person = $viewer === null ? null : $this->person($viewer['companyId'], $personId);
        if ($person === null || (! $viewer['isHr'] && ! $this->access->mayHandle($viewer, $person))) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        if ($managerId !== null && ! in_array($managerId, array_column($this->colleagues($viewer['companyId'], $personId, true), 'id'), true)) {
            return ['status' => 'invalid'];
        }
        DB::transaction(function () use ($viewer, $personId, $managerId): void {
            if ($managerId === null) {
                DB::table('company_leave_managers')->where('person_id', $personId)->delete();
            } else {
                DB::table('company_leave_managers')->updateOrInsert(['person_id' => $personId], [
                    'company_id' => $viewer['companyId'], 'manager_person_id' => $managerId, 'set_by_account_id' => $viewer['accountId'], 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            $this->history->record($viewer, 'manager-chosen', ['personId' => $personId], ['managerPersonId' => $managerId]);
        });

        return $this->show($user, $personId, $this->people->today()->year);
    }

    /** Everything that changes a person's leave takes this lock first. Call inside a transaction. */
    public function lock(string $personId): void
    {
        DB::table('company_people')->where('id', $personId)->lockForUpdate()->value('id');
    }

    public function person(string $companyId, string $personId): ?object
    {
        return DB::table('company_people')->where('company_id', $companyId)->where('id', $personId)->first();
    }

    /**
     * The days of one person in one year, by type. `left` is null while HR still has to enter the days, and for a type
     * without a yearly amount. Waiting requests are not in `left`; they are given beside it.
     *
     * @return list<array{typeId:string,nameAr:?string,nameEn:?string,hasAmount:bool,isOffered:bool,asksPaper:bool,uncountedWeekdays:list<int>,yearDays:?float,added:float,taken:int,waiting:int,left:?float}>
     */
    public function balance(object $person, int $year): array
    {
        return $this->balances((string) $person->company_id, collect([$person]), $year)[$person->id];
    }

    /**
     * Current people of the company, to cover or to be chosen as a manager.
     *
     * @return list<array{id:string,nameAr:?string,nameEn:?string,jobAr:?string,jobEn:?string}>
     */
    public function colleagues(string $companyId, ?string $exceptId, bool $withSignIn = false): array
    {
        $today = $this->people->today()->toDateString();

        return DB::table('company_people')->where('company_id', $companyId)->when($exceptId !== null, static fn (Builder $query) => $query->where('id', '!=', $exceptId))
            ->where(fn (Builder $query) => $query->whereNull('left_on')->orWhere('left_on', '>=', $today))
            ->when($withSignIn, static fn (Builder $query) => $query->whereNotNull('customer_account_id'))
            ->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->limit(self::PEOPLE_LIMIT)->get()->map(self::name(...))->values()->all();
    }

    /**
     * @param  list<string>  $accountIds
     * @return list<string>
     */
    public function labels(array $accountIds): array
    {
        return DB::table('customer_accounts')->whereIn('id', $accountIds)->orderBy('label')->pluck('label')->map(static fn (mixed $label): string => (string) $label)->values()->all();
    }

    /** @return array{id:string,nameAr:?string,nameEn:?string,jobAr:?string,jobEn:?string} */
    public static function name(object $person): array
    {
        return ['id' => (string) $person->id, 'nameAr' => $person->name_ar, 'nameEn' => $person->name_en, 'jobAr' => $person->job_ar, 'jobEn' => $person->job_en];
    }

    /** Last year's days left stay readable, and next year can be prepared. */
    public function isYear(int $year): bool
    {
        return abs($year - $this->people->today()->year) <= 1;
    }

    /**
     * @param  Collection<int,object>  $people
     * @return array<string,list<array<string,mixed>>> person id => balances
     */
    private function balances(string $companyId, Collection $people, int $year): array
    {
        $ids = $people->pluck('id')->all();
        $types = $this->types->inForce($companyId, $year);
        $entries = DB::table('company_leave_day_entries')->where('company_id', $companyId)->where('year', $year)->whereIn('person_id', $ids)->orderBy('id')
            ->get(['person_id', 'type_id', 'kind', 'days'])->groupBy(static fn (object $row): string => $row->person_id.$row->type_id);
        $used = DB::table('company_leave_requests')->where('company_id', $companyId)->where('year', $year)->whereIn('person_id', $ids)->whereIn('state', ['waiting', 'agreed', 'approved'])
            ->groupBy('person_id', 'type_id')->selectRaw("person_id, type_id, SUM(CASE WHEN state = 'approved' THEN days ELSE 0 END) as taken, SUM(CASE WHEN state = 'approved' THEN 0 ELSE days END) as waiting")
            ->get()->keyBy(static fn (object $row): string => $row->person_id.$row->type_id);
        $balances = [];
        foreach ($people as $person) {
            $balances[$person->id] = [];
            foreach ($types as $typeId => $type) {
                $lines = $entries->get($person->id.$typeId, collect());
                $set = $lines->last(static fn (object $line): bool => $line->kind === 'set');
                $hasAmount = $type->days_per_year !== null;
                $startedBefore = $person->started_on !== null && (string) $person->started_on < $year.'-01-01';
                $yearDays = ! $hasAmount ? null : ($set !== null ? (float) $set->days : ($startedBefore ? (float) $type->days_per_year : null));
                $added = (float) $lines->where('kind', 'add')->sum(static fn (object $line): float => (float) $line->days);
                $taken = (int) ($used->get($person->id.$typeId)->taken ?? 0);
                $balances[$person->id][] = [
                    'typeId' => (string) $typeId, 'nameAr' => $type->name_ar, 'nameEn' => $type->name_en, 'hasAmount' => $hasAmount, 'isOffered' => (bool) $type->is_offered,
                    'asksPaper' => (bool) $type->asks_paper, 'uncountedWeekdays' => LeaveTypes::uncounted($type), 'yearDays' => $yearDays, 'added' => $added, 'taken' => $taken,
                    'waiting' => (int) ($used->get($person->id.$typeId)->waiting ?? 0), 'left' => $yearDays === null ? null : $yearDays + $added - $taken,
                ];
            }
        }

        return $balances;
    }
}
