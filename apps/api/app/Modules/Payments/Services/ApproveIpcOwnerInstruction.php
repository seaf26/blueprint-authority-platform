<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Payments\Repositories\Contracts\IpcInstallmentLedgerRepository;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class ApproveIpcOwnerInstruction
{
    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

    private const PAYMENT_UNAVAILABLE_MESSAGE = 'An exact Owner-approved payable amount and its immutable evidence source are required before installment verification is available.';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
        private FileVersionRepository $fileVersions,
        private ProjectNotifications $projectNotifications,
        private CertificateCalculation $certificates,
        private PaymentStepNotices $paymentNotices,
    ) {}

    /**
     * With `certificate` the amount comes from the contract's payment rules (spec 363, section 5): the Owner approves the
     * calculated amount, or a different one with a reason. A contract with payment rules accepts nothing else.
     *
     * @param  array{command_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,retry_key:string,approved_payable_minor:?int,approved_payable_currency:?string,approved_payable_evidence_file_version_id:?string,certificate?:array{contract_id:string,calculation_digest:string,different_amount_minor:?int,reason:?string}}  $input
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

            $claim = $this->claims->claimForUpdate($input['claim_id']);
            $contract = $claim === null ? null : $this->contracts->contractForSiteForUpdate($claim->contract_id);
            if (! $this->contractIsAvailable($contract) || ! $this->isExactSubmittedClaim($claim, $contract, $input)) {
                return ['status' => 'source-changed'];
            }
            if ($account->company_id !== $contract->ownerCompanyId
                || (string) $claim->submitted_by_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }

            $role = $this->authorizedRole($account->id, $contract);
            if ($role === null) {
                return ['status' => 'denied'];
            }

            $qsDecision = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            if ($qsDecision === null || $qsDecision->contract_id !== $contract->id
                || (int) $qsDecision->target_business_version !== (int) $claim->business_version
                || (int) $qsDecision->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'qs-decision-required'];
            }
            $reCertification = $this->claims->reCertificationForClaimForUpdate($claim->id);
            if ($reCertification === null || $reCertification->contract_id !== $contract->id
                || $reCertification->qs_decision_id !== $qsDecision->id
                || (int) $reCertification->target_business_version !== (int) $claim->business_version
                || (int) $reCertification->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 're-certification-required'];
            }
            // A variation claim that was sent back is finished; approving it would pay for refused work.
            if (DB::table('payment_ipc_claim_variation_lines')->where('claim_id', $claim->id)->whereNotNull('returned_at')->lockForUpdate()->exists()) {
                return ['status' => 'source-changed'];
            }
            if (in_array($account->id, [(string) $qsDecision->qs_customer_account_id, (string) $reCertification->re_customer_account_id], true)) {
                return ['status' => 'duty-separation'];
            }

            $certificate = $input['certificate'] ?? null;
            $hasRules = ContractPaymentRules::forContract($contract->id, 0, forUpdate: true) !== null;
            if ($certificate === null && $hasRules) {
                return ['status' => 'certificate-required'];
            }
            if ($certificate !== null && (! $hasRules || $certificate['contract_id'] !== $contract->id)) {
                return ['status' => 'source-changed'];
            }

            $payableEvidence = null;
            if ($certificate !== null) {
                if ($input['approved_payable_evidence_file_version_id'] !== null) {
                    $payableEvidence = $this->fileVersions->findOriginalVersionForOwnerScope(
                        $input['approved_payable_evidence_file_version_id'], $contract->projectId, $contract->id,
                        'ipc-version', $claim->id, (int) $claim->business_version,
                    );
                    if ($payableEvidence === null || $payableEvidence->evidenceKind !== 'ipc-approved-payable') {
                        return ['status' => 'payable-source-invalid'];
                    }
                }
            } elseif ($input['approved_payable_minor'] !== null) {
                if ($input['approved_payable_minor'] <= 0 || $input['approved_payable_currency'] === null
                    || ! preg_match('/^[A-Z]{3}$/', $input['approved_payable_currency'])
                    || $input['approved_payable_evidence_file_version_id'] === null) {
                    return ['status' => 'payable-source-invalid'];
                }
                $payableEvidence = $this->fileVersions->findOriginalVersionForOwnerScope(
                    $input['approved_payable_evidence_file_version_id'],
                    $contract->projectId,
                    $contract->id,
                    'ipc-version',
                    $claim->id,
                    (int) $claim->business_version,
                );
                if ($payableEvidence === null || $payableEvidence->evidenceKind !== 'ipc-approved-payable') {
                    return ['status' => 'payable-source-invalid'];
                }
            } elseif ($input['approved_payable_evidence_file_version_id'] !== null || $input['approved_payable_currency'] !== null) {
                return ['status' => 'payable-source-invalid'];
            }

            $latestOwnerDispute = $this->claims->latestOwnerDisputeForClaimForUpdate($claim->id);
            if ($latestOwnerDispute !== null && $latestOwnerDispute->response_id === null
                && (int) $latestOwnerDispute->target_business_version === (int) $claim->business_version) {
                return ['status' => 'owner-dispute-open'];
            }

            $fingerprint = $this->fingerprint($account->id, $role, $input);
            $prior = $this->claims->ownerCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $instruction = $this->claims->ownerInstructionForClaimForUpdate($claim->id);
                if ($instruction === null || $prior->instruction_id !== $instruction->id) {
                    return ['status' => 'retry-conflict'];
                }
                if ($certificate !== null) {
                    // The command named the calculation, not the amount; the saved certificate holds what it came to.
                    $saved = DB::table('payment_certificate_calculations')->where('instruction_id', $instruction->id)->first();
                    if ($saved === null || $saved->calculation_digest !== $certificate['calculation_digest']) {
                        return ['status' => 'retry-conflict'];
                    }
                    if ((int) $saved->approved_minor > 0) {
                        $input['approved_payable_minor'] = (int) $saved->approved_minor;
                        $input['approved_payable_currency'] = (string) $saved->currency;
                    }
                }
                $storedPayable = $this->ledger->approvedPayableForClaimForUpdate($claim->id);
                if (($input['approved_payable_minor'] === null) !== ($storedPayable === null)
                    || ($storedPayable !== null && ((int) $storedPayable->amount_minor !== $input['approved_payable_minor']
                        || $storedPayable->currency !== $input['approved_payable_currency']
                        || $storedPayable->evidence_file_version_id !== $input['approved_payable_evidence_file_version_id']))) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $reference = is_array($result) && is_array($result['reference'] ?? null) ? $result['reference'] : [];
                    $event = is_string($reference['eventId'] ?? null)
                        ? $this->claims->ownerEventForInstructionForUpdate($instruction->id, $reference['eventId'])
                        : null;
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['status'] ?? null) !== 'OwnerApproved' || ($result['paymentStatus'] ?? null) !== 'Unpaid'
                    || ($result['approvedPayableMinor'] ?? null) !== $input['approved_payable_minor']
                    || ($result['approvedPayableCurrency'] ?? null) !== $input['approved_payable_currency']
                    || ($result['paymentAvailability'] ?? null) !== $this->paymentAvailability($input['approved_payable_minor'], $input['approved_payable_currency'])
                    || ($reference['resultId'] ?? null) !== $instruction->id
                    || $instruction->claim_id !== $claim->id || $instruction->contract_id !== $contract->id
                    || $instruction->qs_decision_id !== $qsDecision->id
                    || $instruction->re_certification_id !== $reCertification->id
                    || (int) $instruction->target_business_version !== $input['expected_business_version']
                    || (int) $instruction->target_concurrency_version !== $input['expected_concurrency_version']
                    || $instruction->owner_customer_account_id !== $account->id || $instruction->owner_role_id !== $role
                    || (int) $instruction->business_version !== 1
                    || $event === null || $event->scope_company_id !== $account->company_id
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== ($reference['eventId'] ?? null)
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    // Compared without key order: the database returns saved JSON keys in its own order.
                    || ($eventPayload['source'] ?? null) != ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version]
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $account->company_id
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== $role
                    || ($eventBody['transition'] ?? null) !== 'ipc.owner-approve'
                    || ($eventBody['evidenceRefs'] ?? null) !== ($input['approved_payable_evidence_file_version_id'] === null ? [] : [['fileVersionId' => $input['approved_payable_evidence_file_version_id']]])) {
                    return ['status' => 'retry-conflict'];
                }
                $result['outcome'] = 'historical-result';

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($this->claims->ownerInstructionForClaimForUpdate($claim->id) !== null) {
                return ['status' => 'already-instructed'];
            }

            $calculation = null;
            $calculatedMinor = 0;
            $approvedMinor = 0;
            if ($certificate !== null) {
                $calculation = $this->certificates->forClaim($contract->id, $claim, forUpdate: true);
                if ($calculation === null || ! hash_equals($calculation['digest'], $certificate['calculation_digest'])) {
                    return ['status' => 'calculation-changed'];
                }
                if ($calculation['blocked_reason'] !== null) {
                    return ['status' => $calculation['blocked_reason']];
                }
                $calculatedMinor = $calculation['this_certificate']['to_pay'];
                $approvedMinor = max(0, $calculatedMinor);
                if ($certificate['different_amount_minor'] !== null) {
                    if ($certificate['different_amount_minor'] < 1 || trim((string) $certificate['reason']) === '') {
                        return ['status' => 'reason-required'];
                    }
                    if ($certificate['different_amount_minor'] === $calculatedMinor) {
                        return ['status' => 'amount-not-different'];
                    }
                    $approvedMinor = $certificate['different_amount_minor'];
                }
                if ($approvedMinor === 0) {
                    // Nothing to pay: the certificate is recorded and numbered, and no payment is asked for.
                    if ($input['approved_payable_evidence_file_version_id'] !== null) {
                        return ['status' => 'payable-source-invalid'];
                    }
                } else {
                    $input['approved_payable_minor'] = $approvedMinor;
                    $input['approved_payable_currency'] = $calculation['currency'];
                }
            }

            $at = now();
            $instructionId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $ipcVersion = ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
            $result = [
                'reference' => ['resultId' => $instructionId, 'eventId' => $eventId],
                'outcome' => 'committed',
                'status' => 'OwnerApproved',
                'paymentStatus' => 'Unpaid',
                'approvedPayableMinor' => $input['approved_payable_minor'],
                'approvedPayableCurrency' => $input['approved_payable_currency'],
                'paymentAvailability' => $this->paymentAvailability($input['approved_payable_minor'], $input['approved_payable_currency']),
                ...($calculation === null ? [] : ['certificate' => [
                    'certificateNumber' => $calculation['certificate_number'], 'calculatedMinor' => $calculatedMinor, 'approvedMinor' => $approvedMinor,
                ]]),
            ];
            $this->claims->createOwnerInstruction([
                'id' => $instructionId,
                'claim_id' => $claim->id,
                'qs_decision_id' => $qsDecision->id,
                're_certification_id' => $reCertification->id,
                'contract_id' => $contract->id,
                'target_business_version' => $input['expected_business_version'],
                'target_concurrency_version' => $input['expected_concurrency_version'],
                'owner_customer_account_id' => $account->id,
                'owner_role_id' => $role,
                'business_version' => 1,
                'issued_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            if ($calculation !== null) {
                DB::table('payment_certificate_calculations')->insert([
                    'id' => (string) Str::uuid(), 'contract_id' => $contract->id, 'claim_id' => $claim->id, 'instruction_id' => $instructionId,
                    'certificate_number' => $calculation['certificate_number'], 'rules_version' => $calculation['rules_version'],
                    'currency' => $calculation['currency'], 'calculated_minor' => $calculatedMinor, 'approved_minor' => $approvedMinor,
                    'reason' => $certificate['different_amount_minor'] === null ? null : trim((string) $certificate['reason']),
                    'calculation_digest' => $calculation['digest'], 'calculation' => json_encode($calculation, JSON_THROW_ON_ERROR),
                    'approved_by_customer_account_id' => $account->id, 'approved_at' => $at, 'created_at' => $at,
                ]);
            }
            if ($input['approved_payable_minor'] !== null) {
                $this->ledger->createApprovedPayable([
                    'id' => (string) Str::uuid(),
                    'instruction_id' => $instructionId,
                    'claim_id' => $claim->id,
                    'claim_business_version' => (int) $claim->business_version,
                    'amount_minor' => $input['approved_payable_minor'],
                    'currency' => $input['approved_payable_currency'],
                    'evidence_file_version_id' => $input['approved_payable_evidence_file_version_id'],
                    'owner_customer_account_id' => $account->id,
                    'approved_at' => $at,
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
            }
            $this->claims->createOwnerCommand([
                'command_id' => $input['command_id'],
                'instruction_id' => $instructionId,
                'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $stepId = (string) Str::uuid();
            $this->claims->appendAudit([
                'id' => $stepId, 'action' => 'payments.ipc.owner-approve', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id, 'metadata' => json_encode(['instructionId' => $instructionId, 'qsDecisionId' => $qsDecision->id, 'reCertificationId' => $reCertification->id, 'ownerRoleId' => $role, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version'], 'approvedPayableMinor' => $input['approved_payable_minor'], 'approvedPayableCurrency' => $input['approved_payable_currency'], 'approvedPayableEvidenceFileVersionId' => $input['approved_payable_evidence_file_version_id'], ...($calculation === null ? [] : ['certificateNumber' => $calculation['certificate_number'], 'calculatedMinor' => $calculatedMinor, 'differentAmount' => $certificate['different_amount_minor'] !== null])], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                $ipcVersion,
                ['projectId' => $contract->projectId, 'companyId' => $account->company_id, 'contractId' => $contract->id],
                $at,
                $account->id,
                $role,
                $input['command_id'],
                'ipc.owner-approve',
            );
            $event['payload']['evidenceRefs'] = $input['approved_payable_evidence_file_version_id'] === null
                ? []
                : [['fileVersionId' => $input['approved_payable_evidence_file_version_id']]];
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim-owner-instruction', 'aggregate_id' => $instructionId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            if (DB::table('payment_ipc_claim_variation_lines')->where('claim_id', $claim->id)->exists()) {
                // Spec 374: a variation claim has its own notices; Finance is next only when there is something to pay.
                $this->paymentNotices->send(
                    VariationClaimStepNoticeResolver::SOURCE_TYPE, $stepId, $contract, $account->id,
                    $input['approved_payable_minor'] === null ? [] : ['payment.installment.verify'], [(string) $claim->submitted_by_customer_account_id],
                );
            } else {
                $this->projectNotifications->recordIfCurrent(
                    $eventId,
                    $contract->projectId,
                    (string) $claim->submitted_by_customer_account_id,
                    PaymentIpcOwnerInstructionNoticeResolver::SOURCE_TYPE,
                    $instructionId,
                    1,
                );
            }

            return ['status' => 'instruction-issued', 'result' => $result];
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

    private function authorizedRole(string $accountId, SiteContractSnapshot $contract): ?string
    {
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId,
            'ipc.owner-approve',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Payment',
            recordState: 're-certified',
        ));

        if (in_array('owner-ceo', $roles, true)) {
            return 'owner-ceo';
        }

        return in_array('owner-finance', $roles, true) ? 'owner-finance' : null;
    }

    /** @param array<string, mixed> $input */
    private function fingerprint(string $actorId, string $role, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId,
            'role' => $role,
            'claimId' => $input['claim_id'],
            'expectedBusinessVersion' => $input['expected_business_version'],
            'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
            'retryKey' => $input['retry_key'],
            'approvedPayableMinor' => $input['approved_payable_minor'],
            'approvedPayableCurrency' => $input['approved_payable_currency'],
            'approvedPayableEvidenceFileVersionId' => $input['approved_payable_evidence_file_version_id'],
            // Only there for a certificate, so earlier commands keep the fingerprint they were saved with.
            ...(isset($input['certificate']) ? ['certificate' => $input['certificate']] : []),
        ], JSON_THROW_ON_ERROR));
    }

    /** @return array{status:'Available'}|array{status:'Unavailable',missingSource:string} */
    private function paymentAvailability(?int $approvedPayableMinor, ?string $currency): array
    {
        return $approvedPayableMinor !== null && $currency !== null
            ? ['status' => 'Available']
            : ['status' => 'Unavailable', 'missingSource' => self::PAYMENT_UNAVAILABLE_MESSAGE];
    }
}
