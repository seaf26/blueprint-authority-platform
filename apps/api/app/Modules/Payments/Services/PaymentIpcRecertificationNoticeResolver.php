<?php

namespace App\Modules\Payments\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class PaymentIpcRecertificationNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.ipc.re-certification';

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

        $source = DB::table('payment_ipc_claim_re_certifications as certifications')
            ->join('payment_ipc_claims as claims', 'claims.id', '=', 'certifications.claim_id')
            ->join('payment_ipc_claim_qs_decisions as decisions', 'decisions.id', '=', 'certifications.qs_decision_id')
            ->join('contracts', 'contracts.id', '=', 'certifications.contract_id')
            ->where('certifications.id', $sourceId)
            ->where('certifications.business_version', $businessVersion)
            ->where('claims.submitted_by_customer_account_id', $recipientAccountId)
            ->where('claims.project_id', $projectId)
            ->where('contracts.project_id', $projectId)
            ->whereColumn('claims.contract_id', 'contracts.id')
            ->whereColumn('decisions.claim_id', 'claims.id')
            ->whereColumn('decisions.contract_id', 'contracts.id')
            ->first([
                'claims.id as claim_id', 'claims.contract_id', 'claims.contractor_company_id',
                'claims.business_version as claim_business_version', 'claims.record_version as claim_record_version', 'claims.state as claim_state',
                'certifications.qs_decision_id', 'certifications.target_business_version', 'certifications.target_concurrency_version',
                'certifications.re_customer_account_id', 'decisions.qs_customer_account_id',
                'contracts.state as contract_state', 'contracts.awarded_company_id',
            ]);

        if ($source === null || $account->company_id !== $source->contractor_company_id
            || $source->contractor_company_id !== $source->awarded_company_id
            || $source->claim_state !== 'submitted'
            || (int) $source->target_business_version !== (int) $source->claim_business_version
            || (int) $source->target_concurrency_version !== (int) $source->claim_record_version
            || $source->re_customer_account_id === $recipientAccountId
            || $source->qs_customer_account_id === $recipientAccountId
            || ! $this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'contract.read',
                ScopedGrantScope::contract($projectId, $source->contract_id),
                AppointmentRequirement::None,
                now(),
                phase: 'Contracts',
                recordState: $source->contract_state,
            ))) {
            return null;
        }

        return [
            'code' => 'payment-ipc-re-certified',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($source->contract_id).'/payments#ipc-claim-'.rawurlencode($source->claim_id),
        ];
    }
}
