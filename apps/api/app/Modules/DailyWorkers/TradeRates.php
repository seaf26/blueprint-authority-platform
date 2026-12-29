<?php

namespace App\Modules\DailyWorkers;

use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use App\Modules\CompanyRates\CompanyRateLibrary;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The rate of one day for each trade (spec 373). HR or a Site Manager suggests; only the Contractor Director approves, or
 * sets one directly. Nothing is overwritten: a later rate starts from its own date. No wage is paid from here.
 */
final readonly class TradeRates
{
    /** How a day is written as a unit in the Rate library. A rate for an hour or a square metre is not a day rate. */
    private const DAY_UNITS = ['day', 'days', 'd', 'man-day', 'man day', 'manday', 'md', 'يوم', 'يومية', 'يوميه', 'عامل/يوم'];

    public function __construct(private WorkerAccess $access, private WorkerTrades $trades, private WorkerSheetRecord $record, private CompanyPeopleAccess $people, private CompanyRateLibrary $library) {}

    /** @return array<string,mixed> */
    public function show(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->seesRates($viewer)) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today()->toDateString();
        $inForce = $this->inForce($viewer['companyId']);
        $rows = DB::table('company_worker_rates as rate')->leftJoin('customer_accounts as suggester', 'suggester.id', '=', 'rate.suggested_by_account_id')
            ->leftJoin('customer_accounts as decider', 'decider.id', '=', 'rate.decided_by_account_id')->where('rate.company_id', $viewer['companyId'])
            ->orderByDesc('rate.effective_from')->orderByDesc('rate.created_at')->orderBy('rate.id')->limit(2000)
            ->get(['rate.*', 'suggester.label as suggested_by', 'decider.label as decided_by'])->groupBy('trade_id');

        return ['status' => 'ok', 'data' => [
            'today' => $today, 'canDecide' => $viewer['isDirector'],
            'trades' => array_map(fn (array $trade): array => [
                ...$trade, 'today' => self::rateOn($inForce, $trade['id'], $today)['amount'] ?? null,
                'rates' => $rows->get($trade['id'], collect())->map(static fn (object $rate): array => [
                    'id' => (string) $rate->id, 'amount' => (float) $rate->amount, 'from' => (string) $rate->effective_from, 'state' => $rate->state,
                    'suggestedBy' => $rate->suggested_by, 'suggestedAt' => $rate->created_at, 'decidedBy' => $rate->decided_by, 'decidedAt' => $rate->decided_at === null ? null : substr((string) $rate->decided_at, 0, 19),
                    'recordVersion' => (int) $rate->record_version,
                ])->values()->all(),
            ], $this->trades->all($viewer['companyId'])),
            // The Rate library holds the company's costs: offered to the Director, who may edit it anyway.
            'library' => $viewer['isDirector'] ? $this->fromLibrary($user) : [],
        ]];
    }

    /** @return array<string,mixed> */
    public function suggest(User $user, mixed $tradeId, mixed $amount, mixed $from): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ! $this->access->seesRates($viewer)) {
            return ['status' => 'inaccessible'];
        }
        $piastres = WorkerValues::piastres($amount);
        if ($piastres === null || ! AttendanceValues::isDay($from) || ! PeopleValues::isUuid($tradeId) || ! $this->trades->exists($viewer['companyId'], $tradeId)) {
            return ['status' => 'invalid'];
        }
        DB::transaction(function () use ($viewer, $tradeId, $piastres, $from): void {
            // The trade's row is the lock: two suggestions at once leave one waiting, not two.
            DB::table('company_worker_trades')->where('id', $tradeId)->lockForUpdate()->first();
            $now = now();
            DB::table('company_worker_rates')->where('company_id', $viewer['companyId'])->where('trade_id', $tradeId)->where('state', 'waiting')
                ->update(['state' => 'replaced', 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);
            DB::table('company_worker_rates')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $viewer['companyId'], 'trade_id' => $tradeId, 'amount' => self::money($piastres), 'effective_from' => $from,
                'state' => $viewer['isDirector'] ? 'approved' : 'waiting', 'suggested_by_account_id' => $viewer['accountId'],
                'decided_by_account_id' => $viewer['isDirector'] ? $viewer['accountId'] : null, 'decided_at' => $viewer['isDirector'] ? $now->format('Y-m-d H:i:s.u') : null,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->record->history($viewer, $viewer['isDirector'] ? 'rate-set' : 'rate-suggested', null, null, ['tradeId' => $tradeId, 'from' => $from]);
        }, 3);

        return $this->show($user);
    }

    /** @return array<string,mixed> */
    public function decide(User $user, string $rateId, mixed $approve, int $version): array
    {
        $viewer = $this->access->viewer($user);
        $rate = $viewer === null || ! $this->access->seesRates($viewer) ? null
            : DB::table('company_worker_rates')->where('company_id', $viewer['companyId'])->where('id', $rateId)->first();
        if ($rate === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer['isDirector']) {
            return ['status' => 'denied'];
        }
        if (! is_bool($approve)) {
            return ['status' => 'invalid'];
        }
        $status = DB::transaction(function () use ($viewer, $rate, $approve, $version): string {
            $changed = DB::table('company_worker_rates')->where('id', $rate->id)->where('state', 'waiting')->where('record_version', $version)->update([
                'state' => $approve ? 'approved' : 'refused', 'decided_by_account_id' => $viewer['accountId'], 'decided_at' => now()->format('Y-m-d H:i:s.u'),
                'record_version' => $version + 1, 'updated_at' => now(),
            ]);
            if ($changed !== 1) {
                return 'conflict';
            }
            $this->record->history($viewer, $approve ? 'rate-approved' : 'rate-refused', null, null, ['tradeId' => $rate->trade_id, 'from' => $rate->effective_from]);

            return 'saved';
        });

        return $status === 'saved' ? $this->show($user) : ['status' => $status];
    }

    /**
     * Approved rates by trade, the one that counts first: the latest start date, and the latest decision on it.
     *
     * @return Collection<string,Collection<int,object>>
     */
    public function inForce(string $companyId): Collection
    {
        return DB::table('company_worker_rates')->where('company_id', $companyId)->where('state', 'approved')
            ->orderByDesc('effective_from')->orderByDesc('decided_at')->get(['trade_id', 'amount', 'effective_from'])->groupBy('trade_id');
    }

    /**
     * @param  Collection<string,Collection<int,object>>  $inForce
     * @return array{amount:float,piastres:int}|null
     */
    public static function rateOn(Collection $inForce, string $tradeId, string $day): ?array
    {
        $rate = $inForce->get($tradeId, collect())->first(static fn (object $rate): bool => (string) $rate->effective_from <= $day);

        return $rate === null ? null : ['amount' => (float) $rate->amount, 'piastres' => (int) round((float) $rate->amount * 100)];
    }

    /**
     * Labour parts of the company's rate items that are priced by the day.
     *
     * @return list<array{name:string,amount:float}>
     */
    private function fromLibrary(User $user): array
    {
        $items = $this->library->items($user);
        $found = [];
        foreach ($items['result']['items'] ?? [] as $item) {
            foreach ($item['parts'] as $part) {
                if (($part['kind'] ?? null) === 'labour' && in_array(mb_strtolower(trim((string) $part['unit'])), self::DAY_UNITS, true) && $part['unitCost'] > 0) {
                    $found[$part['name'].'|'.$part['unitCost']] = ['name' => (string) $part['name'], 'amount' => (float) $part['unitCost']];
                }
            }
        }
        ksort($found);

        return array_slice(array_values($found), 0, 200);
    }

    private static function money(int $piastres): string
    {
        return intdiv($piastres, 100).'.'.str_pad((string) ($piastres % 100), 2, '0', STR_PAD_LEFT);
    }
}
