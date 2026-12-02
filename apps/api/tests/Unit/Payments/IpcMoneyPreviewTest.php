<?php

namespace Tests\Unit\Payments;

use App\Modules\Payments\Services\IpcMoneyPreview;
use App\Support\Money;
use PHPUnit\Framework\TestCase;

final class IpcMoneyPreviewTest extends TestCase
{
    public function test_line_amounts_round_half_up_to_whole_minor_units(): void
    {
        self::assertSame(129623, Money::lineAmountMinor('10.5', 12345));
        self::assertSame(1, Money::lineAmountMinor('0.5', 1));
        self::assertSame(0, Money::lineAmountMinor('0.4', 1));
        self::assertSame(100000, Money::lineAmountMinor('2', 50000));
        self::assertSame(1235, Money::lineAmountMinor('123.456789012', 10));
    }

    public function test_payment_is_due_the_contract_payment_period_after_certification(): void
    {
        self::assertSame('2026-12-31', IpcMoneyPreview::dueDate('2026-12-01 10:00:00', 30));
        self::assertSame('2026-12-01', IpcMoneyPreview::dueDate('2026-12-01T23:30:00+00:00', 0));
        self::assertSame('2027-01-15', IpcMoneyPreview::dueDate('2026-12-16 08:00:00', 30));
        self::assertNull(IpcMoneyPreview::dueDate(null, 30));
        self::assertNull(IpcMoneyPreview::dueDate('2026-12-01 10:00:00', null));
    }

    public function test_basis_point_shares_round_half_up(): void
    {
        self::assertSame(11481, Money::basisPointShareMinor(229623, 500));
        self::assertSame(1, Money::basisPointShareMinor(5, 1000));
        self::assertSame(0, Money::basisPointShareMinor(100, 0));
        self::assertSame(100, Money::basisPointShareMinor(100, 10000));
    }

    public function test_gross_retention_and_net_add_up_and_incomplete_pricing_is_flagged(): void
    {
        $result = IpcMoneyPreview::calculate([
            ['work_item_id' => 'a', 'quantity' => '10.5', 'unit_rate_minor' => 12345],
            ['work_item_id' => 'b', 'quantity' => '2', 'unit_rate_minor' => 50000],
        ], 'EGP', 500);

        self::assertSame(229623, $result['gross_minor']);
        self::assertSame(11481, $result['retention_minor']);
        self::assertSame(218142, $result['net_minor']);
        self::assertSame($result['gross_minor'], $result['retention_minor'] + $result['net_minor']);
        self::assertTrue($result['complete']);

        $partial = IpcMoneyPreview::calculate([
            ['work_item_id' => 'a', 'quantity' => '1', 'unit_rate_minor' => 100],
            ['work_item_id' => 'b', 'quantity' => '1', 'unit_rate_minor' => null],
        ], 'EGP', 0);
        self::assertFalse($partial['complete']);
        self::assertSame(100, $partial['gross_minor']);
        self::assertNull($partial['lines'][1]['amount_minor']);
        self::assertFalse(IpcMoneyPreview::calculate([], 'EGP', 0)['complete']);
        self::assertFalse(IpcMoneyPreview::calculate([['work_item_id' => 'a', 'quantity' => '1', 'unit_rate_minor' => 1]], null, 0)['complete']);
    }
}
