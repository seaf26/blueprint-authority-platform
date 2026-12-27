<?php

namespace App\Modules\Payments\Services;

use App\Modules\Payments\Contracts\AdvancePaymentReader;
use Illuminate\Support\Facades\DB;

/** The advance counts once its verified bank transfers add up to the amount the Owner approved (spec 363, section 6). */
final readonly class VerifiedAdvancePayment implements AdvancePaymentReader
{
    public function paidMinor(string $contractId): int
    {
        $advance = DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::ADVANCE)->first();
        if ($advance === null) {
            return 0;
        }
        $transferred = (int) DB::table('payment_contract_transfers')->where('payable_id', $advance->id)->sum('amount_minor');

        return $transferred >= (int) $advance->amount_minor ? (int) $advance->base_minor : 0;
    }
}
