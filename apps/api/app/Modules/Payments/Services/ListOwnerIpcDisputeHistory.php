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

final readonly class ListOwnerIpcDisputeHistory
{
    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private IpcClaimRepository $claims) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->ownerCompanyId || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'not-found'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $account->id, 'ipc.owner-approve', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), self::ROLES, phase: 'Payment', recordState: 're-certified',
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
            'reResponse' => $row->re_customer_account_id === null ? null : [
                'reason' => $row->response_reason,
                'actorId' => $row->re_customer_account_id,
                'respondedAt' => $row->responded_at,
            ],
        ], $this->claims->ownerDisputesForContract($contract->id, $contract->projectId, $contract->businessVersion, $contract->ownerCompanyId));

        return ['status' => 'ok', 'items' => $items];
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }
}
