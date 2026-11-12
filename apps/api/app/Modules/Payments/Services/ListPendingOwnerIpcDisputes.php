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

final readonly class ListPendingOwnerIpcDisputes
{
    /** @var list<string> */
    private const ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'not-found'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $account->id, 'payments.ipc.re-certify', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', recordState: 'qs-certified',
        ))) {
            return ['status' => 'denied'];
        }

        $items = array_map(static fn (object $row): array => [
            'disputeId' => $row->dispute_id,
            'claimRef' => ['recordType' => 'ipc-version', 'recordId' => $row->claim_id, 'businessVersion' => (int) $row->target_business_version],
            'qsDecisionId' => $row->qs_decision_id,
            'reCertificationId' => $row->re_certification_id,
            'ownerReason' => $row->owner_reason,
            'ownerActorId' => $row->owner_customer_account_id,
            'disputedAt' => $row->disputed_at,
            'certifiedQuantity' => (string) $row->certified_quantity,
            'reCertifiedAt' => $row->re_certified_at,
        ], $this->claims->pendingOwnerDisputesForContract($contract->id, $contract->projectId, $contract->businessVersion, $account->id));

        return ['status' => 'ok', 'items' => $items];
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }
}
