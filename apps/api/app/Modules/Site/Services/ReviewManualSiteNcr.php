<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Appends an explicit Consultant decision. NCR closure has no accepted-quantity side effect. */
final readonly class ReviewManualSiteNcr
{
    private const ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $files,
        private SiteManualNcrRepository $ncrs,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array{command_id:string,ncr_id:string,contract_id:string,business_version:int,decision_id:string,response_id:string,response_business_version:int,decision:string,reason:string,further_instructions:?string,evidence_file_version_ids:list<string>} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->active($contract)) {
                return ['status' => 'inaccessible'];
            }
            $ncr = $this->ncrs->ncrForUpdate($input['ncr_id']);
            if ($ncr === null || $ncr->project_id !== $contract->projectId || $ncr->contract_id !== $contract->id || (int) $ncr->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'inaccessible'];
            }
            if ($this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now()) === null
                || ! $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ncr.close', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', discipline: $ncr->discipline, recordState: $ncr->state))) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.ncr.review', 'command' => $input], JSON_THROW_ON_ERROR));
            $latestResponse = $this->ncrs->latestResponse($ncr->id);
            $response = $this->ncrs->responseForNcr($input['response_id'], $ncr->id);
            if (trim($input['reason']) === '' || $latestResponse === null || $response === null || $latestResponse->id !== $response->id || (int) $response->business_version !== $input['response_business_version']) {
                return ['status' => 'source-changed'];
            }
            if (($input['decision'] === 'closed' && $input['further_instructions'] !== null) || ($input['decision'] === 'further-instructions' && ($input['further_instructions'] === null || trim($input['further_instructions']) === ''))) {
                return ['status' => 'source-changed'];
            }
            $evidence = $this->evidence($input['evidence_file_version_ids'], $input['decision_id'], $contract, $actor->id, $actor->company_id, $input['decision'] === 'closed');
            if ($evidence === null) {
                return ['status' => 'source-changed'];
            }
            $prior = $this->ncrs->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $actor->id || $prior->record_id !== $input['decision_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = DB::table('site_manual_ncr_decisions')->where('id', $input['decision_id'])->where('ncr_id', $ncr->id)->first();
                $result = $this->historicalResult($prior->result);
                $savedEvidence = $decision === null ? null : json_decode($decision->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                if ($decision === null || $decision->response_id !== $response->id || $decision->decision !== $input['decision']
                    || $decision->reason !== $input['reason'] || $decision->decided_by_customer_account_id !== $actor->id
                    || ! Json::sameValue($savedEvidence, $evidence)
                    || $ncr->state !== ($input['decision'] === 'closed' ? 'closed' : 'open')
                    || (int) $ncr->business_version !== $input['business_version'] + 1
                    || ($result['decisionRef']['recordId'] ?? null) !== $decision->id
                    || ($result['responseRef']['recordId'] ?? null) !== $response->id
                    || ($result['recordRef']['businessVersion'] ?? null) !== (int) $ncr->business_version) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($ncr->state !== 'open' || (int) $ncr->business_version !== $input['business_version']) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            $newState = $input['decision'] === 'closed' ? 'closed' : 'open';
            if (! $this->ncrs->advance($ncr->id, $input['business_version'], 'open', $newState, $at->toDateTimeString())) {
                throw new RuntimeException('The Site NCR changed while the Consultant decision was being recorded.');
            }
            $decisionRef = ['recordType' => 'ncr-decision', 'recordId' => $input['decision_id'], 'businessVersion' => 1];
            $ncrRef = ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => $input['business_version'] + 1];
            $responseRef = ['recordType' => 'ncr-response', 'recordId' => $response->id, 'businessVersion' => (int) $response->business_version];
            $this->ncrs->createDecision(['id' => $input['decision_id'], 'ncr_id' => $ncr->id, 'response_id' => $response->id, 'decision' => $input['decision'], 'reason' => $input['reason'], 'further_instructions' => $input['further_instructions'], 'evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR), 'decided_by_customer_account_id' => $actor->id, 'decided_by_company_id' => $actor->company_id, 'decided_at' => $at, 'business_version' => 1, 'created_at' => $at]);
            $result = ['outcome' => 'committed', 'state' => $newState, 'recordRef' => $ncrRef, 'responseRef' => $responseRef, 'decisionRef' => $decisionRef, 'acceptedQuantityRef' => null, 'furtherInstructions' => $input['further_instructions']];
            $this->ncrs->createCommand(['command_id' => $input['command_id'], 'action' => 'review', 'record_id' => $input['decision_id'], 'actor_customer_account_id' => $actor->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->ncrs->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.ncr.review', 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['decision_id'], 'metadata' => json_encode(['ncrId' => $ncr->id, 'decision' => $input['decision'], 'responseId' => $response->id], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $this->outbox($contract, $actor->id, $actor->company_id, $input['command_id'], $ncrRef, $responseRef, $decisionRef, $evidence, $at);
            $this->notifications->record(
                'site.ncr.review:'.$input['decision_id'],
                $response->submitted_by_customer_account_id,
                $contract->projectId,
                $contract->id,
                $input['decision'] === 'closed' ? 'approved' : 'returned',
                'The Consultant reviewed your NCR response.',
                '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-ncr-'.$ncr->id,
                'site.ncr.read',
                false,
                $ncr->discipline,
                $at,
                [
                    'record_type' => 'site.manual-ncr-decision',
                    'record_id' => $input['decision_id'],
                    'business_version' => 1,
                ],
                'manual-ncr-response-reviewed',
            );

            return ['status' => 'reviewed', 'result' => $result];
        }, 3);
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available' && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param list<string> $ids
     * @return list<array<string,mixed>>|null
     */
    private function evidence(array $ids, string $decisionId, SiteContractSnapshot $contract, string $actorId, string $companyId, bool $required): ?array
    {
        if (($required && $ids === []) || count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $file = $this->files->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'site-ncr-decision', $decisionId, 1, $contract->id);
            $owner = $file?->evidenceRef['owningBusinessVersion'] ?? null;
            $scope = $file?->evidenceRef['scope'] ?? null;
            if ($file === null || $file->uploaderActorId !== $actorId || ! is_array($owner) || ! is_array($scope) || ($owner['recordType'] ?? null) !== 'site-ncr-decision' || ($owner['recordId'] ?? null) !== $decisionId || (int) ($owner['businessVersion'] ?? 0) !== 1 || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['contractId'] ?? null) !== $contract->id || ($scope['companyId'] ?? null) !== $companyId) {
                return null;
            }
            $refs[] = $file->evidenceRef;
        }

        return $refs;
    }

    /**
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $ncrRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $responseRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $decisionRef
     * @param  list<array<string,mixed>>  $evidence
     */
    private function outbox(SiteContractSnapshot $contract, string $actorId, string $companyId, string $commandId, array $ncrRef, array $responseRef, array $decisionRef, array $evidence, Carbon $at): void
    {
        $eventId = (string) Str::uuid();
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ncrRef, 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'execution-site-engineer'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ncr.review', 'result' => $decisionRef, 'recordRef' => $ncrRef, 'responseRef' => $responseRef, 'evidenceRefs' => $evidence, 'acceptedQuantityRef' => null]];
        $this->ncrs->appendOutboxMessage(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.ncr', 'aggregate_id' => $ncrRef['recordId'], 'scope_company_id' => $companyId, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site NCR command result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }
}
