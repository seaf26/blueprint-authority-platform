<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Part 5 of Purchasing (spec 364): a person chooses one offer, and a Director approves the money when it is above the
 * Buyer's limit. The only approval of money, and never of one's own choice.
 */
final readonly class PriceChoices
{
    public function __construct(private PriceRequestStore $store) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function choose(User $user, string $contractId, string $priceRequestId, string $askId, mixed $notLowestReason, mixed $fewSuppliersReason, int $version): array
    {
        $notLowestReason = PurchasingText::clean($notLowestReason, 1000, false, true);
        $fewSuppliersReason = PurchasingText::clean($fewSuppliersReason, 1000, false, true);

        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($askId, $notLowestReason, $fewSuppliersReason): array {
            if ($row->status !== 'asking') {
                return ['status' => 'denied'];
            }
            $totals = $this->store->totals((string) $row->id);
            // No total: the supplier has not answered, will not offer, or left a material without a price.
            if ($notLowestReason === false || $fewSuppliersReason === false || ! isset($totals[$askId])) {
                return ['status' => 'invalid'];
            }
            $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
            $limit = ($rules->buyer_limit_minor ?? null) === null ? null : (int) $rules->buyer_limit_minor;
            $before = (int) DB::table('purchasing_price_requests')->where('material_request_id', $row->material_request_id)->where('status', 'chosen')->sum('chosen_total_minor');
            $above = $limit === null || $before + $totals[$askId] > $limit;
            $lowest = min($totals);
            $few = $above && DB::table('purchasing_price_asks')->where('price_request_id', $row->id)->count() < (int) ($rules->suppliers_to_ask ?? SupplierBook::DEFAULT_SUPPLIERS_TO_ASK);
            if ($totals[$askId] > $lowest && $notLowestReason === null) {
                return ['status' => 'not-lowest-reason'];
            }
            if ($few && $fewSuppliersReason === null) {
                return ['status' => 'few-suppliers-reason'];
            }

            return ['update' => [
                'status' => $above ? 'waiting-director' : 'chosen', 'chosen_ask_id' => $askId, 'chosen_total_minor' => $totals[$askId], 'lowest_total_minor' => $lowest,
                'buyer_limit_minor' => $limit, 'not_lowest_reason' => $totals[$askId] > $lowest ? $notLowestReason : null, 'few_suppliers_reason' => $few ? $fewSuppliersReason : null,
                'chosen_by_customer_account_id' => $member['accountId'], 'chosen_at' => now(),
                'decision' => null, 'decided_by_customer_account_id' => null, 'decided_at' => null, 'decision_note' => null,
            ], 'action' => $above ? 'chosen-for-approval' : 'chosen', 'details' => [
                'suppliers' => [(string) $this->store->ask($row, $askId)?->supplier_name], 'totalMinor' => $totals[$askId], 'lowestMinor' => $lowest, 'limitMinor' => $limit, 'chosenBeforeMinor' => $before,
            ]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function decide(User $user, string $contractId, string $priceRequestId, string $decision, mixed $note, int $version): array
    {
        $note = PurchasingText::clean($note, 1000, $decision === 'send-back', true);

        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($decision, $note): array {
            if ($row->status !== 'waiting-director' || ! in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true)) {
                return ['status' => 'denied'];
            }
            if ($row->chosen_by_customer_account_id === $member['accountId']) {
                return ['status' => 'own-choice'];
            }
            if ($note === false) {
                return ['status' => 'invalid'];
            }
            $decided = ['decided_by_customer_account_id' => $member['accountId'], 'decided_at' => now(), 'decision_note' => $note];
            $details = ['note' => $note, 'suppliers' => [(string) $this->store->ask($row, (string) $row->chosen_ask_id)?->supplier_name], 'totalMinor' => (int) $row->chosen_total_minor];

            return $decision === 'approve'
                ? ['update' => ['status' => 'chosen', 'decision' => 'approved'] + $decided, 'action' => 'approved', 'details' => $details]
                // Open for prices again. Who chose stays, so the bell knows whom to tell.
                : ['update' => [
                    'status' => 'asking', 'decision' => 'sent-back', 'chosen_ask_id' => null, 'chosen_total_minor' => null, 'lowest_total_minor' => null,
                    'buyer_limit_minor' => null, 'not_lowest_reason' => null, 'few_suppliers_reason' => null,
                ] + $decided, 'action' => 'sent-back', 'details' => $details];
        });
    }
}
