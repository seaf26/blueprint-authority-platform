<?php

namespace App\Modules\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The company's own leave types (spec 377). The app supplies no type and no number of days. HR enters one, a director
 * confirms it, and the confirmed entry keeps counting until a newer one is confirmed. Nothing is overwritten.
 */
final readonly class LeaveTypes
{
    private const LIMIT = 40;

    public function __construct(private LeaveAccess $access, private LeaveHistory $history, private CompanyPeopleAccess $people) {}

    /** @return array<string,mixed> */
    public function show(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector'])) {
            return ['status' => 'inaccessible'];
        }
        $versions = DB::table('company_leave_type_versions as entry')->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'entry.entered_by_account_id')
            ->leftJoin('customer_accounts as decider', 'decider.id', '=', 'entry.decided_by_account_id')->where('entry.company_id', $viewer['companyId'])
            ->orderByDesc('entry.created_at')->orderByDesc('entry.record_version')->orderBy('entry.id')->limit(1000)
            ->get(['entry.*', 'enterer.label as entered_by', 'decider.label as decided_by'])->groupBy('type_id');
        $year = $this->people->today()->year;
        $inForce = $this->inForce($viewer['companyId'], $year);

        return ['status' => 'ok', 'data' => [
            'thisYear' => $year, 'canEnter' => $viewer['isHr'], 'canDecide' => $viewer['isDirector'], 'hasDirector' => $this->access->directors($viewer['companyId']) !== [],
            'types' => DB::table('company_leave_types')->where('company_id', $viewer['companyId'])->orderBy('created_at')->orderBy('id')->pluck('id')
                ->map(fn (mixed $id): array => [
                    'id' => (string) $id, 'inForceId' => isset($inForce[$id]) ? (string) $inForce[$id]->id : null,
                    'entries' => $versions->get((string) $id, collect())->map(static fn (object $row): array => [
                        ...self::present($row), 'id' => (string) $row->id, 'state' => $row->state, 'enteredBy' => $row->entered_by, 'enteredAt' => $row->created_at,
                        'decidedBy' => $row->decided_by, 'decidedAt' => $row->decided_at === null ? null : substr((string) $row->decided_at, 0, 19),
                        'mayDecide' => $viewer['isDirector'] && $row->state === 'waiting' && $row->entered_by_account_id !== $viewer['accountId'], 'recordVersion' => (int) $row->record_version,
                    ])->values()->all(),
                ])->values()->all(),
        ]];
    }

    /** @return array<string,mixed> */
    public function enter(User $user, mixed $typeId, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector'])) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        $type = LeaveValues::type($value, $this->people->today()->year);
        if ($type === null || ($typeId !== null && ! is_string($typeId))) {
            return ['status' => 'invalid'];
        }
        $status = DB::transaction(function () use ($viewer, $typeId, $type): string {
            // The company's row is the lock: the same type sent twice becomes one, and a type has one waiting entry.
            DB::table('companies')->where('id', $viewer['companyId'])->lockForUpdate()->value('id');
            $known = DB::table('company_leave_types')->where('company_id', $viewer['companyId'])->pluck('id')->all();
            if ($typeId === null ? count($known) >= self::LIMIT : ! in_array($typeId, $known, true)) {
                return $typeId === null ? 'too-many' : 'inaccessible';
            }
            if ($this->nameTaken($viewer['companyId'], $typeId, $type)) {
                return 'same-name';
            }
            $now = now();
            $id = $typeId ?? (string) Str::uuid();
            if ($typeId === null) {
                DB::table('company_leave_types')->insert(['id' => $id, 'company_id' => $viewer['companyId'], 'created_at' => $now, 'updated_at' => $now]);
            }
            DB::table('company_leave_type_versions')->where('type_id', $id)->where('state', 'waiting')
                ->update(['state' => 'replaced', 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);
            DB::table('company_leave_type_versions')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'type_id' => $id, ...$type,
                'uncounted_weekdays' => json_encode($type['uncounted_weekdays'], JSON_THROW_ON_ERROR), 'state' => 'waiting',
                'entered_by_account_id' => $viewer['accountId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->history->record($viewer, 'type-entered', ['typeId' => $id], ['daysPerYear' => $type['days_per_year'], 'fromYear' => $type['from_year']]);

            return 'saved';
        }, 3);

        return $status === 'saved' ? $this->show($user) : ['status' => $status];
    }

    /** @return array<string,mixed> */
    public function decide(User $user, string $versionId, mixed $confirm, int $version): array
    {
        $viewer = $this->access->viewer($user);
        $entry = $viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector']) ? null
            : DB::table('company_leave_type_versions')->where('company_id', $viewer['companyId'])->where('id', $versionId)->first();
        if ($entry === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isDirector']) {
            return ['status' => 'denied'];
        }
        if ($entry->entered_by_account_id === $viewer['accountId']) {
            return ['status' => 'own'];
        }
        if (! is_bool($confirm)) {
            return ['status' => 'invalid'];
        }
        $saved = DB::transaction(function () use ($viewer, $entry, $confirm, $version): bool {
            $changed = DB::table('company_leave_type_versions')->where('id', $entry->id)->where('state', 'waiting')->where('record_version', $version)->update([
                'state' => $confirm ? 'confirmed' : 'refused', 'decided_by_account_id' => $viewer['accountId'], 'decided_at' => now()->format('Y-m-d H:i:s.u'),
                'record_version' => $version + 1, 'updated_at' => now(),
            ]);
            if ($changed === 1) {
                $this->history->record($viewer, $confirm ? 'type-confirmed' : 'type-refused', ['typeId' => (string) $entry->type_id], ['daysPerYear' => $entry->days_per_year, 'fromYear' => $entry->from_year]);
            }

            return $changed === 1;
        });

        return $saved ? $this->show($user) : ['status' => 'conflict'];
    }

    /**
     * The confirmed entry of each type that counts in a year: the latest start year, and the latest decision on it.
     *
     * @return Collection<string,object>
     */
    public function inForce(string $companyId, int $year): Collection
    {
        return DB::table('company_leave_type_versions as entry')->join('company_leave_types as type', 'type.id', '=', 'entry.type_id')
            ->where('entry.company_id', $companyId)->where('entry.state', 'confirmed')->where('entry.from_year', '<=', $year)
            ->orderBy('type.created_at')->orderBy('type.id')->orderByDesc('entry.from_year')->orderByDesc('entry.decided_at')->get(['entry.*'])->unique('type_id')->keyBy('type_id');
    }

    /** @return list<int> */
    public static function uncounted(object $version): array
    {
        return array_map(intval(...), json_decode((string) $version->uncounted_weekdays, true, 4, JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    public static function present(object $version): array
    {
        return [
            'nameAr' => $version->name_ar, 'nameEn' => $version->name_en, 'daysPerYear' => $version->days_per_year === null ? null : (int) $version->days_per_year,
            'uncountedWeekdays' => self::uncounted($version), 'asksPaper' => (bool) $version->asks_paper, 'isOffered' => (bool) $version->is_offered, 'fromYear' => (int) $version->from_year,
        ];
    }

    /** @param array{name_ar:?string,name_en:?string} $type */
    private function nameTaken(string $companyId, ?string $typeId, array $type): bool
    {
        return DB::table('company_leave_type_versions')->where('company_id', $companyId)->whereIn('state', ['waiting', 'confirmed'])
            ->when($typeId !== null, static fn ($query) => $query->where('type_id', '!=', $typeId))
            ->where(static function ($query) use ($type): void {
                foreach (['name_ar', 'name_en'] as $column) {
                    if ($type[$column] !== null) {
                        $query->orWhere($column, $type[$column]);
                    }
                }
            })->exists();
    }
}
