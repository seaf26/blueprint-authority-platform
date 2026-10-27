<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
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
                if ($tender === null) {
                    return ['status' => 'inaccessible'];
                }
                if ($actor->company_id === $tender['owner_company_id']
                    || ! $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $tenderId, $tender['project_id'], $tender['state'])) {
                    return ['status' => 'denied'];
                }

                $fingerprint = $this->fingerprint($tenderId, $actor->id, $actor->company_id, $input);
                $prior = $this->registrations->commandForUpdate($input['command_id']);
                if ($prior !== null) {
                    return $prior['actor_customer_account_id'] === $actor->id
                        && hash_equals($prior['command_fingerprint'], $fingerprint)
                        ? ['status' => 'replayed', 'result' => json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR)]
                        : ['status' => 'retry-conflict'];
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
                    return ['status' => 'denied'];
                }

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

        return $this->authorizedRegistrationRole($accountId, $projectId, $tenderId, $state) !== null;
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
        $tender = $this->registrations->tenderForUpdate($tenderId);
        if ($tender === null || ! $this->currentlyAuthorized($user, $accountId, $companyId, $tenderId, $tender['project_id'], $tender['state'])) {
            return ['status' => 'denied'];
        }

        $prior = $this->registrations->commandForUpdate($input['command_id']);
        if ($prior === null) {
            return ['status' => 'source-unavailable'];
        }
        $fingerprint = $this->fingerprint($tenderId, $accountId, $companyId, $input);

        return $prior['actor_customer_account_id'] === $accountId && hash_equals($prior['command_fingerprint'], $fingerprint)
            ? ['status' => 'replayed', 'result' => json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR)]
            : ['status' => 'retry-conflict'];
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
