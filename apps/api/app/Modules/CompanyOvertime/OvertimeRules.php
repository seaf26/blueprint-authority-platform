<?php

namespace App\Modules\CompanyOvertime;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The company's own overtime rules (spec 378). The app supplies no rate, no limit and no night time. HR enters them, a
 * director confirms them, and the confirmed entry keeps counting until a newer one is confirmed. Nothing is overwritten.
 */
final readonly class OvertimeRules
{
    public function __construct(private OvertimeAccess $access, private OvertimeHistory $history, private CompanyPeopleAccess $people) {}

    /** @return array<string,mixed> */
    public function show(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector'])) {
            return ['status' => 'inaccessible'];
        }
        $month = $this->people->today()->format('Y-m');
        $inForce = $this->inForce($viewer['companyId'], $month);

        return ['status' => 'ok', 'data' => [
            'thisMonth' => $month, 'canEnter' => $viewer['isHr'], 'canDecide' => $viewer['isDirector'], 'hasDirector' => $this->access->hasDirector($viewer['companyId']),
            'inForceId' => $inForce === null ? null : (string) $inForce->id,
            'entries' => DB::table('company_overtime_rule_versions as entry')->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'entry.entered_by_account_id')
                ->leftJoin('customer_accounts as decider', 'decider.id', '=', 'entry.decided_by_account_id')->where('entry.company_id', $viewer['companyId'])
                ->orderByDesc('entry.created_at')->orderByDesc('entry.record_version')->orderBy('entry.id')->limit(200)->get(['entry.*', 'enterer.label as entered_by', 'decider.label as decided_by'])
                ->map(static fn (object $row): array => [
                    'id' => (string) $row->id, 'state' => $row->state, 'fromMonth' => $row->from_month, 'nightFrom' => $row->night_from, 'nightTo' => $row->night_to,
                    'dayRate' => $row->day_rate, 'nightRate' => $row->night_rate, 'restRate' => $row->rest_rate, 'holidayRate' => $row->holiday_rate,
                    'mostDay' => $row->most_day, 'mostMonth' => $row->most_month, 'mostYear' => $row->most_year, 'extraFrom' => (int) $row->extra_from,
                    'enteredBy' => $row->entered_by, 'enteredAt' => $row->created_at, 'decidedBy' => $row->decided_by, 'decidedAt' => $row->decided_at === null ? null : substr((string) $row->decided_at, 0, 19),
                    'mayDecide' => $viewer['isDirector'] && $row->state === 'waiting' && $row->entered_by_account_id !== $viewer['accountId'], 'recordVersion' => (int) $row->record_version,
                ])->values()->all(),
        ]];
    }

    /** @return array<string,mixed> */
    public function enter(User $user, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector'])) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isHr']) {
            return ['status' => 'denied'];
        }
        $rules = OvertimeValues::rules($value, $this->people->today()->format('Y-m'));
        if ($rules === null) {
            return ['status' => 'invalid'];
        }
        DB::transaction(function () use ($viewer, $rules): void {
            // The company's row is the lock: one entry waits at a time.
            DB::table('companies')->where('id', $viewer['companyId'])->lockForUpdate()->value('id');
            $now = now();
            DB::table('company_overtime_rule_versions')->where('company_id', $viewer['companyId'])->where('state', 'waiting')
                ->update(['state' => 'replaced', 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);
            DB::table('company_overtime_rule_versions')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], ...$rules, 'state' => 'waiting',
                'entered_by_account_id' => $viewer['accountId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->history->record($viewer, 'rules-entered', [], $rules);
        }, 3);

        return $this->show($user);
    }

    /** @return array<string,mixed> */
    public function decide(User $user, string $versionId, mixed $confirm, int $version): array
    {
        $viewer = $this->access->viewer($user);
        $entry = $viewer === null || (! $viewer['isHr'] && ! $viewer['isDirector']) ? null
            : DB::table('company_overtime_rule_versions')->where('company_id', $viewer['companyId'])->where('id', $versionId)->first();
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
            $changed = DB::table('company_overtime_rule_versions')->where('id', $entry->id)->where('state', 'waiting')->where('record_version', $version)->update([
                'state' => $confirm ? 'confirmed' : 'refused', 'decided_by_account_id' => $viewer['accountId'], 'decided_at' => now()->format('Y-m-d H:i:s.u'),
                'record_version' => $version + 1, 'updated_at' => now(),
            ]);
            if ($changed === 1) {
                $this->history->record($viewer, $confirm ? 'rules-confirmed' : 'rules-refused', [], ['fromMonth' => $entry->from_month]);
            }

            return $changed === 1;
        });

        return $saved ? $this->show($user) : ['status' => 'conflict'];
    }

    /**
     * The entry that waits for this director; never one they entered themselves.
     *
     * @param  array{accountId:string,companyId:string,isDirector:bool}  $viewer
     */
    public function toDecide(array $viewer): ?object
    {
        return ! $viewer['isDirector'] ? null : DB::table('company_overtime_rule_versions')->where('company_id', $viewer['companyId'])->where('state', 'waiting')
            ->where('entered_by_account_id', '!=', $viewer['accountId'])->orderByDesc('created_at')->first(['id', 'created_at']);
    }

    /** The confirmed entry that counts in a month: the latest start, and the latest decision on it. */
    public function inForce(string $companyId, string $month): ?object
    {
        return DB::table('company_overtime_rule_versions')->where('company_id', $companyId)->where('state', 'confirmed')->where('from_month', '<=', $month)
            ->orderByDesc('from_month')->orderByDesc('decided_at')->first();
    }

    /** @return list<object> confirmed entries, the one that counts first */
    public function confirmed(string $companyId): array
    {
        return DB::table('company_overtime_rule_versions')->where('company_id', $companyId)->where('state', 'confirmed')
            ->orderByDesc('from_month')->orderByDesc('decided_at')->get()->all();
    }
}
