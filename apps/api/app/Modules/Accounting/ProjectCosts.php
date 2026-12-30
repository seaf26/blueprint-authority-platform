<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Part 5 of spec 370: budget, cost and work done of each project. The Site Manager's answer is built apart and holds
 * whole percentages only, so neither the cost nor the profit can be worked out from it.
 */
final readonly class ProjectCosts
{
    public function __construct(private AccountingDesk $desk, private AccountingPlaces $places, private AccountingEntries $entries, private MoneyDue $due) {}

    /** @return array<string,mixed> */
    public function index(User $user): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null || (! $viewer->seesAnyMoney() && $viewer->siteManagerContracts === [])) {
            return ['status' => 'inaccessible'];
        }
        if ($this->desk->settings($viewer->companyId) === null) {
            return ['status' => $viewer->seesAnyMoney() ? 'notStarted' : 'inaccessible'];
        }
        $all = $this->places->all($viewer->companyId);
        $full = array_filter($all, static fn (array $place): bool => $viewer->seesMoneyOf($place['id'], $place['kind'] === 'contract'));
        $shares = array_filter(array_diff_key($all, $full), static fn (array $place): bool => $viewer->seesPercentagesOf($place['id']));
        $figures = $this->figures($viewer->companyId, $full + $shares);

        return ['status' => 'ready', 'result' => [
            'projects' => array_map(fn (array $place): array => $this->project($viewer, $place, $figures[$place['id']]), array_values($full)),
            'shares' => array_map(fn (array $place): array => $this->share($place, $figures[$place['id']]), array_values($shares)),
        ]];
    }

    /**
     * A new version of a project's budget, waiting for the Director.
     *
     * @return array<string,mixed>
     */
    public function propose(User $user, string $placeId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($placeId, $input): array {
            $place = $this->places->all($viewer->companyId)[$placeId] ?? null;
            if ($place === null || ! $viewer->seesMoneyOf($placeId, $place['kind'] === 'contract')) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->writesBudget($placeId)) {
                return ['status' => 'denied'];
            }
            $note = AccountingInput::has($input, ['lines', 'note', 'lastVersion']) ? AccountingInput::text($input['note'], 300) : false;
            if ($note === false || ! AccountingInput::has($input['lines'], AccountingSetup::PROJECT_LINES)) {
                return ['status' => 'invalid'];
            }
            $amounts = [];
            foreach (AccountingSetup::PROJECT_LINES as $line) {
                $one = $input['lines'][$line];
                if (! AccountingInput::has($one, ['budgetMinor', 'beforeMinor']) || ! AccountingInput::minor($one['budgetMinor']) || ! AccountingInput::minor($one['beforeMinor'])) {
                    return ['status' => 'invalid'];
                }
                $amounts[$line] = ['budget' => $one['budgetMinor'], 'before' => $one['beforeMinor']];
            }
            if (array_sum(array_column($amounts, 'budget')) < 1) {
                return ['status' => 'invalid'];
            }
            $last = DB::table('accounting_budgets')->where('company_id', $viewer->companyId)->where('place_id', $placeId)->orderByDesc('version_number')->first();
            if ((int) ($last->version_number ?? 0) !== $input['lastVersion']) {
                return ['status' => 'conflict'];
            }
            if ($last !== null && $last->state === 'waiting') {
                return ['status' => 'wrongState'];
            }
            $id = (string) Str::uuid();
            DB::table('accounting_budgets')->insert(['id' => $id, 'company_id' => $viewer->companyId, 'place_id' => $placeId, 'version_number' => $input['lastVersion'] + 1, 'state' => 'waiting',
                'amounts' => json_encode($amounts, JSON_THROW_ON_ERROR), 'note' => $note, 'written_by_account_id' => $viewer->accountId, 'created_at' => now(), 'updated_at' => now()]);
            $this->desk->record($viewer, 'budget', $id, 'sent');

            return AccountingDesk::saved($id, $input['lastVersion'] + 1);
        });
    }

    /**
     * approve | send-back.
     *
     * @return array<string,mixed>
     */
    public function decide(User $user, string $budgetId, string $step, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($budgetId, $step, $input): array {
            $budget = DB::table('accounting_budgets')->where('id', $budgetId)->where('company_id', $viewer->companyId)->first();
            $isContract = $budget !== null && $this->places->isContract((string) $budget->place_id);
            if ($budget === null || ! $viewer->seesMoneyOf((string) $budget->place_id, $isContract)) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->directs((string) $budget->place_id, $isContract)) {
                return ['status' => 'denied'];
            }
            $reason = AccountingInput::has($input, ['reason']) ? AccountingInput::text($input['reason'], 300) : false;
            if ($reason === false) {
                return ['status' => 'invalid'];
            }
            if ($budget->state !== 'waiting') {
                return ['status' => 'wrongState'];
            }
            if ($budget->written_by_account_id === $viewer->accountId) {
                return ['status' => 'ownRecord'];
            }
            if ($step === 'send-back' && $reason === null) {
                return ['status' => 'reasonNeeded'];
            }
            DB::table('accounting_budgets')->where('id', $budget->id)->update(['state' => $step === 'approve' ? 'approved' : 'sent-back', 'decision_reason' => $reason,
                'decided_by_account_id' => $viewer->accountId, 'decided_at' => now(), 'updated_at' => now()]);
            $this->desk->record($viewer, 'budget', (string) $budget->id, $step === 'approve' ? 'approved' : 'sent-back', $reason);

            return AccountingDesk::saved((string) $budget->id, (int) $budget->version_number);
        });
    }

    /**
     * @param  array<string,array<string,mixed>>  $places
     * @return array<string,array{budget:?object,last:?object,amounts:array<string,array{budget:int,before:int}>,spent:array<string,int>,contractValue:?int,work:?int}>
     */
    private function figures(string $companyId, array $places): array
    {
        $ids = array_keys($places);
        $spent = $this->entries->spent($companyId, $ids);
        $budgets = $ids === [] ? collect() : DB::table('accounting_budgets')->where('company_id', $companyId)->whereIn('place_id', $ids)->orderByDesc('version_number')->get()->groupBy('place_id');
        $work = $this->due->workDone($companyId, $ids);
        $figures = [];
        foreach ($places as $id => $place) {
            $versions = $budgets->get($id, collect());
            $budget = $versions->firstWhere('state', 'approved');
            $amounts = $budget === null ? [] : json_decode((string) $budget->amounts, true, flags: JSON_THROW_ON_ERROR);
            $lines = [];
            foreach (AccountingSetup::PROJECT_LINES as $line) {
                $lines[$line] = ($amounts[$line]['before'] ?? 0) + ($spent[$id][$line] ?? 0);
            }
            $figures[$id] = [
                'budget' => $budget, 'last' => $versions->first(), 'amounts' => $amounts, 'spent' => $lines,
                'contractValue' => $place['kind'] === 'contract' ? $this->places->contractValue($id) : $place['contractValueMinor'],
                // One certificate with unknown parts makes the total unknown; it is not shown as less work.
                'work' => $work[$id],
            ];
        }

        return $figures;
    }

    /**
     * @param  array<string,mixed>  $place
     * @param  array{budget:?object,last:?object,amounts:array<string,array{budget:int,before:int}>,spent:array<string,int>,contractValue:?int,work:?int}  $figure
     * @return array<string,mixed>
     */
    private function project(AccountingViewer $viewer, array $place, array $figure): array
    {
        $last = $figure['last'];
        $budget = $figure['budget'] === null ? null : array_sum(array_column($figure['amounts'], 'budget'));
        $spent = array_sum($figure['spent']);

        return [
            'placeId' => $place['id'], 'kind' => $place['kind'], 'label' => $place['label'], 'client' => $place['client'], 'number' => $place['number'],
            'contractValueMinor' => $figure['contractValue'], 'workMinor' => $figure['work'], 'budgetMinor' => $budget, 'spentMinor' => $spent,
            'soFarMinor' => $figure['work'] === null ? null : $figure['work'] - $spent,
            'expectedMinor' => $figure['contractValue'] === null || $budget === null ? null : $figure['contractValue'] - $budget,
            'workPercent' => self::percent($figure['work'], $figure['contractValue']), 'spentPercent' => self::percent($spent, $budget),
            'lines' => array_map(static fn (string $line): array => ['line' => $line, 'budgetMinor' => $figure['amounts'][$line]['budget'] ?? null, 'beforeMinor' => $figure['amounts'][$line]['before'] ?? 0,
                'spentMinor' => $figure['spent'][$line], 'percent' => self::percent($figure['spent'][$line], $figure['amounts'][$line]['budget'] ?? null)], AccountingSetup::PROJECT_LINES),
            'lastBudget' => $last === null ? null : ['id' => (string) $last->id, 'version' => (int) $last->version_number, 'state' => $last->state, 'note' => $last->note, 'reason' => $last->decision_reason,
                'lines' => json_decode((string) $last->amounts, true, flags: JSON_THROW_ON_ERROR)],
            'can' => ['writeBudget' => $viewer->writesBudget($place['id']) && ($last === null || $last->state !== 'waiting'),
                'decideBudget' => $last !== null && $last->state === 'waiting' && $viewer->directs($place['id'], $place['kind'] === 'contract') && $last->written_by_account_id !== $viewer->accountId],
        ];
    }

    /**
     * @param  array<string,mixed>  $place
     * @param  array{budget:?object,last:?object,amounts:array<string,array{budget:int,before:int}>,spent:array<string,int>,contractValue:?int,work:?int}  $figure
     * @return array{placeId:string,label:string,workPercent:?int,spentPercent:?int,lines:list<array{line:string,percent:?int}>}
     */
    private function share(array $place, array $figure): array
    {
        $budget = $figure['budget'] === null ? null : array_sum(array_column($figure['amounts'], 'budget'));

        return [
            'placeId' => $place['id'], 'label' => $place['label'], 'workPercent' => self::percent($figure['work'], $figure['contractValue']),
            'spentPercent' => self::percent(array_sum($figure['spent']), $budget),
            'lines' => array_map(static fn (string $line): array => ['line' => $line, 'percent' => self::percent($figure['spent'][$line], $figure['amounts'][$line]['budget'] ?? null)], AccountingSetup::PROJECT_LINES),
        ];
    }

    /** Whole percent, halves up. Null when there is nothing to compare with. */
    private static function percent(?int $part, ?int $whole): ?int
    {
        return $part === null || $whole === null || $whole < 1 ? null : (int) round($part / $whole * 100);
    }
}
