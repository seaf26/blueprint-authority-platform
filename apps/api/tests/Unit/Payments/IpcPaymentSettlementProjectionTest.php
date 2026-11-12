<?php

namespace Tests\Unit\Payments;

use App\Modules\Payments\Services\IpcPaymentSettlementProjection;
use DomainException;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class IpcPaymentSettlementProjectionTest extends TestCase
{
    #[Test]
    public function an_unset_approved_payable_keeps_payment_unavailable_and_due_date_null(): void
    {
        $projection = IpcPaymentSettlementProjection::from(null, 0);

        self::assertSame('OwnerApproved', $projection['status']);
        self::assertSame('Unpaid', $projection['paymentStatus']);
        self::assertNull($projection['balanceDueMinor']);
        self::assertNull($projection['dueDate']);
        self::assertSame('Unavailable', $projection['paymentAvailability']['status']);
    }

    #[Test]
    public function partial_payment_requires_a_verified_installment_and_retains_the_exact_balance(): void
    {
        $projection = IpcPaymentSettlementProjection::from(10000, 4000);

        self::assertSame('PartiallyPaid', $projection['status']);
        self::assertSame('PartiallyPaid', $projection['paymentStatus']);
        self::assertSame(4000, $projection['verifiedPaidMinor']);
        self::assertSame(6000, $projection['balanceDueMinor']);
    }

    #[Test]
    public function paid_requires_exact_full_verified_settlement_and_no_balance(): void
    {
        $projection = IpcPaymentSettlementProjection::from(10000, 10000);

        self::assertSame('Paid', $projection['status']);
        self::assertSame('Paid', $projection['paymentStatus']);
        self::assertSame(0, $projection['balanceDueMinor']);
    }

    #[Test]
    public function unpaid_owner_approval_does_not_create_a_paid_projection(): void
    {
        self::assertSame('OwnerApproved', IpcPaymentSettlementProjection::from(10000, 0)['status']);
    }

    #[Test]
    public function transfer_amount_above_the_remaining_balance_is_rejected(): void
    {
        self::assertFalse(IpcPaymentSettlementProjection::acceptsInstallment(10000, 4000, 6001));
        self::assertTrue(IpcPaymentSettlementProjection::acceptsInstallment(10000, 4000, 6000));
    }

    #[Test]
    public function corrupted_overpayment_totals_fail_closed(): void
    {
        $this->expectException(DomainException::class);
        IpcPaymentSettlementProjection::from(10000, 10001);
    }
}
