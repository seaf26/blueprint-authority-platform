<?php

namespace App\Modules\Payments\Contracts;

/** How much of a contract's advance has been paid and verified (spec 363, section 6). */
interface AdvancePaymentReader
{
    /** The advance itself, without its VAT and deductions, in minor units. 0 until it is paid in full. */
    public function paidMinor(string $contractId): int;
}
