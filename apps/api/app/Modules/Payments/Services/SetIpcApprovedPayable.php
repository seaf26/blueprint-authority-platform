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
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

/**
 * Adds the exact payable amount to an Owner-approved IPC version that was approved without one.
 * Without this, such a claim could never be paid: the approval itself cannot be issued twice.
 * The payable is set once, by a current Owner CEO or Owner Finance actor, against one immutable evidence pin.
 */
final readonly class SetIpcApprovedPayable
{
    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private IpcInstallmentLedgerRepository $ledger,
        private FileVersionRepository $fileVersions,
    ) {}

    /**
     * @param  array{command_id:string,claim_id:string,contract_id:string,expected_business_version:int,expected_concurrency_version:int,retry_key:string,approved_payable_minor:int,approved_payable_currency:string,approved_payable_evidence_file_version_id:string}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        try {
            return DB::transaction(function () use ($account, $input): array {
                $claim = $this->claims->claimForUpdate($input['claim_id']);
                $contract = $claim === null ? null : $this->contracts->contractForSiteForUpdate($claim->contract_id);
                if (! $this->contractIsAvailable($contract) || $contract->id !== $input['contract_id'] || ! $this->isExactClaim($claim, $contract, $input)) {
                    return ['status' => 'source-changed'];
                }
                if ($account->company_id !== $contract->ownerCompanyId) {
                    return ['status' => 'denied'];
                }
                $role = $this->authorizedRole($account->id, $contract);
                if ($role === null) {
                    return ['status' => 'denied'];
                }
                // With payment rules the amount comes from the certificate; one approved as "nothing to pay" stays that way.
                // A claim approved before the contract had rules still gets its amount the way it was approved.
                if (ContractPaymentRules::forContract($contract->id, 0, forUpdate: true) !== null && ! $this->approvedBeforeRules($claim->id)) {
                    return ['status' => 'certificate-required'];
                }

                $instruction = $this->claims->ownerInstructionForClaimForUpdate($claim->id);
                $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
                $re = $this->claims->reCertificationForClaimForUpdate($claim->id);
                if ($instruction === null || $qs === null || $re === null
                    || $instruction->contract_id !== $contract->id || $instruction->qs_decision_id !== $qs->id
                    || $instruction->re_certification_id !== $re->id
                    || (int) $instruction->target_business_version !== $input['expected_business_version']
                    || (int) $instruction->target_concurrency_version !== $input['expected_concurrency_version']) {
                    return ['status' => 'not-approved'];
                }
                if (in_array($account->id, [
                    (string) $claim->submitted_by_customer_account_id,
                    (string) $qs->qs_customer_account_id,
                    (string) $re->re_customer_account_id,
                ], true)) {
                    return ['status' => 'duty-separation'];
                }

                $fingerprint = hash('sha256', json_encode([
                    'action' => 'ipc.approved-payable-set', 'actorId' => $account->id, 'role' => $role, 'claimId' => $claim->id,
                    'expectedBusinessVersion' => $input['expected_business_version'], 'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
                    'retryKey' => $input['retry_key'], 'approvedPayableMinor' => $input['approved_payable_minor'],
                    'approvedPayableCurrency' => $input['approved_payable_currency'],
                    'approvedPayableEvidenceFileVersionId' => $input['approved_payable_evidence_file_version_id'],
                ], JSON_THROW_ON_ERROR));
                $prior = $this->claims->ownerCommandForUpdate($input['command_id']);
                if ($prior !== null) {
                    if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)
                        || $prior->instruction_id !== $instruction->id) {
                        return ['status' => 'retry-conflict'];
                    }
                    try {
                        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    } catch (JsonException) {
                        return ['status' => 'retry-conflict'];
                    }
                    if (! is_array($result)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $result['outcome'] = 'historical-result';

                    return ['status' => 'replayed', 'result' => $result];
                }

                if ($this->ledger->approvedPayableForClaimForUpdate($claim->id) !== null) {
                    return ['status' => 'already-set'];
                }

                $evidence = $this->fileVersions->findOriginalVersionForOwnerScope(
                    $input['approved_payable_evidence_file_version_id'],
                    $contract->projectId,
                    $contract->id,
                    'ipc-version',
                    $claim->id,
                    (int) $claim->business_version,
                );
                if ($evidence === null || $evidence->evidenceKind !== 'ipc-approved-payable') {
                    return ['status' => 'payable-source-invalid'];
                }

                $at = now();
                $payableId = (string) Str::uuid();
                $eventId = (string) Str::uuid();
                $ipcVersion = ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
                $result = [
                    'reference' => ['resultId' => $payableId, 'eventId' => $eventId],
                    'outcome' => 'committed',
                    'status' => 'OwnerApproved',
                    'paymentStatus' => 'Unpaid',
                    'approvedPayableMinor' => $input['approved_payable_minor'],
                    'approvedPayableCurrency' => $input['approved_payable_currency'],
                    'paymentAvailability' => ['status' => 'Available'],
                ];
                $this->ledger->createApprovedPayable([
                    'id' => $payableId,
                    'instruction_id' => $instruction->id,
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
                $this->claims->createOwnerCommand([
                    'command_id' => $input['command_id'],
                    'instruction_id' => $instruction->id,
                    'actor_customer_account_id' => $account->id,
                    'command_fingerprint' => $fingerprint,
                    'result' => json_encode($result, JSON_THROW_ON_ERROR),
                    'created_at' => $at,
                ]);
                $this->claims->appendAudit([
                    'id' => (string) Str::uuid(), 'action' => 'payments.ipc.approved-payable-set', 'actor_customer_account_id' => $account->id,
                    'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                    'record_id' => $claim->id, 'metadata' => json_encode(['instructionId' => $instruction->id, 'approvedPayableId' => $payableId, 'ownerRoleId' => $role,
                        'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version'],
                        'approvedPayableMinor' => $input['approved_payable_minor'], 'approvedPayableCurrency' => $input['approved_payable_currency'],
                        'approvedPayableEvidenceFileVersionId' => $input['approved_payable_evidence_file_version_id']], JSON_THROW_ON_ERROR),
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
                    'ipc.approved-payable-set',
                );
                $event['payload']['evidenceRefs'] = [['fileVersionId' => $input['approved_payable_evidence_file_version_id']]];
                $this->claims->appendOutboxMessage([
                    'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                    'aggregate_type' => 'payments.ipc-claim-approved-payable', 'aggregate_id' => $payableId, 'scope_company_id' => $account->company_id,
                    'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                    'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
                ]);

                return ['status' => 'payable-set', 'result' => $result];
            }, 3);
        } catch (QueryException) {
            // The one-payable-per-instruction unique key lost a race with a concurrent command.
            return ['status' => 'already-set'];
        }
    }

    private function approvedBeforeRules(string $claimId): bool
    {
        return DB::table('payment_ipc_claim_owner_instructions as instruction')
            ->leftJoin('payment_certificate_calculations as certificate', 'certificate.instruction_id', '=', 'instruction.id')
            ->where('instruction.claim_id', $claimId)->whereNull('certificate.id')->exists();
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{expected_business_version:int,expected_concurrency_version:int} $input */
    private function isExactClaim(?object $claim, SiteContractSnapshot $contract, array $input): bool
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
}
