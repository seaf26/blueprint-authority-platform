<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\Payments\Services\DownloadIpcPaymentEvidence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class DownloadIpcPaymentEvidenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_awarded_contractor_can_preview_only_a_file_pinned_to_a_verified_installment(): void
    {
        $user = new User;
        $user->id = 7;
        $account = new CustomerAccount(['id' => 'account-contractor', 'company_id' => 'company-contractor']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::once())->method('customerAccountFor')->with($user)->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1,
            'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('installmentsForClaim')->with('claim-1', 2)->willReturn([(object) [
            'evidence_file_version_ids' => '["file-version-1"]',
        ]]);
        $ledger->expects(self::exactly(2))->method('appendAudit')->with(self::callback(static function (array $audit): bool {
            $metadata = json_decode($audit['metadata'] ?? '', true);

            return in_array($audit['action'], ['payments.ipc-payment-evidence.download.started', 'payments.ipc-payment-evidence.download.completed'], true)
                && ($audit['action'] !== 'payments.ipc-payment-evidence.download.completed' || ($metadata['bytesSent'] ?? null) === strlen('synthetic transfer evidence'));
        }));
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::once())->method('findOriginalVersionForOwnerScope')
            ->with('file-version-1', 'project-1', 'contract-1', 'ipc-version', 'claim-1', 2)
            ->willReturn(new FileVersionMetadata('metadata-1', 'file-version-1', 'file-1', 'transfer.pdf', 'application/pdf', 'account-finance', 'company-owner', '2026-11-11T10:00:00Z', [
                'fileVersionId' => 'file-version-1', 'objectVersionId' => 'object-1', 'checksumSha256' => str_repeat('a', 64),
                'scope' => ['projectId' => 'project-1', 'companyId' => 'company-owner', 'contractId' => 'contract-1'],
                'owningBusinessVersion' => ['recordType' => 'ipc-version', 'recordId' => 'claim-1', 'businessVersion' => 2],
            ], 'original', null, null, null, 'payment-transfer'));
        $stream = fopen('php://temp', 'r+');
        fwrite($stream, 'synthetic transfer evidence');
        rewind($stream);
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::once())->method('open')->with('object-1', str_repeat('a', 64))->willReturn($stream);

        $service = new DownloadIpcPaymentEvidence($authority, $access, $contracts, $claims, $ledger, $versions, $objects);
        $result = $service->execute($user, 'contract-1', 'claim-1', 'payment-transfer', 'file-version-1');

        self::assertSame('ready', $result['status']);
        self::assertSame(strlen('synthetic transfer evidence'), $result['delivery']->expectedBytes);
        self::assertSame('payment-transfer', $result['delivery']->evidenceKind);
        $service->recordCompleted($result['delivery'], $result['delivery']->expectedBytes);
        fclose($stream);
    }

    public function test_unrelated_company_is_denied_before_file_metadata_or_audit_reads(): void
    {
        $user = new User;
        $account = new CustomerAccount(['id' => 'account-outsider', 'company_id' => 'company-outsider']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->method('customerAccountFor')->willReturn($account);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->willReturn(new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1,
            'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->expects(self::never())->method('allows');
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::never())->method('findOriginalVersionForOwnerScope');

        $service = new DownloadIpcPaymentEvidence($authority, $access, $contracts, $claims, $ledger, $versions, $this->createMock(PrivateEvidenceObjectStore::class));
        $result = $service->execute($user, 'contract-1', 'claim-1', 'payment-transfer', 'file-version-1');

        self::assertSame('inaccessible', $result['status']);
    }

    public function test_payment_evidence_http_route_conceals_a_rival_company_with_grant_shaped_authority(): void
    {
        $user = new User;
        $user->id = 11;
        $contractId = 'c0000000-0000-4000-8000-000000000001';
        $claimId = 'c0000000-0000-4000-8000-000000000002';
        $fileVersionId = 'c0000000-0000-4000-8000-000000000003';
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::once())->method('customerAccountFor')->with($user)
            ->willReturn(new CustomerAccount(['id' => 'account-rival-contractor', 'company_id' => 'company-rival-contractor']));
        $contract = new SiteContractSnapshot($contractId, 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->expects(self::once())->method('contractForSite')->with($contractId)->willReturn($contract);
        $contracts->expects(self::once())->method('completedCurrentHandoverForSite')->with($contractId, 1)
            ->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->expects(self::once())->method('claimForUpdate')->with($claimId)->willReturn((object) [
            'id' => $claimId, 'contract_id' => $contractId, 'project_id' => 'project-1', 'contract_business_version' => 1,
            'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->expects(self::never())->method('installmentsForClaim');
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        // Model an exact current Contract read grant that would permit this
        // request if the service reached the scoped policy check. Company
        // binding must deny the rival before consulting that grant.
        $access->expects(self::never())->method('allows')
            ->with(self::callback(static fn (ScopedAccessRequest $request): bool => $request->customerAccountId === 'account-rival-contractor'
                && $request->permissionId === 'contract.read'
                && $request->scope->kind === 'contract'
                && $request->scope->projectId === 'project-1'
                && $request->scope->contractId === 'c0000000-0000-4000-8000-000000000001'
                && $request->phase === 'Contracts'
                && $request->recordState === 'Active'
            ))
            ->willReturn(true);
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::never())->method('findOriginalVersionForOwnerScope');
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::never())->method('open');
        app()->instance(DownloadIpcPaymentEvidence::class, new DownloadIpcPaymentEvidence(
            $authority, $access, $contracts, $claims, $ledger, $versions, $objects,
        ));

        Passport::actingAs($user);
        $response = $this->getJson('/api/v1/contracts/'.$contractId.'/ipc-versions/'.$claimId.'/evidence/payment-transfer/'.$fileVersionId);

        $response->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_PAYMENT_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.file_id')
            ->assertJsonMissingPath('error.media_type')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_locator')
            ->assertDontSee($fileVersionId, false);
        self::assertNull($response->headers->get('Content-Disposition'));
        self::assertNull($response->headers->get('Content-Length'));
    }

    public function test_payment_evidence_http_route_denies_rival_with_persisted_exact_contract_read_grant_before_file_or_audit_access(): void
    {
        $user = new User;
        $user->id = 12;
        $contractId = 'd0000000-0000-4000-8000-000000000001';
        $projectId = 'd1000000-0000-4000-8000-000000000001';
        $claimId = 'd2000000-0000-4000-8000-000000000001';
        $fileVersionId = 'd3000000-0000-4000-8000-000000000001';
        $ownerCompanyId = 'd4000000-0000-4000-8000-000000000001';
        $rivalCompanyId = 'd4000000-0000-4000-8000-000000000002';
        $ownerAccountId = 'd5000000-0000-4000-8000-000000000001';
        $rivalAccountId = 'd5000000-0000-4000-8000-000000000002';
        $grantId = 'd6000000-0000-4000-8000-000000000001';

        Company::query()->create([
            'id' => $ownerCompanyId, 'label' => 'Synthetic contract owner', 'company_types' => ['Owner'],
            'status' => 'active', 'record_version' => 1,
        ]);
        Company::query()->create([
            'id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'],
            'status' => 'active', 'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $ownerAccountId, 'company_id' => $ownerCompanyId, 'label' => 'Synthetic owner account',
            'status' => 'active', 'record_version' => 1,
        ]);
        $rivalAccount = CustomerAccount::query()->create([
            'id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account',
            'status' => 'active', 'record_version' => 1,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => $grantId,
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $contractId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $ownerAccountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        self::assertDatabaseHas('scoped_access_grants', [
            'id' => $grantId,
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'scope_kind' => 'contract',
            'scope_project_id' => $projectId,
            'scope_contract_id' => $contractId,
            'status' => 'active',
        ]);
        self::assertTrue(app(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            $rivalAccountId,
            'contract.read',
            ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::None,
            now(),
            phase: 'Contracts',
            recordState: 'Active',
        )));

        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::once())->method('customerAccountFor')->with($user)->willReturn($rivalAccount);
        $contract = new SiteContractSnapshot($contractId, $projectId, $ownerCompanyId, 'd4000000-0000-4000-8000-000000000003', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->expects(self::once())->method('contractForSite')->with($contractId)->willReturn($contract);
        $contracts->expects(self::once())->method('completedCurrentHandoverForSite')->with($contractId, 1)
            ->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->expects(self::once())->method('claimForUpdate')->with($claimId)->willReturn((object) [
            'id' => $claimId, 'contract_id' => $contractId, 'project_id' => $projectId,
            'contract_business_version' => 1, 'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->expects(self::never())->method('installmentsForClaim');
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->expects(self::never())->method('allows');
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::never())->method('findOriginalVersionForOwnerScope');
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::never())->method('open');
        app()->instance(DownloadIpcPaymentEvidence::class, new DownloadIpcPaymentEvidence(
            $authority, $access, $contracts, $claims, $ledger, $versions, $objects,
        ));

        Passport::actingAs($user);
        $response = $this->getJson('/api/v1/contracts/'.$contractId.'/ipc-versions/'.$claimId.'/evidence/payment-transfer/'.$fileVersionId);

        $response->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_PAYMENT_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.file_id')
            ->assertJsonMissingPath('error.media_type')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_locator')
            ->assertDontSee($fileVersionId, false);
        self::assertNull($response->headers->get('Content-Disposition'));
        self::assertNull($response->headers->get('Content-Length'));
        self::assertSame(0, DB::table('payment_ipc_audits')->count());
    }

    public function test_owner_finance_cannot_preview_an_unpinned_payment_transfer_or_read_its_metadata(): void
    {
        $user = new User;
        $user->id = 10;
        $account = new CustomerAccount(['id' => 'account-owner', 'company_id' => 'company-owner']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->expects(self::once())->method('customerAccountFor')->with($user)->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->with('contract-1')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->with('contract-1', 1)->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->with('claim-1')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1,
            'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->expects(self::once())->method('installmentsForClaim')->with('claim-1', 2)->willReturn([]);
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::never())->method('findOriginalVersionForOwnerScope');
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::never())->method('open');

        $service = new DownloadIpcPaymentEvidence($authority, $access, $contracts, $claims, $ledger, $versions, $objects);
        $result = $service->execute($user, 'contract-1', 'claim-1', 'payment-transfer', 'file-version-unpinned');

        self::assertSame('inaccessible', $result['status']);
    }

    public function test_awarded_contractor_cannot_preview_an_uploaded_transfer_until_an_installment_pins_it(): void
    {
        $user = new User;
        $account = new CustomerAccount(['id' => 'account-contractor', 'company_id' => 'company-contractor']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->method('customerAccountFor')->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1',
            'contract_business_version' => 1, 'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('installmentsForClaim')->with('claim-1', 2)->willReturn([]);
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->expects(self::never())->method('findOriginalVersionForOwnerScope');
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::never())->method('open');

        $service = new DownloadIpcPaymentEvidence($authority, $access, $contracts, $claims, $ledger, $versions, $objects);
        $result = $service->execute($user, 'contract-1', 'claim-1', 'payment-transfer', 'file-version-1');

        self::assertSame('inaccessible', $result['status']);
    }

    public function test_owner_cannot_preview_payable_evidence_until_the_exact_file_is_recorded_as_approved_payable(): void
    {
        $user = new User;
        $user->id = 9;
        $account = new CustomerAccount(['id' => 'account-owner', 'company_id' => 'company-owner']);
        $authority = $this->createMock(CurrentCustomerAccountReader::class);
        $authority->method('customerAccountFor')->willReturn($account);
        $contract = new SiteContractSnapshot('contract-1', 'project-1', 'company-owner', 'company-contractor', 'terms-1', 'Active', 'Available', 'current', 1);
        $contracts = $this->createMock(SiteContractSourceReader::class);
        $contracts->method('contractForSite')->willReturn($contract);
        $contracts->method('completedCurrentHandoverForSite')->willReturn(new CompletedSiteHandoverSnapshot('handover-1', 'revision-1', 1, 1, []));
        $claims = $this->createMock(IpcClaimRepository::class);
        $claims->method('claimForUpdate')->willReturn((object) [
            'id' => 'claim-1', 'contract_id' => 'contract-1', 'project_id' => 'project-1', 'contract_business_version' => 1,
            'business_version' => 2, 'state' => 'submitted',
        ]);
        $ledger = $this->createMock(IpcInstallmentLedgerRepository::class);
        $ledger->method('approvedPayableForClaimForUpdate')->with('claim-1')->willReturn(null);
        $ledger->expects(self::never())->method('appendAudit');
        $access = $this->createMock(ScopedAccessAuthorizer::class);
        $access->method('allows')->willReturn(true);
        $versions = $this->createMock(FileVersionRepository::class);
        $versions->method('findOriginalVersionForOwnerScope')->willReturn(new FileVersionMetadata(
            'metadata-1', 'file-version-1', 'file-1', 'payable.pdf', 'application/pdf', 'account-owner', 'company-owner',
            '2026-11-11T10:00:00Z', [
                'fileVersionId' => 'file-version-1', 'objectVersionId' => 'object-1', 'checksumSha256' => str_repeat('b', 64),
                'scope' => ['projectId' => 'project-1', 'companyId' => 'company-owner', 'contractId' => 'contract-1'],
                'owningBusinessVersion' => ['recordType' => 'ipc-version', 'recordId' => 'claim-1', 'businessVersion' => 2],
            ], 'original', null, null, null, 'ipc-approved-payable',
        ));
        $objects = $this->createMock(PrivateEvidenceObjectStore::class);
        $objects->expects(self::never())->method('open');

        $service = new DownloadIpcPaymentEvidence($authority, $access, $contracts, $claims, $ledger, $versions, $objects);
        $result = $service->execute($user, 'contract-1', 'claim-1', 'approved-payable', 'file-version-1');

        self::assertSame('inaccessible', $result['status']);
    }
}
