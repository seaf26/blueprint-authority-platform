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
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class RecordOwnerIpcDispute
{
    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,reason:string}  $input
     * @return array<string, mixed>
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $claim = $this->claims->claimForUpdate($input['claim_id']);
            // The Owner refuses a variation claim by sending it back, not by a quantity dispute.
            if ($claim === null || $claim->contract_id !== $input['contract_id'] || VariationClaims::is($claim->id)) {
                return ['status' => 'not-found'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($claim->contract_id);
            if (! $this->contractIsAvailable($contract) || ! $this->exactClaim($claim, $contract, $input)) {
                return ['status' => 'source-changed'];
            }
            if ($account->company_id !== $contract->ownerCompanyId || (string) $claim->submitted_by_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }

            $role = $this->authorizedRole($account->id, $contract);
            if ($role === null) {
                return ['status' => 'denied'];
            }

            $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            $re = $this->claims->reCertificationForClaimForUpdate($claim->id);
            if ($qs === null || $re === null || $qs->contract_id !== $contract->id || $re->contract_id !== $contract->id
                || $re->qs_decision_id !== $qs->id || (int) $qs->target_business_version !== $input['expected_business_version']
                || (int) $re->target_business_version !== $input['expected_business_version']
                || (int) $qs->target_concurrency_version !== $input['expected_concurrency_version']
                || (int) $re->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'source-changed'];
            }
            if (! is_string($claim->id) || ! is_string($qs->id) || ! is_string($re->id)) {
                return ['status' => 'source-changed'];
            }
            if (in_array($account->id, [(string) $qs->qs_customer_account_id, (string) $re->re_customer_account_id], true)) {
                return ['status' => 'duty-separation'];
            }

            $fingerprint = $this->fingerprint($account->id, $role, $input);
            $prior = $this->claims->ownerDisputeCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->action !== 'owner-dispute' || $prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $disputeId = is_array($result) && is_string($result['disputeId'] ?? null) ? $result['disputeId'] : null;
                    $storedDispute = $disputeId === null ? null : $this->claims->ownerDisputeForUpdate($disputeId);
                    $eventId = is_array($result) && is_string($result['eventId'] ?? null) ? $result['eventId'] : null;
                    $event = $disputeId === null || $eventId === null ? null
                        : $this->claims->ownerDisputeEventForRecordForUpdate('payments.ipc-owner-dispute', $disputeId, $eventId);
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                $roleReference = $role === 'owner-ceo' ? 'OwnerCeo' : 'OwnerFinance';
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['status'] ?? null) !== 'awaiting-re-review'
                    || ! Json::sameValue($result['target'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($result['qsDecisionId'] ?? null) !== $qs->id || ($result['reCertificationId'] ?? null) !== $re->id
                    || $storedDispute === null || $prior->dispute_id !== $storedDispute->id
                    || $storedDispute->claim_id !== $claim->id || $storedDispute->project_id !== $contract->projectId
                    || $storedDispute->contract_id !== $contract->id || $storedDispute->qs_decision_id !== $qs->id
                    || $storedDispute->re_certification_id !== $re->id
                    || (int) $storedDispute->target_business_version !== $input['expected_business_version']
                    || (int) $storedDispute->target_concurrency_version !== $input['expected_concurrency_version']
                    || $storedDispute->owner_customer_account_id !== $account->id || $storedDispute->owner_company_id !== $account->company_id
                    || $storedDispute->owner_role_id !== $role || $storedDispute->owner_reason !== trim($input['reason'])
                    || $event === null || $event->scope_company_id !== $contract->ownerCompanyId
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $eventId
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $contract->ownerCompanyId
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== $roleReference
                    || ($eventBody['transition'] ?? null) !== 'ipc.owner-dispute') {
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
            if ($this->claims->ownerInstructionForClaimForUpdate($claim->id) !== null) {
                return ['status' => 'already-instructed'];
            }

            $latest = $this->claims->latestOwnerDisputeForClaimForUpdate($claim->id);
            if ($latest !== null && $latest->response_id === null
                && (int) $latest->target_business_version === (int) $claim->business_version) {
                return ['status' => 'dispute-already-open'];
            }

            $at = now();
            $disputeId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $result = [
                'disputeId' => $disputeId,
                'target' => ['recordType' => 'ipc-version', 'recordId' => $input['claim_id'], 'businessVersion' => (int) $claim->business_version],
                'qsDecisionId' => $qs->id,
                'reCertificationId' => $re->id,
                'eventId' => $eventId,
                'status' => 'awaiting-re-review',
                'outcome' => 'committed',
            ];
            $this->claims->createOwnerDispute([
                'id' => $disputeId, 'claim_id' => $claim->id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'target_business_version' => $input['expected_business_version'], 'target_concurrency_version' => $input['expected_concurrency_version'],
                'qs_decision_id' => $qs->id, 're_certification_id' => $re->id, 'owner_reason' => trim($input['reason']),
                'owner_customer_account_id' => $account->id, 'owner_company_id' => $account->company_id, 'owner_role_id' => $role,
                'disputed_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->claims->createOwnerDisputeCommand([
                'command_id' => $input['command_id'], 'action' => 'owner-dispute', 'dispute_id' => $disputeId,
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.owner-dispute', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $disputeId, 'qsDecisionId' => $qs->id, 'reCertificationId' => $re->id, 'ownerRoleId' => $role, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                ['projectId' => $contract->projectId, 'companyId' => $contract->ownerCompanyId, 'contractId' => $contract->id],
                $at,
                $account->id,
                $role === 'owner-ceo' ? 'OwnerCeo' : 'OwnerFinance',
                $input['command_id'],
                'ipc.owner-dispute',
            );
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-owner-dispute', 'aggregate_id' => $disputeId, 'scope_company_id' => $contract->ownerCompanyId,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

            return ['status' => 'disputed', 'result' => $result];
        }, 3);
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function exactClaim(?object $claim, SiteContractSnapshot $contract, array $input): bool
    {
        return $claim !== null && $claim->contract_id === $contract->id && $claim->project_id === $contract->projectId
            && (int) $claim->contract_business_version === $contract->businessVersion && $claim->state === 'submitted'
            && (int) $claim->business_version === $input['expected_business_version']
            && (int) ($claim->record_version ?? $claim->business_version) === $input['expected_concurrency_version'];
    }

    private function authorizedRole(string $accountId, SiteContractSnapshot $contract): ?string
    {
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, 'ipc.owner-approve', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), self::ROLES, phase: 'Payment', recordState: 're-certified',
        ));
        if (in_array('owner-ceo', $roles, true)) {
            return 'owner-ceo';
        }

        return in_array('owner-finance', $roles, true) ? 'owner-finance' : null;
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function fingerprint(string $actorId, string $role, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId, 'role' => $role, 'contractId' => $input['contract_id'], 'claimId' => $input['claim_id'],
            'expectedBusinessVersion' => $input['expected_business_version'], 'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
            'reason' => trim($input['reason']),
        ], JSON_THROW_ON_ERROR));
    }
}
