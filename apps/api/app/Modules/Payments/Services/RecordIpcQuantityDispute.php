<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class RecordIpcQuantityDispute
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private FileVersionRepository $fileVersions,
    ) {}

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        try {
            return DB::transaction(function () use ($user, $account, $input): array {
                $currentAccount = $this->authority->customerAccountFor($user);
                if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                    return ['status' => 'denied'];
                }
                $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
                if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                    || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                    return ['status' => 'source-changed'];
                }

                if ($input['action'] === 'submit') {
                    return $this->submit($account, $contract, $input);
                }
                $dispute = $this->claims->quantityDisputeForUpdate($input['dispute_id']);
                if ($dispute === null || $dispute->contract_id !== $contract->id || $dispute->project_id !== $contract->projectId
                    || (int) $dispute->ipc_business_version !== $input['expected_business_version']) {
                    return ['status' => 'source-changed'];
                }
                if ($input['action'] === 're-review') {
                    return $this->review($account, $contract, $dispute, $input);
                }
                if ($input['action'] === 'escalate') {
                    return $this->escalate($account, $contract, $dispute, $input);
                }
                if ($input['action'] === 'owner-resolve') {
                    return $this->resolve($account, $contract, $dispute, $input);
                }

                return ['status' => 'invalid'];
            }, 3);
        } catch (QueryException $exception) {
            if ($this->claims->quantityDisputeCommandForUpdate($input['command_id']) !== null) {
                // A failed transaction cannot safely replay a persisted result from
                // outside the normal authorization path. Let the caller retry: a
                // fresh request rechecks identity, scope, and current authority
                // before it can return the immutable receipt.
                $currentAccount = $this->authority->customerAccountFor($user);
                if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                    return ['status' => 'denied'];
                }

                return ['status' => 'source-changed'];
            }
            throw $exception;
        }
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    private function submit(object $account, SiteContractSnapshot $contract, array $input): array
    {
        $claim = $this->claims->claimForUpdate($input['claim_id']);
        $line = $this->claims->claimLineForUpdate($input['claim_id'], $input['claim_line_id']);
        if ($claim === null || $line === null || $claim->contract_id !== $contract->id || $claim->project_id !== $contract->projectId
            || $claim->contractor_company_id !== $contract->awardedCompanyId || $claim->state !== 'submitted'
            || (int) $claim->contract_business_version !== $contract->businessVersion
            || (int) $claim->business_version !== $input['expected_business_version']) {
            return ['status' => 'source-changed'];
        }
        if ($account->company_id !== $contract->awardedCompanyId || $contract->paymentQuantityDisputeContractorAction !== 'payments.ipc.quantity-dispute.submit'
            || ! $this->allows($account->id, $contract, 'payments.ipc.quantity-dispute.submit', ['contractor-site-manager'], AppointmentRequirement::None, 'submitted')) {
            return ['status' => 'denied'];
        }

        $fingerprint = $this->fingerprint($account->id, $input);
        $prior = $this->prior($input['command_id'], $account->id, $fingerprint);
        if ($prior !== null) {
            return $prior;
        }

        $prior = $this->claims->quantityDisputeForLineForUpdate($claim->id, $line->id);
        if ($prior !== null) {
            return ['status' => 'already-disputed'];
        }
        $qsLine = DB::table('payment_ipc_claim_qs_line_decisions')->where('claim_id', $claim->id)->where('claim_line_id', $line->id)->lockForUpdate()->first();
        if ($qsLine === null) {
            $claimLines = $this->claims->claimLinesForUpdate($claim->id);
            $legacy = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            if (count($claimLines) === 1 && $legacy !== null) {
                $qsLine = (object) ['certified_quantity' => $legacy->certified_quantity, 'reduction_reason' => $legacy->reduction_reason];
            }
        }
        if ($qsLine === null || ! $this->claims->quantityIsLessThan((string) $qsLine->certified_quantity, (string) $line->claimed_quantity)
            || trim((string) $qsLine->reduction_reason) === '' || json_decode((string) ($qsLine->evidence_refs ?? '[]'), true) === []) {
            return ['status' => 'qs-reduction-required'];
        }

        $originalRefs = json_decode((string) $line->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        $byId = [];
        foreach ($originalRefs as $ref) {
            if (is_array($ref) && is_string($ref['fileVersionId'] ?? null)) {
                $byId[$ref['fileVersionId']] = $ref;
            }
        }
        $evidence = [];
        foreach ($input['evidence_file_version_ids'] as $fileVersionId) {
            if (! isset($byId[$fileVersionId])) {
                return ['status' => 'evidence-mismatch'];
            }
            $evidence[] = $byId[$fileVersionId];
        }
        if ($evidence === []) {
            return ['status' => 'evidence-required'];
        }

        $at = now();
        $id = (string) Str::uuid();
        $this->claims->createQuantityDispute([
            'id' => $id, 'claim_id' => $claim->id, 'claim_line_id' => $line->id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
            'ipc_business_version' => $claim->business_version, 'original_claimed_quantity' => $line->claimed_quantity,
            'qs_quantity' => $qsLine->certified_quantity, 'qs_reduction_reason' => $qsLine->reduction_reason,
            'contractor_evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR), 'contractor_customer_account_id' => $account->id,
            'contractor_company_id' => $account->company_id, 'submitted_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => 'payments.ipc.quantity-dispute.submit', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $id, 'claimLineId' => $line->id], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);

        $result = ['status' => 'submitted', 'data' => ['disputeId' => $id, 'claimId' => $claim->id, 'claimLineId' => $line->id, 'ipcBusinessVersion' => (int) $claim->business_version, 'originalClaimedQuantity' => (string) $line->claimed_quantity, 'qsQuantity' => (string) $qsLine->certified_quantity, 'qsReductionReason' => $qsLine->reduction_reason, 'evidenceRefs' => $evidence, 'submittedAt' => $at->toISOString(), 'status' => 'unresolved']];
        $this->saveReceipt($input, $account->id, $fingerprint, $id, $result);

        return $result;
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    private function review(object $account, SiteContractSnapshot $contract, object $dispute, array $input): array
    {
        if (! $this->allows($account->id, $contract, 'payments.ipc.quantity-dispute.re-review', ['execution-resident-engineer'], AppointmentRequirement::Execution, 'disputed')) {
            return ['status' => 'denied'];
        }
        if ($contract->paymentQuantityReviewWindowSeconds === null || $contract->paymentQuantityReviewWindowSeconds < 1
            || $contract->paymentQuantityDisputeReReviewAction !== 'payments.ipc.quantity-dispute.re-review') {
            return ['status' => 'configuration-unavailable'];
        }
        $fingerprint = $this->fingerprint($account->id, $input);
        $prior = $this->prior($input['command_id'], $account->id, $fingerprint);
        if ($prior !== null) {
            return $prior;
        }
        $deadline = Carbon::parse($dispute->submitted_at)->addSeconds($contract->paymentQuantityReviewWindowSeconds);
        if (now()->greaterThan($deadline)) {
            return ['status' => 'window-expired'];
        }
        $claim = $this->claims->claimForUpdate($dispute->claim_id);
        if ($claim === null || (int) $claim->business_version !== (int) $dispute->ipc_business_version
            || (int) $claim->business_version !== $input['expected_business_version']) {
            return ['status' => 'source-changed'];
        }
        $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
        if ($qs === null || $qs->qs_customer_account_id === $account->id || $claim->submitted_by_customer_account_id === $account->id) {
            return ['status' => 'denied'];
        }
        if (! $this->claims->quantityIsNonNegativeAndAtMost($input['supported_quantity'], (string) $dispute->original_claimed_quantity)) {
            return ['status' => 'quantity-invalid'];
        }
        $reEvidence = $this->reviewEvidenceRefs($input['evidence_file_version_ids'], $account->id, $account->company_id, $contract->projectId, $contract->id, $dispute->id, (int) $dispute->ipc_business_version);
        if ($reEvidence === null || $reEvidence === []) {
            return ['status' => 'evidence-mismatch'];
        }
        if ($this->claims->quantityDisputeActionForUpdate($dispute->id, 're-review') !== null) {
            return ['status' => 'already-decided'];
        }
        $at = now();
        $this->claims->createQuantityDisputeAction(['id' => (string) Str::uuid(), 'dispute_id' => $dispute->id, 'action' => 're-review', 'target_ipc_business_version' => $dispute->ipc_business_version, 'supported_quantity' => $input['supported_quantity'], 'rationale' => $input['rationale'], 'evidence_refs' => json_encode($reEvidence, JSON_THROW_ON_ERROR), 'actor_customer_account_id' => $account->id, 'actor_company_id' => $account->company_id, 'actor_role_id' => 'execution-resident-engineer', 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => 'payments.ipc.quantity-dispute.re-review', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $dispute->id, 'supportedQuantity' => $input['supported_quantity']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $result = ['status' => 'decided', 'data' => ['disputeId' => $dispute->id, 'supportedQuantity' => $input['supported_quantity'], 'rationale' => $input['rationale'], 'recordedAt' => $at->toISOString(), 'actorId' => $account->id, 'evidenceRefs' => $reEvidence, 'status' => $input['supported_quantity'] === (string) $dispute->qs_quantity ? 'reduction-upheld' : 'unresolved']];
        $this->saveReceipt($input, $account->id, $fingerprint, $dispute->id, $result);

        return $result;
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    private function escalate(object $account, SiteContractSnapshot $contract, object $dispute, array $input): array
    {
        if ($account->company_id !== $dispute->contractor_company_id || $account->id !== $dispute->contractor_customer_account_id) {
            return ['status' => 'denied'];
        }
        if (! $this->allows($account->id, $contract, 'payments.ipc.quantity-dispute.escalate', ['contractor-site-manager'], AppointmentRequirement::None, 'disputed')) {
            return ['status' => 'denied'];
        }
        if ($contract->paymentQuantityDisputeEscalationAction !== 'payments.ipc.quantity-dispute.escalate') {
            return ['status' => 'configuration-unavailable'];
        }
        $review = $this->claims->quantityDisputeActionForUpdate($dispute->id, 're-review');
        if ($review === null || (string) $review->supported_quantity !== (string) $dispute->qs_quantity) {
            return ['status' => 'not-escalatable'];
        }
        $claim = $this->claims->claimForUpdate($dispute->claim_id);
        if ($claim === null || (int) $claim->business_version !== $input['expected_business_version'] || (int) $claim->business_version !== (int) $dispute->ipc_business_version) {
            return ['status' => 'source-changed'];
        }
        $fingerprint = $this->fingerprint($account->id, $input);
        $prior = $this->prior($input['command_id'], $account->id, $fingerprint);
        if ($prior !== null) {
            return $prior;
        }
        if ($this->claims->quantityDisputeActionForUpdate($dispute->id, 'owner-escalation') !== null) {
            return ['status' => 'already-escalated'];
        }
        $at = now();
        $refs = json_decode((string) $dispute->contractor_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        $this->claims->createQuantityDisputeAction(['id' => (string) Str::uuid(), 'dispute_id' => $dispute->id, 'action' => 'owner-escalation', 'target_ipc_business_version' => $dispute->ipc_business_version, 'supported_quantity' => null, 'rationale' => 'The RE upheld the QS reduction; Contractor escalated for formal Owner resolution.', 'evidence_refs' => json_encode(['contractor' => $refs, 'qsPosition' => ['quantity' => $dispute->qs_quantity, 'reason' => $dispute->qs_reduction_reason], 'reDecision' => ['supportedQuantity' => $review->supported_quantity, 'rationale' => $review->rationale, 'evidenceRefs' => json_decode((string) $review->evidence_refs, true, 512, JSON_THROW_ON_ERROR)]], JSON_THROW_ON_ERROR), 'actor_customer_account_id' => $account->id, 'actor_company_id' => $account->company_id, 'actor_role_id' => 'contractor-site-manager', 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => 'payments.ipc.quantity-dispute.escalate', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $dispute->id], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $result = ['status' => 'escalated', 'data' => ['disputeId' => $dispute->id, 'status' => 'unresolved', 'escalatedAt' => $at->toISOString(), 'evidenceRefs' => ['contractor' => $refs, 'qs' => json_decode((string) DB::table('payment_ipc_claim_qs_line_decisions')->where('claim_id', $dispute->claim_id)->where('claim_line_id', $dispute->claim_line_id)->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR), 'reDecision' => ['supportedQuantity' => $review->supported_quantity, 'rationale' => $review->rationale, 'evidenceRefs' => json_decode((string) $review->evidence_refs, true, 512, JSON_THROW_ON_ERROR)]]]];
        $this->saveReceipt($input, $account->id, $fingerprint, $dispute->id, $result);

        return $result;
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    private function resolve(object $account, SiteContractSnapshot $contract, object $dispute, array $input): array
    {
        if ($account->company_id !== $contract->ownerCompanyId) {
            return ['status' => 'denied'];
        }
        $ownerRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest($account->id, 'payments.ipc.quantity-dispute.owner-resolve', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['owner-project-manager', 'owner-finance'], phase: 'Execution', recordState: 'disputed'));
        if ($ownerRoles === []) {
            return ['status' => 'denied'];
        }
        if ($contract->paymentQuantityDisputeOwnerResolutionAction !== 'payments.ipc.quantity-dispute.owner-resolve') {
            return ['status' => 'configuration-unavailable'];
        }
        if ($this->claims->quantityDisputeActionForUpdate($dispute->id, 'owner-escalation') === null) {
            return ['status' => 'not-escalated'];
        }
        $claim = $this->claims->claimForUpdate($dispute->claim_id);
        if ($claim === null || (int) $claim->business_version !== $input['expected_business_version'] || (int) $claim->business_version !== (int) $dispute->ipc_business_version) {
            return ['status' => 'source-changed'];
        }
        if (! $this->claims->quantityIsNonNegativeAndAtMost($input['supported_quantity'], (string) $dispute->original_claimed_quantity)) {
            return ['status' => 'quantity-invalid'];
        }
        $fingerprint = $this->fingerprint($account->id, $input);
        $prior = $this->prior($input['command_id'], $account->id, $fingerprint);
        if ($prior !== null) {
            return $prior;
        }
        if ($this->claims->quantityDisputeActionForUpdate($dispute->id, 'owner-resolution') !== null) {
            return ['status' => 'not-escalated'];
        }
        $re = $this->claims->quantityDisputeActionForUpdate($dispute->id, 're-review');
        if ($re === null) {
            return ['status' => 'not-escalated'];
        }
        $at = now();
        $qsEvidence = json_decode((string) DB::table('payment_ipc_claim_qs_line_decisions')->where('claim_id', $dispute->claim_id)->where('claim_line_id', $dispute->claim_line_id)->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR);
        $evidence = ['contractor' => json_decode((string) $dispute->contractor_evidence_refs, true, 512, JSON_THROW_ON_ERROR), 'qs' => $qsEvidence, 'qsPosition' => ['quantity' => $dispute->qs_quantity, 'reason' => $dispute->qs_reduction_reason], 'reDecision' => ['supportedQuantity' => $re->supported_quantity, 'rationale' => $re->rationale, 'evidenceRefs' => json_decode((string) $re->evidence_refs, true, 512, JSON_THROW_ON_ERROR)]];
        $ownerRole = $ownerRoles[0];
        $this->claims->createQuantityDisputeAction(['id' => (string) Str::uuid(), 'dispute_id' => $dispute->id, 'action' => 'owner-resolution', 'target_ipc_business_version' => $dispute->ipc_business_version, 'supported_quantity' => $input['supported_quantity'], 'rationale' => $input['rationale'], 'evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR), 'actor_customer_account_id' => $account->id, 'actor_company_id' => $account->company_id, 'actor_role_id' => $ownerRole, 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
        $this->claims->appendAudit(['id' => (string) Str::uuid(), 'action' => 'payments.ipc.quantity-dispute.owner-resolve', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $dispute->id, 'supportedQuantity' => $input['supported_quantity']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $result = ['status' => 'decided', 'data' => ['disputeId' => $dispute->id, 'supportedQuantity' => $input['supported_quantity'], 'rationale' => $input['rationale'], 'recordedAt' => $at->toISOString(), 'actorId' => $account->id, 'status' => 'owner-determined-unaccepted']];
        $this->saveReceipt($input, $account->id, $fingerprint, $dispute->id, $result);

        return $result;
    }

    /** @param list<string> $roles */
    private function allows(string $accountId, SiteContractSnapshot $contract, string $permission, array $roles, AppointmentRequirement $appointment, string $state): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles, phase: 'Execution', recordState: $state));
    }

    /** @return array{status:string,data?:array<string,mixed>}|null */
    private function prior(string $commandId, string $actorId, string $fingerprint): ?array
    {
        $prior = $this->claims->quantityDisputeCommandForUpdate($commandId);
        if ($prior === null) {
            return null;
        }
        if ($prior->actor_customer_account_id !== $actorId || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'idempotency-conflict'];
        }
        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
        $result['status'] = 'replayed';

        return $result;
    }

    /**
     * @param  array<string,mixed>  $input
     * @param  array<string,mixed>  $result
     */
    private function saveReceipt(array $input, string $actorId, string $fingerprint, ?string $disputeId, array $result): void
    {
        $this->claims->createQuantityDisputeCommand([
            'command_id' => $input['command_id'], 'action' => $input['action'], 'dispute_id' => $disputeId,
            'actor_customer_account_id' => $actorId, 'command_fingerprint' => $fingerprint,
            'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => now(),
        ]);
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        unset($input['command_id']);
        ksort($input);

        return hash('sha256', json_encode(['actorId' => $actorId, 'input' => $input], JSON_THROW_ON_ERROR));
    }

    /**
     * @param  list<string>  $ids
     * @return list<array<string,mixed>>|null
     */
    private function reviewEvidenceRefs(array $ids, string $actorId, string $companyId, string $projectId, string $contractId, string $disputeId, int $businessVersion): ?array
    {
        if (count($ids) < 1 || count($ids) > 20 || count(array_unique($ids)) !== count($ids)) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $metadata = $this->fileVersions->findByFileVersionId($id, new ScopedFileVersionLookup(
                projectId: $projectId, uploaderActorId: $actorId, uploaderCompanyId: $companyId, scopeCompanyId: $companyId,
                owningRecordType: 'ipc-quantity-dispute', owningRecordId: $disputeId, businessVersion: $businessVersion, scopeContractId: $contractId,
            ));
            if ($metadata === null || $metadata->evidenceKind !== 'ipc-quantity-dispute-re') {
                return null;
            }
            $refs[] = $metadata->evidenceRef;
        }

        return $refs;
    }
}
