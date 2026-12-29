<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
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

/** Appends a scoped Owner/RE deadline decision without changing the original NCR deadline or any penalty state. */
final readonly class ChangeManualSiteNcrDeadline
{
    private const OWNER_ROLES = ['owner-administrator', 'owner-ceo', 'owner-project-manager'];

    private const RE_ROLES = ['execution-resident-engineer'];

    private const PERMISSION = 'site.ncr.deadline.change';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteManualNcrRepository $ncrs,
    ) {}

    /**
     * @param  array{command_id:string,ncr_id:string,contract_id:string,business_version:int,revision_id:string,revised_deadline_at:string,reason:string}  $input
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
            if (! $this->active($contract)) {
                return ['status' => 'inaccessible'];
            }
            $ncr = $this->ncrs->ncrForUpdate($input['ncr_id']);
            if ($ncr === null || $ncr->project_id !== $contract->projectId || $ncr->contract_id !== $contract->id
                || (int) $ncr->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'inaccessible'];
            }

            $role = $this->authorizedRole($actor->id, $actor->company_id, $contract, $ncr->discipline);
            if ($role === null) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => self::PERMISSION, 'command' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->ncrs->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $revision = null;
                foreach ($this->ncrs->deadlineRevisionsForNcr($ncr->id) as $candidate) {
                    if ($candidate->id === $input['revision_id']) {
                        $revision = $candidate;
                        break;
                    }
                }
                if ($prior->action !== 'deadline-change' || $prior->record_id !== $input['revision_id']
                    || $prior->actor_customer_account_id !== $actor->id || ! hash_equals($prior->command_fingerprint, $fingerprint)
                    || $revision === null || $revision->project_id !== $contract->projectId || $revision->contract_id !== $contract->id
                    || $revision->ncr_id !== $ncr->id || (int) $revision->contract_business_version !== $contract->businessVersion
                    || (int) $revision->business_version !== $input['business_version'] + 1
                    || $revision->reason !== $input['reason'] || $revision->decided_by_customer_account_id !== $actor->id
                    || $revision->decided_by_company_id !== $actor->company_id
                    || ! Carbon::parse($revision->revised_deadline_at)->equalTo(Carbon::parse($input['revised_deadline_at'])->utc())) {
                    return ['status' => 'retry-conflict'];
                }

                $result = $this->historicalResult($prior->result);
                $recordRef = ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => $input['business_version'] + 1];
                $revisionRef = ['recordType' => 'ncr-deadline-revision', 'recordId' => $input['revision_id'], 'businessVersion' => $input['business_version'] + 1];
                if (! Json::sameValue($result['recordRef'] ?? null, $recordRef) || ! Json::sameValue($result['deadlineRevisionRef'] ?? null, $revisionRef)
                    || ($result['revisedDeadlineAt'] ?? null) !== Carbon::parse($input['revised_deadline_at'])->utc()->toISOString()) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($ncr->state !== 'open' || (int) $ncr->business_version !== $input['business_version']
                || trim($input['reason']) === '' || $this->ncrs->deadlineRevisionExists($input['revision_id'])) {
                return ['status' => 'source-changed'];
            }

            $previousRevision = $this->ncrs->latestDeadlineRevision($ncr->id);
            $previousDeadline = $previousRevision->revised_deadline_at ?? $ncr->deadline_at;
            $revisedDeadline = Carbon::parse($input['revised_deadline_at'])->utc();
            if ($revisedDeadline->equalTo(Carbon::parse($previousDeadline)->utc())) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            if (! $this->ncrs->advance($ncr->id, $input['business_version'], 'open', 'open', $at->toDateTimeString())) {
                throw new RuntimeException('The Site NCR changed while its response deadline was being revised.');
            }
            $revisionVersion = $input['business_version'] + 1;
            $revisionRef = ['recordType' => 'ncr-deadline-revision', 'recordId' => $input['revision_id'], 'businessVersion' => $revisionVersion];
            $recordRef = ['recordType' => 'ncr', 'recordId' => $ncr->id, 'businessVersion' => $revisionVersion];
            $this->ncrs->createDeadlineRevision([
                'id' => $input['revision_id'],
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'ncr_id' => $ncr->id,
                'contract_business_version' => $contract->businessVersion,
                'business_version' => $revisionVersion,
                'previous_deadline_at' => Carbon::parse($previousDeadline)->utc(),
                'revised_deadline_at' => $revisedDeadline,
                'reason' => $input['reason'],
                'authority_role' => $role,
                'decided_by_customer_account_id' => $actor->id,
                'decided_by_company_id' => $actor->company_id,
                'decided_at' => $at,
                'created_at' => $at,
            ]);
            $result = [
                'outcome' => 'committed',
                'recordRef' => $recordRef,
                'deadlineRevisionRef' => $revisionRef,
                'previousDeadlineAt' => Carbon::parse($previousDeadline)->utc()->toISOString(),
                'revisedDeadlineAt' => $revisedDeadline->toISOString(),
                'penaltyEffect' => 'unavailable-until-active-contract-rule',
            ];
            $this->ncrs->createCommand([
                'command_id' => $input['command_id'],
                'action' => 'deadline-change',
                'record_id' => $input['revision_id'],
                'actor_customer_account_id' => $actor->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->ncrs->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => self::PERMISSION,
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $input['revision_id'],
                'metadata' => json_encode([
                    'contractId' => $contract->id,
                    'ncrId' => $ncr->id,
                    'revisionVersion' => $revisionVersion,
                    'previousDeadlineAt' => Carbon::parse($previousDeadline)->utc()->toISOString(),
                    'revisedDeadlineAt' => $revisedDeadline->toISOString(),
                    'authorityRole' => $role,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $eventId = (string) Str::uuid();
            $this->ncrs->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.ncr',
                'aggregate_id' => $ncr->id,
                'scope_company_id' => $actor->company_id,
                'scope_project_id' => $contract->projectId,
                'payload' => json_encode([
                    'eventId' => $eventId,
                    'eventType' => 'workflow.transition.committed',
                    'schemaVersion' => 2,
                    'producer' => ['name' => 'site', 'version' => '0.1.0'],
                    'source' => $recordRef,
                    'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                    'occurredAt' => $at->toISOString(),
                    'recordedAt' => $at->toISOString(),
                    'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => $role],
                    'correlationId' => (string) Str::uuid(),
                    'causationId' => $input['command_id'],
                    'payload' => ['kind' => 'workflow-transition', 'transition' => self::PERMISSION, 'result' => $revisionRef],
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            return ['status' => 'changed', 'result' => $result];
        }, 3);
    }

    private function authorizedRole(string $accountId, string $companyId, SiteContractSnapshot $contract, string $discipline): ?string
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($companyId === $contract->ownerCompanyId) {
            foreach (self::OWNER_ROLES as $role) {
                if ($this->access->allows(new ScopedAccessRequest(
                    $accountId,
                    self::PERMISSION,
                    $scope,
                    AppointmentRequirement::None,
                    now(),
                    [$role],
                    phase: 'Execution',
                    discipline: $discipline,
                    recordState: 'open',
                ))) {
                    return $role;
                }
            }
        }
        if ($this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $accountId,
                self::PERMISSION,
                $scope,
                AppointmentRequirement::Execution,
                now(),
                self::RE_ROLES,
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'open',
            ))) {
            return self::RE_ROLES[0];
        }

        return null;
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active';
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site NCR deadline command result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }
}
