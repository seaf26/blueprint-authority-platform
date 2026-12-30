<?php

namespace App\Modules\Stock;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Spec 381: the Site Manager or the Contractor Director asks the Site Engineer why more was used than planned. */
final readonly class StockUseQuestions
{
    public function __construct(private StockSteps $steps, private StockLedger $ledger, private StockPlanReader $plans) {}

    /** @return array<string,mixed> */
    public function ask(User $user, string $storeId, mixed $input): array
    {
        return $this->steps->create($user, $storeId, function (object $store, StockViewer $viewer) use ($input): array {
            if (! $viewer->plans($store)) {
                return ['status' => 'denied'];
            }
            if (! StockInput::has($input, ['id', 'workItemId', 'materialId']) || ! StockInput::uuid($input['id']) || ! StockInput::uuid($input['materialId'])) {
                return ['status' => 'invalid'];
            }
            $known = DB::table('stock_use_questions')->where('id', $input['id'])->first();
            if ($known !== null) {
                return StockSteps::replay($known, $known->store_id === $store->id && $known->asked_by_account_id === $viewer->accountId);
            }
            $code = $this->ledger->itemCode($store, $input['workItemId']);
            if ($code === null || ! $store->is_active) {
                return ['status' => 'invalid'];
            }
            $open = $this->plans->notExplained((string) $store->contract_id, $viewer->companyId, $code, $input['materialId']);
            if ($open === null || $open === 0) {
                return ['status' => 'nothingToAsk'];
            }
            if (DB::table('stock_use_questions')->where('store_id', $store->id)->where('item_code', $code)->where('material_id', $input['materialId'])->where('state', 'asked')->exists()) {
                return ['status' => 'questionOpen'];
            }
            $now = now();
            DB::table('stock_use_questions')->insert(['id' => $input['id'], 'company_id' => $store->company_id, 'store_id' => $store->id, 'contract_id' => $store->contract_id, 'item_code' => $code,
                'material_id' => $input['materialId'], 'question_number' => (int) DB::table('stock_use_questions')->where('store_id', $store->id)->max('question_number') + 1, 'state' => 'asked',
                'not_explained' => StockQuantity::decimal($open), 'asked_by_account_id' => $viewer->accountId, 'asked_at' => $now, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now]);

            return StockSteps::saved($input['id'], 1);
        });
    }

    /** @return array<string,mixed> */
    public function answer(User $user, string $questionId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_use_questions', $questionId, function (object $question, StockViewer $viewer, array $stores) use ($input): array {
            if (! $viewer->isEngineer($stores[$question->store_id])) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion', 'answer'], $question, ['asked']);
            $answer = $refused === 'invalid' ? null : StockInput::text($input['answer'], 300);

            return $refused !== null || ! is_string($answer) ? ['status' => $refused ?? 'invalid']
                : ['status' => 'ok', 'values' => ['state' => 'answered', 'answer' => $answer, 'answered_by_account_id' => $viewer->accountId, 'answered_at' => now()]];
        });
    }

    /** @return array<string,mixed> */
    public function withdraw(User $user, string $questionId, mixed $input): array
    {
        return $this->steps->change($user, 'stock_use_questions', $questionId, function (object $question, StockViewer $viewer, array $stores) use ($input): array {
            if (! $viewer->plans($stores[$question->store_id])) {
                return ['status' => 'denied'];
            }
            $refused = StockSteps::refused($input, ['recordVersion'], $question, ['asked']);

            return $refused !== null ? ['status' => $refused] : ['status' => 'ok', 'values' => ['state' => 'withdrawn']];
        });
    }
}
