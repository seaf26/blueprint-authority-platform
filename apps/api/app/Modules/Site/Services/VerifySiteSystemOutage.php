<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Events\SiteCommittedEventEnvelope;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Records one immutable, Owner-verified outage interval backed by exact Controlled Evidence. */
final readonly class VerifySiteSystemOutage
{
    /** @var list<string> */
    private const ROLES = ['owner-administrator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
    ) {}

    /**
     * @param  array{command_id:string,target_id:string,target_business_version:int,contract_id:string,started_at:string,ended_at:string,evidence_file_version_id:string}  $input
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
            $account = $currentAccount;

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->available($contract) || $account->company_id !== $contract->ownerCompanyId
                || ! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->inspections->verifiedOutageCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                $outage = $this->inspections->verifiedOutageForUpdate($input['target_id']);
                $evidence = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                    $input['evidence_file_version_id'], $contract->projectId, $contract->ownerCompanyId, $contract->id,
                    'system-outage', $input['target_id'], $input['target_business_version'],
                );
                if ($prior->outage_id !== $input['target_id'] || $prior->project_id !== $contract->projectId
                    || $prior->actor_customer_account_id !== $account->id || ! hash_equals($prior->command_fingerprint, $fingerprint)
                    || $outage === null || $outage->project_id !== $contract->projectId || $outage->contract_id !== $contract->id
                    || (int) $outage->contract_business_version !== $contract->businessVersion
                    || $outage->verified_by_customer_account_id !== $account->id
                    || (int) $outage->business_version !== $input['target_business_version']
                    || ! Carbon::parse($outage->started_at)->equalTo(Carbon::parse($input['started_at']))
                    || ! Carbon::parse($outage->ended_at)->equalTo(Carbon::parse($input['ended_at']))
                    || $evidence === null || ! $this->isExactEvidence($evidence, $contract, $input)
                    || ! Json::sameValue(json_decode((string) $outage->evidence_ref, true), $evidence->evidenceRef)) {
                    return ['status' => 'retry-conflict'];
                }

                $result = $this->decodeResult($prior->result);
                if (($result['result_id'] ?? null) !== $input['target_id']
                    || ! Json::sameValue($result['record_ref'] ?? null, $this->ref($input['target_id'], $input['target_business_version']))) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }

            $startedAt = Carbon::parse($input['started_at']);
            $endedAt = Carbon::parse($input['ended_at']);
            if ($endedAt->lessThanOrEqualTo($startedAt) || $endedAt->greaterThan(now())) {
                return ['status' => 'invalid-interval'];
            }
            $evidence = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $input['evidence_file_version_id'], $contract->projectId, $contract->ownerCompanyId, $contract->id,
                'system-outage', $input['target_id'], $input['target_business_version'],
            );
            if ($evidence === null || ! $this->isExactEvidence($evidence, $contract, $input)) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $eventId = (string) Str::uuid();
            $recordRef = $this->ref($input['target_id'], $input['target_business_version']);
            $result = ['result_id' => $input['target_id'], 'event_id' => $eventId, 'outcome' => 'committed', 'warnings' => [], 'record_ref' => $recordRef];
            $this->inspections->createVerifiedOutage([
                'id' => $input['target_id'], 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'started_at' => $startedAt, 'ended_at' => $endedAt,
                'evidence_ref' => json_encode($evidence->evidenceRef, JSON_THROW_ON_ERROR),
                'verified_by_customer_account_id' => $account->id, 'verified_at' => $at,
                'business_version' => $input['target_business_version'], 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->inspections->createVerifiedOutageCommand([
                'command_id' => $input['command_id'], 'outage_id' => $input['target_id'], 'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.outage.verify', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['target_id'],
                'metadata' => json_encode(['contractId' => $contract->id, 'evidenceFileVersionId' => $evidence->id, 'startedAt' => $startedAt->toISOString(), 'endedAt' => $endedAt->toISOString()], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = SiteCommittedEventEnvelope::from([
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'source' => $recordRef, 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'owner-administrator'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.outage.verify', 'result' => $recordRef, 'evidenceRefs' => [$evidence->evidenceRef]],
            ]);
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'site.system-outage', 'aggregate_id' => $input['target_id'], 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

            return ['status' => 'committed', 'result' => $result];
        }, 3);
    }

    private function available(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'site.outage.verify', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), self::ROLES, phase: 'Execution', recordState: 'verified',
        ));
    }

    /** @param array<string,mixed> $input */
    private function isExactEvidence(FileVersionMetadata $evidence, SiteContractSnapshot $contract, array $input): bool
    {
        $scope = $evidence->evidenceRef['scope'] ?? null;
        $owner = $evidence->evidenceRef['owningBusinessVersion'] ?? null;

        return $evidence->evidenceKind === 'system-outage' && is_array($scope) && is_array($owner)
            && ($scope['projectId'] ?? null) === $contract->projectId && ($scope['companyId'] ?? null) === $contract->ownerCompanyId
            && ($scope['contractId'] ?? null) === $contract->id && ($owner['recordType'] ?? null) === 'system-outage'
            && ($owner['recordId'] ?? null) === $input['target_id'] && (int) ($owner['businessVersion'] ?? 0) === $input['target_business_version'];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $accountId, array $input): string
    {
        return hash('sha256', json_encode(['accountId' => $accountId, ...$input], JSON_THROW_ON_ERROR));
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $id, int $businessVersion): array
    {
        return ['recordType' => 'system-outage', 'recordId' => $id, 'businessVersion' => $businessVersion];
    }

    /** @return array<string,mixed> */
    private function decodeResult(mixed $result): array
    {
        $decoded = is_string($result) ? json_decode($result, true) : $result;

        return is_array($decoded) ? $decoded : [];
    }
}
