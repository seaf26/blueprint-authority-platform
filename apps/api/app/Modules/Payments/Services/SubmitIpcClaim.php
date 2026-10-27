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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class SubmitIpcClaim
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

    /**
     * @param  array{command_id:string,contract_id:string,lines:list<array{accepted_quantity_id:string,accepted_quantity_business_version:int,claimed_quantity:string}>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($account, $input): array {
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->contractIsAvailable($contract) || $contract->awardedCompanyId !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->claims->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                $result['outcome'] = 'historical-result';

                return ['status' => 'replayed', 'result' => $result];
            }

            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }
            if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'source-changed'];
            }

            $sources = [];
            $claimWorkItemId = null;
            $claimUnit = null;
            foreach ($input['lines'] as $line) {
                $source = $this->siteQuantities->findAcceptedQuantity($contract->id, $line['accepted_quantity_id'], $line['accepted_quantity_business_version'], forUpdate: true);
                if ($source === null || $source->contractId !== $contract->id || $source->projectId !== $contract->projectId
                    || $source->contractBusinessVersion !== $contract->businessVersion || ! in_array($source->grade, ['A', 'B'], true)
                    || ($source->grade === 'A' && $source->condition !== null)
                    || ($source->grade === 'B' && ($source->condition === null
                        || ($source->condition['responsibleCompanyId'] ?? null) !== $contract->awardedCompanyId
                        || ($source->condition['status'] ?? null) !== 'open'))
                    || $source->evidenceRefs === []
                    || count(array_filter($source->evidenceRefs, static fn (array $ref): bool => isset($ref['fileVersionId']))) !== count($source->evidenceRefs)) {
                    return ['status' => 'source-changed'];
                }

                $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $source->contractWorkItemId, $contract->businessVersion);
                if ($workItem === null || $workItem->projectId !== $contract->projectId || $workItem->contractBusinessVersion !== $contract->businessVersion
                    || $workItem->sourceFileVersionId !== $contract->termsFileVersionId || $workItem->unit !== $source->unit) {
                    return ['status' => 'source-changed'];
                }
                if (($claimWorkItemId !== null && $claimWorkItemId !== $workItem->id)
                    || ($claimUnit !== null && $claimUnit !== $workItem->unit)) {
                    return ['status' => 'work-item-mismatch'];
                }
                $claimWorkItemId = $workItem->id;
                $claimUnit = $workItem->unit;

                $previouslySubmitted = $this->claims->submittedQuantityForSource($source->id, $source->businessVersion);
                if (! $this->claims->quantityFits($source->acceptedQuantity, $previouslySubmitted, $line['claimed_quantity'])) {
                    return ['status' => 'quantity-exceeded'];
                }
                $sources[] = [$source, $line['claimed_quantity']];
            }

            $at = now();
            $claimId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $recordRef = ['recordType' => 'ipc-claim', 'recordId' => $claimId, 'businessVersion' => 1];
            $resultLines = [];
            $allConditions = [];
            $allWarnings = [];
            $allEvidenceRefs = [];
            $this->claims->createClaim([
                'id' => $claimId,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'contractor_company_id' => $account->company_id,
                'submitted_by_customer_account_id' => $account->id,
                'state' => 'submitted',
                'business_version' => 1,
                'submitted_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            foreach ($sources as [$source, $claimedQuantity]) {
                $lineId = (string) Str::uuid();
                $this->claims->createLine([
                    'id' => $lineId,
                    'claim_id' => $claimId,
                    'site_accepted_quantity_id' => $source->id,
                    'site_quantity_business_version' => $source->businessVersion,
                    'site_grade_decision_id' => $source->gradeDecisionId,
                    'site_grade' => $source->grade,
                    'site_inspection_request_id' => $source->inspectionRequestId,
                    'contract_work_item_id' => $source->contractWorkItemId,
                    'contract_business_version' => $source->contractBusinessVersion,
                    'accepted_quantity' => $source->acceptedQuantity,
                    'claimed_quantity' => $claimedQuantity,
                    'unit' => $source->unit,
                    'condition_snapshot' => $source->condition === null ? null : json_encode($source->condition, JSON_THROW_ON_ERROR),
                    'evidence_refs' => json_encode($source->evidenceRefs, JSON_THROW_ON_ERROR),
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
                $resultLines[] = [
                    'acceptedQuantityRef' => ['recordType' => 'accepted-quantity', 'recordId' => $source->id, 'businessVersion' => $source->businessVersion],
                    'gradeDecisionRef' => ['recordType' => 'inspection-grade', 'recordId' => $source->gradeDecisionId, 'businessVersion' => $source->gradeDecisionBusinessVersion],
                    'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $source->inspectionRequestId, 'businessVersion' => $source->inspectionBusinessVersion],
                    'grade' => $source->grade,
                    'acceptedQuantity' => $source->acceptedQuantity,
                    'claimedQuantity' => $claimedQuantity,
                    'unit' => $source->unit,
                    'conditions' => $source->condition === null ? [] : [$source->condition],
                    'evidenceFileVersionIds' => array_map(static fn (array $ref): string => (string) $ref['fileVersionId'], $source->evidenceRefs),
                ];
                if ($source->condition !== null) {
                    $allConditions[] = $source->condition;
                    $allWarnings[] = (string) $source->condition['description'];
                }
                $allEvidenceRefs = array_merge($allEvidenceRefs, $source->evidenceRefs);
            }

            $result = [
                'reference' => $recordRef,
                'eventId' => $eventId,
                'outcome' => 'committed',
                'state' => 'submitted',
                'lines' => $resultLines,
                'siteGradeConditions' => $allConditions,
                'siteWarnings' => $allWarnings,
            ];
            $this->claims->createCommand([
                'command_id' => $input['command_id'], 'claim_id' => $claimId, 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.submit', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claimId, 'metadata' => json_encode(['lineCount' => count($resultLines)], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = [
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'payments', 'version' => '0.1.0'], 'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'contractor-site-engineer'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => [
                    'kind' => 'workflow-transition',
                    'transition' => 'payments.ipc.submit',
                    'result' => $recordRef,
                    'recordRef' => $recordRef,
                    'acceptedQuantityRefs' => array_map(static fn (array $line): array => $line['acceptedQuantityRef'], $resultLines),
                    'siteGradeConditions' => $allConditions,
                    'siteWarnings' => $allWarnings,
                    'evidenceRefs' => $allEvidenceRefs,
                ],
            ];
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim', 'aggregate_id' => $claimId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

            return ['status' => 'submitted', 'result' => $result];
        }, 3);
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payments.ipc.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'submitted',
        ));
    }

    /** @param array<string, mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        $lines = $input['lines'];
        usort($lines, static fn (array $left, array $right): int => strcmp($left['accepted_quantity_id'], $right['accepted_quantity_id']));

        return hash('sha256', json_encode(['actorId' => $actorId, 'contractId' => $input['contract_id'], 'lines' => $lines], JSON_THROW_ON_ERROR));
    }
}
