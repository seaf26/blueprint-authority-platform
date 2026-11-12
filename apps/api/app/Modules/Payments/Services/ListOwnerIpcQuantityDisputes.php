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

final readonly class ListOwnerIpcQuantityDisputes
{
    /** @var list<string> */
    private const ROLES = ['owner-project-manager', 'owner-finance'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private IpcClaimRepository $claims) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $actor->company_id !== $contract->ownerCompanyId || ! $this->authorized($actor->id, $contract)) {
            return ['status' => 'denied'];
        }
        $canResolve = $contract->paymentQuantityDisputeOwnerResolutionAction === 'payments.ipc.quantity-dispute.owner-resolve'
            && $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'payments.ipc.quantity-dispute.owner-resolve',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                recordState: 'disputed',
            )) !== [];
        $fileVersionIds = static function (string $json): array {
            $references = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($references) || ! array_is_list($references)) {
                return [];
            }

            return array_values(array_filter(array_map(
                static fn (mixed $reference): mixed => is_array($reference) ? ($reference['fileVersionId'] ?? null) : null,
                $references,
            ), static fn (mixed $id): bool => is_string($id) && $id !== ''));
        };
        $items = array_map(static function (object $row) use ($canResolve, $fileVersionIds): array {
            $ownerResolved = $row->owner_actor_id !== null;

            return [
                'disputeId' => $row->dispute_id,
                'claimRef' => ['recordType' => 'ipc-version', 'recordId' => $row->claim_id, 'businessVersion' => (int) $row->ipc_business_version],
                'claimLineId' => $row->claim_line_id,
                'originalClaimedQuantity' => (string) $row->original_claimed_quantity,
                'qsQuantity' => (string) $row->qs_quantity,
                'qsReductionReason' => $row->qs_reduction_reason,
                'contractorEvidenceFileVersionIds' => $fileVersionIds((string) $row->contractor_evidence_refs),
                'qsEvidenceFileVersionIds' => $fileVersionIds((string) $row->qs_evidence_refs),
                'contractorActorId' => $row->contractor_customer_account_id,
                'submittedAt' => $row->submitted_at,
                'qsActorId' => $row->qs_customer_account_id,
                'qsDecidedAt' => $row->qs_decided_at,
                'reDecision' => $row->re_recorded_at === null ? null : [
                    'supportedQuantity' => (string) $row->re_supported_quantity,
                    'rationale' => $row->re_rationale,
                    'actorId' => $row->re_actor_id,
                    'recordedAt' => $row->re_recorded_at,
                    'evidenceFileVersionIds' => $fileVersionIds((string) $row->re_evidence_refs),
                ],
                'escalatedBy' => $row->escalated_by,
                'escalatedAt' => $row->escalated_at,
                'status' => $ownerResolved ? 'owner-determined-unaccepted' : 'unresolved',
                'canResolve' => ! $ownerResolved && $canResolve,
                'ownerDecision' => $ownerResolved ? ['supportedQuantity' => (string) $row->owner_supported_quantity, 'rationale' => $row->owner_rationale, 'actorId' => $row->owner_actor_id, 'recordedAt' => $row->owner_recorded_at] : null,
            ];
        }, $this->claims->ownerEscalatedQuantityDisputes($contract->id, $contract->projectId, $contract->businessVersion));

        return ['status' => 'ok', 'items' => $items];
    }

    private function authorized(string $actorId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest($actorId, 'contract.read', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::ROLES, phase: 'Execution', recordState: $contract->state));
    }
}
