<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class PaymentVariationOrderDecisionNoticeResolver implements ProjectNotificationEventSourceResolver
{
    public const SOURCE_TYPE = 'payments.variation-order-decision';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        return null;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolveForEvent(
        string $projectId,
        string $sourceId,
        int $businessVersion,
        string $recipientAccountId,
        string $sourceEventId,
    ): ?array {
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId)
            || ! Str::isUuid($sourceEventId) || $businessVersion !== 1) {
            return null;
        }

        $source = DB::table('payment_variation_order_decisions as decision')
            ->join('payment_variation_orders as variation', 'variation.id', '=', 'decision.variation_order_id')
            ->join('payment_variation_order_versions as version', function ($join): void {
                $join->on('version.variation_order_id', '=', 'decision.variation_order_id')
                    ->on('version.business_version', '=', 'decision.target_business_version')
                    ->on('version.contract_business_version', '=', 'decision.contract_business_version');
            })
            ->join('contracts as contract', 'contract.id', '=', 'decision.contract_id')
            ->where('decision.id', $sourceId)
            ->where('decision.project_id', $projectId)
            ->where('variation.project_id', $projectId)
            ->whereColumn('variation.contract_id', 'decision.contract_id')
            ->whereColumn('version.contract_id', 'decision.contract_id')
            ->whereColumn('version.project_id', 'decision.project_id')
            ->whereColumn('version.contract_business_version', 'variation.contract_business_version')
            ->whereColumn('contract.project_id', 'decision.project_id')
            ->where('variation.created_by_customer_account_id', $recipientAccountId)
            ->first([
                'decision.variation_order_id', 'decision.contract_id', 'decision.project_id',
                'decision.target_business_version', 'decision.contract_business_version',
                'decision.decision_role', 'decision.decision', 'decision.actor_customer_account_id',
                'decision.actor_company_id', 'decision.actor_role_id',
                'variation.created_by_customer_account_id', 'variation.created_by_company_id',
                'contract.owner_company_id', 'contract.awarded_company_id',
            ]);
        if ($source === null) {
            return null;
        }
        if (! in_array($source->decision_role, ['re-scope', 'owner-value'], true)
            || ! in_array($source->decision, ['approved', 'rejected'], true)) {
            return null;
        }

        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $contract = $this->contracts->contractForSiteForUpdate((string) $source->contract_id);
        if ($account === null || $account->company_id !== $source->created_by_company_id || $contract === null
            || $contract->projectId !== $projectId || $contract->id !== $source->contract_id
            || $contract->ownerCompanyId !== $source->owner_company_id || $contract->awardedCompanyId !== $source->awarded_company_id
            || ! $this->canReadContract($recipientAccountId, $account->company_id, $contract)) {
            return null;
        }

        $event = DB::table('outbox_messages')
            ->where('event_id', $sourceEventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'payments.variation-order')
            ->where('aggregate_id', $source->variation_order_id)
            ->where('scope_project_id', $projectId)
            ->where('scope_company_id', $source->owner_company_id)
            ->first(['payload']);
        if ($event === null) {
            return null;
        }
        try {
            $payload = json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        if (! is_array($payload) || ! is_array($payload['producer'] ?? null)
            || ! is_array($payload['scope'] ?? null) || ! is_array($payload['payload'] ?? null)
            || ! is_array($payload['attribution'] ?? null)) {
            return null;
        }

        $expectedAction = $source->decision_role === 're-scope' ? 'decide-re-scope' : 'decide-owner-value';
        $commandId = $payload['causationId'] ?? null;
        $command = is_string($commandId) ? DB::table('payment_variation_order_commands')
            ->where('command_id', $commandId)
            ->where('variation_order_id', $source->variation_order_id)
            ->where('action', $expectedAction)
            ->first(['actor_customer_account_id', 'result']) : null;
        try {
            $commandResult = $command === null ? null : json_decode((string) $command->result, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        $transition = 'variation-order.'.$source->decision_role.'.'.$source->decision;
        $reference = ['recordType' => 'variation-order-decision', 'recordId' => $sourceId, 'businessVersion' => 1];
        $target = ['recordType' => 'variation-order', 'recordId' => $source->variation_order_id, 'businessVersion' => (int) $source->target_business_version];
        if (($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed' || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'payments-closeout' || ($payload['producer']['version'] ?? null) !== '1.0.0'
            || ! Json::sameValue($payload['source'] ?? null, $reference)
            || ($payload['scope']['projectId'] ?? null) !== $projectId || ($payload['scope']['companyId'] ?? null) !== $source->owner_company_id
            || ($payload['scope']['contractId'] ?? null) !== $source->contract_id
            || ($payload['attribution']['organisationId'] ?? null) !== $source->actor_company_id
            || ($payload['attribution']['roleReference'] ?? null) !== $source->actor_role_id
            || ($payload['payload']['kind'] ?? null) !== 'workflow-transition'
            || ($payload['payload']['transition'] ?? null) !== $transition
            || ! Json::sameValue($payload['payload']['result'] ?? null, $reference)
            || $command === null || $command->actor_customer_account_id !== $source->actor_customer_account_id
            || ! is_array($commandResult) || ($commandResult['outcome'] ?? null) !== 'committed'
            || ! Json::sameValue($commandResult['reference'] ?? null, $reference) || ($commandResult['eventId'] ?? null) !== $sourceEventId
            || ! Json::sameValue($commandResult['target'] ?? null, $target)
            || ($payload['attribution']['actorId'] ?? null) !== $source->actor_customer_account_id) {
            return null;
        }

        return [
            'code' => 'payment-variation-order-decision-recorded',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode((string) $source->contract_id)
                .'/payments#variation-order-'.rawurlencode((string) $source->variation_order_id),
        ];
    }

    private function canReadContract(string $accountId, string $companyId, object $contract): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($companyId === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', $scope, AppointmentRequirement::None, now(),
            ['owner-ceo', 'owner-project-manager', 'owner-finance', 'owner-auditor'], phase: 'Payment',
        ))) {
            return true;
        }
        if ($companyId === $contract->awardedCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'contract.read', $scope, AppointmentRequirement::None, now(),
            ['contractor-site-manager', 'contractor-site-engineer', 'contractor-director'], phase: 'Payment',
        ))) {
            return true;
        }

        return in_array($companyId, $this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, now()), true)
            && $this->access->allows(new ScopedAccessRequest(
                $accountId, 'contract.read', $scope, AppointmentRequirement::Execution, now(),
                ['execution-resident-engineer', 'execution-site-engineer', 'execution-quantity-surveyor'],
            ));
    }
}
