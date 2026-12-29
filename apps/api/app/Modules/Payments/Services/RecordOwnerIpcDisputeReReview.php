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
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class RecordOwnerIpcDisputeReReview
{
    /** @var list<string> */
    private const ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
        private ProjectNotifications $projectNotifications,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,dispute_id:string,expected_business_version:int,expected_concurrency_version:int,response_reason:string}  $input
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

            $dispute = $this->claims->ownerDispute($input['dispute_id']);
            if ($dispute === null || $dispute->contract_id !== $input['contract_id']) {
                return ['status' => 'not-found'];
            }
            $claim = $this->claims->claimForUpdate($dispute->claim_id);
            $contract = $claim === null ? null : $this->contracts->contractForSiteForUpdate($claim->contract_id);
            $dispute = $this->claims->ownerDisputeForUpdate($input['dispute_id']);
            if ($claim === null || $contract === null || $dispute === null || $dispute->claim_id !== $claim->id) {
                return ['status' => 'source-changed'];
            }
            if (! $this->contractIsAvailable($contract) || $contract->id !== $input['contract_id']
                || $claim->state !== 'submitted' || $claim->project_id !== $contract->projectId
                || (int) $claim->contract_business_version !== $contract->businessVersion
                || (int) $claim->business_version !== $input['expected_business_version']
                || (int) ($claim->record_version ?? $claim->business_version) !== $input['expected_concurrency_version']
                || (int) $dispute->target_business_version !== $input['expected_business_version']
                || (int) $dispute->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'source-changed'];
            }
            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }

            $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            $re = $this->claims->reCertificationForClaimForUpdate($claim->id);
            if ($qs === null || $re === null || $qs->id !== $dispute->qs_decision_id || $re->id !== $dispute->re_certification_id
                || $re->qs_decision_id !== $qs->id || (int) $qs->target_business_version !== $input['expected_business_version']
                || (int) $qs->target_concurrency_version !== $input['expected_concurrency_version']
                || (int) $re->target_business_version !== $input['expected_business_version']
                || (int) $re->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'source-changed'];
            }
            if (! is_string($claim->id) || ! is_string($qs->id) || ! is_string($re->id)) {
                return ['status' => 'source-changed'];
            }
            if ((string) $re->re_customer_account_id !== $account->id) {
                return ['status' => 'duty-separation'];
            }
            if (in_array($account->id, [(string) $claim->submitted_by_customer_account_id, (string) $qs->qs_customer_account_id, (string) $dispute->owner_customer_account_id], true)) {
                return ['status' => 'duty-separation'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->claims->ownerDisputeCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->action !== 're-review' || $prior->dispute_id !== $dispute->id
                    || $prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $responseId = is_array($result) && is_string($result['responseId'] ?? null) ? $result['responseId'] : null;
                    $response = $this->claims->ownerDisputeResponseForDisputeForUpdate($dispute->id);
                    $eventId = is_array($result) && is_string($result['eventId'] ?? null) ? $result['eventId'] : null;
                    $event = $responseId === null || $eventId === null ? null
                        : $this->claims->ownerDisputeEventForRecordForUpdate('payments.ipc-owner-dispute-response', $responseId, $eventId);
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed' || ($result['status'] ?? null) !== 're-reviewed'
                    || ($result['disputeId'] ?? null) !== $dispute->id
                    || ! Json::sameValue($result['target'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($result['qsDecisionId'] ?? null) !== $qs->id || ($result['reCertificationId'] ?? null) !== $re->id
                    || $response === null || $response->id !== $responseId || $response->dispute_id !== $dispute->id
                    || (int) $response->target_business_version !== $input['expected_business_version']
                    || (int) $response->target_concurrency_version !== $input['expected_concurrency_version']
                    || $response->qs_decision_id !== $qs->id || $response->re_certification_id !== $re->id
                    || $response->response_reason !== trim($input['response_reason'])
                    || $response->re_customer_account_id !== $account->id || $response->re_company_id !== $account->company_id
                    || $response->re_role_id !== 'execution-resident-engineer'
                    || $event === null || $event->scope_company_id !== $contract->ownerCompanyId
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $eventId
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $contract->ownerCompanyId
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== 'ResidentEngineer'
                    || ($eventBody['transition'] ?? null) !== 'ipc.owner-dispute.re-review') {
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
            $latest = $this->claims->latestOwnerDisputeForClaimForUpdate($claim->id);
            if ($latest === null || $latest->id !== $dispute->id || $latest->response_id !== null) {
                return ['status' => 'already-reviewed'];
            }

            $at = now();
            $responseId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $result = [
                'responseId' => $responseId,
                'disputeId' => $input['dispute_id'],
                'target' => ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                'qsDecisionId' => $qs->id,
                'reCertificationId' => $re->id,
                'eventId' => $eventId,
                'status' => 're-reviewed',
                'outcome' => 'committed',
            ];
            $this->claims->createOwnerDisputeResponse([
                'id' => $responseId, 'dispute_id' => $dispute->id,
                'target_business_version' => $input['expected_business_version'], 'target_concurrency_version' => $input['expected_concurrency_version'],
                'qs_decision_id' => $qs->id, 're_certification_id' => $re->id, 'response_reason' => trim($input['response_reason']),
                're_customer_account_id' => $account->id, 're_company_id' => $account->company_id,
                're_role_id' => 'execution-resident-engineer', 'responded_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->claims->createOwnerDisputeCommand([
                'command_id' => $input['command_id'], 'action' => 're-review', 'dispute_id' => $dispute->id,
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.owner-dispute.re-review', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id, 'metadata' => json_encode(['disputeId' => $dispute->id, 'responseId' => $responseId, 'qsDecisionId' => $qs->id, 'reCertificationId' => $re->id, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version],
                ['projectId' => $contract->projectId, 'companyId' => $contract->ownerCompanyId, 'contractId' => $contract->id],
                $at,
                $account->id,
                'ResidentEngineer',
                $input['command_id'],
                'ipc.owner-dispute.re-review',
                $account->company_id,
            );
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-owner-dispute-response', 'aggregate_id' => $responseId, 'scope_company_id' => $contract->ownerCompanyId,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->projectNotifications->recordIfCurrent(
                $eventId,
                $contract->projectId,
                (string) $dispute->owner_customer_account_id,
                PaymentIpcOwnerDisputeResponseNoticeResolver::SOURCE_TYPE,
                $responseId,
                1,
            );

            return ['status' => 'reviewed', 'result' => $result];
        }, 3);
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'payments.ipc.re-certify', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', recordState: 'qs-certified',
        ));
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId, 'contractId' => $input['contract_id'], 'disputeId' => $input['dispute_id'],
            'expectedBusinessVersion' => $input['expected_business_version'], 'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
            'responseReason' => trim($input['response_reason']),
        ], JSON_THROW_ON_ERROR));
    }
}
