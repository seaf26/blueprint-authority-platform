<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\Payments\Services\RecordIpcPaymentInstallment;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class PaymentInstallmentAuthorizationTest extends TestCase
{
    public function test_verification_requires_the_explicit_exact_contract_finance_permission(): void
    {
        $account = new CustomerAccount(['id' => 'account-finance', 'company_id' => 'company-owner']);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $claim = (object) ['id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1, 'business_version' => 2, 'record_version' => 4, 'state' => 'submitted'];
        $authority = $this->createMock(CurrentCustomerAuthority::class);
        $authority->expects(self::exactly(2))->method('customerAccountFor')->willReturn($account);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSiteForUpdate')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'handover-revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn($claim);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $access = $this->createMock(ScopedAccessPolicy::class);
        $access->expects(self::once())->method('allows')->with(self::callback(static function (ScopedAccessRequest $request): bool {
            return $request->permissionId === 'payment.installment.verify'
                && $request->scope->contractId === 'contract-1'
                && $request->scope->projectId === 'project-1'
                && $request->allowedRoleIds === ['owner-finance']
                && $request->phase === 'Payment'
                && $request->recordState === 'OwnerApproved';
        }))->willReturn(false);
        DB::shouldReceive('transaction')->once()->andReturnUsing(static fn (callable $callback): mixed => $callback());

        $service = new RecordIpcPaymentInstallment($authority, $access, $contracts, $claims, $ledger, $this->createMock(\App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository::class));
        $result = $service->execute(new User(), [
            'command_id' => 'command-1', 'claim_id' => 'claim-1', 'contract_id' => 'contract-1', 'expected_business_version' => 2,
            'expected_concurrency_version' => 4, 'retry_key' => 'transfer.001', 'verified_transfer_id' => '40000000-0000-4000-8000-000000000001', 'transfer_reference' => 'transfer.001',
            'amount_minor' => 4000, 'currency' => 'EGP', 'transferred_at' => '2026-11-11T12:00:00+02:00', 'evidence_file_version_ids' => ['file-version-1'],
        ]);

        self::assertSame('denied', $result['status']);
    }

    public function test_exact_installment_replay_returns_its_stored_partial_result_after_later_settlement(): void
    {
        $account = new CustomerAccount(['id' => 'account-finance', 'company_id' => 'company-owner']);
        $authority = $this->createMock(CurrentCustomerAuthority::class);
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

        $access = $this->createMock(ScopedAccessPolicy::class);
        $access->method('allows')->willReturn(true);
        $fileVersions = $this->createMock(FileVersionRepository::class);
        $fileVersions->method('findOriginalVersionForOwnerScope')->with('file-version-1', 'project-1', 'contract-1', 'ipc-version', 'claim-1', 2)
            ->willReturn(new FileVersionMetadata('metadata-1', 'file-version-1', 'file-1', 'transfer.pdf', 'application/pdf', 'actor-1', 'company-owner', '2026-11-11T10:00:00+02:00', [], 'active', null, null, null, 'payment-transfer'));
        DB::shouldReceive('transaction')->once()->andReturnUsing(static fn (callable $callback): mixed => $callback());

        $service = new RecordIpcPaymentInstallment($authority, $access, $contracts, $claims, $ledger, $fileVersions);
        $result = $service->execute(new User(), $input);

        self::assertSame('replayed', $result['status']);
        self::assertSame('PartiallyPaid', $result['result']['paymentStatus']);
        self::assertSame(4000, $result['result']['verifiedPaidMinor']);
        self::assertSame(6000, $result['result']['balanceDueMinor']);
    }

}
