<?php

namespace App\Modules\Site\Services;

use App\Models\User;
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

/** Records a manual NCR independently of an inspection request or Grade D outcome. */
final readonly class RaiseManualSiteNcr
{
    private const ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $files,
        private SiteManualNcrRepository $ncrs,
    ) {}

    /**
     * Owner request 20 Dec 2026: the disciplines this person may raise a manual NCR in, so the page shows the
     * Raise form only to someone the raise command would accept.
     *
     * @return list<string>
     */
    public function raisableDisciplines(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now()) === null) {
            return [];
        }
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);

        return array_values(array_filter(
            ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'],
            fn (string $discipline): bool => $this->access->allows(new ScopedAccessRequest(
                $actor->id, 'site.ncr.raise', $scope, AppointmentRequirement::Execution, now(), self::ROLES,
                phase: 'Execution', discipline: $discipline, recordState: 'open',
            )),
        ));
    }

    /**
     * @param  array{command_id:string,ncr_id:string,contract_id:string,discipline:string,location:string,description:string,severity:string,corrective_action:string,deadline:string,evidence_file_version_ids:list<string>}  $input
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

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
            if ($this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now()) === null
                || ! $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ncr.raise', $scope, AppointmentRequirement::Execution, now(), self::ROLES, phase: 'Execution', discipline: $input['discipline'], recordState: 'open'))) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.ncr.raise', 'command' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->ncrs->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $ncr = $this->ncrs->ncrForUpdate($input['ncr_id']);
                $evidence = $this->evidence($input['evidence_file_version_ids'], $input['ncr_id'], $contract->projectId, $contract->id, $actor->id, $actor->company_id);
                if ($prior->action !== 'raise' || $prior->record_id !== $input['ncr_id']
                    || $prior->actor_customer_account_id !== $actor->id || ! hash_equals($prior->command_fingerprint, $fingerprint)
                    || $ncr === null || $ncr->project_id !== $contract->projectId || $ncr->contract_id !== $contract->id
                    || (int) $ncr->contract_business_version !== $contract->businessVersion
                    || $ncr->discipline !== $input['discipline'] || $ncr->location !== $input['location']
                    || $ncr->description !== $input['description'] || $ncr->severity !== $input['severity']
                    || $ncr->required_corrective_action !== $input['corrective_action']
                    || ! Carbon::parse($ncr->deadline_at)->equalTo(Carbon::parse($input['deadline'])->utc())
                    || $ncr->origin !== 'manual' || $ncr->issued_by_customer_account_id !== $actor->id
                    || $ncr->issuer_company_id !== $actor->company_id || $evidence === null
                    || ! Json::sameValue(json_decode((string) $ncr->evidence_refs, true), $evidence)) {
                    return ['status' => 'retry-conflict'];
                }

                $result = $this->historicalResult($prior->result);
                if (! Json::sameValue($result['recordRef'] ?? null, ['recordType' => 'ncr', 'recordId' => $input['ncr_id'], 'businessVersion' => 1])
                    || ($result['origin'] ?? null) !== 'manual') {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($this->ncrs->ncrForUpdate($input['ncr_id']) !== null || ($evidence = $this->evidence($input['evidence_file_version_ids'], $input['ncr_id'], $contract->projectId, $contract->id, $actor->id, $actor->company_id)) === null) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $ncrRef = ['recordType' => 'ncr', 'recordId' => $input['ncr_id'], 'businessVersion' => 1];
            $result = ['outcome' => 'committed', 'state' => 'open', 'origin' => 'manual', 'recordRef' => $ncrRef];
            $this->ncrs->createNcr([
                'id' => $input['ncr_id'], 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'discipline' => $input['discipline'], 'location' => $input['location'],
                'description' => $input['description'], 'severity' => $input['severity'], 'required_corrective_action' => $input['corrective_action'],
                'deadline_at' => Carbon::parse($input['deadline'])->utc(), 'evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR), 'origin' => 'manual', 'state' => 'open',
                'issued_by_customer_account_id' => $actor->id, 'issuer_company_id' => $actor->company_id, 'issued_at' => $at,
                'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->ncrs->createCommand(['command_id' => $input['command_id'], 'action' => 'raise', 'record_id' => $input['ncr_id'], 'actor_customer_account_id' => $actor->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->ncrs->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.ncr.raise', 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['ncr_id'], 'metadata' => json_encode(['contractId' => $contract->id, 'origin' => 'manual', 'severity' => $input['severity']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $eventId = (string) Str::uuid();
            $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ncrRef, 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => 'execution-resident-engineer'], 'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'], 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ncr.raise', 'result' => $ncrRef, 'evidenceRefs' => $evidence]];
            $this->ncrs->appendOutboxMessage(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.ncr', 'aggregate_id' => $input['ncr_id'], 'scope_company_id' => $actor->company_id, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

            return ['status' => 'raised', 'result' => $result];
        }, 3);
    }

    /** @param list<string> $ids
     * @return list<array<string,mixed>>|null
     */
    private function evidence(array $ids, string $ncrId, string $projectId, string $contractId, string $actorId, string $companyId): ?array
    {
        if ($ids === [] || count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $file = $this->files->findOriginalVersionForOwner($id, $projectId, $companyId, 'site-ncr', $ncrId, 1, $contractId);
            $owner = $file?->evidenceRef['owningBusinessVersion'] ?? null;
            $scope = $file?->evidenceRef['scope'] ?? null;
            if ($file === null || $file->uploaderActorId !== $actorId || ! is_array($owner) || ! is_array($scope)
                || ($owner['recordType'] ?? null) !== 'site-ncr' || ($owner['recordId'] ?? null) !== $ncrId || (int) ($owner['businessVersion'] ?? 0) !== 1
                || ($scope['projectId'] ?? null) !== $projectId || ($scope['contractId'] ?? null) !== $contractId || ($scope['companyId'] ?? null) !== $companyId) {
                return null;
            }
            $refs[] = $file->evidenceRef;
        }

        return $refs;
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
