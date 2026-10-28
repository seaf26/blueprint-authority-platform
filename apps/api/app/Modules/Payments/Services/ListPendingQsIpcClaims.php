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

final readonly class ListPendingQsIpcClaims
{
    /** @var list<string> */
    private const ROLES = ['execution-quantity-surveyor'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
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
        if ($contract === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->contractIsAvailable($contract)) {
            return ['status' => 'source-changed'];
        }
        if (! $this->authorized($account->id, $contract)) {
            return ['status' => 'denied'];
        }

        $items = array_map(static fn (object $claim): array => [
            'claimId' => $claim->claim_id,
            'businessVersion' => (int) $claim->business_version,
            'concurrencyVersion' => (int) $claim->business_version,
            'submittedAt' => $claim->submitted_at,
            'submittedQuantity' => $claim->submitted_quantity,
            'lines' => array_map(static fn (object $line): array => [
                'workItemId' => $line->work_item_id,
                'unit' => $line->unit,
                'submittedQuantity' => $line->submitted_quantity,
                'conditions' => $line->conditions,
            ], $claim->lines),
        ], $this->claims->pendingQsClaimsForContract($contract->id, $contract->projectId, $contract->businessVersion, $account->id));

        return ['status' => 'ok', 'items' => $items];
    }

    private function contractIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payments.ipc.qs-certify',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'submitted',
        ));
    }
}
