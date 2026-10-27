<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;

final readonly class ReadIpcClaimOptions
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteAcceptedQuantityForPaymentReader $siteQuantities,
        private IpcClaimRepository $claims,
    ) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }
        $contract = $this->contracts->contractForSite($contractId);
        if (! $this->contractIsAvailable($contract) || $contract->awardedCompanyId !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $account->id,
            'payments.ipc.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'submitted',
        ))) {
            return ['status' => 'denied'];
        }
        if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'source-changed'];
        }

        $items = [];
        foreach ($this->siteQuantities->listAcceptedQuantities($contract->id, $contract->businessVersion) as $source) {
            if (! in_array($source->grade, ['A', 'B'], true) || $source->projectId !== $contract->projectId || $source->contractBusinessVersion !== $contract->businessVersion) {
                continue;
            }
            $workItem = $this->contracts->workItemForSite($contract->id, $source->contractWorkItemId, $contract->businessVersion);
            if ($workItem === null || $workItem->sourceFileVersionId !== $contract->termsFileVersionId || $workItem->unit !== $source->unit) {
                continue;
            }
            $submitted = $this->claims->submittedQuantityForSource($source->id, $source->businessVersion);
            $remaining = $this->claims->remainingQuantityForSource($source->acceptedQuantity, $submitted);
            if (! $this->claims->quantityFits($source->acceptedQuantity, $submitted, '0.000000001')) {
                continue;
            }
            $items[] = [
                'acceptedQuantityRef' => ['recordType' => 'accepted-quantity', 'recordId' => $source->id, 'businessVersion' => $source->businessVersion],
                'gradeDecisionRef' => ['recordType' => 'inspection-grade', 'recordId' => $source->gradeDecisionId, 'businessVersion' => $source->gradeDecisionBusinessVersion],
                'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $source->inspectionRequestId, 'businessVersion' => $source->inspectionBusinessVersion],
                'workItemRef' => $workItem->id,
                'workItemCode' => $workItem->itemCode,
                'grade' => $source->grade,
                'acceptedQuantity' => $source->acceptedQuantity,
                'alreadyClaimedQuantity' => $submitted,
                'remainingClaimableQuantity' => $remaining,
                'unit' => $source->unit,
                'conditions' => $source->condition === null ? [] : [$source->condition],
                'evidenceFileVersionIds' => array_map(static fn (array $ref): string => (string) $ref['fileVersionId'], $source->evidenceRefs),
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
