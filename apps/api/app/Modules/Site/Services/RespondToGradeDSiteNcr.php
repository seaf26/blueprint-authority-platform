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
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Appends the Contractor Site Manager's response to a Grade D NCR without closing it. */
final readonly class RespondToGradeDSiteNcr
{
    private const ROLES = ['contractor-site-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $files,
        private SiteGradeDNcrRepository $ncrs,
    ) {}

    /**
     * @param  array{command_id:string,ncr_id:string,contract_id:string,business_version:int,response_id:string,response_business_version:int,action_taken:string,completed_at:string,evidence_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $input): array {
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->active($contract)) {
                return ['status' => 'inaccessible'];
            }
            $ncr = $this->ncrs->ncrForUpdate($input['ncr_id']);
            if ($ncr === null || $ncr->contract_id !== $contract->id || $ncr->project_id !== $contract->projectId
                || (int) $ncr->contract_business_version !== $contract->businessVersion || (int) $ncr->business_version !== $input['business_version']) {
                return ['status' => 'inaccessible'];
            }
            if ($contract->awardedCompanyId !== $actor->company_id || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.ncr.respond',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                discipline: $ncr->discipline,
                recordState: 'open',
            ))) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.grade-d-ncr.respond', 'command' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->ncrs->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $actor->id || $prior->action !== 'respond' || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->historicalResult($prior->result)];
            }
            $latestResponse = $this->ncrs->latestResponse($ncr->id);
            $latestDecision = $this->ncrs->latestDecision($ncr->id);
            $nextResponseVersion = $latestResponse === null ? 1 : (
                $latestDecision !== null && $latestDecision->response_id === $latestResponse->id && $latestDecision->decision === 'further-instructions'
                    ? (int) $latestResponse->business_version + 1
                    : null
            );
            if ($this->ncrs->responseForUpdate($input['response_id']) !== null || $nextResponseVersion === null
                || $input['response_business_version'] !== $nextResponseVersion || strtotime($input['completed_at']) > now()->getTimestamp()) {
                return ['status' => 'source-changed'];
            }
            $evidence = $this->evidence($input['evidence_file_version_ids'], $input['response_id'], $input['response_business_version'], $contract, $actor->id, $actor->company_id);
            if ($evidence === null) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $responseRef = ['recordType' => 'ncr-response', 'recordId' => $input['response_id'], 'businessVersion' => $input['response_business_version']];
            $ncrRef = ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => (int) $ncr->business_version];
            $result = ['outcome' => 'committed', 'state' => 'open', 'recordRef' => $ncrRef, 'responseRef' => $responseRef];
            $this->ncrs->createResponse([
                'id' => $input['response_id'],
                'ncr_id' => $ncr->id,
                'action_taken' => $input['action_taken'],
                'completed_at' => $input['completed_at'],
                'submitted_at' => $at,
                'evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR),
                'submitted_by_customer_account_id' => $actor->id,
                'submitted_by_company_id' => $actor->company_id,
                'business_version' => $input['response_business_version'],
                'created_at' => $at,
            ]);
            $this->ncrs->createCommand([
                'command_id' => $input['command_id'],
                'action' => 'respond',
                'record_id' => $input['response_id'],
                'actor_customer_account_id' => $actor->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->ncrs->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => 'site.grade-d-ncr.respond',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $input['response_id'],
                'metadata' => json_encode(['ncrId' => $ncr->id, 'ncrBusinessVersion' => (int) $ncr->business_version], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $this->appendOutbox($contract, $actor->id, $actor->company_id, $input['command_id'], $ncrRef, $responseRef, $evidence, $at);

            return ['status' => 'responded', 'result' => $result];
        }, 3);
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param list<string> $ids
     * @return list<array<string,mixed>>|null
     */
    private function evidence(array $ids, string $responseId, int $responseBusinessVersion, SiteContractSnapshot $contract, string $actorId, string $companyId): ?array
    {
        if ($ids === [] || count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $file = $this->files->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'site-grade-d-ncr-response', $responseId, $responseBusinessVersion, $contract->id);
            $owner = $file?->evidenceRef['owningBusinessVersion'] ?? null;
            $scope = $file?->evidenceRef['scope'] ?? null;
            if ($file === null || ! str_starts_with($file->mediaType, 'image/') || $file->uploaderActorId !== $actorId
                || ! is_array($owner) || ! is_array($scope) || ($owner['recordType'] ?? null) !== 'site-grade-d-ncr-response'
                || ($owner['recordId'] ?? null) !== $responseId || (int) ($owner['businessVersion'] ?? 0) !== $responseBusinessVersion
                || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['contractId'] ?? null) !== $contract->id
                || ($scope['companyId'] ?? null) !== $companyId) {
                return null;
            }
            $refs[] = $file->evidenceRef;
        }

        return $refs;
    }

    /**
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $ncrRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $responseRef
     * @param  list<array<string,mixed>>  $evidence
     */
    private function appendOutbox(SiteContractSnapshot $contract, string $actorId, string $companyId, string $commandId, array $ncrRef, array $responseRef, array $evidence, Carbon $at): void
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
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'contractor-site-manager'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.grade-d-ncr.respond', 'result' => $responseRef, 'recordRef' => $ncrRef, 'evidenceRefs' => $evidence],
        ];
        $this->ncrs->appendOutboxMessage([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'site.ncr-response',
            'aggregate_id' => $responseRef['recordId'],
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
            throw new RuntimeException('Invalid persisted Site Grade D NCR command result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }
}
