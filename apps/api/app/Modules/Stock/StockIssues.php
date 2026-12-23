<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Part 3 of spec 366: giving material out of a site store to a BOQ item. Asked -> handed over -> confirmed. The
 * phone makes the record's id and the hand-over's command id, so sending the same thing again changes nothing.
 */
final readonly class StockIssues
{
    /** States in which the material has left the store. */
    public const GIVEN = ['handed-over', 'confirmed', 'questioned'];

    public function __construct(private StockAccess $access, private StockLedger $ledger) {}

    /**
     * A request from the site (mode "ask"), or the Storekeeper handing over without one (mode "give").
     *
     * @return array<string,mixed>
     */
    public function create(User $user, string $storeId, mixed $input): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $input): array {
            $store = $this->ledger->lockStore($storeId, $viewer->companyId);
            if ($store === null || ! $viewer->sees($store)) {
                return ['status' => 'inaccessible'];
            }
            if (! StockInput::has($input, ['id', 'mode', 'materialId', 'workItemId', 'workArea', 'quantity', 'reason', 'savedOnSiteAt'])
                || ! in_array($input['mode'], ['ask', 'give'], true) || ! StockInput::uuid($input['id'])) {
                return ['status' => 'invalid'];
            }
            $give = $input['mode'] === 'give';
            if ($give ? ! $viewer->keeps($store) : ! $viewer->asks($store)) {
                return ['status' => 'denied'];
            }
            $known = DB::table('stock_issues')->where('id', $input['id'])->first();
            if ($known !== null) {
                return $this->replay($known, $store, ($give ? $known->handed_by_account_id : $known->asked_by_account_id) === $viewer->accountId);
            }
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            $checked = $savedAt === false ? ['status' => 'invalid'] : $this->checked($store, $input, $savedAt !== null);
            if ($checked['status'] !== 'ok') {
                return $checked;
            }

            return $this->record($store, $viewer, $input['id'], $checked, $give, $savedAt);
        });
    }

    /**
     * Also used by a delivery that goes straight to the work. The caller holds the store lock and checked the values.
     *
     * @param  array<string,mixed>  $checked
     * @return array<string,mixed>
     */
    public function record(object $store, StockViewer $viewer, string $id, array $checked, bool $give, ?Carbon $savedAt): array
    {
        $now = now();
        if ($give && ! $this->ledger->move($store, $checked['materialId'], 'issue', -$checked['quantity'], $id, $viewer->accountId, belowZero: $savedAt !== null)) {
            return $this->notEnough($store, $checked['materialId']);
        }
        // Someone who keeps the store and is its Site Engineer is asker and giver in one: only the Site Manager confirms.
        $asker = ! $give || ($viewer->isEngineer($store) && ! $viewer->isSiteManager($store));
        $quantity = StockQuantity::decimal($checked['quantity']);
        DB::table('stock_issues')->insert([
            'id' => $id, 'company_id' => $store->company_id, 'store_id' => $store->id, 'contract_id' => $store->contract_id,
            'material_id' => $checked['materialId'], 'work_item_id' => $checked['workItemId'], 'item_code' => $checked['itemCode'],
            'work_area' => $checked['workArea'], 'issue_number' => (int) DB::table('stock_issues')->where('store_id', $store->id)->max('issue_number') + 1,
            'state' => $give ? 'handed-over' : 'asked', 'asked_quantity' => $give ? null : $quantity, 'quantity' => $give ? $quantity : null,
            'over_plan' => $checked['overPlan'], 'over_plan_reason' => $checked['reason'],
            'asked_by_account_id' => $asker ? $viewer->accountId : null, 'asked_at' => $asker ? $now : null,
            'handed_by_account_id' => $give ? $viewer->accountId : null, 'handed_at' => $give ? $now : null,
            'saved_on_site_at' => $savedAt, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => 1]];
    }

    /** @return array<string,mixed> */
    public function handOver(User $user, string $issueId, mixed $input): array
    {
        return $this->change($user, $issueId, function (object $issue, object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->keeps($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['commandId', 'recordVersion', 'quantity', 'reason', 'savedOnSiteAt']) || ! StockInput::uuid($input['commandId'])) {
                return ['status' => 'invalid'];
            }
            if ($issue->hand_over_command_id === $input['commandId']) {
                return ['status' => 'same'];
            }
            $savedAt = StockInput::savedAt($input['savedOnSiteAt']);
            if ($savedAt === false) {
                return ['status' => 'invalid'];
            }
            if ($issue->state !== 'asked') {
                return ['status' => 'wrongState'];
            }
            if ((int) $issue->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            $checked = $this->checked($store, [
                'materialId' => $issue->material_id, 'workItemId' => $issue->work_item_id, 'workArea' => $issue->work_area,
                'quantity' => $input['quantity'], 'reason' => $input['reason'] ?? $issue->over_plan_reason,
            ], $savedAt !== null);
            if ($checked['status'] !== 'ok') {
                return $checked;
            }
            if (! $this->ledger->move($store, $issue->material_id, 'issue', -$checked['quantity'], $issue->id, $viewer->accountId, belowZero: $savedAt !== null)) {
                return $this->notEnough($store, $issue->material_id);
            }

            return ['status' => 'ok', 'values' => [
                'state' => 'handed-over', 'quantity' => StockQuantity::decimal($checked['quantity']), 'over_plan' => $checked['overPlan'],
                'over_plan_reason' => $checked['reason'], 'handed_by_account_id' => $viewer->accountId, 'handed_at' => now(),
                'hand_over_command_id' => $input['commandId'], 'saved_on_site_at' => $savedAt ?? $issue->saved_on_site_at,
            ]];
        });
    }

    /**
     * "I received it", or "I did not receive it" with a reason.
     *
     * @return array<string,mixed>
     */
    public function confirm(User $user, string $issueId, mixed $input): array
    {
        return $this->change($user, $issueId, function (object $issue, object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->asks($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['received', 'recordVersion', 'reason']) || ! is_bool($input['received'])) {
                return ['status' => 'invalid'];
            }
            $reason = StockInput::text($input['reason'], 300);
            if ($reason === false || $input['received'] === is_string($reason)) {
                return ['status' => 'invalid'];
            }
            $state = $input['received'] ? 'confirmed' : 'questioned';
            if ($issue->state === $state && $issue->confirmed_by_account_id === $viewer->accountId) {
                return ['status' => 'same'];
            }
            if ($issue->state !== 'handed-over') {
                return ['status' => 'wrongState'];
            }
            if (! $viewer->confirms($store, $issue)) {
                return ['status' => 'samePerson'];
            }
            if ((int) $issue->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }

            return ['status' => 'ok', 'values' => ['state' => $state, 'question_reason' => $reason,
                'confirmed_by_account_id' => $viewer->accountId, 'confirmed_at' => now()]];
        });
    }

    /** @return array<string,mixed> */
    public function cancel(User $user, string $issueId, mixed $input): array
    {
        return $this->change($user, $issueId, function (object $issue, object $store, StockViewer $viewer) use ($input): array {
            if ($issue->asked_by_account_id !== $viewer->accountId && ! $viewer->keeps($store) && ! $viewer->isSiteManager($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            if ($issue->state !== 'asked') {
                return ['status' => 'wrongState'];
            }

            return (int) $issue->record_version !== $input['recordVersion'] ? ['status' => 'conflict'] : ['status' => 'ok', 'values' => ['state' => 'cancelled']];
        });
    }

    /**
     * Puts a wrong hand-over right: a second movement brings the quantity back. Once the site confirmed it, only the
     * Site Manager may.
     *
     * @return array<string,mixed>
     */
    public function takeBack(User $user, string $issueId, mixed $input): array
    {
        return $this->change($user, $issueId, function (object $issue, object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->isSiteManager($store) && ($issue->state === 'confirmed' || ! $viewer->keeps($store))) {
                return ['status' => 'denied'];
            }
            $reason = StockInput::has($input, ['recordVersion', 'reason']) ? StockInput::text($input['reason'], 300) : null;
            if (! is_string($reason)) {
                return ['status' => 'invalid'];
            }
            // Material that came straight from the truck to the work: take back the delivery, which returns both.
            if (! in_array($issue->state, self::GIVEN, true) || DB::table('stock_receipts')->where('direct_issue_id', $issue->id)->exists()) {
                return ['status' => 'wrongState'];
            }
            if ((int) $issue->record_version !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            $this->ledger->move($store, $issue->material_id, 'take-back', StockQuantity::stored($issue->quantity), $issue->id, $viewer->accountId, $reason);

            return ['status' => 'ok', 'values' => ['state' => 'taken-back', 'taken_back_reason' => $reason]];
        });
    }

    /**
     * Checks what is given out, and whether it goes over the plan. Over the plan needs a reason; work already saved on
     * a phone with no signal is let in without one and still marked, so the Site Manager is told.
     *
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    public function checked(object $store, array $input, bool $savedOffline): array
    {
        $quantity = StockQuantity::parse($input['quantity']);
        $area = StockInput::text($input['workArea'], 160);
        $reason = StockInput::text($input['reason'], 300);
        if ($store->contract_id === null || ! $store->is_active || $quantity === null || $quantity === 0 || $area === false || $reason === false
            || ! StockInput::uuid($input['workItemId']) || ! StockInput::uuid($input['materialId'])
            || ! DB::table('stock_materials')->where('id', $input['materialId'])->where('company_id', $store->company_id)->where('is_active', true)->exists()) {
            return ['status' => 'invalid'];
        }
        $code = DB::table('contract_work_items')->where('id', $input['workItemId'])->where('contract_id', $store->contract_id)->value('item_code');
        if ($code === null) {
            return ['status' => 'invalid'];
        }
        $planned = DB::table('stock_plans')->where('contract_id', $store->contract_id)->where('item_code', $code)->where('material_id', $input['materialId'])->value('quantity');
        $given = StockQuantity::stored(DB::table('stock_issues')->where('contract_id', $store->contract_id)->where('item_code', $code)
            ->where('material_id', $input['materialId'])->whereIn('state', self::GIVEN)->sum('quantity'));
        $over = $planned !== null && $given + $quantity > StockQuantity::stored($planned);
        if ($over && $reason === null && ! $savedOffline) {
            return ['status' => 'reasonNeeded', 'details' => ['planned' => StockQuantity::number($planned), 'given' => $given / 1000]];
        }

        return ['status' => 'ok', 'materialId' => $input['materialId'], 'workItemId' => $input['workItemId'], 'itemCode' => (string) $code,
            'workArea' => $area, 'quantity' => $quantity, 'overPlan' => $over, 'reason' => $over ? $reason : null];
    }

    /** @return array<string,mixed> */
    private function notEnough(object $store, string $materialId): array
    {
        return ['status' => 'notEnough', 'details' => ['inStore' => $this->ledger->balance($store, $materialId) / 1000]];
    }

    /** @return array<string,mixed> */
    private function replay(object $known, object $store, bool $samePerson): array
    {
        return $samePerson && $known->store_id === $store->id
            ? ['status' => 'saved', 'result' => ['id' => $known->id, 'recordVersion' => (int) $known->record_version]]
            : ['status' => 'conflict'];
    }

    /**
     * @param  callable(object,object,StockViewer):array<string,mixed>  $decide
     * @return array<string,mixed>
     */
    private function change(User $user, string $issueId, callable $decide): array
    {
        $viewer = $this->access->viewer($user);
        $storeId = $viewer === null ? null : DB::table('stock_issues')->where('id', $issueId)->where('company_id', $viewer->companyId)->value('store_id');
        if ($viewer === null || $storeId === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $storeId, $issueId, $decide): array {
            $store = $this->ledger->lockStore((string) $storeId, $viewer->companyId);
            if ($store === null || ! $viewer->sees($store)) {
                return ['status' => 'inaccessible'];
            }
            $issue = DB::table('stock_issues')->where('id', $issueId)->lockForUpdate()->first();
            $outcome = $decide($issue, $store, $viewer);
            $version = (int) $issue->record_version;
            if ($outcome['status'] === 'ok') {
                DB::table('stock_issues')->where('id', $issueId)->update($outcome['values'] + ['record_version' => ++$version, 'updated_at' => now()]);
            } elseif ($outcome['status'] !== 'same') {
                return $outcome;
            }

            return ['status' => 'saved', 'result' => ['id' => $issueId, 'recordVersion' => $version]];
        });
    }
}
