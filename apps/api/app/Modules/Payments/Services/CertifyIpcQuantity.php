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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class CertifyIpcQuantity
{
    /** @var list<string> */
    private const ROLES = ['execution-quantity-surveyor'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,qs_quantity:string,reduction_reason:?string}  $input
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
            $claim = $this->claims->claimForUpdate($input['claim_id']);
            if (! $this->contractIsAvailable($contract) || ! $this->isExactSubmittedClaim($claim, $contract, $input)) {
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
                $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                $result['outcome'] = 'historical-result';

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($this->claims->qsDecisionForClaimForUpdate($claim->id) !== null) {
                return ['status' => 'already-certified'];
            }

            $submittedQuantity = $this->claims->submittedQuantityForClaim($claim->id);
            if (! $this->claims->quantityIsNonNegativeAndAtMost($input['qs_quantity'], $submittedQuantity)) {
                return ['status' => 'quantity-exceeded'];
            }
            if ($this->claims->quantityIsLessThan($input['qs_quantity'], $submittedQuantity) && $input['reduction_reason'] === null) {
                return ['status' => 'reduction-reason-required'];
            }

            $at = now();
            $decisionId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $target = ['recordType' => 'ipc-claim', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
            $reference = ['recordType' => 'ipc-qs-decision', 'recordId' => $decisionId, 'businessVersion' => 1];
            $result = [
                'reference' => $reference,
                'target' => $target,
                'eventId' => $eventId,
                'outcome' => 'committed',
                'state' => 'qs-certified',
                'certifiedQuantity' => $input['qs_quantity'],
                'reductionReason' => $input['reduction_reason'],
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
            $event = [
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'payments', 'version' => '0.1.0'], 'source' => $reference,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'execution-quantity-surveyor'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'payments.ipc.qs-certify', 'result' => $reference, 'target' => $target, 'certifiedQuantity' => $input['qs_quantity'], 'reductionReason' => $input['reduction_reason']],
            ];
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim-qs-decision', 'aggregate_id' => $decisionId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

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
            && (int) $claim->business_version === $input['expected_concurrency_version'];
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
        ], JSON_THROW_ON_ERROR));
    }
}
