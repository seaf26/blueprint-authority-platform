<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Support\Json;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class RecordIpcPaymentInstallment
{
    private const ROLE = 'owner-finance';

    public function __construct(
        private CurrentCustomerAccountReader $authority,
        private ScopedAccessAuthorizer $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
        private FileVersionRepository $fileVersions,
    ) {}

    /**
     * @param  array{command_id:string,claim_id:string,contract_id:string,expected_business_version:int,expected_concurrency_version:int,retry_key:string,verified_transfer_id:string,transfer_reference:string,amount_minor:int,currency:string,transferred_at:string,evidence_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        try {
            return DB::transaction(function () use ($user, $account, $input): array {
                $current = $this->authority->customerAccountFor($user);
                if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                    return ['status' => 'denied'];
                }

                $claim = $this->claims->claimForUpdate($input['claim_id']);
                $contract = $claim === null ? null : $this->contracts->contractForSiteForUpdate($claim->contract_id);
                if (! $this->contractIsAvailable($contract) || ! $this->isExactClaim($claim, $contract, $input)) {
                    return ['status' => 'source-changed'];
                }
                if ($account->company_id !== $contract->ownerCompanyId || ! $this->authorized($account->id, $contract)) {
                    return ['status' => 'denied'];
                }

                $instruction = $this->claims->ownerInstructionForClaimForUpdate($claim->id);
                $payable = $this->ledger->approvedPayableForClaimForUpdate($claim->id);
                $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
                $re = $this->claims->reCertificationForClaimForUpdate($claim->id);
                if ($instruction === null || $payable === null || $qs === null || $re === null
                    || $instruction->claim_id !== $claim->id || $instruction->contract_id !== $contract->id
                    || $payable->instruction_id !== $instruction->id || $payable->claim_id !== $claim->id
                    || (int) $payable->claim_business_version !== (int) $claim->business_version
                    || $payable->currency !== $input['currency']
                    || $qs->contract_id !== $contract->id || $re->contract_id !== $contract->id
                    || $re->qs_decision_id !== $qs->id
                    || (int) $qs->target_business_version !== (int) $claim->business_version
                    || (int) $re->target_business_version !== (int) $claim->business_version
                    || (int) $instruction->target_concurrency_version !== $input['expected_concurrency_version']
                    || (int) $qs->target_concurrency_version !== $input['expected_concurrency_version']
                    || (int) $re->target_concurrency_version !== $input['expected_concurrency_version']) {
                    return ['status' => 'payment-source-unavailable'];
                }
                if (in_array($account->id, [
                    (string) $claim->submitted_by_customer_account_id,
                    (string) $qs->qs_customer_account_id,
                    (string) $re->re_customer_account_id,
                    (string) $instruction->owner_customer_account_id,
                    // Whoever added the payable (at approval or later) may not also verify the transfer.
                    (string) ($payable->owner_customer_account_id ?? ''),
                ], true)) {
                    return ['status' => 'duty-separation'];
                }

                foreach ($input['evidence_file_version_ids'] as $fileVersionId) {
                    $evidence = $this->fileVersions->findOriginalVersionForOwnerScope(
                        $fileVersionId,
                        $contract->projectId,
                        $contract->id,
                        'ipc-version',
                        $claim->id,
                        (int) $claim->business_version,
                    );
                    if ($evidence === null || $evidence->evidenceKind !== 'payment-transfer') {
                        return ['status' => 'evidence-unavailable'];
                    }
                }

                $fingerprint = $this->fingerprint($account->id, $input);
                $prior = $this->ledger->installmentCommandForUpdate($input['command_id']);
                if ($prior !== null) {
                    if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $installment = $this->ledger->installmentForUpdate($prior->installment_id);
                    if ($installment === null || $installment->claim_id !== $claim->id || $installment->instruction_id !== $instruction->id) {
                        return ['status' => 'retry-conflict'];
                    }
                    try {
                        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                        $storedEvidence = json_decode($installment->evidence_file_version_ids, true, 512, JSON_THROW_ON_ERROR);
                    } catch (JsonException) {
                        return ['status' => 'retry-conflict'];
                    }
                    if (! is_array($storedEvidence) || ! Json::sameValue($storedEvidence, $input['evidence_file_version_ids'])
                        || $installment->transfer_reference !== $input['transfer_reference']
                        || $installment->verified_transfer_id !== $input['verified_transfer_id']
                        || (int) $installment->amount_minor !== $input['amount_minor']
                        || $installment->currency !== $input['currency']
                        || strtotime((string) $installment->transferred_at) !== strtotime($input['transferred_at'])
                        || ! $this->isStoredResultConsistent($result, $installment, $claim, $payable)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $result['outcome'] = 'historical-result';

                    return ['status' => 'replayed', 'result' => $result];
                }

                if ($this->ledger->installmentForTransferIdForUpdate($input['verified_transfer_id']) !== null) {
                    return ['status' => 'duplicate-transfer'];
                }
                $paidBefore = $this->ledger->installmentTotalMinorForClaimForUpdate($claim->id, (int) $claim->business_version);
                $payableMinor = (int) $payable->amount_minor;
                if (! IpcPaymentSettlementProjection::acceptsInstallment($payableMinor, $paidBefore, $input['amount_minor'])) {
                    return ['status' => 'amount-exceeds-balance'];
                }

                $at = now();
                $installmentId = (string) Str::uuid();
                $eventId = (string) Str::uuid();
                $paidAfter = $paidBefore + $input['amount_minor'];
                $projection = IpcPaymentSettlementProjection::from($payableMinor, $paidAfter);
                $result = [
                    'reference' => ['recordType' => 'ipc-payment-installment', 'recordId' => $installmentId, 'businessVersion' => 1],
                    'ipcVersionRef' => ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                    'verifiedTransferId' => $input['verified_transfer_id'],
                    'eventId' => $eventId,
                    'outcome' => 'committed',
                    'paymentStatus' => $projection['paymentStatus'],
                    'approvedPayableMinor' => $payableMinor,
                    'currency' => $payable->currency,
                    'verifiedPaidMinor' => $paidAfter,
                    'balanceDueMinor' => $payableMinor - $paidAfter,
                    'dueDate' => null,
                ];
                $this->ledger->createInstallment([
                    'id' => $installmentId,
                    'claim_id' => $claim->id,
                    'instruction_id' => $instruction->id,
                    'claim_business_version' => (int) $claim->business_version,
                    'verified_transfer_id' => $input['verified_transfer_id'],
                    'transfer_reference' => $input['transfer_reference'],
                    'amount_minor' => $input['amount_minor'],
                    'currency' => $input['currency'],
                    'transferred_at' => $input['transferred_at'],
                    'evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR),
                    'verifying_customer_account_id' => $account->id,
                    'verifying_role_id' => self::ROLE,
                    'event_id' => $eventId,
                    'verified_at' => $at,
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
                $this->ledger->createInstallmentCommand([
                    'command_id' => $input['command_id'],
                    'installment_id' => $installmentId,
                    'actor_customer_account_id' => $account->id,
                    'command_fingerprint' => $fingerprint,
                    'result' => json_encode($result, JSON_THROW_ON_ERROR),
                    'created_at' => $at,
                ]);
                $this->ledger->appendAudit([
                    'id' => (string) Str::uuid(), 'action' => 'payments.ipc.payment.installment.verify', 'actor_customer_account_id' => $account->id,
                    'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                    'record_id' => $claim->id,
                    'metadata' => json_encode(['installmentId' => $installmentId, 'verifiedTransferId' => $input['verified_transfer_id'], 'transferReference' => $input['transfer_reference'], 'amountMinor' => $input['amount_minor'], 'currency' => $input['currency'], 'evidenceFileVersionIds' => $input['evidence_file_version_ids'], 'targetBusinessVersion' => (int) $claim->business_version, 'approvedPayableId' => $payable->id], JSON_THROW_ON_ERROR),
                    'occurred_at' => $at, 'created_at' => $at,
                ]);
                $event = PaymentsCommittedEventEnvelope::from(
                    $eventId,
                    ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                    ['projectId' => $contract->projectId, 'companyId' => $account->company_id, 'contractId' => $contract->id],
                    $at,
                    $account->id,
                    self::ROLE,
                    $input['command_id'],
                    'ipc.payment.installment-verify',
                );
                $event['payload']['evidenceRefs'] = array_map(static fn (string $id): array => ['fileVersionId' => $id], $input['evidence_file_version_ids']);
                $this->ledger->appendOutboxMessage([
                    'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                    'aggregate_type' => 'payments.ipc-claim-installment', 'aggregate_id' => $installmentId, 'scope_company_id' => $account->company_id,
                    'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                    'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
                ]);

                return ['status' => 'verified', 'result' => $result];
            }, 3);
        } catch (QueryException $exception) {
            $detail = (string) ($exception->errorInfo[2] ?? $exception->getMessage());
            if (str_contains($detail, 'payment_ipc_installment_transfer_id_uq')) {
                return ['status' => 'duplicate-transfer'];
            }
            if (str_contains($detail, 'payment_ipc_claim_installment_commands.PRIMARY') || str_contains($detail, 'for key \'PRIMARY\'')) {
                return ['status' => 'retry-conflict'];
            }
            throw $exception;
        }
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{contract_id:string,expected_business_version:int,expected_concurrency_version:int} $input */
    private function isExactClaim(?object $claim, SiteContractSnapshot $contract, array $input): bool
    {
        return $claim !== null && $claim->contract_id === $contract->id && $claim->project_id === $contract->projectId
            && (int) $claim->contract_business_version === $contract->businessVersion && $claim->state === 'submitted'
            && $claim->contract_id === $input['contract_id']
            && (int) $claim->business_version === $input['expected_business_version']
            && (int) ($claim->record_version ?? $claim->business_version) === $input['expected_concurrency_version'];
    }

    /** @param  array<string,mixed>|null  $result */
    private function isStoredResultConsistent(?array $result, object $installment, object $claim, object $payable): bool
    {
        if ($result === null) {
            return false;
        }
        $paid = $result['verifiedPaidMinor'] ?? null;
        $balance = $result['balanceDueMinor'] ?? null;
        $status = $result['paymentStatus'] ?? null;
        if (($result['outcome'] ?? null) !== 'committed' || ($result['dueDate'] ?? null) !== null
            || ! is_int($paid) || ! is_int($balance) || ! is_int($result['approvedPayableMinor'] ?? null)
            || $result['approvedPayableMinor'] !== (int) $payable->amount_minor
            || ($result['currency'] ?? null) !== $payable->currency
            || ($result['verifiedTransferId'] ?? null) !== $installment->verified_transfer_id
            || ($result['eventId'] ?? null) !== $installment->event_id
            || ! Json::sameValue($result['ipcVersionRef'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
            || ! Json::sameValue($result['reference'] ?? null, ['recordType' => 'ipc-payment-installment', 'recordId' => $installment->id, 'businessVersion' => 1])
            || $paid < (int) $installment->amount_minor || $paid + $balance !== (int) $payable->amount_minor) {
            return false;
        }

        return ($status === 'Paid' && $balance === 0) || ($status === 'PartiallyPaid' && $balance > 0);
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payment.installment.verify',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            [self::ROLE],
            phase: 'Payment',
            recordState: 'OwnerApproved',
        ));
    }

    /** @param array<string, mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId, 'claimId' => $input['claim_id'], 'businessVersion' => $input['expected_business_version'],
            'concurrencyVersion' => $input['expected_concurrency_version'], 'retryKey' => $input['retry_key'],
            'transferReference' => $input['transfer_reference'], 'amountMinor' => $input['amount_minor'], 'currency' => $input['currency'],
            'verifiedTransferId' => $input['verified_transfer_id'],
            'transferredAt' => $input['transferred_at'], 'evidenceFileVersionIds' => $input['evidence_file_version_ids'],
        ], JSON_THROW_ON_ERROR));
    }
}
