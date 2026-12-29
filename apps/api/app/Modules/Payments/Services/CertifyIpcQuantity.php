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
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class CertifyIpcQuantity
{
    /** @var list<string> */
    private const ROLES = ['execution-quantity-surveyor'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private FileVersionRepository $fileVersions,
        private ProjectNotifications $projectNotifications,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,qs_quantity:string,reduction_reason:?string,line_decisions?:list<array{claim_line_id:string,certified_quantity:string,reduction_reason:?string,measured_quantity:?string,evidence_file_version_ids?:list<string>}>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            $claim = $this->claims->claimForUpdate($input['claim_id']);
            // A variation claim is checked and certified by % done (VariationPayments), never by quantity.
            if (! $this->contractIsAvailable($contract) || ! $this->isExactSubmittedClaim($claim, $contract, $input) || VariationClaims::is($claim->id)) {
                return ['status' => 'source-changed'];
            }
            if ((string) $claim->submitted_by_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }
            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->claims->qsCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = $this->claims->qsDecisionForClaimForUpdate($claim->id);
                if ($decision === null || $prior->decision_id !== $decision->id) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $event = is_array($result) && is_string($result['eventId'] ?? null)
                        ? $this->claims->qsEventForDecisionForUpdate($decision->id, $result['eventId'])
                        : null;
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $expectedTarget = ['recordType' => 'ipc-claim', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
                $expectedReference = ['recordType' => 'ipc-qs-decision', 'recordId' => $decision->id, 'businessVersion' => (int) $decision->business_version];
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['state'] ?? null) !== 'qs-certified'
                    || ! Json::sameValue($result['reference'] ?? null, $expectedReference) || ! Json::sameValue($result['target'] ?? null, $expectedTarget)
                    || ($result['certifiedQuantity'] ?? null) !== (string) $decision->certified_quantity
                    || ($result['reductionReason'] ?? null) !== $decision->reduction_reason
                    || $decision->claim_id !== $claim->id || $decision->contract_id !== $contract->id
                    || (int) $decision->target_business_version !== $input['expected_business_version']
                    || (int) $decision->target_concurrency_version !== $input['expected_concurrency_version']
                    || $decision->qs_customer_account_id !== $account->id
                    || ! $this->qsLinesMatchReceipt($this->claims->qsLineDecisionsForUpdate($decision->id), $result['lines'] ?? null, $decision, $account->id)
                    || $event === null || $event->scope_company_id !== $account->company_id
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $result['eventId']
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $account->company_id
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== 'execution-quantity-surveyor'
                    || ($eventBody['transition'] ?? null) !== 'ipc.qs-certify') {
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
            if ($this->claims->qsDecisionForClaimForUpdate($claim->id) !== null) {
                return ['status' => 'already-certified'];
            }

            $submittedQuantity = $this->claims->submittedQuantityForClaim($claim->id);
            if (! $this->claims->quantityIsNonNegativeAndAtMost($input['qs_quantity'], $submittedQuantity)) {
                return ['status' => 'quantity-exceeded'];
            }
            if (($input['line_decisions'] ?? null) === null && $this->claims->quantityIsLessThan($input['qs_quantity'], $submittedQuantity) && $input['reduction_reason'] === null) {
                return ['status' => 'reduction-reason-required'];
            }

            $claimLines = $this->claims->claimLinesForUpdate($claim->id);
            $providedLines = $input['line_decisions'] ?? null;
            $explicitPositions = $providedLines !== null;
            if ($providedLines === null) {
                // Old aggregate requests remain valid only when the exact line position is unambiguous.
                if (count($claimLines) === 1) {
                    $providedLines = [[
                        'claim_line_id' => (string) $claimLines[0]->id,
                        'certified_quantity' => $input['qs_quantity'],
                        'reduction_reason' => $input['reduction_reason'],
                        'measured_quantity' => null,
                        'evidence_file_version_ids' => [],
                    ]];
                } elseif (! $this->claims->quantityIsLessThan($input['qs_quantity'], $submittedQuantity)) {
                    $providedLines = array_map(static fn (object $line): array => [
                        'claim_line_id' => (string) $line->id,
                        'certified_quantity' => (string) $line->claimed_quantity,
                        'reduction_reason' => null,
                        'measured_quantity' => null,
                        'evidence_file_version_ids' => [],
                    ], $claimLines);
                } else {
                    return ['status' => 'line-allocation-required'];
                }
            }
            $byId = [];
            foreach ($providedLines as $lineDecision) {
                if (isset($byId[$lineDecision['claim_line_id']])) {
                    return ['status' => 'line-allocation-invalid'];
                }
                $byId[$lineDecision['claim_line_id']] = $lineDecision;
            }
            if (count($byId) !== count($claimLines)) {
                return ['status' => 'line-allocation-invalid'];
            }
            $lineTotal = '0.000000000';
            $normalizedLineDecisions = [];
            $certifiedByAcceptedSource = [];
            $maximumByAcceptedSource = [];
            foreach ($claimLines as $line) {
                $position = $byId[(string) $line->id] ?? null;
                if ($position === null || ! $this->claims->quantityIsNonNegativeAndAtMost($position['certified_quantity'], (string) $line->claimed_quantity)) {
                    return ['status' => 'line-allocation-invalid'];
                }
                $reduced = $this->claims->quantityIsLessThan($position['certified_quantity'], (string) $line->claimed_quantity);
                $reason = $position['reduction_reason'] ?? null;
                $evidenceRefs = $this->qsEvidenceRefs($position['evidence_file_version_ids'] ?? [], $account->id, $account->company_id, $contract->projectId, $contract->id, (string) $line->id, $input['expected_business_version']);
                if ($evidenceRefs === null) {
                    return ['status' => 'line-evidence-invalid'];
                }
                if ($reduced && (! is_string($reason) || trim($reason) === '')) {
                    return ['status' => 'reduction-reason-required'];
                }
                if (! $reduced && $reason !== null) {
                    return ['status' => 'line-allocation-invalid'];
                }
                $sourceKey = $line->site_accepted_quantity_id.':'.$line->site_quantity_business_version;
                $maximumSupported = $maximumByAcceptedSource[$sourceKey] ?? $this->claims->maximumSupportedQuantityForClaimLine($claim->id, (string) $line->id);
                if ($maximumSupported === null) {
                    return ['status' => 'source-changed'];
                }
                $maximumByAcceptedSource[$sourceKey] = $maximumSupported;
                $certifiedByAcceptedSource[$sourceKey] = $this->claims->sumQuantities([
                    $certifiedByAcceptedSource[$sourceKey] ?? '0.000000000',
                    $position['certified_quantity'],
                ]);
                if (! $this->claims->quantityIsNonNegativeAndAtMost($certifiedByAcceptedSource[$sourceKey], $maximumSupported)) {
                    return ['status' => 'unsupported-excess'];
                }
                $measuredQuantity = $position['measured_quantity'] ?? null;
                if ($measuredQuantity !== null && ! $this->claims->quantityIsNonNegativeAndAtMost($measuredQuantity, '999999999999999999999.999999999')) {
                    return ['status' => 'line-allocation-invalid'];
                }
                $normalizedLineDecisions[] = [
                    'line' => $line,
                    'quantity' => $position['certified_quantity'],
                    'measuredQuantity' => $measuredQuantity,
                    'reason' => $reason,
                    'evidenceRefs' => $evidenceRefs,
                ];
                $lineTotal = $this->claims->sumQuantities([$lineTotal, $position['certified_quantity']]);
            }
            if ($lineTotal !== $input['qs_quantity']) {
                return ['status' => 'line-allocation-total-mismatch'];
            }

            $at = now();
            $decisionId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $target = ['recordType' => 'ipc-claim', 'recordId' => $input['claim_id'], 'businessVersion' => (int) $claim->business_version];
            $reference = ['recordType' => 'ipc-qs-decision', 'recordId' => $decisionId, 'businessVersion' => 1];
            $ipcVersion = ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
            $result = [
                'reference' => $reference,
                'target' => $target,
                'eventId' => $eventId,
                'outcome' => 'committed',
                'state' => 'qs-certified',
                'certifiedQuantity' => $input['qs_quantity'],
                'reductionReason' => $input['reduction_reason'],
                'lines' => array_map(static fn (array $entry): array => [
                    'claimLineId' => $entry['line']->id,
                    'claimedQuantity' => (string) $entry['line']->claimed_quantity,
                    'certifiedQuantity' => $entry['quantity'],
                    'measuredQuantity' => $entry['measuredQuantity'],
                    'reductionReason' => $entry['reason'],
                    'evidenceFileVersionIds' => array_column($entry['evidenceRefs'], 'fileVersionId'),
                ], $normalizedLineDecisions),
            ];
            $this->claims->createQsDecision([
                'id' => $decisionId,
                'claim_id' => $claim->id,
                'contract_id' => $contract->id,
                'target_business_version' => $input['expected_business_version'],
                'target_concurrency_version' => $input['expected_concurrency_version'],
                'certified_quantity' => $input['qs_quantity'],
                'reduction_reason' => $input['reduction_reason'],
                'qs_customer_account_id' => $account->id,
                'business_version' => 1,
                'decided_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            foreach ($normalizedLineDecisions as $entry) {
                $this->claims->createQsLineDecision([
                    'id' => (string) Str::uuid(), 'decision_id' => $decisionId, 'claim_id' => $claim->id,
                    'claim_line_id' => $entry['line']->id, 'target_business_version' => $input['expected_business_version'],
                    'claimed_quantity' => $entry['line']->claimed_quantity, 'certified_quantity' => $entry['quantity'],
                    'measured_quantity' => $entry['measuredQuantity'],
                    'reduction_reason' => $entry['reason'], 'qs_customer_account_id' => $account->id,
                    'evidence_refs' => json_encode($entry['evidenceRefs'], JSON_THROW_ON_ERROR),
                    'decided_at' => $at, 'created_at' => $at, 'updated_at' => $at,
                ]);
            }
            $this->claims->createQsCommand([
                'command_id' => $input['command_id'],
                'decision_id' => $decisionId,
                'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.qs-certify', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id, 'metadata' => json_encode(['decisionId' => $decisionId, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                $ipcVersion,
                ['projectId' => $contract->projectId, 'companyId' => $account->company_id, 'contractId' => $contract->id],
                $at,
                $account->id,
                'execution-quantity-surveyor',
                $input['command_id'],
                'ipc.qs-certify',
            );
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim-qs-decision', 'aggregate_id' => $decisionId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->projectNotifications->recordIfCurrent(
                $eventId,
                $contract->projectId,
                (string) $claim->submitted_by_customer_account_id,
                PaymentIpcQuantityDecisionNoticeResolver::SOURCE_TYPE,
                $decisionId,
                1,
            );

            return ['status' => 'certified', 'result' => $result];
        }, 3);
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{expected_business_version:int,expected_concurrency_version:int} $input */
    private function isExactSubmittedClaim(?object $claim, SiteContractSnapshot $contract, array $input): bool
    {
        return $claim !== null
            && $claim->contract_id === $contract->id
            && $claim->project_id === $contract->projectId
            && (int) $claim->contract_business_version === $contract->businessVersion
            && $claim->state === 'submitted'
            && (int) $claim->business_version === $input['expected_business_version']
            && (int) ($claim->record_version ?? $claim->business_version) === $input['expected_concurrency_version'];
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

    /** @param list<object> $rows
     */
    private function qsLinesMatchReceipt(array $rows, mixed $receiptLines, object $decision, string $actorId): bool
    {
        if (! is_array($receiptLines) || ! array_is_list($receiptLines) || count($rows) !== count($receiptLines)) {
            return false;
        }
        $byLine = [];
        foreach ($receiptLines as $line) {
            if (! is_array($line) || ! is_string($line['claimLineId'] ?? null) || isset($byLine[$line['claimLineId']])) {
                return false;
            }
            $byLine[$line['claimLineId']] = $line;
        }
        foreach ($rows as $row) {
            $line = $byLine[$row->claim_line_id] ?? null;
            if (! is_array($line)) {
                return false;
            }
            try {
                $evidenceRefs = json_decode($row->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return false;
            }
            if (! is_array($evidenceRefs) || ! array_is_list($evidenceRefs)) {
                return false;
            }
            $evidenceIds = [];
            foreach ($evidenceRefs as $ref) {
                if (! is_array($ref) || ! is_string($ref['fileVersionId'] ?? null)) {
                    return false;
                }
                $evidenceIds[] = $ref['fileVersionId'];
            }
            if ($row->decision_id !== $decision->id || $row->claim_id !== $decision->claim_id
                || (int) $row->target_business_version !== (int) $decision->target_business_version
                || $row->qs_customer_account_id !== $actorId
                || ($line['claimedQuantity'] ?? null) !== (string) $row->claimed_quantity
                || ($line['certifiedQuantity'] ?? null) !== (string) $row->certified_quantity
                || ($line['measuredQuantity'] ?? null) !== ($row->measured_quantity === null ? null : (string) $row->measured_quantity)
                || ($line['reductionReason'] ?? null) !== $row->reduction_reason
                || ($line['evidenceFileVersionIds'] ?? null) !== $evidenceIds) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  list<string>  $ids
     * @return list<array<string,mixed>>|null
     */
    private function qsEvidenceRefs(array $ids, string $actorId, string $companyId, string $projectId, string $contractId, string $lineId, int $businessVersion): ?array
    {
        if (count($ids) > 20 || count(array_unique($ids)) !== count($ids)) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $metadata = $this->fileVersions->findByFileVersionId($id, new ScopedFileVersionLookup(
                projectId: $projectId, uploaderActorId: $actorId, uploaderCompanyId: $companyId, scopeCompanyId: $companyId,
                owningRecordType: 'ipc-claim-line', owningRecordId: $lineId, businessVersion: $businessVersion, scopeContractId: $contractId,
            ));
            if ($metadata === null || $metadata->evidenceKind !== 'ipc-qs-decision') {
                return null;
            }
            $refs[] = $metadata->evidenceRef;
        }

        return $refs;
    }

    /** @param array<string, mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId,
            'contractId' => $input['contract_id'],
            'claimId' => $input['claim_id'],
            'expectedBusinessVersion' => $input['expected_business_version'],
            'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
            'qsQuantity' => $input['qs_quantity'],
            'reductionReason' => $input['reduction_reason'],
            'lineDecisions' => $input['line_decisions'] ?? null,
        ], JSON_THROW_ON_ERROR));
    }
}
