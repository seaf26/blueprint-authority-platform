<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\Payments\Services\ReadIpcPaymentPosition;
use Tests\TestCase;

final class ReadIpcPaymentPositionEventIdTest extends TestCase
{
    public function test_payment_position_exposes_event_id_separately_from_verified_transfer_id(): void
    {
        $account = new CustomerAccount(['id' => 'account-contractor', 'company_id' => 'company-contractor']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->method('customerAccountFor')->willReturn($account);

        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(
            new CompletedSiteHandoverSnapshot('handover-1', 'handover-revision-1', 1, 1, []),
        );

        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('paymentPositionForClaim')->with('claim-1')->willReturn((object) [
            'claim_id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1',
            'contract_business_version' => 1, 'business_version' => 2, 'state' => 'submitted',
            'submitted_by_customer_account_id' => 'account-submitter',
            'instruction_id' => 'instruction-1', 'record_version' => 4, 'payable_id' => 'payable-1', 'payable_currency' => 'EGP',
            'evidence_file_version_id' => 'file-version-payable',
            'owner_customer_account_id' => 'account-owner-approver', 'qs_customer_account_id' => 'account-qs',
            're_customer_account_id' => 'account-re', 'payable_business_version' => 2, 'amount_minor' => 10000, 'due_clock_origin' => null,
        ]);
        $ledger->method('installmentsForClaim')->with('claim-1', 2)->willReturn([(object) [
            'id' => 'installment-1', 'event_id' => 'event-1', 'verified_transfer_id' => 'transfer-1',
            'transfer_reference' => 'transfer.001', 'amount_minor' => 4000, 'currency' => 'EGP',
            'transferred_at' => '2026-11-11T10:00:00+02:00', 'verified_at' => '2026-11-11T10:05:00+02:00',
            'evidence_file_version_ids' => '["file-version-1"]', 'verifying_customer_account_id' => 'account-finance-verifier',
        ]]);
        $ledger->method('receiptsForClaim')->with('claim-1', 2)->willReturn([]);

        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $read = new ReadIpcPaymentPosition($authority, $access, $contracts, $ledger);

        $result = $read->execute(new User, 'contract-1', 'claim-1');

        self::assertSame('ready', $result['status']);
        self::assertSame(4, $result['data']['recordVersion']);
        self::assertSame('event-1', $result['data']['installments'][0]['eventId']);
        self::assertFalse($result['data']['canVerifyInstallment']);
        self::assertTrue($result['data']['installments'][0]['canConfirmReceipt']);
        self::assertSame('transfer-1', $result['data']['installments'][0]['verifiedTransferId']);
        self::assertNull($result['data']['approvedPayableEvidenceFileVersionId']);
        self::assertNotSame($result['data']['installments'][0]['eventId'], $result['data']['installments'][0]['verifiedTransferId']);
    }
}
