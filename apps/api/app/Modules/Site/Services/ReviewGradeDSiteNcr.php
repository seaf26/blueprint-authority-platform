<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Appends Consultant further-instructions while keeping a Grade D NCR open. */
final readonly class ReviewGradeDSiteNcr
{
    private const ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteGradeDNcrRepository $ncrs,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array{command_id:string,ncr_id:string,contract_id:string,business_version:int,decision_id:string,decision_business_version:int,response_id:string,response_business_version:int,decision:string,reason:string,further_instructions:string,redo_inspection_id?:?string,redo_inspection_business_version?:?int} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        if (trim($input['reason']) === '' || ! in_array($input['decision'], ['further-instructions', 'closed'], true)
            || ($input['decision'] === 'further-instructions' && trim($input['further_instructions']) === '')
            || ($input['decision'] === 'closed' && (empty($input['redo_inspection_id']) || empty($input['redo_inspection_business_version']) || trim($input['further_instructions']) !== ''))) {
            return ['status' => 'source-changed'];
        }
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
            if ($ncr === null || $ncr->contract_id !== $contract->id || $ncr->project_id !== $contract->projectId
                || (int) $ncr->contract_business_version !== $contract->businessVersion
                || (int) $ncr->business_version !== $input['business_version']) {
                return ['status' => 'inaccessible'];
            }
            if ($this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now()) === null
                || ! $this->access->allows(new ScopedAccessRequest(
                    $actor->id,
                    'site.ncr.close',
                    ScopedGrantScope::contract($contract->projectId, $contract->id),
                    AppointmentRequirement::Execution,
                    now(),
                    self::ROLES,
                    phase: 'Execution',
                    discipline: $ncr->discipline,
                    recordState: 'open',
                ))) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.grade-d-ncr.review', 'command' => $input], JSON_THROW_ON_ERROR));
            $latestResponse = $this->ncrs->latestResponse($ncr->id);
            $response = $this->ncrs->responseForNcr($input['response_id'], $ncr->id);
            $latestDecision = $this->ncrs->latestDecision($ncr->id);
            $prior = $this->ncrs->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $actor->id || $prior->action !== 'review' || $prior->record_id !== $input['decision_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = $this->ncrs->ncrDecision($input['decision_id']);
                $result = $this->historicalResult($prior->result);
                $expectedState = $input['decision'] === 'closed' ? 'closed' : 'open';
                if ($latestResponse?->id !== $input['response_id'] || $response === null || $decision === null
                    || $latestDecision?->id !== $decision->id || $decision->ncr_id !== $ncr->id || $decision->response_id !== $response->id
                    || $decision->decision !== $input['decision'] || $decision->decided_by_customer_account_id !== $actor->id
                    || (int) $decision->response_business_version !== $input['response_business_version']
                    || $decision->reason !== $input['reason'] || $decision->further_instructions !== ($input['decision'] === 'closed' ? null : $input['further_instructions'])
                    || $decision->redo_inspection_request_id !== ($input['decision'] === 'closed' ? $input['redo_inspection_id'] : null)
                    || (int) $decision->redo_inspection_business_version !== ($input['decision'] === 'closed' ? $input['redo_inspection_business_version'] : 0)
                    || (int) $decision->business_version !== $input['decision_business_version']
                    || ($result['decisionRef']['recordId'] ?? null) !== $decision->id || ($result['responseRef']['recordId'] ?? null) !== $response->id
                    || ($result['state'] ?? null) !== $expectedState || ($result['recordRef']['recordId'] ?? null) !== $ncr->id) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            $nextDecisionVersion = $latestDecision === null ? 1 : (int) $latestDecision->business_version + 1;
            if ($latestResponse === null || $response === null || $latestResponse->id !== $response->id
                || (int) $response->business_version !== $input['response_business_version']
                || ($latestDecision !== null && ($latestDecision->decision === 'closed' || ($latestDecision->response_id === $response->id && $input['decision'] !== 'closed')))
                || $input['decision_business_version'] !== $nextDecisionVersion
                || $this->ncrs->decisionForUpdate($input['decision_id']) !== null) {
                return ['status' => 'source-changed'];
            }

            $redo = $input['decision'] === 'closed' && $input['redo_inspection_id'] !== null
                ? $this->ncrs->acceptedGradeARedoForNcr($ncr->id, $input['redo_inspection_id'], $contract->id, $contract->businessVersion)
                : null;
            if ($input['decision'] === 'closed' && ($redo === null || (int) $redo->inspection_business_version !== $input['redo_inspection_business_version'])) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $ncrRef = ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => (int) $ncr->business_version];
            $responseRef = ['recordType' => 'ncr-response', 'recordId' => $response->id, 'businessVersion' => (int) $response->business_version];
            $decisionRef = ['recordType' => 'ncr-decision', 'recordId' => $input['decision_id'], 'businessVersion' => $nextDecisionVersion];
            $closed = $input['decision'] === 'closed';
            $redoRef = $closed ? ['recordType' => 'inspection-request', 'recordId' => $redo->inspection_id, 'businessVersion' => (int) $redo->inspection_business_version] : null;
            $acceptedQuantityRef = $closed ? ['recordType' => 'accepted-quantity', 'recordId' => $redo->quantity_id, 'businessVersion' => (int) $redo->quantity_business_version] : null;
            $evidenceRefs = $closed ? json_decode($redo->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR) : [];
            $result = ['outcome' => 'committed', 'state' => $closed ? 'closed' : 'open', 'recordRef' => $ncrRef, 'responseRef' => $responseRef, 'decisionRef' => $decisionRef, 'decision' => $input['decision'], 'furtherInstructions' => $closed ? null : $input['further_instructions'], 'redoInspectionRef' => $redoRef, 'acceptedQuantityRef' => $acceptedQuantityRef];
            $this->ncrs->createDecision([
                'id' => $input['decision_id'],
                'ncr_id' => $ncr->id,
                'response_id' => $response->id,
                'response_business_version' => (int) $response->business_version,
                'decision' => $input['decision'],
                'reason' => $input['reason'],
                'further_instructions' => $closed ? null : $input['further_instructions'],
                'redo_inspection_request_id' => $closed ? $redo->inspection_id : null,
                'redo_inspection_business_version' => $closed ? (int) $redo->inspection_business_version : null,
                'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
                'decided_by_customer_account_id' => $actor->id,
                'decided_by_company_id' => $actor->company_id,
                'business_version' => $nextDecisionVersion,
                'decided_at' => $at,
                'created_at' => $at,
            ]);
            $this->ncrs->createCommand([
                'command_id' => $input['command_id'],
                'action' => 'review',
                'record_id' => $input['decision_id'],
                'actor_customer_account_id' => $actor->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->ncrs->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => $closed ? 'site.grade-d-ncr.close' : 'site.grade-d-ncr.review',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $input['decision_id'],
                'metadata' => json_encode(['ncrId' => $ncr->id, 'responseId' => $response->id, 'decision' => $input['decision'], 'redoInspectionRef' => $redoRef, 'acceptedQuantityRef' => $acceptedQuantityRef], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $this->appendOutbox($contract, $actor->id, $actor->company_id, $input['command_id'], $ncrRef, $responseRef, $decisionRef, $input['decision'], $input['further_instructions'], $redoRef, $acceptedQuantityRef, $evidenceRefs, $at);
            $notificationCategory = $closed ? 'approved' : 'returned';
            $notificationTitle = $closed
                ? 'The Grade D NCR was closed after an accepted reinspection.'
                : 'Consultant instructions are ready for your Grade D NCR response.';
            $targetPath = '/dashboard/site/inspections/'.$ncr->inspection_request_id.'?projectId='.$contract->projectId.'&contractId='.$contract->id;
            $recipients = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $contract->awardedCompanyId,
                $contract->projectId,
                $contract->id,
                'site.ncr.respond',
                ['contractor-site-manager'],
                $at,
            );
            foreach ($recipients as $recipientId) {
                $this->notifications->record(
                    'site.grade-d-ncr.decision:'.$input['decision_id'],
                    $recipientId,
                    $contract->projectId,
                    $contract->id,
                    $notificationCategory,
                    $notificationTitle,
                    $targetPath,
                    'site.ncr.respond',
                    false,
                    $ncr->discipline,
                    $at,
                    [
                        'record_type' => 'site.ncr-decision',
                        'record_id' => $input['decision_id'],
                        'business_version' => $nextDecisionVersion,
                    ],
                    $closed ? 'grade-d-ncr-closed' : 'grade-d-ncr-instructions-ready',
                );
            }

            return ['status' => 'reviewed', 'result' => $result];
        }, 3);
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $ncrRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $responseRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $decisionRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}|null  $redoRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}|null  $acceptedQuantityRef
     * @param  list<array<string,mixed>>  $evidenceRefs
     */
    private function appendOutbox(SiteContractSnapshot $contract, string $actorId, string $companyId, string $commandId, array $ncrRef, array $responseRef, array $decisionRef, string $decision, ?string $instructions, ?array $redoRef, ?array $acceptedQuantityRef, array $evidenceRefs, Carbon $at): void
    {
        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'site', 'version' => '0.1.0'],
            'source' => $ncrRef,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'execution-site-engineer'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => $decision === 'closed' ? 'site.grade-d-ncr.close' : 'site.grade-d-ncr.review', 'result' => $decisionRef, 'recordRef' => $ncrRef, 'responseRef' => $responseRef, 'decision' => $decision, 'furtherInstructions' => $decision === 'closed' ? null : $instructions, 'redoInspectionRef' => $redoRef, 'acceptedQuantityRef' => $acceptedQuantityRef, 'evidenceRefs' => $evidenceRefs],
        ];
        $this->ncrs->appendOutboxMessage([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'site.ncr-decision',
            'aggregate_id' => $decisionRef['recordId'],
            'scope_company_id' => $companyId,
            'scope_project_id' => $contract->projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Grade D NCR decision result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }
}
