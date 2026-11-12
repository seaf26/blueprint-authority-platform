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
use App\Modules\Payments\Repositories\Contracts\IpcClaimDraftRepository;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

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
        private IpcClaimDraftRepository $drafts,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,lines:list<array{accepted_quantity_id:string,accepted_quantity_business_version:int,claimed_quantity:string}>,draft_id:string,draft_business_version:int,revision_of_claim_id?:string,expected_revision_business_version?:int}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        if (! is_string($input['draft_id'] ?? null) || ! is_int($input['draft_business_version'] ?? null)
            || $input['draft_business_version'] < 1) {
            return ['status' => 'draft-required'];
        }

        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->contractIsAvailable($contract) || $contract->awardedCompanyId !== $currentAccount->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->authorized($currentAccount->id, $contract)) {
                return ['status' => 'denied'];
            }
            if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'source-changed'];
            }

            $fingerprint = $this->fingerprint($currentAccount->id, $input);
            $prior = $this->claims->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $claimedRecord = $this->claims->claimForUpdate($prior->claim_id);
                if ($prior->actor_customer_account_id !== $currentAccount->id || ! hash_equals($prior->command_fingerprint, $fingerprint)
                    || $claimedRecord === null || $claimedRecord->contract_id !== $contract->id
                    || $claimedRecord->project_id !== $contract->projectId
                    || $claimedRecord->contractor_company_id !== $currentAccount->company_id
                    || $claimedRecord->submitted_by_customer_account_id !== $currentAccount->id
                    || (int) $claimedRecord->contract_business_version !== $contract->businessVersion
                    || $claimedRecord->state !== 'submitted') {
                    return ['status' => 'retry-conflict'];
                }

                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $event = is_array($result) && is_string($result['eventId'] ?? null)
                        ? $this->claims->submitEventForUpdate($claimedRecord->id, $result['eventId'])
                        : null;
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                $receiptRevisionParentType = null;
                $receiptRevisionParentId = null;
                $receiptRevisionParentVersion = null;
                $receiptRevision = $result['revisedFrom'] ?? null;
                if (is_array($result) && is_array($result['revisedFrom'] ?? null)) {
                    $receiptRevisionParentType = $receiptRevision['recordType'] ?? false;
                    $receiptRevisionParentId = $receiptRevision['recordId'] ?? false;
                    $receiptRevisionParentVersion = $receiptRevision['businessVersion'] ?? false;
                } elseif (is_array($result) && ($result['revisedFrom'] ?? null) !== null) {
                    $receiptRevisionParentType = false;
                    $receiptRevisionParentId = false;
                    $receiptRevisionParentVersion = false;
                }
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['state'] ?? null) !== 'submitted' || ! is_array($result['reference'] ?? null)
                    || ($result['reference']['recordType'] ?? null) !== 'ipc-claim'
                    || ($result['reference']['recordId'] ?? null) !== $claimedRecord->id
                    || ($result['reference']['businessVersion'] ?? null) !== (int) $claimedRecord->business_version
                    || $receiptRevisionParentId !== ($claimedRecord->revision_of_claim_id ?? null)
                    || ($claimedRecord->revision_of_claim_id === null
                        ? $receiptRevision !== null
                        : (! is_string($input['revision_of_claim_id'] ?? null)
                            || $receiptRevisionParentType !== 'ipc-version'
                            || $receiptRevisionParentVersion !== $input['expected_revision_business_version']))
                    || ! is_array($result['lines'] ?? null)
                    || ! $this->claimLinesMatchReceipt($this->claims->claimLinesForUpdate($claimedRecord->id), $result['lines'])
                    || $event === null || $event->scope_company_id !== $currentAccount->company_id
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $result['eventId']
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ($eventPayload['source'] ?? null) !== $result['reference']
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventBody['transition'] ?? null) !== ($claimedRecord->revision_of_claim_id === null ? 'payments.ipc.submit' : 'payments.ipc.revise')) {
                    return ['status' => 'retry-conflict'];
                }
                $result['outcome'] = 'historical-result';

                $replayedResult = [];
                foreach ($result as $key => $value) {
                    if (! is_string($key)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $replayedResult[$key] = $value;
                }

                return ['status' => 'replayed', 'result' => $replayedResult];
            }

            $revisionSource = null;
            if (isset($input['revision_of_claim_id'], $input['expected_revision_business_version'])) {
                $revisionSource = $this->claims->claimForUpdate($input['revision_of_claim_id']);
                $return = $revisionSource === null ? null : $this->claims->reReturnForClaimForUpdate($revisionSource->id);
                if ($revisionSource === null || $revisionSource->contract_id !== $contract->id
                    || $revisionSource->project_id !== $contract->projectId || $revisionSource->contractor_company_id !== $currentAccount->company_id
                    || $revisionSource->state !== 'submitted' || (int) $revisionSource->business_version !== $input['expected_revision_business_version']
                    || $return === null || $return->contract_id !== $contract->id
                    || (int) $return->target_business_version !== (int) $revisionSource->business_version
                    || $this->claims->hasRevisionForClaimForUpdate($revisionSource->id)) {
                    return ['status' => 'revision-unavailable'];
                }
            } elseif (isset($input['revision_of_claim_id']) || isset($input['expected_revision_business_version'])) {
                return ['status' => 'revision-unavailable'];
            }

            $sources = [];
            $acceptedSourceKeys = [];
            $claimWorkItemId = null;
            $claimUnit = null;
            foreach ($input['lines'] as $line) {
                $source = $this->siteQuantities->findAcceptedQuantity($contract->id, $line['accepted_quantity_id'], $line['accepted_quantity_business_version'], forUpdate: true);
                if ($source === null || $source->contractId !== $contract->id || $source->projectId !== $contract->projectId
                    || $source->contractBusinessVersion !== $contract->businessVersion) {
                    return ['status' => 'source-changed'];
                }
                $acceptedSourceKey = $source->id.':'.$source->businessVersion;
                if (isset($acceptedSourceKeys[$acceptedSourceKey])) {
                    return ['status' => 'quantity-exceeded'];
                }
                $acceptedSourceKeys[$acceptedSourceKey] = true;
                if (! in_array($source->grade, ['A', 'B'], true)) {
                    return ['status' => 'grade-not-claimable'];
                }
                if (($source->grade === 'A' && $source->condition !== null)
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

            if ($claimWorkItemId === null) {
                return ['status' => 'source-changed'];
            }
            $linkedDraft = $this->drafts->draftForWorkItemForUpdate($currentAccount->id, $contract->id, $claimWorkItemId);
            $expectedDraftLines = array_map(static fn (array $line): array => [
                'acceptedQuantityId' => $line['accepted_quantity_id'],
                'acceptedQuantityBusinessVersion' => $line['accepted_quantity_business_version'],
                'claimedQuantity' => $line['claimed_quantity'],
            ], $input['lines']);
            usort($expectedDraftLines, static fn (array $a, array $b): int => strcmp($a['acceptedQuantityId'], $b['acceptedQuantityId']));
            $storedDraftLinesJson = $linkedDraft === null ? null : $this->drafts->draftVersionLines($linkedDraft->id, $input['draft_business_version']);
            $storedDraftLines = $storedDraftLinesJson === null ? null : json_decode($storedDraftLinesJson, true, 512, JSON_THROW_ON_ERROR);
            if ($linkedDraft === null || $linkedDraft->id !== $input['draft_id'] || $linkedDraft->state !== 'active'
                || (int) $linkedDraft->business_version !== $input['draft_business_version']
                || (int) $linkedDraft->contract_business_version !== $contract->businessVersion
                || $storedDraftLines !== $expectedDraftLines) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $claimId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $claimVersion = $revisionSource === null ? 1 : (int) $revisionSource->business_version + 1;
            $recordRef = ['recordType' => 'ipc-claim', 'recordId' => $claimId, 'businessVersion' => $claimVersion];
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
                'revision_of_claim_id' => $revisionSource?->id,
                'state' => 'submitted',
                'business_version' => $claimVersion,
                'record_version' => $input['draft_business_version'],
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
                    'site_grade_decision_business_version' => $source->gradeDecisionBusinessVersion,
                    'site_grade' => $source->grade,
                    'site_inspection_request_id' => $source->inspectionRequestId,
                    'site_inspection_business_version' => $source->inspectionBusinessVersion,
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

            if ($linkedDraft !== null) {
                $draftVersion = (int) $linkedDraft->business_version + 1;
                $this->drafts->updateDraft($linkedDraft->id, [
                    'business_version' => $draftVersion,
                    'state' => 'submitted',
                    'submitted_claim_id' => $claimId,
                    'updated_at' => $at,
                ]);
                $this->drafts->createVersion([
                    'id' => (string) Str::uuid(), 'draft_id' => $linkedDraft->id, 'business_version' => $draftVersion,
                    'contract_business_version' => $contract->businessVersion, 'state' => 'submitted',
                    'lines' => json_encode($expectedDraftLines, JSON_THROW_ON_ERROR),
                    'recorded_by_customer_account_id' => $currentAccount->id, 'recorded_at' => $at,
                    'created_at' => $at, 'updated_at' => $at,
                ]);
                $this->drafts->appendAudit([
                    'id' => (string) Str::uuid(), 'action' => 'payments.ipc.draft.submit', 'draft_id' => $linkedDraft->id,
                    'actor_customer_account_id' => $currentAccount->id, 'company_id' => $currentAccount->company_id,
                    'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'business_version' => $draftVersion,
                    'metadata' => json_encode(['claimId' => $claimId, 'state' => 'submitted'], JSON_THROW_ON_ERROR),
                    'occurred_at' => $at, 'created_at' => $at,
                ]);
            }

            $result = [
                'reference' => $recordRef,
                'eventId' => $eventId,
                'outcome' => 'committed',
                'state' => 'submitted',
                'revisedFrom' => $revisionSource === null ? null : [
                    'recordType' => 'ipc-version', 'recordId' => $revisionSource->id, 'businessVersion' => (int) $revisionSource->business_version,
                ],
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
                    'transition' => $revisionSource === null ? 'payments.ipc.submit' : 'payments.ipc.revise',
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

        return hash('sha256', json_encode([
            'actorId' => $actorId,
            'contractId' => $input['contract_id'],
            'draftId' => $input['draft_id'] ?? null,
            'draftBusinessVersion' => $input['draft_business_version'] ?? null,
            'revisionOfClaimId' => $input['revision_of_claim_id'] ?? null,
            'expectedRevisionBusinessVersion' => $input['expected_revision_business_version'] ?? null,
            'lines' => $lines,
        ], JSON_THROW_ON_ERROR));
    }

    /** @param list<object> $rows
     * @param  array<mixed>  $receiptLines
     */
    private function claimLinesMatchReceipt(array $rows, array $receiptLines): bool
    {
        if (! array_is_list($receiptLines) || count($rows) !== count($receiptLines)) {
            return false;
        }
        $bySource = [];
        foreach ($receiptLines as $line) {
            if (! is_array($line)) {
                return false;
            }
            $acceptedRef = $line['acceptedQuantityRef'] ?? null;
            $gradeDecisionRef = $line['gradeDecisionRef'] ?? null;
            $inspectionRef = $line['inspectionRef'] ?? null;
            if (! is_array($acceptedRef) || ($acceptedRef['recordType'] ?? null) !== 'accepted-quantity'
                || ! is_string($acceptedRef['recordId'] ?? null)
                || ! is_int($acceptedRef['businessVersion'] ?? null) || $acceptedRef['businessVersion'] < 1
                || ! is_array($gradeDecisionRef) || ($gradeDecisionRef['recordType'] ?? null) !== 'inspection-grade'
                || ! is_string($gradeDecisionRef['recordId'] ?? null)
                || ! is_int($gradeDecisionRef['businessVersion'] ?? null) || $gradeDecisionRef['businessVersion'] < 1
                || ! is_array($inspectionRef) || ($inspectionRef['recordType'] ?? null) !== 'inspection-request'
                || ! is_string($inspectionRef['recordId'] ?? null)
                || ! is_int($inspectionRef['businessVersion'] ?? null) || $inspectionRef['businessVersion'] < 1) {
                return false;
            }
            $sourceId = $acceptedRef['recordId'] ?? null;
            if (! is_string($sourceId) || isset($bySource[$sourceId])) {
                return false;
            }
            $bySource[$sourceId] = $line;
        }
        foreach ($rows as $row) {
            $line = $bySource[$row->site_accepted_quantity_id] ?? null;
            if (! is_array($line)) {
                return false;
            }
            $acceptedRef = $line['acceptedQuantityRef'] ?? null;
            $gradeDecisionRef = $line['gradeDecisionRef'] ?? null;
            $inspectionRef = $line['inspectionRef'] ?? null;
            if (! is_array($acceptedRef) || ! is_array($gradeDecisionRef) || ! is_array($inspectionRef)) {
                return false;
            }
            try {
                $condition = $row->condition_snapshot === null
                    ? null
                    : json_decode($row->condition_snapshot, true, 512, JSON_THROW_ON_ERROR);
                $evidenceRefs = json_decode($row->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return false;
            }
            if (! is_array($evidenceRefs) || ! array_is_list($evidenceRefs)) {
                return false;
            }
            $evidenceIds = [];
            foreach ($evidenceRefs as $evidenceRef) {
                if (! is_array($evidenceRef) || ! is_string($evidenceRef['fileVersionId'] ?? null)) {
                    return false;
                }
                $evidenceIds[] = $evidenceRef['fileVersionId'];
            }
            $conditions = $condition === null ? [] : [$condition];
            if (($acceptedRef['recordType'] ?? null) !== 'accepted-quantity'
                || ($acceptedRef['recordId'] ?? null) !== $row->site_accepted_quantity_id
                || ($acceptedRef['businessVersion'] ?? null) !== (int) $row->site_quantity_business_version
                || ($gradeDecisionRef['recordType'] ?? null) !== 'inspection-grade'
                || ($gradeDecisionRef['recordId'] ?? null) !== $row->site_grade_decision_id
                || ! is_int($gradeDecisionRef['businessVersion'] ?? null)
                || $row->site_grade_decision_business_version === null
                || $gradeDecisionRef['businessVersion'] !== (int) $row->site_grade_decision_business_version
                || ($inspectionRef['recordType'] ?? null) !== 'inspection-request'
                || ($inspectionRef['recordId'] ?? null) !== $row->site_inspection_request_id
                || ! is_int($inspectionRef['businessVersion'] ?? null)
                || $row->site_inspection_business_version === null
                || $inspectionRef['businessVersion'] !== (int) $row->site_inspection_business_version
                || ($line['grade'] ?? null) !== $row->site_grade
                || ($line['acceptedQuantity'] ?? null) !== (string) $row->accepted_quantity
                || ($line['claimedQuantity'] ?? null) !== (string) $row->claimed_quantity
                || ($line['unit'] ?? null) !== $row->unit
                || ($line['conditions'] ?? null) != $conditions
                || ($line['evidenceFileVersionIds'] ?? null) !== $evidenceIds) {
                return false;
            }
        }

        return true;
    }
}
