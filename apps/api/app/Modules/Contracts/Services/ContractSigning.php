<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * In-app signing (owner decision 2026-12-01): the Owner CEO and the awarded company's Contractor Director each confirm the
 * exact content of the contract (terms file, money terms, payment rules and every priced BOQ line, bound by a digest). When both have
 * confirmed the same content the contract becomes Active and its quantities and rates are immutable. The method can be
 * swapped for e-signature later without changing what is being signed.
 */
final readonly class ContractSigning
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ContractDraftAdministration $drafts,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function sign(User $user, string $contractId, string $contentDigest): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $contentDigest): array {
            $actor = $this->authority->customerAccountFor($user);
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            if ($actor === null || $contract === null || ! in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true)) {
                return ['status' => 'inaccessible'];
            }
            $roleId = $actor->company_id === $contract->owner_company_id ? 'owner-ceo' : 'contractor-director';
            $authorized = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, 'contract.sign', ScopedGrantScope::contract((string) $contract->project_id, $contractId),
                AppointmentRequirement::None, now(), [$roleId], phase: 'Contracts', recordState: (string) $contract->state,
            ));
            if ($authorized === []) {
                return ['status' => 'denied'];
            }

            $current = $this->currentDigest($contract);
            // Only a signature on the content as it is now counts. After a change the same party signs the new content.
            $existing = DB::table('contract_signatures')->where('contract_id', $contractId)->where('business_version', $contract->business_version)->where('role_reference', $roleId)->where('content_digest', $current)->first();
            if ($existing !== null) {
                return ['status' => 'signed', 'data' => $this->state($contract, 'unchanged', $current)];
            }
            if ($contract->state !== 'Draft') {
                return ['status' => 'not-draft'];
            }
            $workspace = $this->drafts->workspace(['actor' => $actor, 'contract' => $contract, 'role' => $roleId, 'manager' => false]);
            if ($workspace['signing_blockers'] !== []) {
                return ['status' => 'not-ready', 'data' => ['blockers' => $workspace['signing_blockers']]];
            }
            if (! hash_equals((string) $workspace['content_digest'], $contentDigest)) {
                return ['status' => 'content-changed'];
            }

            $now = CarbonImmutable::now('UTC');
            DB::table('contract_signatures')->insert([
                'id' => (string) Str::uuid(), 'contract_id' => $contractId, 'business_version' => $contract->business_version, 'role_reference' => $roleId,
                'customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'content_digest' => $contentDigest, 'confirmed_at' => $now, 'created_at' => $now,
            ]);
            $this->event('contracts.signature-recorded', $contract, $actor->id, $roleId, ['content_digest' => $contentDigest], $now);

            $roles = DB::table('contract_signatures')->where('contract_id', $contractId)->where('business_version', $contract->business_version)->where('content_digest', $contentDigest)->pluck('role_reference')->all();
            $outcome = 'pending';
            if (in_array('owner-ceo', $roles, true) && in_array('contractor-director', $roles, true)) {
                DB::table('contracts')->where('id', $contractId)->update(['state' => 'Active', 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);
                $this->event('contracts.activated', $contract, $actor->id, $roleId, ['content_digest' => $contentDigest, 'contract_value_minor' => $workspace['totals']['contract_value_minor']], $now);
                $contract = DB::table('contracts')->where('id', $contractId)->first() ?? $contract;
                $outcome = 'activated';
                // Spec 369 part 2: the contract is live, so each company's team gets its site access by itself.
                \App\Modules\IdentityAccess\Services\TeamAccessSync::later(
                    (string) $contract->owner_company_id,
                    (string) $contract->awarded_company_id,
                    ...DB::table('execution_appointments')->where('contract_id', $contractId)->where('status', 'active')->pluck('company_id')->map(static fn ($id): string => (string) $id)->all(),
                );
            }

            return ['status' => 'signed', 'data' => $this->state($contract, $outcome, $contentDigest)];
        });

        return $result;
    }

    private function currentDigest(object $contract): string
    {
        return ContractDraftAdministration::contentDigest($contract)['digest'];
    }

    /** @return array<string,mixed> */
    private function state(object $contract, string $outcome, string $contentDigest): array
    {
        $signed = DB::table('contract_signatures')->where('contract_id', $contract->id)->where('business_version', $contract->business_version)->where('content_digest', $contentDigest)->orderBy('role_reference')->pluck('role_reference')->all();

        return [
            'contract_id' => $contract->id, 'state' => $contract->state, 'outcome' => $outcome,
            'signed_roles' => array_values($signed), 'missing_roles' => array_values(array_diff(['owner-ceo', 'contractor-director'], $signed)),
        ];
    }

    /** @param array<string,mixed> $payload */
    private function event(string $type, object $contract, string $actorId, string $role, array $payload, CarbonImmutable $at): void
    {
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(), 'event_type' => $type, 'schema_version' => 1, 'aggregate_type' => 'contract',
            'aggregate_id' => $contract->id, 'scope_company_id' => $contract->owner_company_id, 'scope_project_id' => $contract->project_id,
            'payload' => json_encode([...$payload, 'contract_id' => $contract->id, 'actor_customer_account_id' => $actorId, 'role_reference' => $role], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
