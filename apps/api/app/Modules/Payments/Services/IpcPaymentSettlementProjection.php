<?php

namespace App\Modules\Payments\Services;

use DomainException;

final class IpcPaymentSettlementProjection
{
    /** @return array{status:string,paymentStatus:string,approvedPayableMinor:?int,verifiedPaidMinor:int,balanceDueMinor:?int,dueDate:null,paymentAvailability:array<string,string>} */
    public static function from(?int $approvedPayableMinor, int $verifiedPaidMinor): array
    {
        if ($verifiedPaidMinor < 0 || ($approvedPayableMinor === null && $verifiedPaidMinor > 0)
            || ($approvedPayableMinor !== null && ($approvedPayableMinor <= 0 || $verifiedPaidMinor > $approvedPayableMinor))) {
            throw new DomainException('Verified installment totals must fit the exact approved payable source.');
        }
        if ($approvedPayableMinor === null) {
            return [
                'status' => 'OwnerApproved', 'paymentStatus' => 'Unpaid', 'approvedPayableMinor' => null,
                'verifiedPaidMinor' => $verifiedPaidMinor, 'balanceDueMinor' => null, 'dueDate' => null,
                'paymentAvailability' => ['status' => 'Unavailable', 'missingSource' => 'An exact Owner-approved payable amount and its immutable evidence source are required before installment verification is available.'],
            ];
        }
        $balance = $approvedPayableMinor - $verifiedPaidMinor;
        $paymentStatus = $balance === 0 ? 'Paid' : ($verifiedPaidMinor > 0 ? 'PartiallyPaid' : 'Unpaid');

        return [
            'status' => $paymentStatus === 'Unpaid' ? 'OwnerApproved' : $paymentStatus,
            'paymentStatus' => $paymentStatus,
            'approvedPayableMinor' => $approvedPayableMinor,
            'verifiedPaidMinor' => $verifiedPaidMinor,
            'balanceDueMinor' => $balance,
            'dueDate' => null,
            'paymentAvailability' => ['status' => 'Available'],
        ];
    }

    public static function acceptsInstallment(int $approvedPayableMinor, int $verifiedPaidMinor, int $installmentMinor): bool
    {
        return $approvedPayableMinor > 0 && $verifiedPaidMinor >= 0 && $verifiedPaidMinor <= $approvedPayableMinor
            && $installmentMinor > 0 && $installmentMinor <= $approvedPayableMinor - $verifiedPaidMinor;
    }
}
