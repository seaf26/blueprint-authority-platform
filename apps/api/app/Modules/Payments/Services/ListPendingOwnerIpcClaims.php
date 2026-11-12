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

final readonly class ListPendingOwnerIpcClaims
{
    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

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
            'concurrencyVersion' => (int) $claim->concurrency_version,
            'submittedAt' => $claim->submitted_at,
            'submittedQuantity' => $claim->submitted_quantity,
            'certifiedQuantity' => $claim->certified_quantity,
            'qsCertifiedAt' => $claim->qs_certified_at,
            'reCertifiedAt' => $claim->re_certified_at,
            'lines' => array_map(fn (object $line): array => [
                'claimLineId' => $line->claim_line_id,
                'workItemId' => $line->work_item_id,
                'acceptedQuantityRef' => [
                    'recordType' => 'accepted-quantity',
                    'recordId' => $line->accepted_quantity_id,
                    'businessVersion' => $line->accepted_quantity_business_version,
                ],
                'acceptedQuantity' => $line->accepted_quantity,
                'unit' => $line->unit,
                'submittedQuantity' => $line->submitted_quantity,
                'remainingClaimableQuantity' => $line->remaining_claimable_quantity,
                'conditions' => $line->conditions,
                'qsEvidenceFileVersionIds' => $line->qs_evidence_file_version_ids,
                'qsLineDecision' => $line->qs_line_decision === null ? null : [
                    'certifiedQuantity' => $line->qs_line_decision['certified_quantity'],
                    'measuredQuantity' => $line->qs_line_decision['measured_quantity'],
                    'reductionReason' => $line->qs_line_decision['reduction_reason'],
                ],
            ], $claim->lines),
        ], $this->claims->pendingOwnerClaimsForContract(
            $contract->id,
            $contract->projectId,
            $contract->businessVersion,
            $account->id,
        ));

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
            'ipc.owner-approve',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Payment',
            recordState: 're-certified',
        ));
    }
}
