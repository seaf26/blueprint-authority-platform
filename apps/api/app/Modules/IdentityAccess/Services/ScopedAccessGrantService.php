<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\Models\IdentityAccessAudit;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\IdentityAccessAuditRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use DomainException;
use Illuminate\Database\DatabaseManager;
use Illuminate\Support\Str;

final readonly class ScopedAccessGrantService
{
    public function __construct(
        private DatabaseManager $database,
        private CustomerAccountRepository $accounts,
        private ScopedAccessGrantRepository $grants,
        private IdentityAccessAuditRepository $audits,
        private ScopedGrantMutationAuthorizer $authorizer,
        private PermittedProjectListProjectionCache $projectProjections,
    ) {}

    public function issue(IssueScopedAccessGrant $command): ScopedAccessGrant
    {
        $grant = $this->database->transaction(function () use ($command): ScopedAccessGrant {
            if (! $this->authorizer->canIssue($command)) {
                throw new DomainException('Current authority does not permit issuing this scoped grant.');
            }

            $account = $this->accounts->find($command->customerAccountId);
            if ($account === null || $account->status !== 'active') {
                throw new DomainException('An active customer account is required for a grant.');
            }

            if ($command->permissionIds === [] || $command->effectiveUntil->lessThanOrEqualTo($command->effectiveFrom)) {
                throw new DomainException('A grant needs permissions and a valid effective interval.');
            }

            $this->validateContextAndRestrictions($command->context, $command->restrictions);

            if ($command->scope->kind === 'company' && $command->scope->companyId !== $account->company_id) {
                throw new DomainException('A company-scoped grant must target the customer account company.');
            }

            $grant = $this->grants->save(new ScopedAccessGrant([
                'id' => $command->id,
                'customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'role_id' => $command->roleId,
                'permission_ids' => $command->permissionIds,
                'context' => $command->context,
                'restrictions' => $command->restrictions,
                'scope_kind' => $command->scope->kind,
                'scope_company_id' => $command->scope->companyId,
                'scope_project_id' => $command->scope->projectId,
                'scope_tender_id' => $command->scope->tenderId,
                'scope_contract_id' => $command->scope->contractId,
                'effective_from' => $command->effectiveFrom,
                'effective_until' => $command->effectiveUntil,
                'grantor_customer_account_id' => $command->actorCustomerAccountId,
                'grant_version' => 1,
                'record_version' => 1,
                'status' => 'active',
            ]));

            $this->recordChange('issued', $grant, $command->actorCustomerAccountId);

            return $grant;
        });

        $this->projectProjections->invalidateCustomerAccount($grant->customer_account_id);

        return $grant;
    }

    /**
     * @param  array<string,mixed>  $context
     * @param  array<string,mixed>  $restrictions
     */
    private function validateContextAndRestrictions(array $context, array $restrictions): void
    {
        if ($context === []) {
            if (! $this->hasExactKeys($restrictions, ['phases', 'disciplines', 'recordStates'])
                || ! $this->validRestriction($restrictions['phases'] ?? null, ['ALL_PHASES', 'Design', 'Tender', 'Contracts', 'Execution', 'Payments'], 'ALL_PHASES')
                || ! $this->validRestriction($restrictions['disciplines'] ?? null, ['ALL_DISCIPLINES', 'Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'], 'ALL_DISCIPLINES')
                || ! $this->validRecordStates($restrictions['recordStates'] ?? null)) {
                throw new DomainException('A v2 grant needs valid phase, discipline, and record-state restrictions.');
            }

            return;
        }

        $designDisciplines = $context['designDisciplines'] ?? null;
        if (! $this->hasExactKeys($context, ['phase', 'designDisciplines']) || ($context['phase'] ?? null) !== 'Design'
            || ! $this->isListOfStrings($designDisciplines) || $designDisciplines === []
            || array_diff($designDisciplines, ['architectural', 'structural', 'mep', 'low-current', 'civil']) !== []
            || count(array_unique($designDisciplines)) !== count($designDisciplines)
            || ! $this->hasExactKeys($restrictions, ['recordStates'])
            || ! $this->validRecordStates($restrictions['recordStates'] ?? null)) {
            throw new DomainException('A Design v3 grant needs the exact Design context and valid record-state restrictions.');
        }
    }

    /**
     * @param  array<string,mixed>  $values
     * @param  list<string>  $expected
     */
    private function hasExactKeys(array $values, array $expected): bool
    {
        $keys = array_keys($values);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    private function isListOfStrings(mixed $values): bool
    {
        return is_array($values) && array_is_list($values)
            && array_reduce($values, static fn (bool $valid, mixed $value): bool => $valid && is_string($value), true);
    }

    /** @param list<string> $allowedValues */
    private function validRestriction(mixed $values, array $allowedValues, string $allValue): bool
    {
        if (! $this->isListOfStrings($values) || $values === [] || count(array_unique($values)) !== count($values)
            || array_diff($values, $allowedValues) !== []) {
            return false;
        }

        return ! in_array($allValue, $values, true) || $values === [$allValue];
    }

    private function validRecordStates(mixed $values): bool
    {
        if (! $this->isListOfStrings($values) || $values === [] || count(array_unique($values)) !== count($values)) {
            return false;
        }
        if (in_array('ALL_RECORD_STATES', $values, true)) {
            return $values === ['ALL_RECORD_STATES'];
        }

        foreach ($values as $value) {
            if (! is_string($value) || preg_match('/^(?!ALL_RECORD_STATES$)[A-Za-z0-9._-]+$/', $value) !== 1) {
                return false;
            }
        }

        return true;
    }

    public function revoke(RevokeScopedAccessGrant $command): ScopedAccessGrant
    {
        $grant = $this->database->transaction(function () use ($command): ScopedAccessGrant {
            $grant = $this->grants->findForUpdate($command->grantId);
            if ($grant === null || $grant->status !== 'active') {
                throw new DomainException('An active scoped grant is required for revocation.');
            }

            if (! $this->authorizer->canRevoke($command->actorCustomerAccountId, $grant)) {
                throw new DomainException('Current authority does not permit revoking this scoped grant.');
            }

            if ($grant->record_version !== $command->expectedRecordVersion) {
                throw new DomainException('The scoped grant version is stale.');
            }

            $grant->status = 'revoked';
            $grant->revoked_at = now();
            $grant->record_version++;
            $grant->grant_version++;
            $grant = $this->grants->save($grant);

            $this->recordChange('revoked', $grant, $command->actorCustomerAccountId);

            return $grant;
        });

        $this->projectProjections->invalidateCustomerAccount($grant->customer_account_id);

        return $grant;
    }

    private function recordChange(string $change, ScopedAccessGrant $grant, string $actorCustomerAccountId): void
    {
        $occurredAt = now();
        $eventType = "identity.access-grant.{$change}";
        $eventId = (string) Str::uuid();

        $this->audits->save(new IdentityAccessAudit([
            'id' => (string) Str::uuid(),
            'action' => $eventType,
            'scoped_access_grant_id' => $grant->id,
            'actor_customer_account_id' => $actorCustomerAccountId,
            'company_id' => $grant->company_id,
            'project_id' => $grant->scope_project_id,
            'tender_id' => $grant->scope_tender_id,
            'contract_id' => $grant->scope_contract_id,
            'metadata' => ['record_version' => $grant->record_version],
            'occurred_at' => $occurredAt,
        ]));

        $this->database->table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $eventType,
            'schema_version' => 1,
            'aggregate_type' => 'identity.scoped-access-grant',
            'aggregate_id' => $grant->id,
            'scope_company_id' => $grant->company_id,
            'scope_project_id' => $grant->scope_project_id,
            'payload' => json_encode([
                'grant_id' => $grant->id,
                'record_version' => $grant->record_version,
                'scope' => [
                    'kind' => $grant->scope_kind,
                    'project_id' => $grant->scope_project_id,
                    'tender_id' => $grant->scope_tender_id,
                    'contract_id' => $grant->scope_contract_id,
                ],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
