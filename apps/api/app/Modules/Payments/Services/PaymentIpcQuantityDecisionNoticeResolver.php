<?php

namespace App\Modules\Payments\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class PaymentIpcQuantityDecisionNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.ipc.qs-decision';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null) {
            return null;
        }

        $decision = DB::table('payment_ipc_claim_qs_decisions as decisions')
            ->join('payment_ipc_claims as claims', 'claims.id', '=', 'decisions.claim_id')
            ->join('contracts', 'contracts.id', '=', 'decisions.contract_id')
            ->where('decisions.id', $sourceId)
            ->where('decisions.business_version', $businessVersion)
            ->where('claims.submitted_by_customer_account_id', $recipientAccountId)
            ->where('claims.project_id', $projectId)
            ->where('contracts.project_id', $projectId)
            ->whereColumn('claims.contract_id', 'contracts.id')
            ->first([
                'claims.id as claim_id',
                'claims.contract_id',
                'claims.contractor_company_id',
                'claims.business_version as claim_business_version',
                'claims.record_version as claim_record_version',
                'claims.state as claim_state',
                'decisions.target_business_version',
                'decisions.target_concurrency_version',
                'decisions.qs_customer_account_id',
                'contracts.state as contract_state',
                'contracts.awarded_company_id',
            ]);

        if ($decision === null || $account->company_id !== $decision->contractor_company_id
            || $decision->contractor_company_id !== $decision->awarded_company_id
            || $decision->claim_state !== 'submitted'
            || (int) $decision->target_business_version !== (int) $decision->claim_business_version
            || (int) $decision->target_concurrency_version !== (int) $decision->claim_record_version
            || $decision->qs_customer_account_id === $recipientAccountId
            || ! $this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'contract.read',
                ScopedGrantScope::contract($projectId, $decision->contract_id),
                AppointmentRequirement::None,
                now(),
                phase: 'Contracts',
                recordState: $decision->contract_state,
            ))) {
            return null;
        }

        return [
            'code' => 'payment-ipc-quantity-reviewed',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($decision->contract_id).'/payments#ipc-claim-'.rawurlencode($decision->claim_id),
        ];
    }
}
