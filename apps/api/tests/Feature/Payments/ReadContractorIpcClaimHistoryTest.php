<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Services\ReadContractorIpcClaimHistory;
use Tests\TestCase;

final class ReadContractorIpcClaimHistoryTest extends TestCase
{
    public function test_awarded_contractor_reads_only_its_contract_claim_review_stages_without_payment_fields(): void
    {
        $contractId = '95000000-0000-0000-0000-000000000001';
        $projectId = '94000000-0000-0000-0000-000000000001';
        $companyId = '93000000-0000-0000-0000-000000000001';
        $account = $this->account('96000000-0000-0000-0000-000000000001', $companyId);
        $user = new User;
        $contract = new SiteContractSnapshot($contractId, $projectId, '93000000-0000-0000-0000-000000000002', $companyId, '98000000-0000-0000-0000-000000000001', 'Active', 'Available', 'PendingApproval', 2);

        $this->mock(CurrentCustomerAccountReader::class)->shouldReceive('customerAccountFor')->once()->with($user)->andReturn($account);
        $this->mock(SiteContractSourceReader::class)->shouldReceive('contractForSite')->once()->with($contractId)->andReturn($contract);
        $this->mock(ScopedAccessAuthorizer::class)->shouldReceive('allows')->once()->withArgs(fn (ScopedAccessRequest $request): bool => $request->permissionId === 'contract.read'
        )->andReturnTrue();
        $repository = $this->mock(IpcClaimRepository::class);
        $repository->shouldReceive('submittedClaimsForContractor')->once()
            ->with($contractId, $projectId, $companyId, 0, 51)
            ->andReturn([(object) [
                'claim_id' => '99000000-0000-0000-0000-000000000001',
                'claim_business_version' => 1,
                'contract_business_version' => 1,
                'submitted_at' => '2026-11-09T08:00:00Z',
                'submitted_quantity' => '8.500000000',
                'qs_decision_id' => '99000000-0000-0000-0000-000000000002',
                'qs_decision_business_version' => 1,
                'qs_certified_quantity' => '8.000000000',
                'qs_decided_at' => '2026-11-09T09:00:00Z',
                're_certification_id' => '99000000-0000-0000-0000-000000000003',
                're_certification_business_version' => 1,
                're_certified_at' => '2026-11-09T10:00:00Z',
                're_return_id' => null,
                're_return_business_version' => null,
                're_return_comments' => null,
                're_returned_at' => null,
                'revision_of_claim_id' => null,
                'previous_claim_business_version' => null,
                'next_claim_id' => null,
                'next_claim_business_version' => null,
                'owner_instruction_id' => null,
                'owner_instruction_business_version' => null,
                'owner_issued_at' => null,
            ]]);
        $repository->shouldReceive('qsLineDecisionsForContractorHistory')->once()
            ->with($contractId, $projectId, $companyId, ['99000000-0000-0000-0000-000000000001'])
            ->andReturn([(object) [
                'claim_id' => '99000000-0000-0000-0000-000000000001',
                'claim_line_id' => '99000000-0000-0000-0000-000000000004',
                'unit' => 'm3',
                'claimed_quantity' => '8.500000000',
                'certified_quantity' => '8.000000000',
                'measured_quantity' => '8.100000000',
                'reduction_reason' => 'Measured completed work is lower than the submitted quantity.',
            ]]);

        $result = app(ReadContractorIpcClaimHistory::class)->execute($user, $contractId);

        self::assertSame('ready', $result['status']);
        self::assertSame(1, $result['page']);
        self::assertSame(50, $result['pageSize']);
        self::assertFalse($result['hasNext']);
        self::assertSame('re-certified', $result['items'][0]['stage']);
        self::assertSame('8.000000000', $result['items'][0]['qsDecision']['lines'][0]['certifiedQuantity']);
        self::assertSame('8.100000000', $result['items'][0]['qsDecision']['lines'][0]['measuredQuantity']);
        self::assertSame('Measured completed work is lower than the submitted quantity.', $result['items'][0]['qsDecision']['lines'][0]['reductionReason']);
        self::assertArrayNotHasKey('amount', $result['items'][0]);
        self::assertArrayNotHasKey('paymentStatus', $result['items'][0]);
        self::assertArrayNotHasKey('bankEvidence', $result['items'][0]);
    }

    public function test_non_awarded_company_cannot_read_contractor_claim_history(): void
    {
        $contractId = '95000000-0000-0000-0000-000000000002';
        $account = $this->account('96000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000003');
        $user = new User;
        $contract = new SiteContractSnapshot($contractId, '94000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000001', '98000000-0000-0000-0000-000000000002', 'Active', 'Available', 'PendingApproval', 1);

        $this->mock(CurrentCustomerAccountReader::class)->shouldReceive('customerAccountFor')->once()->with($user)->andReturn($account);
        $this->mock(SiteContractSourceReader::class)->shouldReceive('contractForSite')->once()->with($contractId)->andReturn($contract);
        $this->mock(ScopedAccessAuthorizer::class)->shouldNotReceive('allows');
        $repository = $this->mock(IpcClaimRepository::class);
        $repository->shouldNotReceive('submittedClaimsForContractor');
        $repository->shouldNotReceive('qsLineDecisionsForContractorHistory');

        self::assertSame('inaccessible', app(ReadContractorIpcClaimHistory::class)->execute($user, $contractId)['status']);
    }

    private function account(string $id, string $companyId): CustomerAccount
    {
        $account = new CustomerAccount;
        $account->setRawAttributes(['id' => $id, 'company_id' => $companyId], true);

        return $account;
    }
}
