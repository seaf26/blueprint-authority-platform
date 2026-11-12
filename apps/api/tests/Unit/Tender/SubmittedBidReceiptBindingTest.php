<?php

namespace Tests\Unit\Tender;

use App\Modules\Tender\Services\SubmittedBidReceiptBinding;
use PHPUnit\Framework\TestCase;

final class SubmittedBidReceiptBindingTest extends TestCase
{
    public function test_receipt_is_bound_to_its_tender_company_actor_and_package_version(): void
    {
        $bid = [
            'tender_package_id' => 'tender-a',
            'project_id' => 'project-a',
            'company_id' => 'company-contractor',
            'submitted_by_customer_account_id' => 'account-estimator',
            'financial_envelope_id' => 'envelope-opaque-id',
            'business_version' => 1,
            'record_version' => 1,
            'package_business_version' => 3,
            'server_received_at' => '2026-11-10T09:00:00Z',
        ];
        $package = ['project_id' => 'project-a'];
        $input = ['financial_envelope_id' => 'envelope-opaque-id', 'package_version' => 3];

        self::assertTrue(SubmittedBidReceiptBinding::matches(
            $bid, $package, 'tender-a', 'account-estimator', 'company-contractor', $input,
        ));
        self::assertFalse(SubmittedBidReceiptBinding::matches(
            [...$bid, 'package_business_version' => 2], $package, 'tender-a', 'account-estimator', 'company-contractor', $input,
        ));
        self::assertFalse(SubmittedBidReceiptBinding::matches(
            [...$bid, 'financial_envelope_id' => 'another-envelope'], $package, 'tender-a', 'account-estimator', 'company-contractor', $input,
        ));
    }
}
