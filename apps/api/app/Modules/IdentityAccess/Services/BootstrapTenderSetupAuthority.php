<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Carbon\CarbonImmutable;
use DomainException;
use Illuminate\Database\DatabaseManager;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class BootstrapTenderSetupAuthority
{
    private const BOOTSTRAP_KEY = 'initial-platform-tender-setup-authority-v1';

    private const ROLE_ID = 'platform-tender-operations';

    private const PERMISSION_ID = 'tender.setup.manage';

    public function __construct(
        private DatabaseManager $database,
        private CustomerAccountRepository $accounts,
        private CompanyRepository $companies,
        private ScopedAccessGrantRepository $grants,
    ) {}

    /** @return array{status:'bootstrapped'|'replayed',grant_id:string} */
    public function execute(string $customerAccountId, string $ownerApprovalReference, string $reason, CarbonImmutable $effectiveUntil): array
    {
        $this->validateInputSyntax($customerAccountId, $ownerApprovalReference, $reason);
        $fingerprint = hash('sha256', json_encode([
            'bootstrap_key' => self::BOOTSTRAP_KEY,
            'customer_account_id' => $customerAccountId,
            'owner_approval_reference' => $ownerApprovalReference,
            'reason' => $reason,
            'effective_until' => $effectiveUntil->toAtomString(),
        ], JSON_THROW_ON_ERROR));

        return $this->database->transaction(function () use ($customerAccountId, $ownerApprovalReference, $reason, $effectiveUntil, $fingerprint): array {
            $state = DB::table('tender_setup_bootstrap_states')->where('bootstrap_key', self::BOOTSTRAP_KEY)->lockForUpdate()->first();
            if ($state === null) {
                throw new DomainException('Tender setup bootstrap state is unavailable.');
            }
            if ($state->status === 'consumed') {
                if (! is_string($state->command_fingerprint) || ! is_string($state->scoped_access_grant_id)
                    || ! hash_equals($state->command_fingerprint, $fingerprint)) {
                    throw new DomainException('Tender setup bootstrap has already been consumed.');
                }

                return ['status' => 'replayed', 'grant_id' => $state->scoped_access_grant_id];
            }
            if ($state->status !== 'pending') {
                throw new DomainException('Tender setup bootstrap is in an invalid state.');
            }

            $this->validateFirstExecutionExpiry($effectiveUntil);

            $account = $this->accounts->findForUpdate($customerAccountId);
            $company = $account === null ? null : $this->companies->findForUpdate($account->company_id);
            if ($account === null || $account->status !== 'active' || $company === null
                || $company->status !== 'active' || ! in_array('Platform', $company->company_types, true)) {
                throw new DomainException('A current active Platform customer account is required for bootstrap.');
            }
            if ($this->grants->hasTenderSetupAuthorityForBootstrapForUpdate($account->id, $company->id, self::ROLE_ID, self::PERMISSION_ID)) {
                throw new DomainException('Tender setup authority already exists for this account.');
            }

            $at = CarbonImmutable::now();
            $grant = $this->grants->save(new ScopedAccessGrant([
                'id' => (string) Str::uuid(),
                'customer_account_id' => $account->id,
                'company_id' => $company->id,
                'role_id' => self::ROLE_ID,
                'permission_ids' => [self::PERMISSION_ID],
                'context' => [],
                'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_kind' => ScopedGrantScope::company($company->id)->kind,
                'scope_company_id' => $company->id,
                'scope_project_id' => null,
                'scope_tender_id' => null,
                'scope_contract_id' => null,
                'effective_from' => $at,
                'effective_until' => $effectiveUntil,
                'issuance_kind' => 'owner-authorized-bootstrap',
                'grantor_customer_account_id' => null,
                'grant_version' => 1,
                'record_version' => 1,
                'status' => 'active',
            ]));

            DB::table('tender_setup_bootstrap_audits')->insert([
                'id' => (string) Str::uuid(),
                'bootstrap_key' => self::BOOTSTRAP_KEY,
                'customer_account_id' => $account->id,
                'company_id' => $company->id,
                'scoped_access_grant_id' => $grant->id,
                'actor_kind' => 'owner-authorized-bootstrap',
                'owner_approval_reference' => $ownerApprovalReference,
                'reason' => $reason,
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            $eventId = (string) Str::uuid();
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'identity.access-grant.bootstrap-issued',
                'schema_version' => 1,
                'aggregate_type' => 'identity.tender-setup-bootstrap',
                'aggregate_id' => $grant->id,
                'scope_company_id' => $company->id,
                'scope_project_id' => null,
                'payload' => json_encode([
                    'event_id' => $eventId,
                    'bootstrap_key' => self::BOOTSTRAP_KEY,
                    'grant_id' => $grant->id,
                    'customer_account_id' => $account->id,
                    'role_id' => self::ROLE_ID,
                    'permission_id' => self::PERMISSION_ID,
                    'effective_until' => $effectiveUntil->toAtomString(),
                    'approval_reference_sha256' => hash('sha256', $ownerApprovalReference),
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            DB::table('tender_setup_bootstrap_states')->where('bootstrap_key', self::BOOTSTRAP_KEY)->update([
                'status' => 'consumed',
                'customer_account_id' => $account->id,
                'scoped_access_grant_id' => $grant->id,
                'command_fingerprint' => $fingerprint,
                'owner_approval_reference' => $ownerApprovalReference,
                'reason' => $reason,
                'effective_until' => $effectiveUntil,
                'consumed_at' => $at,
                'updated_at' => $at,
            ]);

            return ['status' => 'bootstrapped', 'grant_id' => $grant->id];
        });
    }

    private function validateInputSyntax(string $customerAccountId, string $ownerApprovalReference, string $reason): void
    {
        if (! Str::isUuid($customerAccountId)) {
            throw new DomainException('Customer account ID must be a UUID.');
        }
        if ($ownerApprovalReference === '' || trim($ownerApprovalReference) !== $ownerApprovalReference || mb_strlen($ownerApprovalReference) > 200) {
            throw new DomainException('Owner approval reference is required and must be at most 200 characters.');
        }
        if ($reason === '' || trim($reason) !== $reason || mb_strlen($reason) > 1000) {
            throw new DomainException('Bootstrap reason is required and must be at most 1000 characters.');
        }
    }

    private function validateFirstExecutionExpiry(CarbonImmutable $effectiveUntil): void
    {
        if ($effectiveUntil->lessThanOrEqualTo(CarbonImmutable::now())) {
            throw new DomainException('Bootstrap effective-until must be in the future.');
        }
    }
}
