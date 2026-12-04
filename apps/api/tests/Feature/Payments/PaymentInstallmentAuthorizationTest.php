<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\Payments\Services\RecordIpcPaymentInstallment;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class PaymentInstallmentAuthorizationTest extends TestCase
{
    public function test_verification_requires_the_explicit_exact_contract_finance_permission(): void
    {
        $account = new CustomerAccount(['id' => 'account-finance', 'company_id' => 'company-owner']);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $claim = (object) ['id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1, 'business_version' => 2, 'record_version' => 4, 'state' => 'submitted'];
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::exactly(2))->method('customerAccountFor')->willReturn($account);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSiteForUpdate')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'handover-revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn($claim);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->expects(self::once())->method('allows')->with(self::callback(static function (ScopedAccessRequest $request): bool {
            return $request->permissionId === 'payment.installment.verify'
                && $request->scope->contractId === 'contract-1'
                && $request->scope->projectId === 'project-1'
                && $request->allowedRoleIds === ['owner-finance']
                && $request->phase === 'Payment'
                && $request->recordState === 'OwnerApproved';
        }))->willReturn(false);
        DB::shouldReceive('transaction')->once()->andReturnUsing(static fn (callable $callback): mixed => $callback());

        $service = new RecordIpcPaymentInstallment($authority, $access, $contracts, $claims, $ledger, $this->createMock(FileVersionRepository::class));
        $result = $service->execute(new User, [
            'command_id' => 'command-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1', 'expected_business_version' => 2,
            'expected_concurrency_version' => 4, 'retry_key' => 'transfer.001', 'verified_transfer_id' => '40000000-0000-4000-8000-000000000001', 'transfer_reference' => 'transfer.001',
            'amount_minor' => 4000, 'currency' => 'EGP', 'transferred_at' => '2026-11-11T12:00:00+02:00', 'evidence_file_version_ids' => ['file-version-1'],
        ]);

        self::assertSame('denied', $result['status']);
    }

    public function test_exact_installment_replay_returns_its_stored_partial_result_after_later_settlement(): void
    {
        $account = new CustomerAccount(['id' => 'account-finance', 'company_id' => 'company-owner']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::exactly(2))->method('customerAccountFor')->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSiteForUpdate')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(
            new CompletedSiteHandoverSnapshot('handover-1', 'handover-revision-1', 1, 1, []),
        );

        $claim = (object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1',
            'contract_business_version' => 1, 'business_version' => 2, 'record_version' => 4, 'state' => 'submitted',
            'submitted_by_customer_account_id' => 'account-contractor',
        ];
        $instruction = (object) [
            'id' => 'instruction-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1',
            'target_business_version' => 2, 'target_concurrency_version' => 4,
            'owner_customer_account_id' => 'account-owner-approver',
        ];
        $qs = (object) [
            'id' => 'qs-decision-1', 'contract_id' => 'contract-1', 'target_business_version' => 2,
            'target_concurrency_version' => 4, 'qs_customer_account_id' => 'account-qs',
        ];
        $re = (object) [
            'contract_id' => 'contract-1', 'qs_decision_id' => 'qs-decision-1', 'target_business_version' => 2,
            'target_concurrency_version' => 4, 're_customer_account_id' => 'account-re',
        ];
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn($claim);
        $claims->method('ownerInstructionForClaimForUpdate')->with('claim-1')->willReturn($instruction);
        $claims->method('qsDecisionForClaimForUpdate')->with('claim-1')->willReturn($qs);
        $claims->method('reCertificationForClaimForUpdate')->with('claim-1')->willReturn($re);

        $input = [
            'command_id' => 'command-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1', 'expected_business_version' => 2,
            'expected_concurrency_version' => 4, 'retry_key' => 'transfer.001',
            'verified_transfer_id' => '40000000-0000-4000-8000-000000000001', 'transfer_reference' => 'transfer.001',
            'amount_minor' => 4000, 'currency' => 'EGP', 'transferred_at' => '2026-11-11T12:00:00+02:00',
            'evidence_file_version_ids' => ['file-version-1'],
        ];
        $fingerprint = hash('sha256', json_encode([
            'actorId' => $account->id, 'claimId' => $input['claim_id'], 'businessVersion' => $input['expected_business_version'],
            'concurrencyVersion' => $input['expected_concurrency_version'], 'retryKey' => $input['retry_key'],
            'transferReference' => $input['transfer_reference'], 'amountMinor' => $input['amount_minor'], 'currency' => $input['currency'],
            'verifiedTransferId' => $input['verified_transfer_id'], 'transferredAt' => $input['transferred_at'],
            'evidenceFileVersionIds' => $input['evidence_file_version_ids'],
        ], JSON_THROW_ON_ERROR));
        $installment = (object) [
            'id' => 'installment-1', 'claim_id' => 'claim-1', 'instruction_id' => 'instruction-1',
            'evidence_file_version_ids' => '["file-version-1"]', 'transfer_reference' => 'transfer.001',
            'verified_transfer_id' => $input['verified_transfer_id'], 'amount_minor' => 4000, 'currency' => 'EGP',
            'transferred_at' => $input['transferred_at'], 'event_id' => '50000000-0000-4000-8000-000000000001',
        ];
        $storedResult = [
            'reference' => ['recordType' => 'ipc-payment-installment', 'recordId' => 'installment-1', 'businessVersion' => 1],
            'ipcVersionRef' => ['recordType' => 'ipc-version', 'recordId' => 'claim-1', 'businessVersion' => 2],
            'verifiedTransferId' => $input['verified_transfer_id'], 'eventId' => $installment->event_id,
            'outcome' => 'committed', 'paymentStatus' => 'PartiallyPaid', 'approvedPayableMinor' => 10000,
            'currency' => 'EGP', 'verifiedPaidMinor' => 4000, 'balanceDueMinor' => 6000, 'dueDate' => null,
        ];
        $payable = (object) ['id' => 'payable-1', 'instruction_id' => 'instruction-1', 'claim_id' => 'claim-1', 'claim_business_version' => 2, 'amount_minor' => 10000, 'currency' => 'EGP'];
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('approvedPayableForClaimForUpdate')->with('claim-1')->willReturn($payable);
        $ledger->method('installmentCommandForUpdate')->with('command-1')->willReturn((object) [
            'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
            'installment_id' => 'installment-1', 'result' => json_encode($storedResult, JSON_THROW_ON_ERROR),
        ]);
        $ledger->method('installmentForUpdate')->with('installment-1')->willReturn($installment);
        $ledger->expects(self::never())->method('installmentTotalMinorForClaimForUpdate');

        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $fileVersions = $this->createMock(FileVersionRepository::class);
        $fileVersions->method('findOriginalVersionForOwnerScope')->with('file-version-1', 'project-1', 'contract-1', 'ipc-version', 'claim-1', 2)
            ->willReturn(new FileVersionMetadata('metadata-1', 'file-version-1', 'file-1', 'transfer.pdf', 'application/pdf', 'actor-1', 'company-owner', '2026-11-11T10:00:00+02:00', [], 'active', null, null, null, 'payment-transfer'));
        DB::shouldReceive('transaction')->once()->andReturnUsing(static fn (callable $callback): mixed => $callback());

        $service = new RecordIpcPaymentInstallment($authority, $access, $contracts, $claims, $ledger, $fileVersions);
        $result = $service->execute(new User, $input);

        self::assertSame('replayed', $result['status']);
        self::assertSame('PartiallyPaid', $result['result']['paymentStatus']);
        self::assertSame(4000, $result['result']['verifiedPaidMinor']);
        self::assertSame(6000, $result['result']['balanceDueMinor']);
    }

    public function test_a_first_verified_installment_writes_only_columns_that_exist(): void
    {
        $columns = [
            'payment_ipc_claim_installments' => Schema::getColumnListing('payment_ipc_claim_installments'),
            'payment_ipc_claim_installment_commands' => Schema::getColumnListing('payment_ipc_claim_installment_commands'),
            'payment_ipc_audits' => Schema::getColumnListing('payment_ipc_audits'),
            'outbox_messages' => Schema::getColumnListing('outbox_messages'),
        ];
        $account = new CustomerAccount(['id' => 'account-finance', 'company_id' => 'company-owner']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->method('customerAccountFor')->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSiteForUpdate')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(
            new CompletedSiteHandoverSnapshot('handover-1', 'handover-revision-1', 1, 1, []),
        );
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1',
            'contract_business_version' => 1, 'business_version' => 2, 'record_version' => 4, 'state' => 'submitted',
            'submitted_by_customer_account_id' => 'account-contractor',
        ]);
        $claims->method('ownerInstructionForClaimForUpdate')->willReturn((object) [
            'id' => 'instruction-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1',
            'target_business_version' => 2, 'target_concurrency_version' => 4, 'owner_customer_account_id' => 'account-owner-approver',
        ]);
        $claims->method('qsDecisionForClaimForUpdate')->willReturn((object) [
            'id' => 'qs-decision-1', 'contract_id' => 'contract-1', 'target_business_version' => 2,
            'target_concurrency_version' => 4, 'qs_customer_account_id' => 'account-qs',
        ]);
        $claims->method('reCertificationForClaimForUpdate')->willReturn((object) [
            'contract_id' => 'contract-1', 'qs_decision_id' => 'qs-decision-1', 'target_business_version' => 2,
            'target_concurrency_version' => 4, 're_customer_account_id' => 'account-re',
        ]);
        $written = [];
        $capture = static function (string $table) use (&$written): callable {
            return static function (array $record) use (&$written, $table): void {
                $written[$table] = $record;
            };
        };
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('approvedPayableForClaimForUpdate')->willReturn((object) ['id' => 'payable-1', 'instruction_id' => 'instruction-1', 'claim_id' => 'claim-1', 'claim_business_version' => 2, 'amount_minor' => 10000, 'currency' => 'EGP']);
        $ledger->method('installmentCommandForUpdate')->willReturn(null);
        $ledger->method('installmentForTransferIdForUpdate')->willReturn(null);
        $ledger->method('installmentTotalMinorForClaimForUpdate')->willReturn(0);
        $ledger->expects(self::once())->method('createInstallment')->willReturnCallback($capture('payment_ipc_claim_installments'));
        $ledger->expects(self::once())->method('createInstallmentCommand')->willReturnCallback($capture('payment_ipc_claim_installment_commands'));
        $ledger->expects(self::once())->method('appendAudit')->willReturnCallback($capture('payment_ipc_audits'));
        $ledger->expects(self::once())->method('appendOutboxMessage')->willReturnCallback($capture('outbox_messages'));
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $fileVersions = $this->createMock(FileVersionRepository::class);
        $fileVersions->method('findOriginalVersionForOwnerScope')
            ->willReturn(new FileVersionMetadata('metadata-1', 'file-version-1', 'file-1', 'transfer.pdf', 'application/pdf', 'actor-1', 'company-owner', '2026-11-11T10:00:00+02:00', [], 'active', null, null, null, 'payment-transfer'));
        DB::shouldReceive('transaction')->once()->andReturnUsing(static fn (callable $callback): mixed => $callback());

        $result = (new RecordIpcPaymentInstallment($authority, $access, $contracts, $claims, $ledger, $fileVersions))->execute(new User, [
            'command_id' => 'command-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1', 'expected_business_version' => 2,
            'expected_concurrency_version' => 4, 'retry_key' => 'transfer.001',
            'verified_transfer_id' => '40000000-0000-4000-8000-000000000001', 'transfer_reference' => 'transfer.001',
            'amount_minor' => 10000, 'currency' => 'EGP', 'transferred_at' => '2026-11-11T12:00:00+02:00',
            'evidence_file_version_ids' => ['file-version-1'],
        ]);

        self::assertSame('verified', $result['status']);
        self::assertSame('Paid', $result['result']['paymentStatus']);
        // Recording a payment once failed in real use because it wrote a column the installments table does not have.
        foreach ($columns as $table => $existing) {
            self::assertArrayHasKey($table, $written);
            self::assertSame([], array_values(array_diff(array_keys($written[$table]), $existing)), $table.' is written with columns it does not have.');
        }
    }
}
