<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Events\PaymentsCommittedEventEnvelope;
use App\Modules\Payments\Repositories\Contracts\VariationOrderRepository;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

/** @phpstan-type VariationOrderReadTransactionResult array{status:'not-found'}|array{status:'ready',data:array{contractId:string,projectId:string,workItems:list<array{id:string,itemCode:string,description:string}>,items:list<array{variationOrderId:mixed,contractBusinessVersion:int,currentBusinessVersion:int,state:mixed,versions:list<array<string,mixed>>}>,paymentEligibility:'unavailable-work-start-source-not-configured'}} */
final readonly class VariationOrderLifecycle
{
    private const RE_ROLES = ['execution-resident-engineer'];

    private const OWNER_ROLES = ['owner-ceo'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private VariationOrderRepository $variations,
        private ProjectNotifications $notifications,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function raise(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input): array {
            $current = $this->currentAccount($user, $account->id, $account->company_id);
            if ($current === null) {
                return ['status' => 'denied'];
            }
            $contract = $this->currentContract($input['contract_id']);
            if ($contract === null) {
                return ['status' => 'source-changed'];
            }
            $role = $this->proposerRole($current->id, $current->company_id, $contract);
            if ($role === null) {
                return ['status' => 'denied'];
            }

            $fingerprint = $this->fingerprint($current->id, 'raise', $input);
            $replay = $this->replay($input['command_id'], $current->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }

            if ($contract->businessVersion !== $input['contract_business_version']) {
                return ['status' => 'source-changed'];
            }
            $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $input['work_item_id'], $contract->businessVersion);
            if ($workItem === null || $workItem->contractId !== $contract->id || $workItem->projectId !== $contract->projectId
                || $workItem->contractBusinessVersion !== $contract->businessVersion || $workItem->sourceFileVersionId !== $contract->termsFileVersionId) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            $variationId = (string) Str::uuid();
            $versionId = (string) Str::uuid();
            $reference = ['recordType' => 'variation-order', 'recordId' => $variationId, 'businessVersion' => 1];
            $result = ['outcome' => 'committed', 'state' => 'proposed', 'reference' => $reference, 'eventId' => (string) Str::uuid()];
            $this->variations->createVariationOrder([
                'id' => $variationId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'contract_work_item_id' => $workItem->id,
                'current_business_version' => 1, 'state' => 'proposed', 'created_by_customer_account_id' => $current->id,
                'created_by_company_id' => $current->company_id, 'created_by_role_id' => $role, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->persistVersion($versionId, $variationId, $contract, $workItem, 1, $current->id, $current->company_id, $role, $input, $at);
            $this->commitCommandAndEvent($input['command_id'], 'raise', $variationId, $current->id, $current->company_id, $contract, $reference, $result, $fingerprint, $role, 'variation-order.proposed', $at, $input);

            return ['status' => 'created', 'result' => $result];
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function revise(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input): array {
            $current = $this->currentAccount($user, $account->id, $account->company_id);
            if ($current === null) {
                return ['status' => 'denied'];
            }
            $variation = $this->variations->variationOrderForUpdate($input['variation_order_id']);
            if ($variation === null || $variation->contract_id !== $input['contract_id']) {
                return ['status' => 'not-found'];
            }
            $contract = $this->currentContract($variation->contract_id);
            if ($contract === null) {
                return ['status' => 'source-changed'];
            }
            $role = $this->proposerRole($current->id, $current->company_id, $contract);
            if ($role === null || $current->id !== $variation->created_by_customer_account_id
                || $current->company_id !== $variation->created_by_company_id) {
                return ['status' => 'denied'];
            }

            // A committed retry must replay before first-execution version checks. Keep
            // current identity, grant, contract scope, and proposer checks above so a
            // revoked actor cannot use an old command receipt to recover its result.
            $fingerprint = $this->fingerprint($current->id, 'revise', $input);
            $replay = $this->replay($input['command_id'], $current->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }

            if (! $this->variationMatchesContract($variation, $contract)
                || $input['contract_business_version'] !== $contract->businessVersion
                || (int) $variation->current_business_version !== $input['expected_business_version']) {
                return ['status' => 'source-changed'];
            }
            $oldVersion = $this->variations->versionForUpdate($variation->id, (int) $variation->current_business_version);
            if ($oldVersion === null) {
                return ['status' => 'source-changed'];
            }
            $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $oldVersion->contract_work_item_id, $contract->businessVersion);
            if ($workItem === null || $workItem->sourceFileVersionId !== $contract->termsFileVersionId) {
                return ['status' => 'source-changed'];
            }
            $decisions = $this->variations->decisionsForVersion($variation->id, (int) $variation->current_business_version);
            // An approved value that cannot be paid as written may be revised and approved again (spec 363).
            if ($this->combinedApprovalRecorded($decisions) && VariationClaims::valueMinor((string) $oldVersion->estimated_value, (string) $oldVersion->currency,
                DB::table('contracts')->where('id', $contract->id)->value('currency')) !== null) {
                return ['status' => 'work-start-check-unavailable'];
            }

            $nextVersion = (int) $variation->current_business_version + 1;
            $at = now();
            $reference = ['recordType' => 'variation-order', 'recordId' => $variation->id, 'businessVersion' => $nextVersion];
            $result = ['outcome' => 'committed', 'state' => 'proposed', 'reference' => $reference, 'eventId' => (string) Str::uuid()];
            $this->persistVersion((string) Str::uuid(), $variation->id, $contract, $workItem, $nextVersion, $current->id, $current->company_id, $role, $input, $at);
            $this->variations->updateCurrentVersion($variation->id, ['current_business_version' => $nextVersion, 'state' => 'proposed', 'updated_at' => $at]);
            $this->commitCommandAndEvent($input['command_id'], 'revise', $variation->id, $current->id, $current->company_id, $contract, $reference, $result, $fingerprint, $role, 'variation-order.revised', $at, $input);

            return ['status' => 'revised', 'result' => $result];
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function decide(User $user, array $input, string $decisionRole): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input, $decisionRole): array {
            $current = $this->currentAccount($user, $account->id, $account->company_id);
            if ($current === null) {
                return ['status' => 'denied'];
            }
            $variation = $this->variations->variationOrderForUpdate($input['variation_order_id']);
            if ($variation === null || $variation->contract_id !== $input['contract_id']) {
                return ['status' => 'not-found'];
            }
            $contract = $this->currentContract($variation->contract_id);
            if ($contract === null) {
                return ['status' => 'source-changed'];
            }
            $role = $this->decisionActorRole($current->id, $current->company_id, $contract, $decisionRole);
            if ($role === null) {
                return ['status' => 'denied'];
            }

            $action = $decisionRole === 're-scope' ? 'decide-re-scope' : 'decide-owner-value';
            $fingerprint = $this->fingerprint($current->id, $action, $input);
            $replay = $this->replay($input['command_id'], $current->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }

            if (! $this->variationMatchesContract($variation, $contract)
                || $input['contract_business_version'] !== $contract->businessVersion
                || (int) $variation->current_business_version !== $input['expected_business_version']) {
                return ['status' => 'source-changed'];
            }
            $version = $this->variations->versionForUpdate($variation->id, (int) $variation->current_business_version);
            if ($version === null || (int) $version->contract_business_version !== $contract->businessVersion
                || $this->contracts->workItemForSiteForUpdate($contract->id, $version->contract_work_item_id, $contract->businessVersion) === null) {
                return ['status' => 'source-changed'];
            }
            if ($this->variations->decisionForVersionAndRoleForUpdate($variation->id, (int) $variation->current_business_version, $decisionRole) !== null) {
                return ['status' => 'decision-already-recorded'];
            }

            $at = now();
            $decisionId = (string) Str::uuid();
            $this->variations->createDecision([
                'id' => $decisionId, 'variation_order_id' => $variation->id, 'contract_id' => $contract->id,
                'project_id' => $contract->projectId, 'target_business_version' => (int) $variation->current_business_version,
                'contract_business_version' => $contract->businessVersion, 'decision_role' => $decisionRole,
                'decision' => $input['decision'], 'rationale' => trim($input['rationale']),
                'actor_customer_account_id' => $current->id, 'actor_company_id' => $current->company_id,
                'actor_role_id' => $role, 'decided_at' => $at,
            ]);
            $decisions = $this->variations->decisionsForVersion($variation->id, (int) $variation->current_business_version);
            $state = $this->decisionState($decisions);
            $this->variations->updateCurrentVersion($variation->id, ['state' => $state, 'updated_at' => $at]);
            $reference = ['recordType' => 'variation-order-decision', 'recordId' => $decisionId, 'businessVersion' => 1];
            $result = [
                'outcome' => 'committed', 'state' => $state, 'reference' => $reference,
                'target' => ['recordType' => 'variation-order', 'recordId' => $variation->id, 'businessVersion' => (int) $variation->current_business_version],
                'eventId' => (string) Str::uuid(),
            ];
            $this->commitCommandAndEvent($input['command_id'], $action, $variation->id, $current->id, $current->company_id,
                $contract, $reference, $result, $fingerprint, $role, 'variation-order.'.$decisionRole.'.'.$input['decision'], $at, $input);
            $this->notifications->recordIfCurrent(
                $result['eventId'],
                $contract->projectId,
                $variation->created_by_customer_account_id,
                PaymentVariationOrderDecisionNoticeResolver::SOURCE_TYPE,
                $decisionId,
                1,
            );

            return ['status' => 'decided', 'result' => $result];
        }, 3);
    }

    /** @return array<string,mixed> */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        /** @var \Closure(): VariationOrderReadTransactionResult $transaction */
        $transaction = function () use ($user, $account, $contractId): array {
            $current = $this->currentAccount($user, $account->id, $account->company_id);
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if ($current === null || $contract === null || ! $this->canRead($current->id, $current->company_id, $contract)) {
                return ['status' => 'not-found'];
            }
            if ($current->company_id !== $contract->ownerCompanyId && $current->company_id !== $contract->awardedCompanyId
                && ! in_array($current->company_id, $this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, now()), true)) {
                return ['status' => 'not-found'];
            }

            $items = [];
            foreach ($this->variations->variationOrdersForContract($contract->id, $contract->projectId) as $variation) {
                $versions = $this->variations->versionsForVariationOrder($variation->id);
                $items[] = [
                    'variationOrderId' => $variation->id,
                    'contractBusinessVersion' => (int) $variation->contract_business_version,
                    'currentBusinessVersion' => (int) $variation->current_business_version,
                    'state' => $variation->state,
                    'versions' => array_map(fn (object $version): array => $this->versionProjection($version,
                        $this->variations->decisionsForVersion($variation->id, (int) $version->business_version)), $versions),
                ];
            }

            $workItems = array_map(static fn ($workItem): array => [
                'id' => $workItem->id,
                'itemCode' => $workItem->itemCode,
                'description' => $workItem->description,
            ], $this->contracts->workItemsForSite($contract->id, $contract->businessVersion));

            return ['status' => 'ready', 'data' => ['contractId' => $contract->id, 'projectId' => $contract->projectId, 'workItems' => $workItems, 'items' => $items,
                'paymentEligibility' => 'unavailable-work-start-source-not-configured']];
        };

        return DB::transaction($transaction, 3);
    }

    private function currentAccount(User $user, string $accountId, string $companyId): ?object
    {
        $current = $this->authority->customerAccountFor($user);

        return $current !== null && $current->id === $accountId && $current->company_id === $companyId ? $current : null;
    }

    private function currentContract(string $contractId): ?SiteContractSnapshot
    {
        $contract = $this->contracts->contractForSiteForUpdate($contractId);

        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available' ? $contract : null;
    }

    private function variationMatchesContract(object $variation, SiteContractSnapshot $contract): bool
    {
        return $variation->project_id === $contract->projectId && $variation->contract_id === $contract->id
            && (int) $variation->contract_business_version === $contract->businessVersion;
    }

    private function proposerRole(string $accountId, string $companyId, SiteContractSnapshot $contract): ?string
    {
        if ($companyId === $contract->awardedCompanyId && $this->allows($accountId, 'payments.variation-order.propose', $contract,
            AppointmentRequirement::None, ['contractor-site-manager'])) {
            return 'contractor-site-manager';
        }
        if (in_array($companyId, $this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, now()), true)
            && $this->allows($accountId, 'payments.variation-order.propose', $contract,
                AppointmentRequirement::Execution, self::RE_ROLES)) {
            return 'execution-resident-engineer';
        }

        return null;
    }

    private function decisionActorRole(string $accountId, string $companyId, SiteContractSnapshot $contract, string $decisionRole): ?string
    {
        if ($decisionRole === 're-scope') {
            return in_array($companyId, $this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, now()), true)
                && $this->allows($accountId, 'payments.variation-order.re-scope-approve', $contract,
                    AppointmentRequirement::Execution, self::RE_ROLES) ? 'execution-resident-engineer' : null;
        }

        return $companyId === $contract->ownerCompanyId && $this->allows($accountId, 'payments.variation-order.owner-value-approve', $contract,
            AppointmentRequirement::None, self::OWNER_ROLES) ? 'owner-ceo' : null;
    }

    private function canRead(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($companyId === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', $scope, AppointmentRequirement::None, now(), ['owner-ceo', 'owner-project-manager', 'owner-finance', 'owner-auditor'], phase: 'Payment'
        ))) {
            return true;
        }
        if ($companyId === $contract->awardedCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager', 'contractor-site-engineer', 'contractor-director'], phase: 'Payment'
        ))) {
            return true;
        }

        return in_array($companyId, $this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, now()), true)
            && $this->access->allows(new ScopedAccessRequest(
                $accountId, 'contract.read', $scope, AppointmentRequirement::Execution, now(), ['execution-resident-engineer', 'execution-site-engineer', 'execution-quantity-surveyor']
            ));
    }

    /** @param  list<string>  $roles */
    private function allows(string $accountId, string $permission, SiteContractSnapshot $contract, AppointmentRequirement $appointment, array $roles): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, $permission,
            ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles, phase: 'Payment'));
    }

    /** @param  array<string, mixed>  $input */
    private function persistVersion(string $id, string $variationId, SiteContractSnapshot $contract, object $workItem, int $version,
        string $actorId, string $companyId, string $role, array $input, mixed $at): void
    {
        $this->variations->createVersion([
            'id' => $id, 'variation_order_id' => $variationId, 'contract_id' => $contract->id, 'project_id' => $contract->projectId,
            'business_version' => $version, 'contract_business_version' => $contract->businessVersion, 'contract_work_item_id' => $workItem->id,
            'work_item_source_file_version_id' => $workItem->sourceFileVersionId, 'work_item_code' => $workItem->itemCode,
            'origin' => trim($input['origin']), 'reason' => trim($input['reason']), 'changed_scope' => trim($input['changed_scope']),
            'estimated_value' => trim($input['estimated_value']), 'currency' => trim($input['currency']), 'time_impact' => trim($input['time_impact']),
            'evidence_file_version_ids' => json_encode(array_values($input['evidence_file_version_ids']), JSON_THROW_ON_ERROR),
            'created_by_customer_account_id' => $actorId, 'created_by_company_id' => $companyId, 'created_by_role_id' => $role, 'created_at' => $at,
        ]);
    }

    /**
     * @param  array<string, mixed>  $reference
     * @param  array<string, mixed>  $result
     * @param  array<string, mixed>  $input
     */
    private function commitCommandAndEvent(string $commandId, string $action, string $variationId, string $actorId, string $companyId,
        SiteContractSnapshot $contract, array $reference, array $result, string $fingerprint, string $role, string $transition, mixed $at, array $input): void
    {
        $this->variations->createCommand([
            'command_id' => $commandId, 'action' => $action, 'variation_order_id' => $variationId,
            'actor_customer_account_id' => $actorId, 'command_fingerprint' => $fingerprint,
            'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
        ]);
        $this->variations->appendAudit([
            'id' => (string) Str::uuid(), 'action' => 'payments.variation-order.'.$action, 'actor_customer_account_id' => $actorId,
            'company_id' => $companyId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
            'variation_order_id' => $variationId, 'business_version' => (int) ($result['target']['businessVersion'] ?? $reference['businessVersion']),
            'metadata' => json_encode(['reference' => $reference, 'state' => $result['state'], 'input' => $input], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $event = PaymentsCommittedEventEnvelope::from($result['eventId'], $reference,
            ['projectId' => $contract->projectId, 'companyId' => $contract->ownerCompanyId, 'contractId' => $contract->id],
            $at, $actorId, $role, $commandId, $transition, $companyId);
        $this->variations->appendOutboxMessage([
            'id' => (string) Str::uuid(), 'event_id' => $result['eventId'], 'event_type' => 'workflow.transition.committed',
            'schema_version' => 2, 'aggregate_type' => 'payments.variation-order', 'aggregate_id' => $variationId,
            'scope_company_id' => $contract->ownerCompanyId, 'scope_project_id' => $contract->projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @return array<string,mixed>|null */
    private function replay(string $commandId, string $actorId, string $fingerprint): ?array
    {
        $prior = $this->variations->commandForUpdate($commandId);
        if ($prior === null) {
            return null;
        }
        if ($prior->actor_customer_account_id !== $actorId || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }
        try {
            $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ['status' => 'retry-conflict'];
        }

        return is_array($result) && ($result['outcome'] ?? null) === 'committed'
            ? ['status' => 'replayed', 'result' => array_merge($result, ['outcome' => 'historical-result'])]
            : ['status' => 'retry-conflict'];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, string $action, array $input): string
    {
        unset($input['command_id']);
        ksort($input);

        return hash('sha256', json_encode(['actorId' => $actorId, 'action' => $action, 'input' => $input], JSON_THROW_ON_ERROR));
    }

    /** @param list<object> $decisions */
    private function decisionState(array $decisions): string
    {
        $outcomes = array_column(array_map(static fn (object $decision): array => ['role' => $decision->decision_role, 'decision' => $decision->decision], $decisions), 'decision', 'role');
        if (in_array('rejected', $outcomes, true)) {
            return 'rejected';
        }
        if (($outcomes['re-scope'] ?? null) === 'approved' && ($outcomes['owner-value'] ?? null) === 'approved') {
            return 'approvals-recorded-work-start-unverified';
        }
        if (($outcomes['re-scope'] ?? null) === 'approved') {
            return 're-scope-approved';
        }
        if (($outcomes['owner-value'] ?? null) === 'approved') {
            return 'owner-value-approved';
        }

        return 'proposed';
    }

    /** @param list<object> $decisions */
    private function combinedApprovalRecorded(array $decisions): bool
    {
        return $this->decisionState($decisions) === 'approvals-recorded-work-start-unverified';
    }

    /**
     * @param  list<object>  $decisions
     * @return list<array<string, mixed>>
     */
    private function decisionProjection(array $decisions): array
    {
        return array_map(static fn (object $decision): array => [
            'decisionRole' => $decision->decision_role, 'decision' => $decision->decision,
            'targetBusinessVersion' => (int) $decision->target_business_version,
            'contractBusinessVersion' => (int) $decision->contract_business_version,
            'rationale' => $decision->rationale, 'decidedAt' => (string) $decision->decided_at,
        ], $decisions);
    }

    /**
     * @param  list<object>  $decisions
     * @return array<string, mixed>
     */
    private function versionProjection(object $version, array $decisions): array
    {
        return [
            'businessVersion' => (int) $version->business_version,
            'contractBusinessVersion' => (int) $version->contract_business_version,
            'workItem' => ['id' => $version->contract_work_item_id, 'sourceFileVersionId' => $version->work_item_source_file_version_id, 'itemCode' => $version->work_item_code],
            'origin' => $version->origin, 'reason' => $version->reason, 'changedScope' => $version->changed_scope,
            'estimatedValue' => $version->estimated_value, 'currency' => $version->currency, 'timeImpact' => $version->time_impact,
            'evidenceFileVersionIds' => json_decode($version->evidence_file_version_ids, true),
            'decisions' => $this->decisionProjection($decisions), 'state' => $this->decisionState($decisions),
            'paymentEligibility' => 'unavailable-work-start-source-not-configured',
        ];
    }
}
