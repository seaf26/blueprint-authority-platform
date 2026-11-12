<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;

final readonly class UploadIpcQuantityDecisionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forQs(User $user, string $contractId, string $claimId, string $lineId, string $commandId, UploadedFile $file): array
    {
        $scope = fn () => $this->qsScope($user, $contractId, $claimId, $lineId);
        $source = $scope();
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->outcome($this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'ipc-claim-line', owningRecordId: $lineId,
            businessVersion: $source['businessVersion'], stillAuthorized: fn (bool $replay): bool => $this->sameCurrentIdentity($source, $scope()),
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'ipc-qs-decision',
            commandContext: ['contractId' => $contractId, 'claimId' => $claimId, 'lineId' => $lineId, 'businessVersion' => $source['businessVersion']],
        )));
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forRe(User $user, string $contractId, string $disputeId, string $commandId, UploadedFile $file): array
    {
        $scope = fn () => $this->reScope($user, $contractId, $disputeId);
        $source = $scope();
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->outcome($this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'ipc-quantity-dispute', owningRecordId: $disputeId,
            businessVersion: $source['businessVersion'], stillAuthorized: fn (bool $replay): bool => $this->sameCurrentIdentity($source, $scope()),
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'ipc-quantity-dispute-re',
            commandContext: ['contractId' => $contractId, 'disputeId' => $disputeId, 'businessVersion' => $source['businessVersion']],
        )));
    }

    /** @return array{actorId:string,companyId:string,projectId:string,businessVersion:int}|null */
    private function qsScope(User $user, string $contractId, string $claimId, string $lineId): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $claim = $this->claims->claimForUpdate($claimId);
        $line = $this->claims->claimLineForUpdate($claimId, $lineId);
        if ($actor === null || ! $this->available($contract) || $claim === null || $line === null
            || $claim->contract_id !== $contractId || $claim->project_id !== $contract->projectId || $claim->state !== 'submitted'
            || (int) $claim->contract_business_version !== $contract->businessVersion
            || $claim->submitted_by_customer_account_id === $actor->id
            || $this->claims->qsDecisionForClaimForUpdate($claimId) !== null
            || ! $this->allows($actor->id, $contract, 'payments.ipc.qs-certify', ['execution-quantity-surveyor'], AppointmentRequirement::Execution, 'submitted')) {
            return null;
        }

        return ['actorId' => $actor->id, 'companyId' => $actor->company_id, 'projectId' => $contract->projectId, 'businessVersion' => (int) $claim->business_version];
    }

    /** @return array{actorId:string,companyId:string,projectId:string,businessVersion:int}|null */
    private function reScope(User $user, string $contractId, string $disputeId): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $dispute = $this->claims->quantityDisputeForUpdate($disputeId);
        if ($actor === null || ! $this->available($contract) || $dispute === null || $dispute->contract_id !== $contractId
            || $dispute->project_id !== $contract->projectId || $contract->paymentQuantityReviewWindowSeconds === null
            || $contract->paymentQuantityReviewWindowSeconds < 1 || $contract->paymentQuantityDisputeReReviewAction !== 'payments.ipc.quantity-dispute.re-review'
            || $this->claims->quantityDisputeActionForUpdate($disputeId, 're-review') !== null
            || Carbon::parse($dispute->submitted_at)->addSeconds($contract->paymentQuantityReviewWindowSeconds)->isPast()
            || ! $this->allows($actor->id, $contract, 'payments.ipc.quantity-dispute.re-review', ['execution-resident-engineer'], AppointmentRequirement::Execution, 'disputed')) {
            return null;
        }

        return ['actorId' => $actor->id, 'companyId' => $actor->company_id, 'projectId' => $contract->projectId, 'businessVersion' => (int) $dispute->ipc_business_version];
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{actorId:string,companyId:string,projectId:string,businessVersion:int} $expected
     * @param  array{actorId:string,companyId:string,projectId:string,businessVersion:int}|null  $current
     */
    private function sameCurrentIdentity(array $expected, ?array $current): bool
    {
        return $current !== null
            && $current['actorId'] === $expected['actorId']
            && $current['companyId'] === $expected['companyId'];
    }

    /** @param list<string> $roles */
    private function allows(string $actorId, SiteContractSnapshot $contract, string $permission, array $roles, AppointmentRequirement $appointment, string $state): bool
    {
        return $this->access->allows(new ScopedAccessRequest($actorId, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles, phase: 'Execution', recordState: $state));
    }

    /**
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function outcome(object $outcome): array
    {
        return match ($outcome->status) {
            'created' => ['status' => 'committed', 'result' => $outcome->record],
            'replayed' => ['status' => 'replayed', 'result' => $outcome->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }
}
