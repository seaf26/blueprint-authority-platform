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
use Illuminate\Support\Carbon;

final readonly class ListActorIpcQuantityDisputes
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private IpcClaimRepository $claims) {}

    /** @return array{status:string,options?:list<array<string,mixed>>,items?:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId, string $audience): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if (! in_array($audience, ['contractor', 're'], true) || $actor === null || ! $this->available($contract)) {
            return ['status' => 'denied'];
        }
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
        if ($audience === 'contractor') {
            if ($actor->company_id !== $contract->awardedCompanyId || $contract->paymentQuantityDisputeContractorAction !== 'payments.ipc.quantity-dispute.submit'
                || ! $this->allows($actor->id, $contract, 'payments.ipc.quantity-dispute.submit', ['contractor-site-manager'], AppointmentRequirement::None, 'submitted')) {
                return ['status' => 'denied'];
            }
            $options = array_map(static fn (object $row): array => [
                'claimId' => $row->claim_id, 'claimLineId' => $row->claim_line_id, 'ipcBusinessVersion' => (int) $row->ipc_business_version,
                'originalClaimedQuantity' => (string) $row->original_claimed_quantity, 'qsQuantity' => (string) $row->qs_quantity,
                'qsReductionReason' => $row->qs_reduction_reason,
                'contractorEvidenceFileVersionIds' => $fileVersionIds((string) $row->contractor_evidence_refs),
                'qsEvidenceFileVersionIds' => $fileVersionIds((string) ($row->qs_evidence_refs ?? '[]')),
            ], $this->claims->contractorQuantityDisputeOptions($contract->id, $contract->projectId, $contract->businessVersion, $actor->id));
            $disputes = $this->claims->quantityDisputesForActor($contract->id, $contract->projectId, $contract->businessVersion, $actor->id, 'contractor');
        } else {
            if ($contract->paymentQuantityReviewWindowSeconds === null || $contract->paymentQuantityReviewWindowSeconds < 1 || $contract->paymentQuantityDisputeReReviewAction !== 'payments.ipc.quantity-dispute.re-review'
                || ! $this->allows($actor->id, $contract, 'payments.ipc.quantity-dispute.re-review', ['execution-resident-engineer'], AppointmentRequirement::Execution, 'disputed')) {
                return ['status' => 'denied'];
            }
            $options = [];
            $disputes = $this->claims->quantityDisputesForActor($contract->id, $contract->projectId, $contract->businessVersion, $actor->id, 're');
            $disputes = array_values(array_filter($disputes, fn (object $row): bool => Carbon::parse($row->submitted_at)->addSeconds($contract->paymentQuantityReviewWindowSeconds)->greaterThan(now())));
        }
        $items = array_map(static fn (object $row): array => [
            'disputeId' => $row->dispute_id, 'claimId' => $row->claim_id, 'claimLineId' => $row->claim_line_id,
            'ipcBusinessVersion' => (int) $row->ipc_business_version, 'originalClaimedQuantity' => (string) $row->original_claimed_quantity,
            'qsQuantity' => (string) $row->qs_quantity, 'qsReductionReason' => $row->qs_reduction_reason,
            'contractorEvidenceFileVersionIds' => $fileVersionIds((string) $row->contractor_evidence_refs),
            'qsEvidenceFileVersionIds' => $fileVersionIds((string) ($row->qs_evidence_refs ?? '[]')),
            'reDecision' => $row->re_recorded_at === null ? null : ['supportedQuantity' => (string) $row->re_supported_quantity, 'rationale' => $row->re_rationale, 'actorId' => $row->re_actor_id, 'recordedAt' => $row->re_recorded_at, 'evidenceFileVersionIds' => $fileVersionIds((string) $row->re_evidence_refs)],
            'escalated' => $row->escalation_id !== null,
        ], $disputes);

        return ['status' => 'ok', 'options' => $options, 'items' => $items];
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param list<string> $roles */
    private function allows(string $actorId, SiteContractSnapshot $contract, string $permission, array $roles, AppointmentRequirement $appointment, string $state): bool
    {
        return $this->access->allows(new ScopedAccessRequest($actorId, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles, phase: 'Execution', recordState: $state));
    }
}
