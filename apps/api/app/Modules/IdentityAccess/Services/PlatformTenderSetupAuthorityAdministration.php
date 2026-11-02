<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Models\ScopedAccessGrantHistory;
use App\Modules\IdentityAccess\Policies\PlatformTenderSetupAuthorityPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\DatabaseManager;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final readonly class PlatformTenderSetupAuthorityAdministration
{
    public function __construct(
        private DatabaseManager $database,
        private CustomerAccountLoginIdentityRepository $loginIdentities,
        private CustomerAccountRepository $accounts,
        private CompanyRepository $companies,
        private ScopedAccessGrantRepository $grants,
        private PlatformTenderSetupAuthorityPolicy $policy,
    ) {}

    public function issue(User $user, string $targetAccountId, string $reason, Carbon $effectiveUntil): ScopedAccessGrant
    {
        return $this->database->transaction(function () use ($user, $targetAccountId, $reason, $effectiveUntil): ScopedAccessGrant {
            $actor = $this->lockCurrentActorForUser($user);
            $company = $this->companies->findForUpdate($actor->company_id);
            if ($company === null || ! $this->policy->isActivePlatformCompany($company)
                || $this->policy->currentGrantForUpdate($actor, $company, Carbon::now()) === null) {
                throw new AuthorizationException('Current Platform Tender setup authority is required.');
            }

            if ($targetAccountId === $actor->id) {
                throw new AuthorizationException('An operator cannot issue this authority to themself.');
            }

            $target = $this->accounts->findForUpdate($targetAccountId);
            if ($target === null || $target->status !== 'active' || $target->company_id !== $company->id) {
                throw new NotFoundHttpException('Platform target account was not found.');
            }

            if ($effectiveUntil->lessThanOrEqualTo(Carbon::now())) {
                throw new HttpResponseException(response()->json([
                    'error' => ['code' => 'INVALID_EFFECTIVE_UNTIL', 'message' => 'The authority expiry must be in the future.', 'retryable' => false],
                ], 422));
            }

            if ($this->grants->hasCurrentPlatformTenderSetupGrantForUpdate($target->id, $company->id, Carbon::now())) {
                throw new ConflictHttpException('The target already has current Tender setup authority.');
            }

            $at = Carbon::now();
            $grant = $this->grants->save(new ScopedAccessGrant([
                'id' => (string) Str::uuid(),
                'customer_account_id' => $target->id,
                'company_id' => $company->id,
                'role_id' => 'platform-tender-operations',
                'permission_ids' => ['tender.setup.manage'],
                'context' => [],
                'restrictions' => [
                    'phases' => ['Tender'],
                    'disciplines' => ['ALL_DISCIPLINES'],
                    'recordStates' => ['ALL_RECORD_STATES'],
                ],
                'scope_kind' => 'company',
                'scope_company_id' => $company->id,
                'scope_project_id' => null,
                'scope_tender_id' => null,
                'scope_contract_id' => null,
                'effective_from' => $at,
                'effective_until' => $effectiveUntil,
                'issuance_kind' => 'platform-protected-admin',
                'grantor_customer_account_id' => $actor->id,
                'grant_version' => 1,
                'record_version' => 1,
                'status' => 'active',
            ]));

            $this->recordChange('issued', $grant, $actor, $reason, null);

            return $grant;
        });
    }

    public function revoke(User $user, string $grantId, string $reason): ScopedAccessGrant
    {
        return $this->database->transaction(function () use ($user, $grantId, $reason): ScopedAccessGrant {
            $actor = $this->lockCurrentActorForUser($user);
            $company = $this->companies->findForUpdate($actor->company_id);
            if ($company === null || ! $this->policy->isActivePlatformCompany($company)
                || $this->policy->currentGrantForUpdate($actor, $company, Carbon::now()) === null) {
                throw new AuthorizationException('Current Platform Tender setup authority is required.');
            }

            $grant = $this->grants->findForUpdate($grantId);
            if ($grant === null || ! $this->policy->isManagedGrantForPlatformCompany($grant, $company->id)
                || $grant->status !== 'active') {
                throw new NotFoundHttpException('Active Platform Tender setup authority was not found.');
            }
            if ($grant->customer_account_id === $actor->id) {
                throw new AuthorizationException('An operator cannot revoke their own authority.');
            }

            $target = $this->accounts->findForUpdate($grant->customer_account_id);
            if ($target === null || $target->company_id !== $company->id) {
                throw new NotFoundHttpException('Platform target account was not found.');
            }

            $previous = $this->snapshot($grant);
            $at = Carbon::now();
            $grant->forceFill([
                'status' => 'revoked',
                'revoked_at' => $at,
                'record_version' => $grant->record_version + 1,
            ]);
            $grant = $this->grants->save($grant);

            $this->recordChange('revoked', $grant, $actor, $reason, $previous);

            return $grant;
        });
    }

    private function lockCurrentActorForUser(User $user): CustomerAccount
    {
        $mappedAccountId = $this->loginIdentities->findCustomerAccountIdForUser((int) $user->getAuthIdentifier());
        $actor = $mappedAccountId === null ? null : $this->accounts->findForUpdate($mappedAccountId);
        if ($actor === null || $actor->status !== 'active') {
            throw new AuthorizationException('A current active customer account is required.');
        }

        return $actor;
    }

    /** @param array<string,mixed>|null $previous */
    private function recordChange(string $change, ScopedAccessGrant $grant, CustomerAccount $actor, string $reason, ?array $previous): void
    {
        $at = Carbon::now();
        $beforeVersion = $previous === null ? 0 : (int) ($previous['record_version'] ?? 0);
        $after = $this->snapshot($grant);
        $metadata = [
            'change' => $change,
            'actor_customer_account_id' => $actor->id,
            'target_customer_account_id' => $grant->customer_account_id,
            'permission_id' => 'tender.setup.manage',
            'role_id' => 'platform-tender-operations',
            'reason' => $reason,
            'previous' => $previous,
            'next' => $after,
            'platform_company_id' => $grant->company_id,
            'source_version_before' => $beforeVersion,
            'source_version_after' => $grant->record_version,
            'occurred_at' => $at->toIso8601String(),
        ];

        ScopedAccessGrantHistory::query()->create([
            'id' => (string) Str::uuid(),
            'scoped_access_grant_id' => $grant->id,
            'change' => $change,
            'source_version_before' => $beforeVersion,
            'source_version_after' => $grant->record_version,
            'delegation_authority_id' => null,
            'delegation_authority_version' => null,
            'previous_snapshot' => $previous,
            'next_snapshot' => $after,
            'effective_at' => $at,
        ]);

        $this->database->table('platform_tender_setup_admin_audits')->insert([
            'id' => (string) Str::uuid(),
            'scoped_access_grant_id' => $grant->id,
            'actor_customer_account_id' => $actor->id,
            'target_customer_account_id' => $grant->customer_account_id,
            'platform_company_id' => $grant->company_id,
            'change' => $change,
            'reason' => $reason,
            'source_version_before' => $beforeVersion,
            'source_version_after' => $grant->record_version,
            'occurred_at' => $at,
            'created_at' => $at,
        ]);

        $eventId = (string) Str::uuid();
        $this->database->table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => "identity.platform-tender-setup-authority.{$change}",
            'schema_version' => 1,
            'aggregate_type' => 'identity.platform-tender-setup-authority',
            'aggregate_id' => $grant->id,
            'scope_company_id' => $grant->company_id,
            'scope_project_id' => null,
            'payload' => json_encode([
                'event_id' => $eventId,
                'grant_id' => $grant->id,
                'record_version' => $grant->record_version,
                'mutation' => $metadata,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    /** @return array<string,mixed> */
    private function snapshot(ScopedAccessGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'customer_account_id' => $grant->customer_account_id,
            'company_id' => $grant->company_id,
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
            'scope_kind' => $grant->scope_kind,
            'scope_company_id' => $grant->scope_company_id,
            'scope_project_id' => $grant->scope_project_id,
            'scope_tender_id' => $grant->scope_tender_id,
            'scope_contract_id' => $grant->scope_contract_id,
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => $grant->effective_until->toIso8601String(),
            'issuance_kind' => $grant->issuance_kind,
            'grantor_customer_account_id' => $grant->grantor_customer_account_id,
            'grant_version' => $grant->grant_version,
            'record_version' => $grant->record_version,
            'status' => $grant->status,
            'revoked_at' => $grant->revoked_at?->toIso8601String(),
        ];
    }
}
