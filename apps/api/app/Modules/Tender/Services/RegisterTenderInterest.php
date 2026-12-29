<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Tender\Access\TenderAccess;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use App\Support\Json;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class RegisterTenderInterest
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderRegistrationRepository $registrations,
        private ScopedAccessGrantService $grants,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int} $input
     * @return array{status:string,result?:array<string,mixed>,record?:array<string,mixed>}
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        try {
            return DB::transaction(function () use ($user, $actor, $tenderId, $input): array {
                $tender = $this->registrations->tenderForUpdate($tenderId);
                if ($tender === null || ! TenderAccess::companyMaySee($tenderId, $actor->company_id)) {
                    return ['status' => 'inaccessible'];
                }
                if ($actor->company_id === $tender['owner_company_id']
                    || ! $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $tenderId, $tender['project_id'], $tender['state'])) {
                    return ['status' => 'denied'];
                }

                $fingerprint = $this->fingerprint($tenderId, $actor->id, $actor->company_id, $input);
                $prior = $this->registrations->commandForUpdate($input['command_id']);
                if ($prior !== null) {
                    return $this->replayResult($prior, $tender, $tenderId, $actor->id, $actor->company_id, $input['command_id'], $fingerprint);
                }

                if ($tender['state'] !== 'published') {
                    return ['status' => 'blocked'];
                }
                if ((int) $tender['record_version'] !== $input['expected_concurrency_version']
                    || (int) $tender['business_version'] !== $input['business_version']) {
                    return ['status' => 'stale'];
                }
                if ($this->registrations->registrationForCompanyForUpdate($tenderId, $actor->company_id) !== null) {
                    return ['status' => 'already-registered'];
                }

                $role = $this->authorizedRegistrationRole(
                    $actor->id,
                    $tender['project_id'],
                    $tenderId,
                    $tender['state'],
                );
                if ($role === null) {
                    // Owner decision 2026-12-18: a director or company administrator registers without a role first.
                    $granted = $this->grants->issueTenderRegistrationGrant($actor->id, $tender['project_id'], $tenderId, request()->ip() ?? '127.0.0.1');
                    if ($granted === null) {
                        return ['status' => 'denied'];
                    }
                    $role = $granted->role_id;
                }

                // Spec 369 part 2: the company's team gets its access to this tender by itself.
                \App\Modules\IdentityAccess\Services\TeamAccessSync::later((string) $actor->company_id);

                return ['status' => 'registered'] + $this->registrations->register([
                    'command_id' => $input['command_id'],
                    'fingerprint' => $fingerprint,
                    'tender_id' => $tenderId,
                    'project_id' => $tender['project_id'],
                    'company_id' => $actor->company_id,
                    'actor_id' => $actor->id,
                    'role_reference' => $role,
                ]);
            });
        } catch (QueryException) {
            return $this->recoverCommandCollision($user, $actor->id, $actor->company_id, $tenderId, $input);
        } catch (JsonException) {
            return ['status' => 'source-unavailable'];
        }
    }

    private function currentlyAuthorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId, string $state): bool
    {
        $currentActor = $this->authority->customerAccountFor($user);
        if ($currentActor === null || $currentActor->id !== $accountId || $currentActor->company_id !== $companyId
            || ! in_array('Contractor', $currentActor->company->company_types, true)) {
            return false;
        }

        return $this->authorizedRegistrationRole($accountId, $projectId, $tenderId, $state) !== null
            || $this->grants->tenderSelfRegistrationUntil($accountId) !== null;
    }

    private function authorizedRegistrationRole(string $accountId, string $projectId, string $tenderId, string $state): ?string
    {
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId,
            'tender.register',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            phase: 'Tender',
            recordState: $state,
        ));

        foreach (self::AUTHORIZED_ROLE_IDS as $roleId) {
            if (in_array($roleId, $roles, true)) {
                return $roleId;
            }
        }

        return null;
    }

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function recoverCommandCollision(User $user, string $accountId, string $companyId, string $tenderId, array $input): array
    {
        return DB::transaction(function () use ($user, $accountId, $companyId, $tenderId, $input): array {
            $tender = $this->registrations->tenderForUpdate($tenderId);
            if ($tender === null || ! $this->currentlyAuthorized($user, $accountId, $companyId, $tenderId, $tender['project_id'], $tender['state'])) {
                return ['status' => 'denied'];
            }

            $prior = $this->registrations->commandForUpdate($input['command_id']);
            if ($prior === null) {
                return ['status' => 'source-unavailable'];
            }
            $fingerprint = $this->fingerprint($tenderId, $accountId, $companyId, $input);

            return $this->replayResult($prior, $tender, $tenderId, $accountId, $companyId, $input['command_id'], $fingerprint);
        });
    }

    /**
     * @param  array<string,mixed>  $prior
     * @param  array<string,mixed>  $tender
     * @return array{status:string,result?:array<string,mixed>} /
     */
    private function replayResult(
        array $prior,
        array $tender,
        string $tenderId,
        string $accountId,
        string $companyId,
        string $commandId,
        string $fingerprint,
    ): array {
        if (($prior['tender_package_id'] ?? null) !== $tenderId
            || ($prior['project_id'] ?? null) !== $tender['project_id']
            || ($prior['actor_customer_account_id'] ?? null) !== $accountId
            || ! hash_equals((string) ($prior['command_fingerprint'] ?? ''), $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }

        try {
            $result = json_decode((string) $prior['result'], true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ['status' => 'retry-conflict'];
        }
        $registrationId = $prior['registration_id'] ?? null;
        $registration = is_string($registrationId)
            ? $this->registrations->registrationForCompanyForUpdate($tenderId, $companyId)
            : null;
        $event = is_array($result) && is_string($result['eventId'] ?? null) && is_string($registrationId)
            ? $this->registrations->registrationEventForUpdate($registrationId, $result['eventId'])
            : null;
        try {
            $eventPayload = $event === null ? null : json_decode((string) $event['payload'], true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ['status' => 'retry-conflict'];
        }
        $recordRef = ['recordType' => 'tender.registration', 'recordId' => $registrationId, 'businessVersion' => 1];

        if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
            || ! is_string($registrationId) || ! is_string($result['resultId'] ?? null) || ! is_string($result['eventId'] ?? null)
            || $registration === null || $registration['id'] !== $registrationId
            || $registration['tender_package_id'] !== $tenderId || $registration['project_id'] !== $tender['project_id']
            || $registration['company_id'] !== $companyId || $registration['representative_customer_account_id'] !== $accountId
            || $registration['state'] !== 'registered' || (int) $registration['business_version'] !== 1
            || $registration['command_id'] !== $commandId
            || ! hash_equals((string) $registration['command_fingerprint'], $fingerprint)
            || $event === null || $event['scope_company_id'] !== $companyId || $event['scope_project_id'] !== $tender['project_id']
            || $event['event_type'] !== 'workflow.transition.committed' || (int) $event['schema_version'] !== 2
            || ! is_array($eventPayload) || ($eventPayload['eventId'] ?? null) !== $result['eventId']
            || ($eventPayload['eventType'] ?? null) !== 'workflow.transition.committed'
            || ($eventPayload['schemaVersion'] ?? null) !== 2
            || ! Json::sameValue($eventPayload['producer'] ?? null, ['name' => 'tender', 'version' => '1.0.0'])
            || ! Json::sameValue($eventPayload['source'] ?? null, $recordRef)
            || ! Json::sameValue($eventPayload['scope'] ?? null, ['projectId' => $tender['project_id'], 'companyId' => $companyId, 'tenderId' => $tenderId])
            || ($eventPayload['causationId'] ?? null) !== $commandId
            || ! Json::sameValue($eventPayload['attribution'] ?? null, ['actorId' => $accountId, 'organisationId' => $companyId, 'roleReference' => 'contractor-contracts-manager'])
            || ($eventPayload['payload']['kind'] ?? null) !== 'workflow-transition'
            || ($eventPayload['payload']['transition'] ?? null) !== 'tender.register'
            || ! Json::sameValue($eventPayload['payload']['result'] ?? null, $recordRef)
            || ($eventPayload['payload']['evidenceRefs'] ?? null) !== []) {
            return ['status' => 'retry-conflict'];
        }

        return ['status' => 'replayed', 'result' => $result];
    }

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int} $input */
    private function fingerprint(string $tenderId, string $accountId, string $companyId, array $input): string
    {
        return hash('sha256', json_encode([
            'tender_id' => $tenderId,
            'actor_id' => $accountId,
            'company_id' => $companyId,
            'expected_concurrency_version' => $input['expected_concurrency_version'],
            'business_version' => $input['business_version'],
        ], JSON_THROW_ON_ERROR));
    }
}
