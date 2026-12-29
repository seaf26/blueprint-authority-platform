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

final readonly class ReturnIpcToQuantitySurveyor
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
     * @param  array{command_id:string,contract_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int,comments:string}  $input
     * @return array<string, mixed>
     */
    public function execute(User $user, array $input): array
    {
        $input['comments'] = trim($input['comments']);
        if (mb_strlen($input['comments']) < 5 || mb_strlen($input['comments']) > 4000) {
            return ['status' => 'invalid-comments'];
        }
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
            if ($claim === null || $claim->contract_id !== $input['contract_id'] || VariationClaims::is($claim->id)) {
                return ['status' => 'not-found'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($claim->contract_id);
            if (! $this->contractIsAvailable($contract) || ! $this->isExactSubmittedClaim($claim, $contract, $input)) {
                return ['status' => 'source-changed'];
            }
            if ((string) $claim->submitted_by_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }
            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }

            $qs = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            if ($qs === null || $qs->contract_id !== $contract->id
                || (int) $qs->target_business_version !== $input['expected_business_version']
                || (int) $qs->target_concurrency_version !== $input['expected_concurrency_version']) {
                return ['status' => 'qs-decision-required'];
            }
            if (! is_string($claim->id) || ! is_string($qs->id)) {
                return ['status' => 'source-changed'];
            }
            if ((string) $qs->qs_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->claims->reReturnCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $returnId = is_array($result) && is_array($result['reference'] ?? null) && is_string($result['reference']['recordId'] ?? null)
                        ? $result['reference']['recordId'] : null;
                    $return = $this->claims->reReturnForClaimForUpdate($claim->id);
                    $eventId = is_array($result) && is_string($result['eventId'] ?? null) ? $result['eventId'] : null;
                    $event = $returnId === null || $eventId === null ? null : $this->claims->reReturnEventForReturnForUpdate($returnId, $eventId);
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                if (! is_array($result) || $prior->return_id !== $returnId || $return === null || $return->id !== $returnId
                    || $return->claim_id !== $claim->id || $return->contract_id !== $contract->id
                    || $return->qs_decision_id !== $qs->id || (int) $return->target_business_version !== $input['expected_business_version']
                    || (int) $return->target_concurrency_version !== $input['expected_concurrency_version']
                    || $return->re_customer_account_id !== $account->id || $return->re_company_id !== $account->company_id
                    || $return->re_role_id !== self::ROLES[0] || $return->comments !== $input['comments']
                    || (int) $return->business_version !== 1 || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['status'] ?? null) !== 'returned-to-qs'
                    || ! Json::sameValue($result['reference'] ?? null, ['recordType' => 'ipc-re-return', 'recordId' => $returnId, 'businessVersion' => 1])
                    || ! Json::sameValue($result['target'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($result['qsDecisionId'] ?? null) !== $qs->id || ($result['comments'] ?? null) !== $input['comments']
                    || $event === null || $event->scope_company_id !== $contract->ownerCompanyId
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $eventId || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $contract->ownerCompanyId
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== 'ResidentEngineer'
                    || ($eventBody['transition'] ?? null) !== 'ipc.re-return-to-qs'
                    || ($eventBody['result'] ?? null) !== $result['reference']
                    || ($eventBody['qsDecisionId'] ?? null) !== $qs->id || ($eventBody['comments'] ?? null) !== $input['comments']) {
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
            if ($this->claims->reCertificationForClaimForUpdate($claim->id) !== null || $this->claims->reReturnForClaimForUpdate($claim->id) !== null) {
                return ['status' => 'already-decided'];
            }

            $at = now();
            $returnId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $target = ['recordType' => 'ipc-version', 'recordId' => $input['claim_id'], 'businessVersion' => (int) $claim->business_version];
            $reference = ['recordType' => 'ipc-re-return', 'recordId' => $returnId, 'businessVersion' => 1];
            $result = [
                'reference' => $reference,
                'target' => $target,
                'qsDecisionId' => $qs->id,
                'eventId' => $eventId,
                'status' => 'returned-to-qs',
                'comments' => $input['comments'],
                'returnedAt' => $at->toISOString(),
                'outcome' => 'committed',
            ];
            $this->claims->createReReturn([
                'id' => $returnId, 'claim_id' => $claim->id, 'qs_decision_id' => $qs->id, 'contract_id' => $contract->id,
                'target_business_version' => $input['expected_business_version'], 'target_concurrency_version' => $input['expected_concurrency_version'],
                're_customer_account_id' => $account->id, 're_company_id' => $account->company_id, 're_role_id' => self::ROLES[0],
                'comments' => $input['comments'], 'returned_at' => $at, 'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->claims->createReReturnCommand([
                'command_id' => $input['command_id'], 'return_id' => $returnId, 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.re-return-to-qs', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id,
                'metadata' => json_encode(['returnId' => $returnId, 'qsDecisionId' => $qs->id, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId, $target,
                ['projectId' => $contract->projectId, 'companyId' => $contract->ownerCompanyId, 'contractId' => $contract->id],
                $at, $account->id, 'ResidentEngineer', $input['command_id'], 'ipc.re-return-to-qs', $account->company_id,
            );
            $event['payload']['result'] = $reference;
            $event['payload']['qsDecisionId'] = $qs->id;
            $event['payload']['comments'] = $input['comments'];
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-re-return', 'aggregate_id' => $returnId, 'scope_company_id' => $contract->ownerCompanyId,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->projectNotifications->recordIfCurrent(
                $eventId,
                $contract->projectId,
                (string) $qs->qs_customer_account_id,
                PaymentIpcReturnedToQsNoticeResolver::SOURCE_TYPE,
                $returnId,
                1,
            );

            return ['status' => 'returned', 'result' => $result];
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
        return $claim !== null && $claim->contract_id === $contract->id && $claim->project_id === $contract->projectId
            && (int) $claim->contract_business_version === $contract->businessVersion && $claim->state === 'submitted'
            && (int) $claim->business_version === $input['expected_business_version']
            && (int) ($claim->record_version ?? $claim->business_version) === $input['expected_concurrency_version'];
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'payments.ipc.re-certify', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', recordState: 'qs-certified',
        ));
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode([
            'actorId' => $actorId, 'contractId' => $input['contract_id'], 'claimId' => $input['claim_id'],
            'expectedBusinessVersion' => $input['expected_business_version'], 'expectedConcurrencyVersion' => $input['expected_concurrency_version'],
            'comments' => trim($input['comments']),
        ], JSON_THROW_ON_ERROR));
    }
}
