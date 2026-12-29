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

final readonly class CertifyIpcByResidentEngineer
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
     * @param  array{command_id:string,contract_id:string,claim_id:string,expected_business_version:int,expected_concurrency_version:int}  $input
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

            $qsDecision = $this->claims->qsDecisionForClaimForUpdate($claim->id);
            if ($qsDecision === null || $qsDecision->contract_id !== $contract->id
                || (int) $qsDecision->target_business_version !== (int) $claim->business_version
                || (int) $qsDecision->target_concurrency_version !== (int) ($claim->record_version ?? $claim->business_version)) {
                return ['status' => 'qs-decision-required'];
            }
            if ((string) $qsDecision->qs_customer_account_id === $account->id) {
                return ['status' => 'duty-separation'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->claims->reCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $certification = $this->claims->reCertificationForClaimForUpdate($claim->id);
                if ($certification === null || $prior->certification_id !== $certification->id) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $event = is_array($result) && is_string($result['eventId'] ?? null)
                        ? $this->claims->reEventForCertificationForUpdate($certification->id, $result['eventId'])
                        : null;
                    $eventPayload = $event === null ? null : json_decode($event->payload, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $expectedTarget = ['recordType' => 'ipc-claim', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
                $expectedReference = ['recordType' => 'ipc-re-certification', 'recordId' => $certification->id, 'businessVersion' => (int) $certification->business_version];
                $eventScope = is_array($eventPayload) && is_array($eventPayload['scope'] ?? null) ? $eventPayload['scope'] : [];
                $eventAttribution = is_array($eventPayload) && is_array($eventPayload['attribution'] ?? null) ? $eventPayload['attribution'] : [];
                $eventBody = is_array($eventPayload) && is_array($eventPayload['payload'] ?? null) ? $eventPayload['payload'] : [];
                $clockStartedAt = is_array($result) && is_string($result['clockStartedAt'] ?? null)
                    ? strtotime($result['clockStartedAt'])
                    : false;
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ($result['state'] ?? null) !== 're-certified'
                    || ! Json::sameValue($result['reference'] ?? null, $expectedReference) || ! Json::sameValue($result['target'] ?? null, $expectedTarget)
                    || ($result['certifiedQuantity'] ?? null) !== (string) $qsDecision->certified_quantity
                    || $certification->claim_id !== $claim->id || $certification->contract_id !== $contract->id
                    || $certification->qs_decision_id !== $qsDecision->id
                    || (int) $certification->target_business_version !== $input['expected_business_version']
                    || (int) $certification->target_concurrency_version !== $input['expected_concurrency_version']
                    || $certification->re_customer_account_id !== $account->id
                    || (int) $certification->business_version !== 1 || $clockStartedAt === false
                    || $clockStartedAt !== strtotime((string) $certification->clock_started_at)
                    || $event === null || $event->scope_company_id !== $account->company_id
                    || $event->scope_project_id !== $contract->projectId || ! is_array($eventPayload)
                    || ($eventPayload['eventId'] ?? null) !== $result['eventId']
                    || ($eventPayload['causationId'] ?? null) !== $input['command_id']
                    || ! Json::sameValue($eventPayload['source'] ?? null, ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version])
                    || ($eventScope['projectId'] ?? null) !== $contract->projectId
                    || ($eventScope['companyId'] ?? null) !== $account->company_id
                    || ($eventScope['contractId'] ?? null) !== $contract->id
                    || ($eventAttribution['actorId'] ?? null) !== $account->id
                    || ($eventAttribution['roleReference'] ?? null) !== 'execution-resident-engineer'
                    || ($eventBody['transition'] ?? null) !== 'ipc.re-certify') {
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
                return ['status' => 'already-certified'];
            }

            $at = now();
            $certificationId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $target = ['recordType' => 'ipc-claim', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
            $reference = ['recordType' => 'ipc-re-certification', 'recordId' => $certificationId, 'businessVersion' => 1];
            $ipcVersion = ['recordType' => 'ipc-version', 'recordId' => $claim->id, 'businessVersion' => (int) $claim->business_version];
            $result = [
                'reference' => $reference,
                'target' => $target,
                'eventId' => $eventId,
                'outcome' => 'committed',
                'state' => 're-certified',
                'certifiedQuantity' => (string) $qsDecision->certified_quantity,
                'clockStartedAt' => $at->toISOString(),
            ];
            $this->claims->createReCertification([
                'id' => $certificationId,
                'claim_id' => $claim->id,
                'qs_decision_id' => $qsDecision->id,
                'contract_id' => $contract->id,
                'target_business_version' => $input['expected_business_version'],
                'target_concurrency_version' => $input['expected_concurrency_version'],
                're_customer_account_id' => $account->id,
                'clock_started_at' => $at,
                'business_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->claims->createReCommand([
                'command_id' => $input['command_id'],
                'certification_id' => $certificationId,
                'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->claims->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.re-certify', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'record_id' => $claim->id, 'metadata' => json_encode(['certificationId' => $certificationId, 'qsDecisionId' => $qsDecision->id, 'targetBusinessVersion' => $input['expected_business_version'], 'targetConcurrencyVersion' => $input['expected_concurrency_version']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = PaymentsCommittedEventEnvelope::from(
                $eventId,
                $ipcVersion,
                ['projectId' => $contract->projectId, 'companyId' => $account->company_id, 'contractId' => $contract->id],
                $at,
                $account->id,
                'execution-resident-engineer',
                $input['command_id'],
                'ipc.re-certify',
            );
            $this->claims->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'payments.ipc-claim-re-certification', 'aggregate_id' => $certificationId, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->projectNotifications->recordIfCurrent(
                $eventId,
                $contract->projectId,
                (string) $claim->submitted_by_customer_account_id,
                PaymentIpcRecertificationNoticeResolver::SOURCE_TYPE,
                $certificationId,
                1,
            );

            return ['status' => 'certified', 'result' => $result];
        }, 3,
        );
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
            'payments.ipc.re-certify',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'qs-certified',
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
        ], JSON_THROW_ON_ERROR));
    }
}
